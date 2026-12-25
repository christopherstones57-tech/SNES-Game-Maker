// Step editor for the two music voices in the cartridge's SPC driver.
import { MUSIC_SAMPLES, createStarterChiptune, normalizeChiptune, TEMPOS, TRACK_STEPS } from './snes/spc.js';

const VOICES = ['lead', 'bass'];
const KEYS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const BAR = 16;
const noteName = n => n ? KEYS[n % 12] + (Math.floor(n / 12) - 1) : '·';
const range = n => Array.from({ length: n }, (_, i) => i);
const barStart = step => step - step % BAR;

// Preview only the user's input. Reuse the cartridge's waveform samples and
// quantized pitches; schedule against the audio clock, not the UI frame rate.
function createPlayer(toast) {
  let context, samples, timer, frame, wallOrigin = 0;
  const sources = new Set();
  function open() {
    try {
      if (!context) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) throw new Error('No audio support');
        context = new Audio();
        samples = {};
        for (const voice of VOICES) {
          const buffer = context.createBuffer(1, 16, 32000);
          buffer.getChannelData(0).set(MUSIC_SAMPLES[voice].map(value => value / 8));
          samples[voice] = buffer;
        }
      }
      if (context.state === 'suspended') {
        context.resume().catch(() => {});
      }
      return true;
    } catch {
      toast('Audio preview unavailable. You can still edit and export.');
      return false;
    }
  }
  function note(voice, pitch, time, length) {
    if (!pitch) return;
    const source = context.createBufferSource();
    source.buffer = samples[voice];
    source.loop = true;
    const frequency = 440 * 2 ** ((pitch - 69) / 12);
    source.playbackRate.value = Math.round(frequency * 4096 / 2000) / 4096;
    const gain = context.createGain();
    const level = voice === 'lead' ? 59 : 39;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level / 240, time + 0.002);
    gain.gain.linearRampToValueAtTime((level - length * 60) / 240, Math.max(time + 0.003, time + length - 0.005));
    gain.gain.linearRampToValueAtTime(0, time + length);
    source.connect(gain).connect(context.destination);
    sources.add(source);
    source.onended = () => sources.delete(source);
    source.start(time);
    source.stop(time + length);
  }
  function stop() {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    for (const source of sources) source.stop();
    sources.clear();
  }
  function audition(voice, pitch) {
    stop();
    if (pitch && open()) note(voice, pitch, context.currentTime, 0.16);
  }
  function play(tune, start, count, onStep) {
    stop();
    if (!open()) return false;
    const origin = context.currentTime + 0.03;
    wallOrigin = performance.now() + 30;
    const duration = tune.tempo / 60;
    let next = 0, displayed = -1;
    function schedule() {
      const now = context.currentTime;
      next = Math.max(next, Math.floor((now - origin) / duration));
      while (origin + next * duration < now + 0.12) {
        const step = start + next % count;
        const time = origin + next * duration;
        if (time >= now - 0.02) {
          for (const v of VOICES) note(v, tune[v][step], time, duration);
        }
        next++;
      }
    }
    function follow() {
      const elapsed = Math.max(0, (performance.now() - wallOrigin) / 1000);
      const step = start + Math.floor(elapsed / duration) % count;
      if (step !== displayed) onStep(displayed = step);
      frame = requestAnimationFrame(follow);
    }
    schedule();
    timer = setInterval(schedule, 30);
    frame = requestAnimationFrame(follow);
    return true;
  }
  function close() {
    stop();
    context?.close();
    context = samples = null;
  }
  return { play, stop, close, audition };
}

export function renderMusicPanel(host, settings, options, save, toast) {
  let tune = settings.chiptune ? normalizeChiptune(settings.chiptune) : normalizeChiptune(null);
  let voice = 'lead', cursor = 0, playhead = -1, clipboard = null;
  const octave = { lead: 4, bass: 2 };
  const undo = [], redo = [];
  const player = createPlayer(toast);
  const $ = selector => host.querySelector(selector);
  const all = selector => host.querySelectorAll(selector);
  const start = () => barStart(playhead < 0 ? cursor : playhead);
  const hasNotes = (from, length) => VOICES.some(v => tune[v].slice(from, from + length).some(Boolean));
  const lane = (v, offset) => `<div class="tune-lane ${v}">
    <button data-voice="${v}" class="tune-voice">${v}</button>
    ${range(8).map(i => `<button class="tune-cell" data-part="${v}" data-index="${offset + i}"></button>`).join('')}
  </div>`;
  host.innerHTML = `<div class="tab-panel"><div class="panel-scroll tune">
    <div class="row wrap tune-header">
      <div><h2>Chiptune maker</h2><span class="hint" id="tuneLength"></span></div>
      <div class="spacer"></div>
      <div class="field"><label for="tuneTempo">Tempo</label><select id="tuneTempo" class="input">
        ${TEMPOS.map(t => `<option value="${t}">${Math.round(900 / t)} BPM</option>`).join('')}
      </select></div>
      <div class="field"><label for="tuneUse">In-game music</label><select id="tuneUse" class="input">${options}</select></div>
    </div>
    <div class="card tune-desk">
      <div class="row wrap tune-controls">
        <button class="btn btn-gold" id="tunePlay">Play</button>
        <select class="input" id="tuneScope" aria-label="Preview loop"><option value="all">All 128</option><option value="bar">This bar</option></select>
        <span class="spacer"></span><strong class="mono" id="tunePosition"></strong>
      </div>
      <div class="tune-bars" aria-label="Select bar">${range(TRACK_STEPS / BAR).map(i => `<button data-bar="${i}" aria-label="Bar ${i + 1}">${i + 1}<span class="tune-mini"></span></button>`).join('')}</div>
      <div class="tune-grid">${[0, 8].map(offset => `<div>
        <div class="tune-lane tune-scale"><b>Step</b>${range(8).map(i => `<span data-number="${offset + i}"></span>`).join('')}</div>
        ${lane('lead', offset)}${lane('bass', offset)}</div>`).join('')}
      </div>
      <div class="row wrap tune-tools">
        <button class="btn btn-sm" id="tuneUndo">Undo</button><button class="btn btn-sm" id="tuneRedo">Redo</button>
        <span class="spacer"></span>
        <button class="btn btn-sm" id="tuneCopy">Copy bar</button><button class="btn btn-sm" id="tunePaste">Paste</button>
        <button class="btn btn-sm" id="tuneStarter">Load starter tune</button>
        <button class="btn btn-sm btn-danger" id="tuneClear">Clear bar</button>
      </div>
    </div>
    <div class="card tune-desk">
      <div class="row wrap tune-controls">
        <strong id="tuneInstrument"></strong><span class="spacer"></span>
        <button class="btn btn-sm btn-icon" aria-label="Lower octave" id="octDown">−</button>
        <span class="mono" id="octave"></span>
        <button class="btn btn-sm btn-icon" aria-label="Higher octave" id="octUp">+</button>
      </div>
      <div class="tune-keys">${KEYS.map((name, i) => `<button data-key="${i}" class="${name.length > 1 ? 'sharp' : ''}">${name}</button>`).join('')}</div>
      <div class="row wrap tune-controls">
        <button class="btn btn-sm" id="tuneRest">Rest / erase</button>
        <label class="hint"><input type="checkbox" id="tuneAdvance" checked> Auto-advance</label>
      </div>
      <div class="hint">Select a Lead or Bass cell, then tap a key. Empty cells are rests. Choose <b>My chiptune</b> under In-game music to hear your loop in Test Play and the exported ROM.</div>
    </div>
  </div></div>`;

  function draw() {
    const playing = playhead >= 0;
    const base = start();
    const active = playing ? playhead : cursor;
    $('#tunePosition').textContent = `Step ${active + 1} / ${TRACK_STEPS}`;
    $('#tunePlay').textContent = playing ? 'Stop' : 'Play';
    $('#tunePlay').setAttribute('aria-pressed', String(playing));
    $('#tuneTempo').value = tune.tempo;
    $('#tuneLength').textContent = `8 bars · 128 steps · ${(TRACK_STEPS * tune.tempo / 60).toFixed(1)} s loop`;
    $('#tuneInstrument').textContent = voice === 'lead' ? 'Lead · Pulse' : 'Bass · Square';
    $('#tuneInstrument').className = voice;
    $('#octave').textContent = `Oct ${octave[voice]}`;
    $('#octUp').disabled = octave[voice] === 6;
    $('#octDown').disabled = octave[voice] === 2;
    $('#tuneUndo').disabled = !undo.length;
    $('#tuneRedo').disabled = !redo.length;
    $('#tunePaste').disabled = !clipboard;
    $('#tuneClear').disabled = !hasNotes(base, BAR);
    $('#tuneStarter').disabled = tune.lead.some(Boolean) || tune.bass.some(Boolean);
    all('[data-bar]').forEach((el, i) => {
      el.setAttribute('aria-pressed', String(i * BAR === base));
      el.lastElementChild.innerHTML = range(BAR).map(j => {
        const idx = i * BAR + j;
        return `<i class="${tune.lead[idx] ? 'has-lead' : ''} ${tune.bass[idx] ? 'has-bass' : ''}"></i>`;
      }).join('');
    });
    all('[data-number]').forEach((el, i) => {
      el.textContent = base + i + 1;
      el.classList.toggle('current', i + base === active);
    });
    all('[data-voice]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.voice === voice)));
    all('[data-index]').forEach(el => {
      const v = el.dataset.part, step = base + Number(el.dataset.index), pitch = tune[v][step];
      el.textContent = noteName(pitch);
      el.classList.toggle('filled', !!pitch);
      el.classList.toggle('playing', step === playhead);
      el.setAttribute('aria-pressed', String(!playing && step === cursor && voice === v));
      el.setAttribute('aria-label', `${v} step ${step + 1}, ${pitch ? noteName(pitch) : 'rest'}`);
    });
    all('[data-key]').forEach(el => {
      const pitch = 12 * (octave[voice] + 1) + Number(el.dataset.key);
      el.setAttribute('aria-label', noteName(pitch));
      el.classList.toggle('lit', tune[voice][active] === pitch);
    });
  }
  function stop() {
    player.stop();
    if (playhead >= 0) {
      playhead = -1;
      draw();
      document.removeEventListener('visibilitychange', stop);
    }
  }
  function select(step, part) {
    stop();
    cursor = step;
    voice = part;
    const pitch = tune[voice][cursor];
    if (pitch) octave[voice] = Math.floor(pitch / 12) - 1;
    draw();
    player.audition(voice, pitch);
  }
  function snapshot() { return { tune: normalizeChiptune(tune), cursor, voice }; }
  function commit() {
    settings.chiptune = tune;
    save();
    draw();
  }
  function edit(change) {
    stop();
    undo.push(snapshot());
    if (undo.length > 256) undo.shift();
    redo.length = 0;
    change();
    commit();
  }
  function restore(from, to) {
    stop();
    if (!from.length) return;
    to.push(snapshot());
    ({ tune, cursor, voice } = from.pop());
    commit();
  }
  function enter(pitch) {
    edit(() => {
      tune[voice][cursor] = pitch;
      if ($('#tuneAdvance').checked && cursor < TRACK_STEPS - 1) cursor++;
    });
    player.audition(voice, pitch);
  }
  all('[data-key]').forEach(el => el.onclick = () => enter(12 * (octave[voice] + 1) + Number(el.dataset.key)));
  all('[data-index]').forEach(el => el.onclick = () => select(start() + Number(el.dataset.index), el.dataset.part));
  all('[data-voice]').forEach(el => el.onclick = () => select(playhead < 0 ? cursor : playhead, el.dataset.voice));
  all('[data-bar]').forEach(el => el.onclick = () => select(Number(el.dataset.bar) * BAR, voice));
  $('#tuneRest').onclick = () => enter(0);
  $('#tuneStarter').onclick = () => {
    edit(() => { tune = createStarterChiptune(); cursor = 0; voice = 'lead'; });
    settings.chiptune = tune;
    settings.music = 'custom';
    save();
    $('#tuneUse').value = 'custom';
    toast('Loaded an original 128-step starter tune');
  };
  $('#octUp').onclick = () => { octave[voice]++; draw(); };
  $('#octDown').onclick = () => { octave[voice]--; draw(); };
  $('#tuneUndo').onclick = () => restore(undo, redo);
  $('#tuneRedo').onclick = () => restore(redo, undo);
  $('#tuneUse').onchange = e => {
    settings.music = e.target.value;
    if (e.target.value === 'custom' && !settings.chiptune) {
      edit(() => { tune = createStarterChiptune(); cursor = 0; voice = 'lead'; });
      settings.chiptune = tune;
    }
    save();
    draw();
  };
  $('#tuneTempo').onchange = e => {
    const tempo = Number(e.target.value);
    edit(() => { tune.tempo = tempo; });
  };
  $('#tuneCopy').onclick = () => {
    const base = start();
    clipboard = VOICES.map(v => tune[v].slice(base, base + BAR));
    $('#tunePaste').disabled = false;
    toast(`Copied bar ${base / BAR + 1} · both voices`);
  };
  function replaceBar(data) {
    const base = start();
    edit(() => {
      cursor = base;
      VOICES.forEach((v, i) => tune[v].splice(base, BAR, ...data[i]));
    });
  }
  $('#tunePaste').onclick = () => replaceBar(clipboard);
  $('#tuneClear').onclick = () => replaceBar(VOICES.map(() => Array(BAR).fill(0)));
  $('#tuneScope').onchange = stop;
  $('#tunePlay').onclick = () => {
    if (playhead >= 0) return stop();
    const one = $('#tuneScope').value === 'bar';
    const base = one ? start() : 0, length = one ? BAR : TRACK_STEPS;
    if (!hasNotes(base, length)) return toast(one ? 'This bar is empty.' : 'Tap a key to add your first note.');
    if (player.play(tune, base, length, step => { playhead = step; draw(); })) {
      playhead = base;
      document.addEventListener('visibilitychange', stop);
      draw();
    }
  };
  draw();
  return () => { stop(); player.close(); };
}
