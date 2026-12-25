// SPC700 audio driver: a tiny APU RAM program + BRR loop waveforms +
// per-frame effect scripts and looping chiptune tracks that the 65816 engine
// uploads at boot and triggers through the APU I/O ports.

export const SFX = { JUMP: 1, STOMP: 2, COIN: 3, SHOT: 4, HIT: 5, CLEAR: 6, DEATH: 7 };

const ORIGIN = 0x0200;
const CODE_LIMIT = 0x0600;
const DIR_ADDR = 0x0600;      // sample directory page (DSP DIR = $06)
const WAVE_SQUARE = 0x0610;
const WAVE_PULSE = 0x0619;
const SRC_TBL = 0x0630;
const KON_TBL = 0x0637;
const PTR_LO_TBL = 0x063E;
const PTR_HI_TBL = 0x0645;
const VOICE_TBL = 0x064C;
const SCRIPT_BASE = 0x0660;
const SCRIPT_LIMIT = 0x0800;
const FREQ_TBL = 0x0800;      // byte offset 2 + n*2 holds note n's pitch
const TRACK_BASE = 0x0880;    // tempo, row count, then interleaved lead/bass rows

const MUSIC_LOW_MIDI = 36;    // C2
const MUSIC_NOTES = 60;       // C2..B6
export const TRACK_STEPS = 128;
export const TEMPOS = [15, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4]; // frames per sixteenth
export const MUSIC_SAMPLES = {
  bass: [5, 5, 5, 5, 5, 5, 5, 5, -5, -5, -5, -5, -5, -5, -5, -5],
  lead: [6, 6, 6, 6, -2, -2, -2, -2, -2, -2, -2, -2, -2, -2, -2, -2],
};

// Projects store MIDI pitches, with zero for a rest. Never trim trailing rests:
// both voices share the same 128-step loop, even if only one is in use.
export function normalizeChiptune(raw) {
  const channel = (name) => Array.from({ length: TRACK_STEPS }, (_, i) => {
    const n = raw?.[name]?.[i];
    return Number.isInteger(n) && n >= MUSIC_LOW_MIDI && n < MUSIC_LOW_MIDI + MUSIC_NOTES ? n : 0;
  });
  return { tempo: TEMPOS.includes(raw?.tempo) ? raw.tempo : 8, lead: channel('lead'), bass: channel('bass') };
}

export function createStarterChiptune() {
  const roots = [60, 57, 65, 67, 62, 59, 67, 69];
  const lead = [], bass = [];
  const patterns = [
    [12, 7, 4, 7, 12, 7, 4, 7, 12, 14, 16, 14, 12, 7, 4, 7],
    [12, 16, 19, 16, 12, 16, 19, 16, 14, 16, 19, 16, 14, 12, 11, 12],
    [12, 7, 4, 7, 12, 7, 4, 7, 16, 14, 12, 9, 7, 9, 12, 14],
    [12, 7, 4, 7, 12, 16, 14, 12, 19, 16, 14, 12, 11, 12, 14, 16],
    [12, 7, 4, 7, 14, 12, 7, 4, 16, 14, 12, 7, 19, 16, 14, 12],
    [12, 16, 19, 16, 14, 12, 11, 12, 14, 16, 19, 16, 21, 19, 16, 14],
    [12, 7, 4, 7, 12, 14, 16, 14, 19, 16, 14, 12, 11, 12, 14, 16],
    [12, 7, 4, 7, 16, 14, 12, 7, 19, 16, 14, 12, 21, 19, 16, 14],
  ];
  roots.forEach((root, bar) => {
    const pattern = patterns[bar];
    for (let i = 0; i < 16; i++) lead.push(root + pattern[i]);
    for (let i = 0; i < 16; i++) bass.push(i % 4 === 0 ? root - 24 : i % 4 === 2 ? root - 17 : 0);
  });
  return { tempo: 8, lead, bass };
}

function packChiptune(raw) {
  const tune = normalizeChiptune(raw);
  const offset = n => n ? 2 + (n - MUSIC_LOW_MIDI) * 2 : 0;
  const bytes = new Uint8Array(2 + TRACK_STEPS * 2);
  bytes[0] = tune.tempo;
  bytes[1] = TRACK_STEPS;
  for (let i = 0; i < TRACK_STEPS; i++) {
    bytes[2 + i * 2] = offset(tune.lead[i]);
    bytes[3 + i * 2] = offset(tune.bass[i]);
  }
  return bytes;
}

const TRACK_START = TRACK_BASE + 2;

const hex2 = (v) => '$' + (v & 0xFF).toString(16).toUpperCase().padStart(2, '0');
const hex4 = (v) => '$' + (v & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');

const BRANCH_OPS = { bra: 0x2F, beq: 0xF0, bne: 0xD0, bcs: 0xB0, bcc: 0x90, bmi: 0x30, bpl: 0x10 };
const ALU_IMM = { or: 0x08, and: 0x28, eor: 0x48, adc: 0x88, sbc: 0xA8, cmp: 0x68 };
const ALU_DP = { or: 0x04, and: 0x24, eor: 0x44, adc: 0x84, sbc: 0xA4, cmp: 0x64 };

// Small two-pass SPC700 assembler covering the subset the driver uses.
function spcAssemble(text, origin) {
  const labels = new Map();
  const items = [];
  let pc = origin;
  const value = (s) => {
    s = String(s).trim();
    if (/^\$[0-9a-f]+$/i.test(s)) return parseInt(s.slice(1), 16);
    if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s.slice(2), 16);
    if (/^-?\d+$/.test(s)) return parseInt(s, 10);
    if (labels.has(s.toLowerCase())) return labels.get(s.toLowerCase());
    return null;
  };
  const need = (s) => {
    const v = value(s);
    if (v === null) throw new Error(`SPC: unknown value "${s}"`);
    return v;
  };
  const dpByte = (s) => {
    const v = need(s);
    if (v < 0 || v > 0xFF) throw new Error(`SPC: "${s}" is not a direct page address`);
    return v;
  };
  const emitBytes = (bytes) => { items.push(() => bytes); pc += bytes.length; };
  const emitBranch = (opcode, target) => {
    items.push((at) => {
      const v = need(target);
      const off = v - (at + 2);
      if (off < -128 || off > 127) throw new Error(`SPC: branch to "${target}" out of range (${off})`);
      return [opcode, off & 0xFF];
    });
    pc += 2;
  };
  const emitAbs = (opcode, target) => {
    items.push(() => {
      const v = need(target);
      return [opcode, v & 0xFF, (v >> 8) & 0xFF];
    });
    pc += 3;
  };

  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/;.*$/, '').trim();
    if (!line) continue;
    for (;;) {
      const lm = line.match(/^([a-z_][a-z0-9_]*):\s*(.*)$/i);
      if (!lm) break;
      labels.set(lm[1].toLowerCase(), pc);
      line = lm[2].trim();
      if (!line) break;
    }
    if (!line) continue;
    const m = line.match(/^([a-z]+)\s*(.*)$/i);
    if (!m) throw new Error(`SPC: cannot parse "${line}"`);
    const op = m[1].toLowerCase();
    const arg = m[2].trim();
    const parts = arg ? arg.split(',').map(s => s.trim()) : [];

    if (op === 'nop') { emitBytes([0x00]); continue; }
    if (op === 'clrc') { emitBytes([0x60]); continue; }
    if (op === 'setc') { emitBytes([0x80]); continue; }
    if (op === 'clrp') { emitBytes([0x20]); continue; }
    if (op === 'ret') { emitBytes([0x6F]); continue; }
    if (op === 'inx') { emitBytes([0x3D]); continue; }
    if (op === 'dex') { emitBytes([0x1D]); continue; }
    if (op === 'xcn') { emitBytes([0x9F]); continue; }
    if (BRANCH_OPS[op] !== undefined) { emitBranch(BRANCH_OPS[op], arg); continue; }
    if (op === 'call') { emitAbs(0x3F, arg); continue; }
    if (op === 'jmp') { emitAbs(0x5F, arg); continue; }

    if (op === 'inc' || op === 'dec') {
      const inc = op === 'inc';
      if (arg === 'a') { emitBytes([inc ? 0xBC : 0x9C]); continue; }
      if (arg === 'x') { emitBytes([inc ? 0x3D : 0x1D]); continue; }
      if (arg === 'y') { emitBytes([inc ? 0xFC : 0xDC]); continue; }
      emitBytes([inc ? 0xAB : 0x8B, dpByte(arg)]);
      continue;
    }

    if (op === 'movw') {
      if (parts.length !== 2) throw new Error(`SPC: bad movw "${line}"`);
      if (parts[1] === 'ya') { emitBytes([0xDA, dpByte(parts[0])]); continue; }
      if (parts[0] === 'ya') { emitBytes([0xBA, dpByte(parts[1])]); continue; }
      throw new Error(`SPC: bad movw "${line}"`);
    }

    if (op === 'mov') {
      if (parts.length !== 2) throw new Error(`SPC: bad mov "${line}"`);
      const [dst, src] = parts;
      if (dst === 'a') {
        if (src[0] === '#') { emitBytes([0xE8, need(src.slice(1)) & 0xFF]); continue; }
        if (src === 'x') { emitBytes([0x7D]); continue; }
        if (src === 'y') { emitBytes([0xDD]); continue; }
        if (/^\[.+\]\+y$/i.test(src)) { emitBytes([0xF7, dpByte(src.slice(1, src.indexOf(']')))]); continue; }
        if (/\+x$/i.test(src)) {
          const v = need(src.slice(0, -2));
          if (v <= 0xFF) emitBytes([0xF4, v]);
          else emitBytes([0xF5, v & 0xFF, (v >> 8) & 0xFF]);
          continue;
        }
        const v = need(src);
        if (v <= 0xFF) emitBytes([0xE4, v]);
        else emitBytes([0xE5, v & 0xFF, (v >> 8) & 0xFF]);
        continue;
      }
      if (dst === 'x') {
        if (src[0] === '#') { emitBytes([0xCD, need(src.slice(1)) & 0xFF]); continue; }
        if (src === 'a') { emitBytes([0x5D]); continue; }
        emitBytes([0xF8, dpByte(src)]);
        continue;
      }
      if (dst === 'y') {
        if (src[0] === '#') { emitBytes([0x8D, need(src.slice(1)) & 0xFF]); continue; }
        if (src === 'a') { emitBytes([0xFD]); continue; }
        emitBytes([0xEB, dpByte(src)]);
        continue;
      }
      if (src === 'a') {
        if (/\+x$/i.test(dst)) emitBytes([0xD4, dpByte(dst.slice(0, -2))]);
        else emitBytes([0xC4, dpByte(dst)]);
        continue;
      }
      if (src === 'x') { emitBytes([0xD8, dpByte(dst)]); continue; }
      if (src === 'y') { emitBytes([0xCB, dpByte(dst)]); continue; }
      throw new Error(`SPC: bad mov "${line}"`);
    }

    if (ALU_IMM[op] !== undefined) {
      if (parts.length !== 2) throw new Error(`SPC: bad ${op} "${line}"`);
      if (op === 'cmp' && parts[0] === 'x' && parts[1][0] === '#') {
        emitBytes([0xC8, need(parts[1].slice(1)) & 0xFF]);
        continue;
      }
      if (parts[0] !== 'a') throw new Error(`SPC: bad ${op} "${line}"`);
      const src = parts[1];
      if (src[0] === '#') { emitBytes([ALU_IMM[op], need(src.slice(1)) & 0xFF]); continue; }
      emitBytes([ALU_DP[op], dpByte(src)]);
      continue;
    }
    throw new Error(`SPC: unknown instruction "${line}"`);
  }

  const out = [];
  for (const item of items) {
    const bytes = item(out.length + origin);
    for (const b of bytes) out.push(b & 0xFF);
  }
  return { bytes: Uint8Array.from(out), labels };
}

const SPC_SOURCE = `
start:
  clrp
  mov a, #0
  mov $00, a
  mov $01, a
  mov $02, a
  mov a, #2
  mov $09, a
  ; FLG: unmute, echo writes disabled, noise frequency $1A
  mov a, #$6C
  mov $F2, a
  mov a, #$3A
  mov $F3, a
  ; main volume left/right
  mov a, #$0C
  mov $F2, a
  mov a, #$60
  mov $F3, a
  mov a, #$1C
  mov $F2, a
  mov a, #$60
  mov $F3, a
  ; sample directory page
  mov a, #$5D
  mov $F2, a
  mov a, #${hex2(DIR_ADDR >> 8)}
  mov $F3, a
  ; noise on voices 1 (stomp) and 4 (hit)
  mov a, #$3D
  mov $F2, a
  mov a, #$12
  mov $F3, a
  ; clear key-on / key-off strobes
  mov a, #$4C
  mov $F2, a
  mov a, #0
  mov $F3, a
  mov a, #$5C
  mov $F2, a
  mov a, #0
  mov $F3, a
  ; init voices 0..7 (6 and 7 carry the music channels)
  mov x, #0
init_voice:
  mov a, x
  xcn a
  mov $03, a
  mov y, #$7F
  movw $F2, ya
  mov a, $03
  inc a
  movw $F2, ya
  mov y, #0
  mov a, $03
  or a, #$02
  movw $F2, ya
  mov a, $03
  or a, #$03
  movw $F2, ya
  mov a, $03
  or a, #$04
  movw $F2, ya
  mov a, $03
  or a, #$05
  movw $F2, ya
  mov a, $03
  or a, #$06
  movw $F2, ya
  mov a, $03
  or a, #$07
  movw $F2, ya
  mov a, #0
  mov $10+x, a
  mov $16+x, a
  mov $1C+x, a
  inx
  cmp x, #8
  bne init_voice
  ; music sequencer state: $30 ptr lo, $31 ptr hi, $32 rows, $33 wait,
  ; $34 vol lead, $35 vol bass, $36 state (0 off, 1 play, 2 fade), $37 tempo
  mov a, #0
  mov $30, a
  mov $31, a
  mov $32, a
  mov $33, a
  mov $34, a
  mov $35, a
  mov $36, a
  mov $37, a
  ; tell the 65816 the driver is running
  mov a, #$A5
  mov $F5, a
main_loop:
  mov a, $F4
  cmp a, $00
  beq no_cmd
  mov $00, a
  and a, #$7F
  beq no_cmd
  dec a
  cmp a, #7
  bcs no_cmd
  mov x, a
  call trigger
no_cmd:
  mov a, $F7
  cmp a, $09
  beq no_mcmd
  mov $09, a
  and a, #$7F
  cmp a, #1
  bne chk_mfade
  call music_start
  bra no_mcmd
chk_mfade:
  cmp a, #2
  bne no_mcmd
  call music_fade
no_mcmd:
  mov a, $F6
  cmp a, $01
  beq main_loop
  mov $01, a
  call tick
  bra main_loop

; X = effect index 0..6. Each effect keeps its own script; VOICE_TBL maps it
; onto one of the six effect voices, so the death jingle (7) shares voice 5
; with the stage-clear fanfare, which never plays at the same time.
trigger:
  mov a, x
  mov $0A, a
  mov a, ${hex4(VOICE_TBL)}+x
  mov $0B, a
  mov x, a
  mov a, x
  xcn a
  mov $03, a
  mov x, $0A
  mov a, ${hex4(SRC_TBL)}+x
  mov y, a
  mov a, $03
  or a, #$04
  movw $F2, ya
  mov y, #0
  mov a, $03
  or a, #$07
  movw $F2, ya
  mov a, $03
  or a, #$02
  movw $F2, ya
  mov a, $03
  or a, #$03
  movw $F2, ya
  mov a, ${hex4(PTR_LO_TBL)}+x
  mov $0C, a
  mov a, ${hex4(PTR_HI_TBL)}+x
  mov $0D, a
  mov a, ${hex4(KON_TBL)}+x
  mov $0E, a
  mov x, $0B
  mov a, $0C
  mov $10+x, a
  mov a, $0D
  mov $16+x, a
  mov a, #1
  mov $1C+x, a
  mov a, $0E
  or a, $02
  mov $02, a
  ret

tick:
  ; clear the key-on strobe from last frame
  mov a, #$4C
  mov $F2, a
  mov a, #0
  mov $F3, a
  mov x, #0
tick_loop:
  mov a, $1C+x
  beq tick_next
  mov a, $10+x
  mov $04, a
  mov a, $16+x
  mov $05, a
  mov y, #0
  mov a, [$04]+y
  mov $06, a
  mov y, #1
  mov a, [$04]+y
  mov $07, a
  mov y, #2
  mov a, [$04]+y
  mov $08, a
  clrc
  mov a, $04
  adc a, #3
  mov $04, a
  mov a, $05
  adc a, #0
  mov $05, a
  mov a, $04
  mov $10+x, a
  mov a, $05
  mov $16+x, a
  mov a, $08
  bne tick_sound
  mov a, #0
  mov $1C+x, a
  mov a, x
  xcn a
  or a, #$07
  mov y, #0
  movw $F2, ya
  bra tick_next
tick_sound:
  mov a, x
  xcn a
  mov $03, a
  mov y, $06
  mov a, $03
  or a, #$02
  movw $F2, ya
  mov y, $07
  mov a, $03
  or a, #$03
  movw $F2, ya
  mov y, $08
  mov a, $03
  or a, #$07
  movw $F2, ya
tick_next:
  inx
  cmp x, #6
  bne tick_loop
  call music_tick
  mov a, $02
  beq tick_done
  mov y, a
  mov a, #$4C
  movw $F2, ya
  mov a, #0
  mov $02, a
tick_done:
  ret

; ---- Music sequencer -------------------------------------------------------
music_start:
  mov a, #1
  mov $36, a
  mov a, #0
  mov $34, a
  mov $35, a
  mov $33, a
  ; voice 6 = pulse lead, voice 7 = square bass, initially silent
  mov a, #$64
  mov y, #1
  movw $F2, ya
  mov a, #$74
  mov y, #0
  movw $F2, ya
  mov a, #$67
  mov y, #0
  movw $F2, ya
  mov a, #$77
  mov y, #0
  movw $F2, ya
  ; Zero gain silences both channels. Leave KOFF clear so KON can start notes.
  ; pointer to first row, row count and tempo from the track header
  mov a, #${hex2(TRACK_START & 0xFF)}
  mov $30, a
  mov a, #${hex2((TRACK_START >> 8) & 0xFF)}
  mov $31, a
  mov a, ${hex4(TRACK_BASE + 1)}
  mov $32, a
  mov a, ${hex4(TRACK_BASE)}
  mov $37, a
  ret

music_fade:
  mov a, $36
  cmp a, #1
  bne mf_done
  mov a, #2
  mov $36, a
mf_done:
  ret

music_gain:
  mov a, #$67
  mov y, $34
  movw $F2, ya
  mov a, #$77
  mov y, $35
  movw $F2, ya
  ret

music_tick:
  mov a, $36
  beq mt_done
  cmp a, #2
  beq mt_fade
  mov a, $33
  bne mt_timer
  call music_row
  mov a, $37
  dec a
  mov $33, a
  bra mt_env
mt_timer:
  dec $33
mt_env:
  mov a, $34
  beq mt_env7
  dec $34
mt_env7:
  mov a, $35
  beq mt_gain
  dec $35
mt_gain:
  call music_gain
  ret
mt_fade:
  mov a, $34
  beq mt_fade7
  dec a
  beq mt_fade6
  dec a
mt_fade6:
  mov $34, a
mt_fade7:
  mov a, $35
  beq mt_fade_check
  dec a
  beq mt_fade7b
  dec a
mt_fade7b:
  mov $35, a
mt_fade_check:
  mov a, $34
  or a, $35
  bne mt_gain
  mov a, #0
  mov $36, a
  bra mt_gain
mt_done:
  ret

; Load one row of the track: lead byte, then bass byte.
music_row:
  mov a, $30
  mov $04, a
  mov a, $31
  mov $05, a
  mov y, #0
  mov a, [$04]+y
  beq mr_lead_rest
  mov x, a
  mov a, ${hex4(FREQ_TBL)}+x
  mov y, a
  mov a, #$62
  movw $F2, ya
  mov a, ${hex4(FREQ_TBL + 1)}+x
  mov y, a
  mov a, #$63
  movw $F2, ya
  mov a, #60
  mov $34, a
  mov a, $02
  or a, #$40
  mov $02, a
  bra mr_bass
mr_lead_rest:
  mov a, #0
  mov $34, a
mr_bass:
  mov y, #1
  mov a, [$04]+y
  beq mr_bass_rest
  mov x, a
  mov a, ${hex4(FREQ_TBL)}+x
  mov y, a
  mov a, #$72
  movw $F2, ya
  mov a, ${hex4(FREQ_TBL + 1)}+x
  mov y, a
  mov a, #$73
  movw $F2, ya
  mov a, #40
  mov $35, a
  mov a, $02
  or a, #$80
  mov $02, a
  bra mr_adv
mr_bass_rest:
  mov a, #0
  mov $35, a
mr_adv:
  clrc
  mov a, $04
  adc a, #2
  mov $30, a
  mov a, $05
  adc a, #0
  mov $31, a
  mov a, $32
  dec a
  mov $32, a
  bne mr_done
  mov a, #${hex2(TRACK_START & 0xFF)}
  mov $30, a
  mov a, #${hex2((TRACK_START >> 8) & 0xFF)}
  mov $31, a
  mov a, ${hex4(TRACK_BASE + 1)}
  mov $32, a
mr_done:
  ret
`;

// A looping 16-sample BRR waveform (range 12, filter 0, loop+end flags).
function brrLoop(samples) {
  const out = new Uint8Array(9);
  out[0] = 0xC3;
  for (let i = 0; i < 8; i++) {
    out[1 + i] = ((samples[2 * i] & 0xF) << 4) | (samples[2 * i + 1] & 0xF);
  }
  return out;
}

function makeScripts() {
  // A one-block 16-sample loop plays at pitch * 32000 / 0x1000 / 16 Hz.
  const pitchOf = (freq) => Math.max(1, Math.min(0x3FFF, Math.round((freq * 4096) / 2000)));
  const toBytes = (frames) => {
    const out = [];
    for (const [freq, gain] of frames) {
      const p = pitchOf(freq);
      out.push(p & 0xFF, (p >> 8) & 0x3F, Math.max(0, Math.min(127, Math.round(gain))));
    }
    out.push(0, 0, 0);
    return out;
  };

  const jump = [];
  for (let i = 0; i < 9; i++) jump.push([300 * Math.pow(2, (i * 1.35) / 8), 92 - i * 7.7]);
  const stomp = [[180, 112], [160, 98], [140, 82], [120, 64], [100, 46], [90, 28], [80, 12]];
  const coin = [[988, 90], [988, 86], [988, 84], [1319, 88], [1319, 80], [1319, 70], [1319, 58], [1319, 44], [1319, 30], [1319, 16]];
  const shot = [[1240, 46], [1020, 40], [820, 32], [640, 22]];
  const hit = [[220, 104], [200, 86], [180, 66], [160, 44], [140, 22]];
  const clear = [];
  for (const [f, n, g] of [[392, 4, 84], [523, 4, 86], [659, 4, 88], [784, 4, 92], [1047, 5, 96]]) {
    for (let i = 0; i < n; i++) clear.push([f, g]);
  }
  for (let i = 0; i < 12; i++) clear.push([1047, 96 * Math.pow(0.82, i)]);
  // Death jingle: a tumbling chromatic fall that lands on a low note.
  const death = [];
  for (const [f, n, g] of [[880, 3, 86], [831, 3, 82], [784, 3, 80], [740, 3, 78], [698, 4, 76], [659, 4, 74], [622, 4, 70], [587, 5, 66], [523, 6, 62], [392, 8, 54], [262, 10, 44]]) {
    for (let i = 0; i < n; i++) death.push([f, g * Math.pow(0.9, i)]);
  }
  return [jump, stomp, coin, shot, hit, clear, death].map(toBytes);
}

const TRACK_DEFS = {
  platformer: {
    tempo: 7,
    lead: [
      'E5 - G5 - C6 - B5 - A5 - G5 - E5 - - -',
      'A5 - C6 - E6 - D6 - C6 - B5 - A5 - - -',
      'F5 - A5 - C6 - B5 - A5 - G5 - F5 - - -',
      'G5 - B5 - D6 - C6 - B5 - A5 - G5 - D5 -',
      'C6 - B5 - A5 - G5 - E5 - G5 - C6 - - -',
      'E5 - A5 - C6 - A5 - E5 - A5 - C6 - - -',
      'A5 - C6 - A5 - F5 - G5 - A5 - C6 - - -',
      'D6 - B5 - G5 - B5 - D6 - C6 - B5 - G5 -',
    ],
    bass: [
      'C3 - C3 - G2 - C3 - C3 - G2 - C3 - G2 -',
      'A2 - A2 - E3 - A2 - A2 - E3 - A2 - E3 -',
      'F2 - F2 - C3 - F2 - F2 - C3 - F2 - A2 -',
      'G2 - G2 - D3 - G2 - G2 - D3 - G2 - B2 -',
      'C3 - C3 - G2 - C3 - C3 - G2 - C3 - G2 -',
      'A2 - A2 - E3 - A2 - A2 - E3 - A2 - E3 -',
      'F2 - F2 - C3 - F2 - F2 - C3 - F2 - A2 -',
      'G2 - G2 - D3 - G2 - G2 - D3 - G2 - B2 -',
    ],
  },
  shmup: {
    tempo: 6,
    lead: [
      'A4 - C5 - E5 - A5 - G5 - E5 - C5 - E5 -',
      'F4 - A4 - C5 - F5 - E5 - C5 - A4 - C5 -',
      'G4 - C5 - E5 - G5 - F5 - E5 - C5 - E5 -',
      'G4 - B4 - D5 - G5 - F5 - D5 - B4 - D5 -',
      'A5 - E5 - C5 - E5 - A5 - B5 - C6 - B5 -',
      'A5 - F5 - C5 - F5 - A5 - G5 - F5 - C5 -',
      'D5 - F5 - A5 - D6 - C6 - A5 - F5 - A5 -',
      'E5 - G#5 - B5 - E6 - D6 - B5 - G#5 - B5 -',
    ],
    bass: [
      'A2 - E3 - A2 - E3 - A2 - E3 - G2 - E3 -',
      'F2 - C3 - F2 - C3 - F2 - C3 - A2 - C3 -',
      'C3 - G2 - C3 - G2 - C3 - G2 - E3 - G2 -',
      'G2 - D3 - G2 - D3 - G2 - D3 - B2 - D3 -',
      'A2 - E3 - A2 - E3 - A2 - E3 - G2 - E3 -',
      'F2 - C3 - F2 - C3 - F2 - C3 - A2 - C3 -',
      'D3 - A2 - D3 - A2 - D3 - A2 - D3 - A2 -',
      'E2 - B2 - E2 - B2 - E2 - B2 - G#2 - B2 -',
    ],
  },
};

const MUSIC_NOTE_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function musicNoteOffset(token) {
  if (token === '-' || token === '.') return 0;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(token);
  if (!m) throw new Error(`SPC music: bad note "${token}"`);
  const semi = MUSIC_NOTE_BASE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = (parseInt(m[3], 10) + 1) * 12 + semi;
  const idx = midi - MUSIC_LOW_MIDI;
  if (idx < 0 || idx >= MUSIC_NOTES) throw new Error(`SPC music: note "${token}" is out of range`);
  return 2 + idx * 2;
}

function parseBar(text) {
  const toks = String(text).trim().split(/\s+/);
  if (toks.length !== 16) throw new Error(`SPC music: bar has ${toks.length} steps instead of 16`);
  return toks.map(musicNoteOffset);
}

function buildFreqTable() {
  const bytes = new Uint8Array(2 + MUSIC_NOTES * 2);
  for (let i = 0; i < MUSIC_NOTES; i++) {
    const freq = 440 * Math.pow(2, (MUSIC_LOW_MIDI + i - 69) / 12);
    const pitch = Math.max(1, Math.min(0x3FFF, Math.round((freq * 4096) / 2000)));
    bytes[2 + i * 2] = pitch & 0xFF;
    bytes[3 + i * 2] = (pitch >> 8) & 0xFF;
  }
  return bytes;
}

function buildTrack(def) {
  if (def.lead.length !== def.bass.length) throw new Error('SPC music: lead and bass bar counts differ');
  const out = [def.tempo & 0xFF, (def.lead.length * 16) & 0xFF];
  for (let b = 0; b < def.lead.length; b++) {
    const lead = parseBar(def.lead[b]);
    const bass = parseBar(def.bass[b]);
    for (let i = 0; i < 16; i++) out.push(lead[i], bass[i]);
  }
  return Uint8Array.from(out);
}

export function buildSpcBlob({ musicTrack = null, chiptune = null } = {}) {
  if (musicTrack && musicTrack !== 'custom' && !TRACK_DEFS[musicTrack]) {
    throw new Error(`SPC music: unknown track "${musicTrack}"`);
  }
  const assembled = spcAssemble(SPC_SOURCE, ORIGIN);
  if (assembled.bytes.length > CODE_LIMIT - ORIGIN) {
    throw new Error('SPC700 audio driver code does not fit in its reserved area.');
  }
  const scripts = makeScripts();
  const scriptAddrs = [];
  let cursor = SCRIPT_BASE;
  for (const bytes of scripts) {
    scriptAddrs.push(cursor);
    cursor += bytes.length;
  }
  if (cursor > SCRIPT_LIMIT) throw new Error('SPC700 sound-effect scripts are too large.');

  const trackBytes = musicTrack === 'custom' ? packChiptune(chiptune)
    : musicTrack ? buildTrack(TRACK_DEFS[musicTrack]) : null;
  const end = trackBytes ? TRACK_BASE + trackBytes.length : cursor;
  const blob = new Uint8Array(end - ORIGIN);
  const put = (addr, bytes) => blob.set(bytes, addr - ORIGIN);
  put(ORIGIN, assembled.bytes);

  // Sample directory (page 6): square, pulse, square again for noise voices.
  const dir = new Uint8Array(12);
  const entry = (i, addr) => {
    dir[i * 4] = addr & 0xFF; dir[i * 4 + 1] = (addr >> 8) & 0xFF;
    dir[i * 4 + 2] = addr & 0xFF; dir[i * 4 + 3] = (addr >> 8) & 0xFF;
  };
  entry(0, WAVE_SQUARE);
  entry(1, WAVE_PULSE);
  entry(2, WAVE_SQUARE);
  put(DIR_ADDR, dir);

  put(WAVE_SQUARE, brrLoop(MUSIC_SAMPLES.bass));
  put(WAVE_PULSE, brrLoop(MUSIC_SAMPLES.lead));

  // Per-voice tables, indexed by effect id - 1.
  put(SRC_TBL, Uint8Array.from([0, 0, 1, 1, 0, 0, 0]));
  put(KON_TBL, Uint8Array.from([0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x20]));
  put(PTR_LO_TBL, Uint8Array.from(scriptAddrs.map(a => a & 0xFF)));
  put(PTR_HI_TBL, Uint8Array.from(scriptAddrs.map(a => (a >> 8) & 0xFF)));
  put(VOICE_TBL, Uint8Array.from([0, 1, 2, 3, 4, 5, 5]));
  scripts.forEach((bytes, i) => put(scriptAddrs[i], Uint8Array.from(bytes)));
  if (trackBytes) {
    put(FREQ_TBL, buildFreqTable());
    put(TRACK_BASE, trackBytes);
  }
  return blob;
}
