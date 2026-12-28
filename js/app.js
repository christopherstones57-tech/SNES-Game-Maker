// SNES Game Maker — application shell, editors and ROM export UI.

import {
  createProject, createStarterStage, TYPE_INFO, ENTITIES, GRID, MAX_STAGES, MUSIC_OPTIONS,
} from './art.js';
import { cleanTitle } from './font.js';
import { buildRom, analyzeProject } from './snes/rom.js';
import { ROM_REGIONS, MAX_REVISION, normalizeRomSettings, normalizeHeaderCode, gameCodeFromTitle, regionDef } from './snes/header.js';
import { normalizeChiptune, createStarterChiptune } from './snes/spc.js';
import { renderMusicPanel } from './music.js';
import { createDemoProject } from './demo.js';
import { normalizeHex, platformerMarkerKey, normalizePlatformerMarkerProps, PLATFORMER_MARKER_DEFAULTS } from './snes/encode.js';
import {
  pixelsToCanvas, drawMiniCanvas, drawPixelEditorCanvas, drawPreview,
} from './render.js';

const STORAGE_KEY = 'snes-game-maker-v1';
const APP_VERSION = '0.38.0';
const PROJECT_BACKUP_FORMAT = 'snes-game-maker-project';
const PROJECT_BACKUP_VERSION = 1;
const els = { app: document.getElementById('app'), toast: document.getElementById('toast') };

let store = { version: 1, projects: [] };
let currentId = null;
let ed = null;
let saveTimer = null;
let toastTimer = null;
let emulatorModal = null;
let emulatorBlobUrl = null;
let emulatorMsgHandler = null;
let emulatorPadTimer = null;
let emulatorPadListeners = [];
let emulatorTouchRelease = null;
let samples = null;

const ICONS = {
  back: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  design: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.8"/></svg>',
  art: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4.2-1 10.6-10.6-3.2-3.2L5 15.8 4 20z"/><path d="M13.8 7.2l3.2 3.2"/><path d="M4 20h7"/></svg>',
  music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h8M17 7h3M4 17h3M12 17h8"/><circle cx="14.5" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/></svg>',
  export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v11"/><path d="M8 10l4 4 4-4"/><path d="M5 17v3h14v-3"/></svg>',
  undo: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7L4 12l5 5"/><path d="M4 12h10a5 5 0 010 10h-2"/></svg>',
  redo: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 7l5 5-5 5"/><path d="M20 12H10a5 5 0 000 10h2"/></svg>',
  plus: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  play: '<svg class="icon" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 001.5.86l11-6.5a1 1 0 000-1.72l-11-6.5A1 1 0 008 5.5z"/></svg>',
};
const LOGO = '<svg viewBox="0 0 24 24" fill="none"><path d="M5 8h14a2.5 2.5 0 012.5 2.5v4A2.5 2.5 0 0119 17h-2.4l-1.7 3h-5.8l-1.7-3H5a2.5 2.5 0 01-2.5-2.5v-4A2.5 2.5 0 015 8z" fill="#fff" fill-opacity=".92"/><path d="M7.5 10.5v4M5.5 12.5h4" stroke="#5a3ee8" stroke-width="1.8" stroke-linecap="round"/><circle cx="15.3" cy="11.3" r="1.3" fill="#ffb23f"/><circle cx="17.7" cy="13.4" r="1.3" fill="#ff5d8f"/></svg>';

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function selectOptions(list, current) {
  return list.map(([value, label]) => `<option value="${value}" ${current === value ? 'selected' : ''}>${label}</option>`).join('');
}
function toast(msg) {
  if (!els.toast) return;
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
}
function current() { return store.projects.find(p => p.id === currentId) || null; }
function stageIndex(p) { return clamp(ed ? (ed.stage | 0) : 0, 0, Math.max(0, p.levels.length - 1)); }
function activeLevel(p) { return p.levels[stageIndex(p)]; }
function timeAgo(ts) {
  const d = Date.now() - (ts || 0);
  if (d < 60000) return 'just now';
  if (d < 3600000) return `${Math.floor(d / 60000)} min ago`;
  if (d < 86400000) return `${Math.floor(d / 3600000)} hr ago`;
  const days = Math.floor(d / 86400000);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
function getSamples() {
  if (!samples) {
    samples = {
      platformer: createProject('platformer'),
      shmup: createProject('shmup'),
      demo: normalizeProject(createDemoProject()),
    };
  }
  return samples;
}
function startTestPlay(project, startStage = 0) {
  try {
    const last = Math.max(0, project.levels.length - 1);
    const idx = clamp(startStage | 0, 0, last);
    const testProject = idx > 0 ? { ...project, levels: project.levels.slice(idx) } : project;
    const built = buildRom(testProject);
    if (idx > 0) built.testLabel = `Stage ${idx + 1}`;
    openEmulatorModal(built);
  } catch (e) {
    toast(`Could not build the test ROM: ${e.message}`);
  }
}

// ---------------------------------------------------------------------------
// Storage and project normalization
// ---------------------------------------------------------------------------
function normalizePalette(arr, fallback) {
  const out = fallback.slice();
  if (Array.isArray(arr)) for (let i = 0; i < 16; i++) if (typeof arr[i] === 'string') out[i] = normalizeHex(arr[i]);
  return out;
}
function normalizePixels(px, fallbackPx) {
  const out = new Array(256).fill(0);
  if (px && px.length === 256) for (let i = 0; i < 256; i++) out[i] = clamp(Number(px[i]) | 0, 0, 15);
  else return fallbackPx.slice();
  return out;
}
function cloneEntityProps(props) {
  const out = {};
  if (props && typeof props === 'object') {
    for (const [k, v] of Object.entries(props)) if (v && typeof v === 'object') out[k] = { ...v };
  }
  return out;
}
function normalizeStageProps(rawProps, entities, type) {
  const out = {};
  if (type !== 'platformer' || !rawProps || typeof rawProps !== 'object') return out;
  for (const [k, v] of Object.entries(rawProps)) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || idx < 0 || idx >= entities.length) continue;
    const key = platformerMarkerKey(entities[idx] | 0);
    if (!key) continue;
    const props = normalizePlatformerMarkerProps(key, v);
    if (props) out[idx] = props;
  }
  return out;
}
function getMarkerProps(L, idx, key) {
  const raw = L.entityProps ? L.entityProps[idx] : null;
  return normalizePlatformerMarkerProps(key, raw) || { ...PLATFORMER_MARKER_DEFAULTS[key] };
}
function normalizeStage(rawStage, G, fallbackStage, type) {
  const maxTile = type === 'platformer' ? 63 : 15;
  const maxEnt = type === 'platformer' ? 23 : 11;
  const src = rawStage && typeof rawStage === 'object' ? rawStage : null;
  let level;
  let propSource = null;
  const exact = src && src.cols === G.cols && src.rows === G.rows
    && Array.isArray(src.tiles) && src.tiles.length === G.cols * G.rows
    && Array.isArray(src.entities) && src.entities.length === G.cols * G.rows;
  if (exact) {
    level = {
      cols: G.cols, rows: G.rows,
      tiles: src.tiles.map(v => clamp(v | 0, 0, maxTile)),
      entities: src.entities.map(v => clamp(v | 0, 0, maxEnt)),
    };
    propSource = src.entityProps || null;
  } else if (src && Array.isArray(src.tiles) && Array.isArray(src.entities)
    && src.cols > 0 && src.rows > 0 && src.cols < G.cols && src.rows <= G.rows
    && src.tiles.length >= src.cols * src.rows && src.entities.length >= src.cols * src.rows) {
    // Legacy narrower stage (saved before the platformer map grew to 320 tiles):
    // keep the old design anchored at the left, leave the new area as sky.
    level = {
      cols: G.cols, rows: G.rows,
      tiles: new Array(G.cols * G.rows).fill(0),
      entities: new Array(G.cols * G.rows).fill(0),
    };
    const mc = Math.min(src.cols, G.cols), mr = Math.min(src.rows, G.rows);
    for (let r = 0; r < mr; r++) for (let c = 0; c < mc; c++) {
      level.tiles[r * G.cols + c] = clamp(src.tiles[r * src.cols + c] | 0, 0, maxTile);
      level.entities[r * G.cols + c] = clamp(src.entities[r * src.cols + c] | 0, 0, maxEnt);
    }
    if (src.entityProps && typeof src.entityProps === 'object') {
      propSource = {};
      for (const [k, v] of Object.entries(src.entityProps)) {
        const idx = Number(k);
        if (!Number.isInteger(idx) || idx < 0) continue;
        const oc = idx % src.cols, or = Math.floor(idx / src.cols);
        if (oc >= G.cols || or >= G.rows) continue;
        propSource[or * G.cols + oc] = v;
      }
    }
  } else {
    level = {
      cols: G.cols, rows: G.rows,
      tiles: fallbackStage ? fallbackStage.tiles.slice() : new Array(G.cols * G.rows).fill(0),
      entities: fallbackStage ? fallbackStage.entities.slice() : new Array(G.cols * G.rows).fill(0),
    };
    propSource = fallbackStage && fallbackStage.entityProps ? fallbackStage.entityProps : null;
    if (src && Array.isArray(src.tiles) && src.cols && src.rows) {
      // Salvage overlapping cells from an older/different sized level.
      const mc = Math.min(src.cols, G.cols), mr = Math.min(src.rows, G.rows);
      for (let r = 0; r < mr; r++) for (let c = 0; c < mc; c++) {
        level.tiles[r * G.cols + c] = clamp(src.tiles[r * src.cols + c] | 0, 0, maxTile);
        if (Array.isArray(src.entities)) level.entities[r * G.cols + c] = clamp(src.entities[r * src.cols + c] | 0, 0, maxEnt);
      }
      if (src.entityProps) propSource = src.entityProps;
    }
  }
  level.entityProps = normalizeStageProps(propSource, level.entities, type);
  return level;
}
function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = raw.type === 'shmup' ? 'shmup' : 'platformer';
  const base = createProject(type, raw.name || undefined, true);
  const out = {
    ...base,
    ...raw,
    version: 1,
    type,
    id: raw.id || base.id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 60) : base.name,
    settings: {
      ...base.settings,
      ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}),
    },
    palettes: {
      bg: normalizePalette(raw.palettes?.bg, base.palettes.bg),
      spr: normalizePalette(raw.palettes?.spr, base.palettes.spr),
    },
    tiles: base.tiles.map((bt, i) => {
      const rt = Array.isArray(raw.tiles) ? raw.tiles[i] : null;
      return {
        name: (rt && typeof rt.name === 'string') ? rt.name : bt.name,
        solid: !!(rt && rt.solid !== undefined ? rt.solid : bt.solid),
        hazard: !!(rt && rt.hazard !== undefined ? rt.hazard : bt.hazard),
        pixels: normalizePixels(rt && rt.pixels, bt.pixels),
      };
    }),
    sprites: base.sprites.map((bs, i) => {
      const rs = Array.isArray(raw.sprites) ? raw.sprites[i] : null;
      return {
        name: (rs && typeof rs.name === 'string') ? rs.name : bs.name,
        pixels: normalizePixels(rs && rs.pixels, bs.pixels),
      };
    }),
  };
  out.settings.lives = clamp(parseInt(out.settings.lives, 10) || 3, 1, 9);
  out.settings.title = typeof out.settings.title === 'string' ? out.settings.title : base.settings.title;
  Object.assign(out.settings, normalizeRomSettings(out.settings, out.settings.title || out.name));
  out.settings.sfx = out.settings.sfx !== false;
  const rawMusic = raw.settings ? raw.settings.music : undefined;
  out.settings.music = (rawMusic === 'off' || rawMusic === false) ? 'off'
    : rawMusic === 'custom' ? 'custom' : MUSIC_OPTIONS[type].id;
  if (out.settings.chiptune) out.settings.chiptune = normalizeChiptune(out.settings.chiptune);
  const G = GRID[type];
  const fallbackStage = base.levels[0];
  const rawStages = Array.isArray(raw.levels) ? raw.levels : (raw.level ? [raw.level] : []);
  const levels = rawStages
    .filter(s => s && typeof s === 'object')
    .slice(0, MAX_STAGES)
    .map(s => normalizeStage(s, G, fallbackStage, type));
  out.levels = levels.length ? levels : [normalizeStage(null, G, fallbackStage, type)];
  delete out.level;
  if (!out.id) out.id = base.id;
  out.createdAt = Number(out.createdAt) || base.createdAt;
  out.updatedAt = Number(out.updatedAt) || Date.now();
  return out;
}
function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.projects)) {
      store.projects = parsed.projects.map(normalizeProject).filter(Boolean);
    }
  } catch (e) { console.warn('Could not load saved games', e); }
}
function persistNow() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch (e) { /* storage may be unavailable */ }
}
function markDirty() {
  const p = current();
  if (p) p.updatedAt = Date.now();
  const ind = document.getElementById('saveState');
  if (ind) ind.textContent = 'Saving…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    persistNow();
    const i = document.getElementById('saveState');
    if (i) i.textContent = 'Saved';
  }, 250);
}

// ---------------------------------------------------------------------------
// Home screen
// ---------------------------------------------------------------------------
function renderHome() {
  currentId = null; ed = null;
  persistNow();
  const s = getSamples();
  const saved = store.projects.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const templateCard = (type) => {
    const info = TYPE_INFO[type];
    return `<button class="template-card" data-new="${type}">
      <div class="template-art">
        <span class="badge gold" style="position:absolute;left:10px;top:10px;z-index:2">${info.tag}</span>
        <canvas data-template-preview="${type}"></canvas>
      </div>
      <div class="template-body">
        <div class="template-title"><span class="template-emoji">${info.icon}</span>${info.label}</div>
        <div class="template-desc">${info.desc}</div>
        <div class="template-cta"><span>Start with ${info.label}</span><span class="arrow">→</span></div>
      </div>
    </button>`;
  };
  const savedHtml = saved.length
    ? saved.map(p => `<div class="project-card" role="button" tabindex="0" data-open="${p.id}" aria-label="Open ${escapeHtml(p.name)}">
        <div class="project-thumb"><canvas data-preview="${p.id}"></canvas></div>
        <div class="project-name">${escapeHtml(p.name)}</div>
        <div class="project-meta"><span class="badge ${p.type === 'shmup' ? 'cyan' : ''}">${TYPE_INFO[p.type].label}</span><span>${timeAgo(p.updatedAt)}</span></div>
        <button class="project-delete" data-del="${p.id}" title="Delete game" aria-label="Delete game">✕</button>
      </div>`).join('')
    : '<div class="home-empty">No saved games yet. Pick a template above to begin your first cartridge — your work saves automatically on this device.</div>';

  els.app.innerHTML = `<div class="home">
    <section class="home-hero">
      <div>
        <div class="home-topline">
          <div class="home-kicker">16-bit game studio · in your pocket</div>
          <span class="version-pill">v${APP_VERSION}</span>
        </div>
        <h1 class="home-title">Make real <span>SNES games.</span></h1>
        <p class="home-lead">Design a platformer or a space shooter, paint your own pixel art, and export a finished Super Nintendo ROM that plays in Snes9x, bsnes, RetroArch and on original hardware.</p>
        <div class="home-actions">
          <button class="btn btn-gold home-play-btn" id="btnHomePlay">${ICONS.play} Test Play Game</button>
          <span class="hint small">Jump straight into the demo game, Stonkies Journey — on a phone use the on-screen pad and buttons; keyboard and controllers work too.</span>
        </div>
        <div class="home-points">
          <span class="badge cyan">No code needed</span>
          <span class="badge">Real 65816 engine</span>
          <span class="badge gold">.sfc ROM export</span>
          <span class="badge green">Flash-cart friendly</span>
        </div>
      </div>
      <div class="hero-console">
        <div class="hero-screen">
          <div class="hero-screen-label"><span class="badge gold">Demo game · Stonkies Journey</span></div>
          <canvas id="heroPreview"></canvas>
        </div>
        <div class="console-bar">
          <span>SNES Game Maker · 256×224 · 60 Hz</span>
          <div class="console-leds"><span class="console-led on"></span><span class="console-led on"></span><span class="console-led"></span></div>
        </div>
      </div>
    </section>

    <div class="section-head"><h2>Start a new game</h2><span class="hint">Pick a template — you can repaint everything.</span></div>
    <div class="templates">${templateCard('platformer')}${templateCard('shmup')}</div>

    <div class="section-head"><h2>Your games</h2><span class="hint">${saved.length} saved on this device</span></div>
    <div class="projects">${savedHtml}</div>

    <div class="home-footer">
      <span>Exports a 1 MiB (8 Mbit) LoROM .sfc image with a valid Nintendo header and checksum.</span>
      <span>Saved locally in this browser · everything stays on your device.</span>
    </div>
  </div>`;

  const hero = document.getElementById('heroPreview');
  if (hero) drawPreview(hero, s.demo);
  $$('[data-template-preview]').forEach(canvas => {
    const type = canvas.dataset.templatePreview;
    drawPreview(canvas, type === 'shmup' ? s.shmup : s.platformer);
  });
  $$('[data-new]').forEach(btn => btn.addEventListener('click', () => createFromTemplate(btn.dataset.new)));
  const homePlay = document.getElementById('btnHomePlay');
  if (homePlay) homePlay.addEventListener('click', () => startTestPlay(s.demo));
  $$('[data-open]').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-del]')) return;
      openProject(card.dataset.open);
    });
    card.addEventListener('keydown', (e) => {
      if (e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProject(card.dataset.open); }
    });
  });
  $$('[data-preview]').forEach(canvas => {
    const p = store.projects.find(x => x.id === canvas.dataset.preview);
    if (p) drawPreview(canvas, p);
  });
  $$('[data-del]').forEach(btn => btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const p = store.projects.find(x => x.id === btn.dataset.del);
    if (!p) return;
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    store.projects = store.projects.filter(x => x.id !== p.id);
    persistNow();
    renderHome();
    toast('Game deleted');
  }));
}

function uniqueProjectName(baseName) {
  let name = baseName, n = 2;
  while (store.projects.some(p => p.name === name)) name = `${baseName} ${n++}`;
  return name;
}
function createFromTemplate(type) {
  const baseName = type === 'platformer' ? 'Pixel Quest' : 'Star Raider';
  const p = createProject(type, uniqueProjectName(baseName));
  store.projects.unshift(p);
  persistNow();
  openProject(p.id);
}
function openProject(id) {
  const p = store.projects.find(x => x.id === id);
  if (!p) return;
  currentId = id;
  initEditorState(p);
  renderEditor();
}

// ---------------------------------------------------------------------------
// Editor shell
// ---------------------------------------------------------------------------
function initEditorState(p) {
  const isShmup = p.type === 'shmup';
  let zoom = 24;
  if (isShmup) {
    const availH = (window.innerHeight || 667) - 120 - 64 - 252;
    zoom = clamp(Math.floor(availH / 16), 12, 24);
  } else {
    zoom = (window.innerWidth || 390) < 480 ? 24 : 26;
  }
  ed = {
    tab: 'design',
    stage: 0,
    artKind: 'tiles',
    artIndex: 0,
    pixelColor: 1,
    pixelTool: 'pencil',
    brush: { kind: 'tile', id: 1 },
    tool: 'paint',
    selectedMarker: null,
    zoom,
    undoStack: [],
    redoStack: [],
    artUndo: [],
    artRedo: [],
    exportRom: null,
    focusEditor: false,
  };
}

function renderEditor() {
  const p = current();
  if (!p) { renderHome(); return; }
  const info = TYPE_INFO[p.type];
  const tabs = [
    ['design', 'Design', ICONS.design],
    ['art', 'Art', ICONS.art],
    ['music', 'Music', ICONS.music],
    ['settings', 'Settings', ICONS.settings],
    ['export', 'Export ROM', ICONS.export],
  ];
  els.app.innerHTML = `<div class="editor">
    <header class="topbar">
      <button class="btn btn-ghost btn-icon" id="btnBack" title="Back to your games" aria-label="Back to your games">${ICONS.back}</button>
      <div class="brand-chip"><span class="brand-mark">${LOGO}</span><span class="brand-name"><span class="brand-text">SNES<br>Maker</span><span class="brand-version">v${APP_VERSION}</span></span></div>
      <div class="project-title-wrap">
        <input class="project-title-input" id="projectNameTop" value="${escapeHtml(p.name)}" maxlength="48" aria-label="Project name">
        <div class="project-sub"><span class="badge ${p.type === 'shmup' ? 'cyan' : ''}">${info.label}</span><span class="save-state" id="saveState">Saved</span></div>
      </div>
      <button class="btn btn-sm btn-gold topbar-play" id="btnTopPlay" title="Test play this game" aria-label="Test play this game">${ICONS.play}<span class="topbar-play-label">Test Play</span></button>
    </header>
    <nav class="tabs" aria-label="Editor sections">
      ${tabs.map(([id, label, ico]) => `<button class="tab-btn ${ed.tab === id ? 'active' : ''}" data-tab="${id}"><span class="tab-ico">${ico}</span>${label}</button>`).join('')}
    </nav>
    <main class="workspace" id="panelHost"></main>
  </div>`;

  $('#btnBack').addEventListener('click', () => { ed.stopMusic?.(); persistNow(); renderHome(); });
  $('#btnTopPlay').addEventListener('click', () => { ed.stopMusic?.(); startTestPlay(p, stageIndex(p)); });
  const nameInput = $('#projectNameTop');
  nameInput.addEventListener('input', () => {
    const v = nameInput.value.trim() || 'Untitled Game';
    p.name = v;
    markDirty();
  });
  nameInput.addEventListener('blur', () => {
    if (!nameInput.value.trim()) { nameInput.value = 'Untitled Game'; p.name = 'Untitled Game'; markDirty(); }
  });
  $$('.tab-btn').forEach(btn => btn.addEventListener('click', () => {
    if (ed.tab === btn.dataset.tab) return;
    ed.stopMusic?.();
    ed.stopMusic = null;
    ed.tab = btn.dataset.tab;
    renderEditor();
  }));
  renderActivePanel();
}

function musicOptions(p) {
  const theme = MUSIC_OPTIONS[p.type];
  return selectOptions([['off', 'Off'], [theme.id, theme.label], ['custom', 'My chiptune']], p.settings.music);
}

function renderActivePanel() {
  switch (ed.tab) {
    case 'music':
      ed.stopMusic = renderMusicPanel($('#panelHost'), current().settings, musicOptions(current()), () => {
        ed.exportRom = null;
        markDirty();
      }, toast);
      break;
    case 'art': renderArtPanel(); break;
    case 'settings': renderSettingsPanel(); break;
    case 'export': renderExportPanel(); break;
    default: renderDesignPanel();
  }
}

// ---------------------------------------------------------------------------
// Design tab — level editor
// ---------------------------------------------------------------------------
function renderDesignPanel() {
  const p = current();
  const host = $('#panelHost');
  const isPlatformer = p.type === 'platformer';
  const si = stageIndex(p);
  const stageCount = p.levels.length;
  const atMax = stageCount >= MAX_STAGES;
  host.innerHTML = `<div class="tab-panel design-panel">
    <div class="stage-bar" id="stageBar">
      <div class="stage-pills" role="tablist" aria-label="Stages">
        ${p.levels.map((_, i) => `<button class="stage-pill ${i === si ? 'active' : ''}" data-stage="${i}" role="tab" aria-selected="${i === si}" title="Stage ${i + 1}">${i + 1}</button>`).join('')}
        <button class="stage-pill stage-add" id="btnAddStage" title="${atMax ? `Stage limit reached (${MAX_STAGES})` : 'Add a new stage'}" aria-label="Add a new stage" ${atMax ? 'disabled' : ''}>+</button>
      </div>
      <div class="stage-tools">
        <button class="btn btn-sm" id="btnDupStage" title="Duplicate this stage" ${atMax ? 'disabled' : ''}>Duplicate</button>
        <button class="btn btn-sm btn-icon" id="btnStageLeft" title="Move stage left" aria-label="Move stage left" ${si === 0 ? 'disabled' : ''}>←</button>
        <button class="btn btn-sm btn-icon" id="btnStageRight" title="Move stage right" aria-label="Move stage right" ${si === stageCount - 1 ? 'disabled' : ''}>→</button>
        ${isPlatformer ? `<button class="btn btn-sm" id="btnClearLevel" title="Erase all tiles and markers, leaving only Sky">Erase All</button>` : ''}
        <button class="btn btn-sm btn-danger" id="btnDelStage" title="Delete this stage" ${stageCount <= 1 ? 'disabled' : ''}>Delete</button>
      </div>
      <span class="stage-meta hint small">Stage ${si + 1} of ${stageCount} · up to ${MAX_STAGES}</span>
    </div>
    <div class="design-toolbar">
      <button class="btn btn-sm btn-icon" id="btnUndo" title="Undo" aria-label="Undo">${ICONS.undo}</button>
      <button class="btn btn-sm btn-icon" id="btnRedo" title="Redo" aria-label="Redo">${ICONS.redo}</button>
      <div class="tool-mode-group" role="group" aria-label="Drawing tool">
        <button class="tool-mode ${ed.tool === 'paint' ? 'active' : ''}" data-tool="paint">Paint</button>
        ${isPlatformer ? `<button class="tool-mode ${ed.tool === 'inspect' ? 'active' : ''}" data-tool="inspect">Inspect</button>` : ''}
        <button class="tool-mode ${ed.tool === 'erase' ? 'active' : ''}" data-tool="erase">Erase</button>
      </div>
      <div class="spacer"></div>
      <div class="zoom-group">
        <button class="btn btn-sm btn-ghost btn-icon" id="zoomOut" aria-label="Zoom out">−</button>
        <span class="zoom-val" id="zoomVal">${ed.zoom}px</span>
        <button class="btn btn-sm btn-ghost btn-icon" id="zoomIn" aria-label="Zoom in">+</button>
        <button class="btn btn-sm btn-ghost" id="zoomFit">Fit</button>
      </div>
    </div>
    <div class="design-body">
      <div class="level-preview">
        <div class="level-stage" id="levelStage">
          <div class="level-canvas-wrap"><canvas id="levelCanvas" aria-label="Level designer"></canvas></div>
          <div class="level-overlay-hint">
            ${isPlatformer
              ? '<span><kbd>Tap</kbd> paint one cell</span><span><kbd>Drag</kbd> paint a run (mouse / pen)</span><span><kbd>Swipe</kbd> scroll the stage</span><span><kbd>Inspect</kbd> edit marker behaviour</span><span><kbd>Erase</kbd> removes marker + terrain</span>'
              : '<span><kbd>Tap / drag</kbd> paint cells</span><span><kbd>Rows = time</kbd> enemies spawn as the mission scrolls</span><span><kbd>Erase</kbd> clears a cell</span>'}
          </div>
        </div>
        <div class="level-counter" id="markerCount" aria-live="polite" title="Markers placed in this stage — studio only, not part of the exported ROM"></div>
      </div>
      <aside class="brush-panel" id="brushPanel"></aside>
    </div>
  </div>`;

  $$('.stage-pill[data-stage]', host).forEach(btn => btn.addEventListener('click', () => selectStage(Number(btn.dataset.stage))));
  $('#btnAddStage').addEventListener('click', addStage);
  $('#btnDupStage').addEventListener('click', duplicateStage);
  $('#btnStageLeft').addEventListener('click', () => moveStage(-1));
  $('#btnStageRight').addEventListener('click', () => moveStage(1));
  const clearBtn = $('#btnClearLevel');
  if (clearBtn) clearBtn.addEventListener('click', clearLevel);
  const topPlayBtn = $('#btnTopPlay');
  if (topPlayBtn) {
    const label = `Test Stage ${si + 1}`;
    topPlayBtn.title = `Test play Stage ${si + 1}`;
    topPlayBtn.setAttribute('aria-label', `Test play Stage ${si + 1}`);
    const labelEl = topPlayBtn.querySelector('.topbar-play-label');
    if (labelEl) labelEl.textContent = label;
  }
  $('#btnDelStage').addEventListener('click', deleteStage);
  $('#btnUndo').addEventListener('click', undoLevel);
  $('#btnRedo').addEventListener('click', redoLevel);
  $$('.tool-mode', host).forEach(btn => btn.addEventListener('click', () => setTool(btn.dataset.tool)));
  $('#zoomIn').addEventListener('click', () => adjustZoom(4));
  $('#zoomOut').addEventListener('click', () => adjustZoom(-4));
  $('#zoomFit').addEventListener('click', fitZoom);
  bindLevelCanvas($('#levelCanvas'));
  renderBrushPanel();
  updateUndoButtons();
  drawLevelCanvas();
  if (isPlatformer) {
    const stage = document.getElementById('levelStage');
    if (stage) requestAnimationFrame(() => { stage.scrollTop = stage.scrollHeight; stage.scrollLeft = 0; });
  }
}

function selectStage(i) {
  const p = current();
  const next = clamp(i | 0, 0, p.levels.length - 1);
  if (next === stageIndex(p)) return;
  ed.stage = next;
  ed.selectedMarker = null;
  ed.undoStack = []; ed.redoStack = [];
  renderActivePanel();
}
function addStage() {
  const p = current();
  if (p.levels.length >= MAX_STAGES) { toast(`Maximum ${MAX_STAGES} stages per game`); return; }
  p.levels.push(createStarterStage(p.type, p.levels.length));
  ed.stage = p.levels.length - 1;
  ed.selectedMarker = null;
  ed.undoStack = []; ed.redoStack = [];
  markDirty();
  renderActivePanel();
  toast(`Stage ${p.levels.length} added`);
}
function duplicateStage() {
  const p = current();
  if (p.levels.length >= MAX_STAGES) { toast(`Maximum ${MAX_STAGES} stages per game`); return; }
  const src = activeLevel(p);
  const copy = {
    cols: src.cols, rows: src.rows, tiles: src.tiles.slice(), entities: src.entities.slice(),
    entityProps: cloneEntityProps(src.entityProps),
  };
  p.levels.splice(ed.stage + 1, 0, copy);
  ed.stage += 1;
  ed.selectedMarker = null;
  ed.undoStack = []; ed.redoStack = [];
  markDirty();
  renderActivePanel();
  toast(`Duplicated to Stage ${ed.stage + 1}`);
}
function clearLevel() {
  const p = current();
  const L = activeLevel(p);
  pushLevelUndo();
  L.tiles.fill(0);
  L.entities.fill(0);
  L.entityProps = {};
  ed.selectedMarker = null;
  markDirty();
  drawLevelCanvas();
  if (p.type === 'platformer') renderBrushPanel();
  toast(`Stage ${stageIndex(p) + 1} cleared to Sky — Undo restores it`);
}
function moveStage(dir) {
  const p = current();
  const j = ed.stage + dir;
  if (j < 0 || j >= p.levels.length) return;
  const tmp = p.levels[ed.stage];
  p.levels[ed.stage] = p.levels[j];
  p.levels[j] = tmp;
  ed.stage = j;
  ed.undoStack = []; ed.redoStack = [];
  markDirty();
  renderActivePanel();
}
function deleteStage() {
  const p = current();
  if (p.levels.length <= 1) { toast('A game needs at least one stage'); return; }
  if (!confirm(`Delete Stage ${stageIndex(p) + 1}? This cannot be undone.`)) return;
  p.levels.splice(stageIndex(p), 1);
  ed.stage = Math.min(stageIndex(p), p.levels.length - 1);
  ed.selectedMarker = null;
  ed.undoStack = []; ed.redoStack = [];
  markDirty();
  renderActivePanel();
  toast('Stage deleted');
}

function updateUndoButtons() {
  const u = document.getElementById('btnUndo'), r = document.getElementById('btnRedo');
  if (u) u.disabled = !ed.undoStack.length;
  if (r) r.disabled = !ed.redoStack.length;
}
function setTool(tool) {
  ed.tool = tool;
  $$('.tool-mode').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
  renderBrushPanel();
}
function adjustZoom(delta) {
  const p = current();
  const maxZoom = p && p.type === 'platformer' ? 32 : 48;
  ed.zoom = clamp(ed.zoom + delta, 12, maxZoom);
  const zv = document.getElementById('zoomVal'); if (zv) zv.textContent = `${ed.zoom}px`;
  drawLevelCanvas();
}
function fitZoom() {
  const p = current(); const stage = document.getElementById('levelStage'); if (!stage) return;
  const L = activeLevel(p);
  const availW = Math.max(240, stage.clientWidth - 28);
  const availH = Math.max(160, stage.clientHeight - 28);
  let z;
  if (p.type === 'shmup') z = clamp(Math.floor(Math.min(availW / L.cols, availH / L.rows)), 10, 36);
  else z = clamp(Math.floor(availW / L.cols), 12, 28);
  ed.zoom = z;
  const zv = document.getElementById('zoomVal'); if (zv) zv.textContent = `${ed.zoom}px`;
  drawLevelCanvas();
  if (p.type === 'shmup') { stage.scrollLeft = 0; stage.scrollTop = 0; }
}

function snapshotLevel(L) { return { tiles: L.tiles.slice(), entities: L.entities.slice(), entityProps: cloneEntityProps(L.entityProps) }; }
function pushLevelUndo() {
  const p = current();
  ed.undoStack.push(snapshotLevel(activeLevel(p)));
  if (ed.undoStack.length > 30) ed.undoStack.shift();
  ed.redoStack = [];
  updateUndoButtons();
}
function undoLevel() {
  const p = current();
  if (!ed.undoStack.length) return;
  const L = activeLevel(p);
  ed.redoStack.push(snapshotLevel(L));
  const s = ed.undoStack.pop();
  L.tiles = s.tiles.slice();
  L.entities = s.entities.slice();
  L.entityProps = cloneEntityProps(s.entityProps);
  if (ed.selectedMarker != null && !(L.entities[ed.selectedMarker] | 0)) ed.selectedMarker = null;
  markDirty(); drawLevelCanvas(); updateUndoButtons();
  if (p.type === 'platformer') renderBrushPanel();
}
function redoLevel() {
  const p = current();
  if (!ed.redoStack.length) return;
  const L = activeLevel(p);
  ed.undoStack.push(snapshotLevel(L));
  const s = ed.redoStack.pop();
  L.tiles = s.tiles.slice();
  L.entities = s.entities.slice();
  L.entityProps = cloneEntityProps(s.entityProps);
  if (ed.selectedMarker != null && !(L.entities[ed.selectedMarker] | 0)) ed.selectedMarker = null;
  markDirty(); drawLevelCanvas(); updateUndoButtons();
  if (p.type === 'platformer') renderBrushPanel();
}

function levelCellFromEvent(e, canvas) {
  const p = current();
  const L = activeLevel(p);
  const r = canvas.getBoundingClientRect();
  const col = Math.floor((e.clientX - r.left) / (r.width / L.cols));
  const row = Math.floor((e.clientY - r.top) / (r.height / L.rows));
  if (col < 0 || row < 0 || col >= L.cols || row >= L.rows) return null;
  return { col, row, idx: row * L.cols + col };
}
function paintLevelCell(col, row) {
  const p = current(); const L = activeLevel(p);
  if (ed.tool !== 'erase' && ed.brush.kind !== 'tile' && p.type === 'shmup' && (ed.brush.id | 0) === 6) {
    row = L.rows - 1; // the Boss marker always sits on the last wave row
  }
  if (!L.entityProps) L.entityProps = {};
  const i = row * L.cols + col;
  if (ed.tool === 'erase') {
    L.entities[i] = 0;
    L.tiles[i] = 0;
    delete L.entityProps[i];
    if (ed.selectedMarker === i) ed.selectedMarker = null;
  } else if (ed.brush.kind === 'tile') {
    L.tiles[i] = clamp(ed.brush.id | 0, 0, p.tiles.length - 1);
  } else {
    const id = ed.brush.id;
    if (p.type === 'platformer' && (id === 5 || id === 6)) {
      for (let j = 0; j < L.entities.length; j++) if (L.entities[j] === id) { L.entities[j] = 0; delete L.entityProps[j]; }
    }
    if (p.type === 'shmup' && id === 6) {
      for (let j = 0; j < L.entities.length; j++) if (L.entities[j] === 6) L.entities[j] = 0;
    }
    delete L.entityProps[i];
    if (p.type === 'platformer') {
      const key = platformerMarkerKey(id | 0);
      if (key) L.entityProps[i] = normalizePlatformerMarkerProps(key, null);
      ed.selectedMarker = i;
    }
    L.entities[i] = id;
  }
  markDirty();
  drawLevelCanvas();
  if (p.type === 'platformer' && (ed.tool === 'erase' || ed.brush.kind !== 'tile')) {
    renderBrushPanel();
    if (ed.selectedMarker != null) { const bp = document.getElementById('brushPanel'); if (bp) bp.scrollTop = 0; }
  }
}
function bindLevelCanvas(canvas) {
  if (!canvas) return;
  let painting = false;
  let lastIdx = -1;
  const stage = document.getElementById('levelStage');
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const cell = levelCellFromEvent(e, canvas);
    if (!cell) return;
    const p = current();
    if (p.type === 'platformer' && ed.tool === 'inspect') {
      const L = activeLevel(p);
      ed.selectedMarker = (L.entities[cell.idx] | 0) ? cell.idx : null;
      renderBrushPanel();
      const bp = document.getElementById('brushPanel'); if (bp) bp.scrollTop = 0;
      drawLevelCanvas();
      return;
    }
    const W = activeLevel(p).cols * ed.zoom;
    const scrollable = stage && (W > stage.clientWidth - 16);
    const canDrag = e.pointerType !== 'touch' || !scrollable;
    pushLevelUndo();
    lastIdx = cell.idx;
    paintLevelCell(cell.col, cell.row);
    if (canDrag) {
      painting = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (e.pointerType === 'touch') e.preventDefault();
    } else {
      painting = false; // let the browser pan the stage with this touch
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!painting) return;
    const cell = levelCellFromEvent(e, canvas);
    if (!cell || cell.idx === lastIdx) return;
    lastIdx = cell.idx;
    paintLevelCell(cell.col, cell.row);
  });
  const end = (e) => {
    if (!painting) return;
    painting = false; lastIdx = -1;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}

function updateMarkerCounter() {
  const el = document.getElementById('markerCount');
  if (!el) return;
  const p = current();
  const L = activeLevel(p);
  let count = 0;
  for (let i = 0; i < L.entities.length; i++) if (L.entities[i]) count++;
  const limit = p.type === 'shmup' ? 48 : 127;
  const label = p.type === 'shmup' ? 'Wave markers' : 'Markers';
  el.classList.toggle('over', count > limit);
  el.innerHTML = `<span>${label}</span><strong>${count}</strong><span>/ ${limit}</span>`;
}

function drawLevelCanvas() {
  const p = current(); const canvas = document.getElementById('levelCanvas'); if (!canvas) return;
  const L = activeLevel(p); const z = ed.zoom;
  updateMarkerCounter();
  const W = L.cols * z, H = L.rows * z;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = p.palettes.bg[0] || '#05060f';
  ctx.fillRect(0, 0, W, H);
  const tileArt = p.tiles.map(t => pixelsToCanvas(t.pixels, p.palettes.bg, false));
  const sprArt = p.sprites.map(s => pixelsToCanvas(s.pixels, p.palettes.spr, true));
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const t = L.tiles[r * L.cols + c] | 0;
      ctx.drawImage(tileArt[t] || tileArt[0], c * z, r * z, z, z);
    }
  }
  const entList = ENTITIES[p.type];
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const id = L.entities[r * L.cols + c] | 0;
      if (!id) continue;
      let spriteIdx = 0;
      if (p.type === 'platformer') {
        spriteIdx = id === 6 ? 0 : (entList.find(e => e.id === id)?.sprite ?? 0);
      } else {
        spriteIdx = entList.find(e => e.id === id)?.sprite ?? 0;
        ctx.fillStyle = 'rgba(5,8,20,0.42)';
        ctx.fillRect(c * z + 1, r * z + 1, z - 2, z - 2);
      }
      ctx.drawImage(sprArt[spriteIdx] || sprArt[0], c * z, r * z, z, z);
    }
  }
  // Grid
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(215,225,255,0.13)';
  ctx.beginPath();
  for (let c = 1; c < L.cols; c++) { const x = c * z + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let r = 1; r < L.rows; r++) { const y = r * z + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(215,225,255,0.30)';
  ctx.beginPath();
  for (let c = 8; c < L.cols; c += 8) { const x = c * z + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let r = 8; r < L.rows; r += 8) { const y = r * z + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  if (p.type === 'platformer' && ed.selectedMarker != null) {
    const idx = ed.selectedMarker;
    if (idx >= 0 && idx < L.entities.length) {
      const sc = idx % L.cols, sr = Math.floor(idx / L.cols);
      ctx.strokeStyle = 'rgba(255,207,92,0.95)';
      ctx.lineWidth = 2;
      ctx.strokeRect(sc * z + 1, sr * z + 1, z - 2, z - 2);
      ctx.lineWidth = 1;
    }
  }
  const stage = document.getElementById('levelStage');
  if (stage) {
    const scrollable = W > stage.clientWidth - 16;
    canvas.style.touchAction = scrollable ? 'pan-x pan-y' : 'none';
  }
}

const ENTITY_HINTS = {
  slime: 'Patrols and turns at walls and ledges. Stomp it from above (+100).',
  spiker: 'Faster, meaner patrol. Stomp it from above (+200).',
  coin: 'Collect for 10 points.',
  heart: 'Restores one heart (up to 9).',
  goal: 'Touch to clear the stage (+1000).',
  start: 'Where the hero spawns after every lost heart.',
  platform: 'Shuttles between two points. Select it to edit path, distance and speed in the inspector.',
  spring: 'Bounces the hero upward when landed on. Select it to edit bounce power in the inspector.',
  turret: 'Stationary cannon that fires slow projectiles. Select it to edit facing and fire rate in the inspector.',
  checkpoint: 'Touch to light it up and set your respawn point for this stage. Only the most recently reached checkpoint stays active.',
  blaster: 'Collect to arm the hero’s blaster for the rest of the stage. Press Y on the pad to fire at enemies and turrets.',
  bouncer: 'Bounces up and down in place. Stomp it from above (+200).',
  flyer: 'Flies around its marker in a looping diagonal path, ignoring walls. Stomp it from above (+150).',
  hopper: 'Leaps along its platform, turning at walls and ledges. Stomp it from above (+200).',
  spitter: 'Stationary plant that spits slow shots toward the hero every few seconds. Stomp or shoot it (+250).',
  charger: 'Patrols slowly, then charges at the hero when close. Stomp it from above (+300).',
  phantom: 'Floats through walls toward the hero. Stomp or shoot it (+250).',
  bomber: 'Flies back and forth in the air and drops bombs straight down. Stomp or shoot it (+300).',
  scout: 'Flies straight down. One hit, 100 points.',
  weaver: 'Zig-zags across the lane. One hit, 150 points.',
  tank: 'Armoured gunship. Five hits, fires aimed shots, 300 points.',
  asteroid: 'Tough drifting rock. Three hits, 50 points.',
  powerup: 'Collect for +1 heart and 500 points.',
  boss: 'Place on the last wave row — spawns a huge multi-part boss with a health bar and three attack patterns (+5000). Mission Complete waits until it is destroyed.',
  custom1: 'Patrols like a Slime, cycling through the 3 frames painted for Custom Enemy 1. Stomp or shoot it (+100).',
  custom2: 'Patrols like a Slime, cycling through the 3 frames painted for Custom Enemy 2. Stomp or shoot it (+100).',
  custom3: 'Patrols like a Slime, cycling through the 3 frames painted for Custom Enemy 3. Stomp or shoot it (+100).',
  custom4: 'Patrols like a Slime, cycling through the 3 frames painted for Custom Enemy 4. Stomp or shoot it (+100).',
  custom5: 'Patrols like a Slime, cycling through the 3 frames painted for Custom Enemy 5. Stomp or shoot it (+100).',
};

function markerInspectorHtml(p, L) {
  if (p.type !== 'platformer') return '';
  const idx = ed.selectedMarker;
  const id = idx != null && idx >= 0 && idx < L.entities.length ? (L.entities[idx] | 0) : 0;
  const def = id ? ENTITIES.platformer.find(e => e.id === id) : null;
  let body = '<p class="hint small">Tap a placed marker with Inspect (or paint one) to edit its behaviour.</p>';
  if (!def && ed.brush.kind === 'entity') {
    const brushKey = platformerMarkerKey(ed.brush.id | 0);
    const brushDef = ENTITIES.platformer.find(e => e.id === ed.brush.id);
    if (brushKey && brushDef) body = `<p class="hint small">Paint a ${escapeHtml(brushDef.name)} marker on the stage (or tap an existing one with Inspect) to edit its settings here.</p>`;
  }
  let editable = false;
  if (def) {
    const key = platformerMarkerKey(id);
    const cell = `${(idx % L.cols) + 1}, ${Math.floor(idx / L.cols) + 1}`;
    const icon = `<canvas width="16" height="16" class="checker-bg" data-inspector-spr="${def.sprite}"></canvas>`;
    const head = `<div class="inspector-marker">${icon}<div><strong>${escapeHtml(def.name)}</strong><span>Cell ${cell}</span></div></div>`;
    if (key === 'platform') {
      editable = true;
      const cfg = getMarkerProps(L, idx, key);
      body = `${head}
        <div class="inspector-grid">
          <div class="field"><label for="propAxis">Path</label><select class="input" id="propAxis" data-marker-prop="axis">${selectOptions([[0, 'Horizontal →'], [1, 'Vertical ↓']], cfg.axis)}</select></div>
          <div class="field"><label for="propDist">Distance</label><select class="input" id="propDist" data-marker-prop="dist">${selectOptions([[1, '1 tile'], [2, '2 tiles'], [3, '3 tiles'], [4, '4 tiles'], [5, '5 tiles'], [6, '6 tiles']], cfg.dist)}</select></div>
          <div class="field"><label for="propSpeed">Speed</label><select class="input" id="propSpeed" data-marker-prop="speed">${selectOptions([[0, 'Slow'], [1, 'Normal'], [2, 'Fast']], cfg.speed)}</select></div>
        </div>
        <p class="hint small">Shuttles between the marker and ${cfg.dist} tile${cfg.dist === 1 ? '' : 's'} ${cfg.axis === 0 ? 'to the right' : 'down'} (clamped to the stage edge).</p>`;
    } else if (key === 'spring') {
      editable = true;
      const cfg = getMarkerProps(L, idx, key);
      body = `${head}
        <div class="field"><label for="propPower">Bounce</label><select class="input" id="propPower" data-marker-prop="power">${selectOptions([[0, 'Low'], [1, 'Medium'], [2, 'High']], cfg.power)}</select></div>
        <p class="hint small">Launches the hero upward when landed on. Higher bounce clears taller walls.</p>`;
    } else if (key === 'turret') {
      editable = true;
      const cfg = getMarkerProps(L, idx, key);
      body = `${head}
        <div class="inspector-grid">
          <div class="field"><label for="propFace">Facing</label><select class="input" id="propFace" data-marker-prop="face">${selectOptions([[0, 'Left'], [1, 'Right'], [2, 'Both']], cfg.face)}</select></div>
          <div class="field"><label for="propRate">Fire rate</label><select class="input" id="propRate" data-marker-prop="rate">${selectOptions([[0, 'Slow'], [1, 'Normal'], [2, 'Fast']], cfg.rate)}</select></div>
        </div>
        <p class="hint small">Stationary cannon that fires slow projectiles. Touching the turret hurts.</p>`;
    } else {
      body = `${head}<p class="hint small">${escapeHtml(ENTITY_HINTS[def.key] || '')}</p>`;
    }
  }
  return `<div class="divider"></div><div class="inspector" id="markerInspector">
    <div class="panel-heading" style="margin-bottom:8px"><h3>Inspector</h3><span class="hint small">${editable ? 'Editable behaviour' : (def ? 'Marker' : 'No marker selected')}</span></div>
    ${body}
  </div>`;
}

function renderBrushPanel() {
  const p = current(); const panel = document.getElementById('brushPanel'); if (!panel) return;
  const isErase = ed.tool === 'erase';
  const isTile = ed.brush.kind === 'tile';
  const tileId = clamp(ed.brush.id | 0, 0, p.tiles.length - 1);
  const entDef = !isTile ? ENTITIES[p.type].find(e => e.id === ed.brush.id) : null;

  let selHtml = '';
  if (ed.tool === 'inspect') {
    selHtml = `<div class="brush-selected"><canvas width="16" height="16" style="opacity:.55" class="checker-bg"></canvas><div class="brush-selected-info"><strong>Inspect</strong><span>Tap a placed marker to edit its behaviour in the inspector.</span></div></div>`;
  } else if (isErase) {
    selHtml = `<div class="brush-selected"><canvas width="16" height="16" style="opacity:.35" class="checker-bg"></canvas><div class="brush-selected-info"><strong>Erase</strong><span>Removes the marker and terrain from a cell.</span></div></div>`;
  } else if (isTile) {
    const t = p.tiles[tileId];
    const flags = [t.solid ? 'Solid' : null, t.hazard ? 'Hazard' : null].filter(Boolean).join(' · ') || 'Walkable / decorative';
    selHtml = `<div class="brush-selected"><canvas id="brushSelCanvas" width="16" height="16"></canvas><div class="brush-selected-info"><strong>${escapeHtml(t.name)}</strong><span>Tile ${tileId} · ${flags}</span></div></div>`;
  } else if (entDef) {
    selHtml = `<div class="brush-selected"><canvas id="brushSelCanvas" width="16" height="16" class="checker-bg"></canvas><div class="brush-selected-info"><strong>${escapeHtml(entDef.name)} marker</strong><span>${escapeHtml(ENTITY_HINTS[entDef.key] || '')}</span></div></div>`;
  }

  panel.innerHTML = `
    <div class="panel-heading"><h3>Brush</h3><button class="btn btn-sm ${isErase ? 'btn-primary' : ''}" id="btnBrushErase">Erase</button></div>
    ${selHtml}
    ${markerInspectorHtml(p, activeLevel(p))}
    <div class="divider"></div>
    <div>
      <div class="panel-heading" style="margin-bottom:8px"><h3>Terrain</h3><span class="hint small">${isTile && !isErase ? 'Selected' : 'Tap to paint tiles'}</span></div>
      <div class="brush-grid" id="brushTiles">
        ${p.tiles.map((t, i) => `<button class="brush-btn ${!isErase && isTile && tileId === i ? 'active' : ''} ${t.solid ? 'solid-flag' : ''}" data-brush="tile:${i}" title="${escapeHtml(t.name)}" aria-label="${escapeHtml(t.name)}"><canvas width="16" height="16" data-brush-tile="${i}"></canvas></button>`).join('')}
      </div>
      <div class="brush-name">${isTile && !isErase ? escapeHtml(p.tiles[tileId].name) : 'Green dot = solid'}</div>
    </div>
    <div class="divider"></div>
    <div>
      <div class="panel-heading" style="margin-bottom:8px"><h3>${p.type === 'shmup' ? 'Enemy waves' : 'Markers'}</h3><span class="hint small">${p.type === 'shmup' ? 'Rows = time' : 'Place in the level'}</span></div>
      <div class="entity-grid" id="brushEntities">
        ${ENTITIES[p.type].map(e => `<button class="entity-btn ${!isErase && !isTile && ed.brush.id === e.id ? 'active' : ''}" data-brush="entity:${e.id}" title="${escapeHtml(e.name)}"><canvas width="16" height="16" class="checker-bg" data-brush-spr="${e.sprite}"></canvas><span>${escapeHtml(e.name)}</span></button>`).join('')}
      </div>
    </div>
    <div class="divider"></div>
    <div class="legend-list">
      <div><span class="legend-dot" style="background:var(--green)"></span>Solid tile — blocks movement</div>
      <div><span class="legend-dot" style="background:var(--gold)"></span>Hazard tile — costs a heart</div>
      <div><span class="legend-dot" style="background:var(--violet-2)"></span>Only ${p.type === 'shmup' ? '48 enemy' : '127 entity'} markers fit in a ROM</div>
    </div>`;

  // Paint tiny previews.
  $$('[data-brush-tile]', panel).forEach(c => {
    const i = Number(c.dataset.brushTile);
    drawMiniCanvas(c, p.tiles[i].pixels, p.palettes.bg, false);
  });
  $$('[data-brush-spr]', panel).forEach(c => {
    const i = Number(c.dataset.brushSpr);
    drawMiniCanvas(c, p.sprites[i].pixels, p.palettes.spr, true);
  });
  $$('[data-inspector-spr]', panel).forEach(c => {
    const i = Number(c.dataset.inspectorSpr);
    drawMiniCanvas(c, p.sprites[i].pixels, p.palettes.spr, true);
  });
  const selCanvas = document.getElementById('brushSelCanvas');
  if (selCanvas) {
    if (isErase || ed.tool === 'inspect') { /* transparent */ }
    else if (isTile) drawMiniCanvas(selCanvas, p.tiles[tileId].pixels, p.palettes.bg, false);
    else if (entDef) drawMiniCanvas(selCanvas, p.sprites[entDef.sprite].pixels, p.palettes.spr, true);
  }
  $$('[data-marker-prop]', panel).forEach(sel => sel.addEventListener('change', () => {
    const curP = current(); const L = activeLevel(curP); const idx = ed.selectedMarker;
    if (idx == null) return;
    const key = platformerMarkerKey(L.entities[idx] | 0);
    if (!key) return;
    pushLevelUndo();
    const cur = getMarkerProps(L, idx, key);
    cur[sel.dataset.markerProp] = parseInt(sel.value, 10);
    if (!L.entityProps) L.entityProps = {};
    L.entityProps[idx] = normalizePlatformerMarkerProps(key, cur);
    markDirty();
    renderBrushPanel();
    drawLevelCanvas();
  }));
  panel.onclick = (e) => {
    const eraseBtn = e.target.closest('#btnBrushErase');
    if (eraseBtn) { setTool(isErase ? 'paint' : 'erase'); return; }
    const btn = e.target.closest('[data-brush]');
    if (!btn) return;
    const [kind, idStr] = btn.dataset.brush.split(':');
    ed.brush = { kind, id: parseInt(idStr, 10) };
    ed.tool = 'paint';
    $$('.tool-mode').forEach(b => b.classList.toggle('active', b.dataset.tool === 'paint'));
    renderBrushPanel();
  };
}

// ---------------------------------------------------------------------------
// Art tab — pixel editor
// ---------------------------------------------------------------------------
const SPRITE_ROLES = {
  platformer: ['The player character. Flips left/right in-game.', 'Slow patrolling enemy (100 pts).', 'Collectible worth 10 points.', 'Touch it to clear the stage (+1000).', 'Restores one heart (up to 9).', 'Fast patrolling enemy (200 pts).', 'Moving platform — shuttles the hero between two points.', 'Bounce spring — launches the hero upward.', 'Stationary turret — fires slow projectiles.', 'Drifting cloud drawn for Moving Cloud tiles.', 'Hero run animation frame 1 of 3 — played while running on the ground.', 'Hero run animation frame 2 of 3.', 'Hero run animation frame 3 of 3.', 'Checkpoint flag before the hero reaches it.', 'Checkpoint flag lit after the hero reaches it — the respawn point.', 'Blaster power-up — collect it to let the hero fire bullets with Y.', 'Bouncer enemy — hops up and down in place (200 pts).', 'Flyer enemy — loops through the air around its marker (150 pts).', 'Hopper enemy — leaps along its platform, turning at walls and ledges (200 pts).', 'Spitter enemy — spits slow shots toward the hero (250 pts).', 'Charger enemy — charges at the hero when close (300 pts).', 'Phantom enemy — floats through walls toward the hero (250 pts).', 'Bomber enemy — flies overhead and drops bombs (300 pts).'],
  shmup: ['Your star fighter. Moves with the D-pad.', 'Straight-flying enemy (100 pts).', 'Zig-zagging enemy (150 pts).', 'Armoured gunship that fires aimed shots (300 pts).', 'Collect for an extra heart (+500 pts).', 'Tough drifting rock (50 pts).', 'The boss core — centre of the multi-part boss (5000 pts).', 'The boss’s armoured wings, mirrored on each side.', 'The boss’s lower cannon pods.'],
};

function customEnemyRoles(where) {
  const out = [];
  for (let slot = 1; slot <= 5; slot++) {
    for (let frame = 1; frame <= 3; frame++) {
      out.push(`Custom enemy ${slot} animation frame ${frame} of 3 — paint it, then place Custom ${slot} markers ${where}.`);
    }
  }
  return out;
}
SPRITE_ROLES.platformer.push(...customEnemyRoles('in Design'));
SPRITE_ROLES.shmup.push(...customEnemyRoles('in the wave rows'));

function currentArtPalette(p) { return ed.artKind === 'tiles' ? p.palettes.bg : p.palettes.spr; }
function currentArtList(p) { return ed.artKind === 'tiles' ? p.tiles : p.sprites; }

function renderArtPanel() {
  const p = current();
  const host = $('#panelHost');
  const kind = ed.artKind;
  const arr = currentArtList(p);
  if (ed.artIndex >= arr.length) ed.artIndex = 0;
  const sel = arr[ed.artIndex];
  const pal = currentArtPalette(p);
  const transparentZero = kind === 'sprites';
  const selTitle = kind === 'tiles' ? `Tile ${ed.artIndex} · ${sel.name}` : `Sprite ${ed.artIndex} · ${sel.name}`;
  const selDesc = kind === 'tiles'
    ? (p.type === 'shmup' ? 'Paint a 16×16 scenery tile for the looping space background.' : 'Paint a 16×16 terrain tile. Solid tiles block the hero; hazards cost a heart.')
    : 'Paint a 16×16 sprite frame. Colour 0 is transparent.';
  const roleText = kind === 'sprites' ? (SPRITE_ROLES[p.type][ed.artIndex] || '') : '';

  host.innerHTML = `<div class="tab-panel"><div class="panel-scroll">
    <div class="art-layout">
      <aside class="art-side">
        <div class="art-card">
          <div class="asset-kind-switch" role="tablist" aria-label="Art type">
            <button class="${kind === 'tiles' ? 'active' : ''}" data-kind="tiles">Tiles</button>
            <button class="${kind === 'sprites' ? 'active' : ''}" data-kind="sprites">Sprites</button>
          </div>
          <div class="asset-grid" id="assetGrid">
            ${arr.map((item, i) => `<button class="asset-item ${i === ed.artIndex ? 'active' : ''}" data-asset="${i}" title="${escapeHtml(item.name)}">
              <canvas width="16" height="16" data-thumb="${i}" class="${transparentZero ? 'checker-bg' : ''}"></canvas>
              <span>${escapeHtml(item.name)}</span>
            </button>`).join('')}
          </div>
        </div>
        <div class="art-card">
          <h3>Palette</h3>
          <div class="palette-bar" id="paletteBar">
            ${pal.map((c, i) => `<button class="palette-swatch ${i === ed.pixelColor ? 'active' : ''} ${transparentZero && i === 0 ? 'transparent' : ''}" data-swatch="${i}" title="Colour ${i}" aria-label="Colour ${i}">
              <span class="swatch-fill" ${transparentZero && i === 0 ? '' : `style="background:${escapeHtml(c)}"`}></span>
            </button>`).join('')}
          </div>
          <div class="row" style="margin-top:12px;justify-content:space-between">
            <label class="hint small" for="palColorInput">Selected colour <b id="palColorLabel" style="color:var(--text)">${ed.pixelColor}</b></label>
            <input type="color" id="palColorInput" value="${escapeHtml(pal[ed.pixelColor])}" aria-label="Edit selected colour">
          </div>
          <div class="palette-caption">${transparentZero ? 'Colour 0 is transparent in sprites. ' : 'Colour 0 is the backdrop sky/space colour. '}Tap a swatch, then edit its colour here.</div>
        </div>
      </aside>

      <section class="art-main stack">
        <div class="art-card">
          <div class="panel-heading" style="margin-bottom:12px;align-items:flex-start">
            <div style="min-width:0">
              <h3 id="artSelTitle" style="margin:0 0 4px;color:var(--text);font-size:15px;letter-spacing:0;text-transform:none">${escapeHtml(selTitle)}</h3>
              <span class="hint small">${escapeHtml(selDesc)}</span>
            </div>
            <div class="row" style="flex:0 0 auto">
              <button class="btn btn-sm" id="btnPixelUndo" ${ed.artUndo.length ? '' : 'disabled'}>Undo</button>
              <button class="btn btn-sm" id="btnClearArt">Clear</button>
            </div>
          </div>
          <div class="pixel-editor-wrap">
            <canvas id="pixelCanvas" aria-label="Pixel editor"></canvas>
            <div class="pixel-tools" role="group" aria-label="Pixel tools">
              <button class="pixel-tool ${ed.pixelTool === 'pencil' ? 'active' : ''}" data-pixeltool="pencil">Pencil</button>
              <button class="pixel-tool ${ed.pixelTool === 'eraser' ? 'active' : ''}" data-pixeltool="eraser">Eraser</button>
              <button class="pixel-tool ${ed.pixelTool === 'fill' ? 'active' : ''}" data-pixeltool="fill">Fill</button>
            </div>
            <div class="hint small" style="text-align:center">${transparentZero ? 'Eraser paints transparent. Every sprite shares this 15-colour palette.' : 'Tap or drag to paint pixels. Use the swatches to change paint colour.'}</div>
          </div>
        </div>
        <div class="art-card" id="artProps">
          ${kind === 'tiles' ? `
            <div class="field" style="margin-bottom:10px">
              <label for="tileName">Tile name</label>
              <input class="input" id="tileName" maxlength="32" value="${escapeHtml(sel.name)}" placeholder="Tile name">
            </div>` : ''}
          ${kind === 'tiles' ? (p.type === 'shmup' ? `
            <div class="panel-heading"><h3>Background tiles</h3><span class="badge cyan">Looping sky</span></div>
            <p class="hint" style="margin:8px 0 0">Space Shooter tiles are pure scenery: the starfield loops seamlessly in 256×256 blocks as the mission scrolls, and collisions are handled by enemy and bullet sprites.</p>
            <p class="hint small" style="margin:8px 0 0">Tiles are 16×16 pixels, 16 colours (SNES 4bpp). Repaint them freely and keep tile 0 as a dark backdrop with a few stars.</p>
          ` : `
            <div class="panel-heading"><h3>Tile properties</h3><span class="badge">${sel.solid ? 'Solid' : (sel.hazard ? 'Hazard' : 'Decorative')}</span></div>
            <div class="check-row"><span>Solid — blocks the hero and enemies</span><label class="switch"><input type="checkbox" id="tileSolid" ${sel.solid ? 'checked' : ''}><span class="switch-track"></span></label></div>
            <div class="check-row"><span>Hazard — costs a heart on contact</span><label class="switch"><input type="checkbox" id="tileHazard" ${sel.hazard ? 'checked' : ''}><span class="switch-track"></span></label></div>
            <p class="hint small" style="margin:10px 0 0">Tiles are 16×16 pixels, 16 colours (SNES 4bpp) and can be freely repainted. Spikes animate on a 2-frame cycle: retracted (safe to walk over) and popped up (deadly). The collision map updates automatically on export.</p>
          `) : `
            <div class="panel-heading"><h3>Sprite role</h3><span class="badge cyan">16×16</span></div>
            <p class="hint" style="margin:8px 0 0">${escapeHtml(roleText)}</p>
            <p class="hint small" style="margin:8px 0 0">Sprites use 4bpp pixels and share one 16-colour sprite palette (colour 0 is transparent).</p>
          `}
        </div>
      </section>
    </div>
  </div></div>`;

  drawArtThumbnails();
  drawPixelEditorCurrent();

  // Events
  $$('.asset-kind-switch button', host).forEach(btn => btn.addEventListener('click', () => {
    if (ed.artKind === btn.dataset.kind) return;
    ed.artKind = btn.dataset.kind;
    ed.artIndex = 0;
    ed.artUndo = []; ed.artRedo = [];
    ed.focusEditor = false;
    renderActivePanel();
  }));
  $$('.asset-item', host).forEach(btn => btn.addEventListener('click', () => {
    ed.artIndex = Number(btn.dataset.asset);
    ed.focusEditor = true;
    renderActivePanel();
  }));
  const paletteBar = $('#paletteBar');
  paletteBar.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-swatch]');
    if (!sw) return;
    ed.pixelColor = Number(sw.dataset.swatch);
    updateArtPaletteUI();
  });
  const colorInput = $('#palColorInput');
  colorInput.addEventListener('input', () => {
    const p2 = current(); const pal2 = currentArtPalette(p2);
    pal2[ed.pixelColor] = normalizeHex(colorInput.value);
    const sw = paletteBar.querySelector(`[data-swatch="${ed.pixelColor}"] .swatch-fill`);
    if (sw && !(ed.artKind === 'sprites' && ed.pixelColor === 0)) sw.style.background = pal2[ed.pixelColor];
    drawArtThumbnails();
    drawPixelEditorCurrent();
    markDirty();
  });
  const toolButtons = $$('.pixel-tool', host);
  toolButtons.forEach(btn => btn.addEventListener('click', () => {
    ed.pixelTool = btn.dataset.pixeltool;
    toolButtons.forEach(b => b.classList.toggle('active', b.dataset.pixeltool === ed.pixelTool));
  }));
  $('#btnPixelUndo').addEventListener('click', undoPixel);
  $('#btnClearArt').addEventListener('click', () => {
    const p2 = current(); const arr2 = currentArtList(p2);
    pushPixelUndo();
    arr2[ed.artIndex].pixels = new Array(256).fill(0);
    markDirty();
    afterPixelChange();
    toast('Artwork cleared');
  });
  if (kind === 'tiles') {
    const tileNameInput = $('#tileName');
    tileNameInput.addEventListener('input', () => {
      const p2 = current();
      const v = (tileNameInput.value.trim() || `Tile ${ed.artIndex}`).slice(0, 32);
      p2.tiles[ed.artIndex].name = v;
      markDirty();
      const title = $('#artSelTitle');
      if (title) title.textContent = `Tile ${ed.artIndex} · ${v}`;
      const item = document.querySelector(`.asset-item[data-asset="${ed.artIndex}"]`);
      if (item) {
        item.title = v;
        const span = item.querySelector('span');
        if (span) span.textContent = v;
      }
    });
  }
  if (kind === 'tiles' && p.type === 'platformer') {
    $('#tileSolid').addEventListener('change', (e) => {
      const p2 = current(); p2.tiles[ed.artIndex].solid = e.target.checked;
      markDirty();
    });
    $('#tileHazard').addEventListener('change', (e) => {
      const p2 = current(); p2.tiles[ed.artIndex].hazard = e.target.checked;
      markDirty();
    });
  }
  bindPixelCanvas($('#pixelCanvas'));
  if (ed.focusEditor) {
    ed.focusEditor = false;
    if ((window.innerWidth || 390) <= 900) {
      requestAnimationFrame(() => {
        const c = document.getElementById('pixelCanvas');
        if (c && c.scrollIntoView) c.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    }
  }
}

function updateArtPaletteUI() {
  const p = current(); const pal = currentArtPalette(p);
  $$('.palette-swatch').forEach(sw => sw.classList.toggle('active', Number(sw.dataset.swatch) === ed.pixelColor));
  const label = $('#palColorLabel'); if (label) label.textContent = String(ed.pixelColor);
  const inp = $('#palColorInput'); if (inp) inp.value = pal[ed.pixelColor] || '#000000';
}

function drawArtThumbnails() {
  const p = current(); const arr = currentArtList(p); const pal = currentArtPalette(p);
  const transparentZero = ed.artKind === 'sprites';
  $$('#assetGrid canvas[data-thumb]').forEach(c => {
    const i = Number(c.dataset.thumb);
    if (arr[i]) drawMiniCanvas(c, arr[i].pixels, pal, transparentZero);
  });
}
function redrawArtThumb(kind, idx) {
  if (kind !== ed.artKind) return;
  const p = current(); const arr = currentArtList(p); const pal = currentArtPalette(p);
  const c = document.querySelector(`#assetGrid canvas[data-thumb="${idx}"]`);
  if (c && arr[idx]) drawMiniCanvas(c, arr[idx].pixels, pal, kind === 'sprites');
}
function drawPixelEditorCurrent() {
  const canvas = $('#pixelCanvas'); if (!canvas) return;
  const p = current(); const arr = currentArtList(p);
  drawPixelEditorCanvas(canvas, arr[ed.artIndex].pixels, currentArtPalette(p), { transparentZero: ed.artKind === 'sprites' });
}
function afterPixelChange() {
  markDirty();
  drawPixelEditorCurrent();
  redrawArtThumb(ed.artKind, ed.artIndex);
  const undoBtn = $('#btnPixelUndo'); if (undoBtn) undoBtn.disabled = !ed.artUndo.length;
}
function pixelFromEvent(e, canvas) {
  const r = canvas.getBoundingClientRect();
  const x = clamp(Math.floor((e.clientX - r.left) / r.width * 16), 0, 15);
  const y = clamp(Math.floor((e.clientY - r.top) / r.height * 16), 0, 15);
  return { x, y };
}
function floodFillPixels(px, sx, sy, newColor) {
  const target = px[sy * 16 + sx] | 0;
  if (target === newColor) return false;
  const stack = [[sx, sy]];
  let changed = false;
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x > 15 || y > 15) continue;
    const i = y * 16 + x;
    if ((px[i] | 0) !== target) continue;
    px[i] = newColor;
    changed = true;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return changed;
}
function pushPixelUndo() {
  const p = current(); const arr = currentArtList(p);
  ed.artUndo.push({ kind: ed.artKind, index: ed.artIndex, pixels: arr[ed.artIndex].pixels.slice() });
  if (ed.artUndo.length > 30) ed.artUndo.shift();
  ed.artRedo = [];
  const btn = $('#btnPixelUndo'); if (btn) btn.disabled = false;
}
function undoPixel() {
  if (!ed.artUndo.length) return;
  const p = current();
  const curArr = currentArtList(p); const cur = curArr[ed.artIndex];
  ed.artRedo.push({ kind: ed.artKind, index: ed.artIndex, pixels: cur.pixels.slice() });
  const snap = ed.artUndo.pop();
  const tgtArr = snap.kind === 'tiles' ? p.tiles : p.sprites;
  tgtArr[snap.index].pixels = snap.pixels.slice();
  ed.artKind = snap.kind; ed.artIndex = snap.index;
  markDirty();
  renderActivePanel();
}
function bindPixelCanvas(canvas) {
  if (!canvas) return;
  let painting = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = current(); const arr = currentArtList(p); const px = arr[ed.artIndex].pixels;
    const { x, y } = pixelFromEvent(e, canvas);
    pushPixelUndo();
    if (ed.pixelTool === 'fill') {
      const changed = floodFillPixels(px, x, y, ed.pixelColor);
      painting = false;
      if (changed) afterPixelChange();
    } else {
      const c = ed.pixelTool === 'eraser' ? 0 : ed.pixelColor;
      if ((px[y * 16 + x] | 0) !== c) {
        px[y * 16 + x] = c;
        afterPixelChange();
      }
      painting = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!painting) return;
    const p = current(); const arr = currentArtList(p); const px = arr[ed.artIndex].pixels;
    const { x, y } = pixelFromEvent(e, canvas);
    const c = ed.pixelTool === 'eraser' ? 0 : ed.pixelColor;
    if ((px[y * 16 + x] | 0) !== c) { px[y * 16 + x] = c; afterPixelChange(); }
  });
  const end = (e) => {
    if (!painting) return;
    painting = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}

// ---------------------------------------------------------------------------
// Settings tab
// ---------------------------------------------------------------------------
function renderSettingsPanel() {
  const p = current(); const host = $('#panelHost'); const info = TYPE_INFO[p.type];
  const isPlatformer = p.type === 'platformer';
  const romMeta = normalizeRomSettings(p.settings, p.name);
  const romRegion = regionDef(romMeta.region);
  const regionOptions = ROM_REGIONS.map(r => `<option value="${r.code}" ${r.code === romRegion.code ? 'selected' : ''}>${escapeHtml(r.label)}${r.pal ? ' (PAL)' : ''}</option>`).join('');
  const revisionOptions = Array.from({ length: MAX_REVISION + 1 }, (_, i) => `<option value="${i}" ${romMeta.revision === i ? 'selected' : ''}>1.${i}</option>`).join('');
  host.innerHTML = `<div class="tab-panel"><div class="panel-scroll">
    <div class="two-col">
      <div class="stack">
        <div class="form-card">
          <h3>Game details</h3>
          <p class="sub">These are baked into the exported cartridge.</p>
          <div class="form-grid">
            <div class="field full"><label for="setProjectName">Project name</label><input class="input" id="setProjectName" maxlength="48" value="${escapeHtml(p.name)}"></div>
            <div class="field full"><label for="setGameTitle">In-game title</label><input class="input" id="setGameTitle" maxlength="21" value="${escapeHtml(p.settings.title)}" placeholder="MY SNES GAME" autocomplete="off" spellcheck="false"><span class="hint small" id="titleCount">${String(p.settings.title || '').length}/21 characters · shown on the title screen and in the ROM header</span></div>
            <div class="field"><label for="setLives">Starting hearts</label><select class="input" id="setLives">${Array.from({ length: 9 }, (_, i) => `<option value="${i + 1}" ${Number(p.settings.lives) === i + 1 ? 'selected' : ''}>${i + 1} ${i === 0 ? 'heart' : 'hearts'}</option>`).join('')}</select></div>
            <div class="field"><label>Game type</label><div class="input" style="display:flex;align-items:center">${info.label}</div></div>
          </div>
        </div>
        <div class="form-card">
          <h3>Cartridge properties</h3>
          <p class="sub">Written into the ROM header so emulators show your game's maker, code, revision and region instead of “Unknown”.</p>
          <div class="form-grid">
            <div class="field"><label for="setMaker">Maker code</label><input class="input" id="setMaker" maxlength="2" value="${escapeHtml(romMeta.maker)}" placeholder="01" autocomplete="off" spellcheck="false"><span class="hint small">2 characters (A–Z, 0–9) shown as the maker in emulators. Numeric codes match Nintendo's licensee list (01 = Nintendo, 08 = Capcom); your own letters show as your tag.</span></div>
            <div class="field"><label for="setGameCode">Game code</label><input class="input" id="setGameCode" maxlength="3" value="${escapeHtml(romMeta.gameCode)}" placeholder="GAM" autocomplete="off" spellcheck="false"><span class="hint small" id="gameCodeHint">${escapeHtml(romMeta.gameCode + romRegion.letter)} in the ROM header · the last letter follows the region (${escapeHtml(romRegion.letter)}).</span></div>
            <div class="field"><label for="setRevision">Revision</label><select class="input" id="setRevision">${revisionOptions}</select></div>
            <div class="field"><label for="setRegion">Region</label><select class="input" id="setRegion">${regionOptions}</select><span class="hint small">PAL regions run at 50 Hz in emulators — slightly slower than NTSC.</span></div>
            <div class="field full"><label for="setReleaseDate">Release date</label><div class="row"><input class="input" type="date" id="setReleaseDate" value="${escapeHtml(romMeta.releaseDate)}" style="flex:1"><button class="btn btn-sm" id="btnClearReleaseDate" type="button">Clear</button></div><span class="hint small">Optional — carried in the ROM's spare header bytes and listed in Export details.</span></div>
          </div>
        </div>
        <div class="form-card">
          <h3>Sound</h3>
          <p class="sub">16-bit-style effects and looping chiptune music generated by a small SPC700 driver built into exported ROMs.</p>
          <div class="check-row">
            <span>Sound effects — jump, stomp, coin pickup, shots, enemy hits, death jingle and stage clear</span>
            <label class="switch"><input type="checkbox" id="setSfx" ${p.settings.sfx !== false ? 'checked' : ''}><span class="switch-track"></span></label>
          </div>
          <div class="field" style="margin-top:12px">
            <label for="setMusic">Music</label>
            <select class="input" id="setMusic">${musicOptions(p)}</select>
            <span class="hint small">Write your own 128-step loop in Music. The selected track starts on the title screen and fades out on Game Over or stage clear.</span>
          </div>
        </div>
        <div class="form-card">
          <h3>Controls in the finished game</h3>
          <p class="sub">Works with a Super Nintendo controller, USB and Bluetooth pads (Xbox, PlayStation, Switch Pro…) and keyboard — in an emulator, in Test in browser and in the desktop app.</p>
          <div class="kbd-list">
            ${isPlatformer
              ? `<b><kbd>D-pad</kbd></b><span>Move left and right</span><b><kbd>A</kbd> / <kbd>B</kbd></b><span>Jump (hold for a higher jump)</span><b><kbd>X</kbd></b><span>Hold to run faster and jump slightly higher</span><b><kbd>Y</kbd></b><span>Fire a bullet after collecting a Blaster power-up</span><b><kbd>Start</kbd></b><span>Start the game / play again</span>`
              : `<b><kbd>D-pad</kbd></b><span>Fly in all directions</span><b><kbd>Auto</kbd></b><span>Your ship fires continuously</span><b><kbd>Start</kbd></b><span>Start the mission / play again</span>`}
          </div>
        </div>
        <div class="form-card">
          <h3>Project files</h3>
          <p class="sub">Save this game as a .json backup, or import a backup as a new project. Backups include palettes, pixel art, stages, marker behaviour, settings and music — existing games are never overwritten.</p>
          <div class="row wrap">
            <button class="btn" id="btnExportProject">Export Project</button>
            <button class="btn" id="btnImportProject">Import Project</button>
          </div>
        </div>
        <div class="form-card">
          <h3>Start over</h3>
          <p class="sub">Reset the stages, art and palette to this template. Your title, hearts and game name are kept.</p>
          <div class="row wrap">
            <button class="btn" id="btnResetTemplate">Reset design to starter</button>
            <button class="btn btn-danger" id="btnDeleteProject">Delete this game</button>
          </div>
        </div>
      </div>
      <div class="stack">
        <div class="form-card">
          <h3>${info.icon} ${info.label} template</h3>
          <p class="sub" style="margin-top:6px">${info.desc}</p>
          <div class="stat-list" style="margin-top:12px">
            <div class="stat-row"><span>Level grid</span><span>${isPlatformer ? '320 × 16 tiles (5120 px wide)' : '16 × 16 starfield + 16 wave rows'}</span></div>
            <div class="stat-row"><span>Stages</span><span>${p.levels.length} of ${MAX_STAGES} · played in order</span></div>
            <div class="stat-row"><span>Screen</span><span>256 × 224 · Mode 1 · 60 Hz</span></div>
            <div class="stat-row"><span>Palette budget</span><span>16 BG colours + 16 sprite colours</span></div>
            <div class="stat-row"><span>ROM size</span><span>1 MiB LoROM (8 Mbit)</span></div>
          </div>
        </div>
        <div class="form-card">
          <h3>Designer tips</h3>
          <div class="steps-list" style="margin-top:8px">
            ${isPlatformer
              ? `<ul class="steps-list"><li>Add up to ${MAX_STAGES} stages in the Design tab — use + to add, Duplicate to copy, and the arrows to reorder them. Each platformer stage is 320 tiles (5120 px, 20 screens) wide, and the game plays them in order with a Stage Clear screen between stages.</li><li>Place enemies one tile above solid ground in the row directly above the floor (the same row as your Start marker).</li><li>A jump clears about 4–5 tiles high and 5 tiles across. Hold X to run faster and jump slightly higher — leave gaps no wider than that.</li><li>Mark dangerous tiles as Hazard in the Art tab — spikes and lava are ready to use.</li><li>Only one Start and one Goal fit; placing a new one moves it.</li><li>Paint Hill and Far Hill tiles behind the stage for background scenery, and Moving Cloud blocks drift across the sky by themselves. The ten Castle Picture tiles (Top 1–5 and Bottom 1–5) connect side by side into one giant castle backdrop. The twenty Custom Background tiles are blank canvases you can paint in Art, rename and configure however you like.</li><li>Use Inspect to edit a moving platform’s path, a spring’s bounce power, or a turret’s facing and fire rate. Collect a Blaster marker to arm the hero’s gun, then press Y to fire.</li></ul>`
              : `<ul class="steps-list"><li>Add up to ${MAX_STAGES} stages in the Design tab — each stage has its own starfield and enemy waves, played in order with Mission Complete between stages.</li><li>Paint the looping space background on the Design tab — it tiles smoothly as the mission scrolls.</li><li>Each wave row is 96 px of scroll (about 1.6 seconds). Top row spawns first.</li><li>Columns place enemies across the screen; put a Power-Up on the row you need help.</li><li>Place the Boss marker on the last wave row — the mission can only be completed after the boss is destroyed.</li><li>Tanks fire aimed shots. Keep moving sideways and leave room to dodge.</li></ul>`}
          </div>
        </div>
      </div>
    </div>
  </div></div>`;

  const nameTop = $('#projectNameTop');
  $('#setProjectName').addEventListener('input', (e) => {
    p.name = e.target.value || 'Untitled Game';
    if (nameTop) nameTop.value = p.name;
    markDirty();
  });
  const titleInput = $('#setGameTitle');
  titleInput.addEventListener('input', () => {
    let v = titleInput.value.toUpperCase().replace(/[^A-Z0-9 \-:!.\/?+=<>,']/g, '');
    if (v.length > 21) v = v.slice(0, 21);
    if (titleInput.value !== v) titleInput.value = v;
    p.settings.title = v;
    const c = $('#titleCount');
    if (c) c.textContent = `${v.length}/21 characters · shown on the title screen and in the ROM header`;
    markDirty();
  });
  const gameCodeHint = $('#gameCodeHint');
  const refreshGameCodeHint = () => {
    if (!gameCodeHint) return;
    const reg = regionDef(p.settings.region);
    gameCodeHint.textContent = `${p.settings.gameCode}${reg.letter} in the ROM header · the last letter follows the region (${reg.letter}).`;
  };
  const makerInput = $('#setMaker');
  makerInput.addEventListener('input', () => {
    const cleaned = makerInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2);
    if (makerInput.value !== cleaned) makerInput.value = cleaned;
    p.settings.maker = normalizeHeaderCode(cleaned, 2, '01');
    ed.exportRom = null;
    markDirty();
  });
  makerInput.addEventListener('blur', () => {
    makerInput.value = normalizeHeaderCode(makerInput.value, 2, '01');
    p.settings.maker = makerInput.value;
    ed.exportRom = null;
    markDirty();
  });
  const gameCodeInput = $('#setGameCode');
  gameCodeInput.addEventListener('input', () => {
    const cleaned = gameCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    if (gameCodeInput.value !== cleaned) gameCodeInput.value = cleaned;
    p.settings.gameCode = normalizeHeaderCode(cleaned, 3, gameCodeFromTitle(p.settings.title || p.name));
    refreshGameCodeHint();
    ed.exportRom = null;
    markDirty();
  });
  gameCodeInput.addEventListener('blur', () => {
    const code = normalizeHeaderCode(gameCodeInput.value, 3, gameCodeFromTitle(p.settings.title || p.name));
    gameCodeInput.value = code;
    p.settings.gameCode = code;
    refreshGameCodeHint();
    ed.exportRom = null;
    markDirty();
  });
  $('#setRevision').addEventListener('change', (e) => {
    p.settings.revision = clamp(parseInt(e.target.value, 10) || 0, 0, MAX_REVISION);
    ed.exportRom = null;
    markDirty();
  });
  $('#setRegion').addEventListener('change', (e) => {
    p.settings.region = regionDef(parseInt(e.target.value, 10)).code;
    refreshGameCodeHint();
    ed.exportRom = null;
    markDirty();
  });
  $('#setReleaseDate').addEventListener('change', (e) => {
    p.settings.releaseDate = /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : '';
    ed.exportRom = null;
    markDirty();
  });
  $('#btnClearReleaseDate').addEventListener('click', () => {
    const field = $('#setReleaseDate');
    if (field) field.value = '';
    p.settings.releaseDate = '';
    ed.exportRom = null;
    markDirty();
  });
  $('#setLives').addEventListener('change', (e) => {
    p.settings.lives = clamp(parseInt(e.target.value, 10) || 3, 1, 9);
    markDirty();
  });
  $('#setSfx').addEventListener('change', (e) => {
    p.settings.sfx = e.target.checked;
    ed.exportRom = null;
    markDirty();
  });
  $('#setMusic').addEventListener('change', (e) => {
    p.settings.music = e.target.value;
    if (p.settings.music === 'custom' && !p.settings.chiptune) p.settings.chiptune = createStarterChiptune();
    ed.exportRom = null;
    markDirty();
  });
  $('#btnExportProject').addEventListener('click', () => exportProjectBackup(p));
  $('#btnImportProject').addEventListener('click', () => {
    const input = document.getElementById('importFile');
    if (!input) { toast('File import is unavailable in this browser'); return; }
    input.value = '';
    input.click();
  });
  $('#btnResetTemplate').addEventListener('click', () => {
    if (!confirm('Reset the stages, pixel art and palette to the starter template?')) return;
    const fresh = createProject(p.type, p.name);
    p.tiles = fresh.tiles;
    p.sprites = fresh.sprites;
    p.palettes = fresh.palettes;
    p.levels = fresh.levels;
    ed.stage = 0;
    ed.undoStack = []; ed.redoStack = []; ed.artUndo = []; ed.artRedo = [];
    ed.brush = { kind: 'tile', id: 1 }; ed.tool = 'paint'; ed.artIndex = 0;
    ed.exportRom = null;
    markDirty(); persistNow();
    renderEditor();
    toast('Design reset to the starter template');
  });
  $('#btnDeleteProject').addEventListener('click', () => {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    store.projects = store.projects.filter(x => x.id !== p.id);
    persistNow();
    renderHome();
    toast('Game deleted');
  });
}

// ---------------------------------------------------------------------------
// Project backup (JSON export / import)
// ---------------------------------------------------------------------------
function safeProjectFileName(name) {
  return (name || 'snes-game').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_') || 'snes-game';
}
function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function saveBytes(bytes, fileName) {
  downloadBlob(new Blob([bytes], { type: 'application/octet-stream' }), fileName);
}
function exportProjectBackup(project) {
  const backup = {
    format: PROJECT_BACKUP_FORMAT,
    version: PROJECT_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    project,
  };
  const fileName = `${safeProjectFileName(project.name)}-project.json`;
  downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }), fileName);
  toast(`${fileName} downloaded`);
}
function projectFromBackup(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The file is not a project backup.');
  }
  if (parsed.format !== undefined && parsed.format !== PROJECT_BACKUP_FORMAT) {
    throw new Error('The file is not a SNES Game Maker project backup.');
  }
  const wrapped = parsed.project && typeof parsed.project === 'object' && !Array.isArray(parsed.project) && parsed.type === undefined;
  const raw = wrapped ? parsed.project : parsed;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('The file does not contain a project.');
  }
  const hasType = raw.type === 'platformer' || raw.type === 'shmup';
  const hasContent = Array.isArray(raw.levels) || Array.isArray(raw.tiles) || !!raw.level;
  if (!hasType || !hasContent) throw new Error('The file does not contain a game project.');
  return raw;
}
function importProjectBackup(text) {
  let parsed;
  try { parsed = JSON.parse(text); }
  catch (e) { throw new Error('The file is not valid JSON.'); }
  const imported = normalizeProject(projectFromBackup(parsed));
  if (!imported) throw new Error('The file does not contain a project.');
  let id = typeof imported.id === 'string' && imported.id.trim() ? imported.id : '';
  while (!id || store.projects.some(p => p.id === id)) {
    id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  imported.id = id;
  imported.name = uniqueProjectName(imported.name);
  imported.updatedAt = Date.now();
  store.projects.unshift(imported);
  persistNow();
  return imported;
}
function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}
async function handleProjectImportFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const text = await readFileText(file);
    const imported = importProjectBackup(text);
    openProject(imported.id);
    toast(`Imported "${imported.name}"`);
  } catch (e) {
    toast(`Import failed: ${e.message || 'Could not import that file'}`);
  } finally {
    input.value = '';
  }
}

// ---------------------------------------------------------------------------
// Export tab
// ---------------------------------------------------------------------------
function renderExportPanel() {
  const p = current(); const host = $('#panelHost'); const info = TYPE_INFO[p.type];
  let built = null, err = null;
  try { built = buildRom(p); } catch (e) { err = e; }
  ed.exportRom = built;

  if (err) {
    host.innerHTML = `<div class="tab-panel"><div class="panel-scroll"><div class="stack">
      <div class="export-hero">
        <span class="badge red" style="align-self:flex-start">Build error</span>
        <h2>The ROM could not be built.</h2>
        <p>${escapeHtml(err.message)}</p>
        <div class="export-actions"><button class="btn" id="btnCopyError">Copy error report</button></div>
      </div>
      <div class="form-card">
        <h3>What now?</h3>
        <p class="hint">Your game is still saved. Try resetting to the starter template in Settings, or copy the error report and share it in the chat so it can be fixed. The export engine reports exact source line numbers for assembly problems.</p>
        ${err.source ? `<p class="hint small">Assembly source: ${err.source.split('\n').length} lines.</p>` : ''}
      </div>
    </div></div></div>`;
    const btn = $('#btnCopyError');
    btn.addEventListener('click', async () => {
      const report = `${err.message}\n\n${err.source || ''}`;
      try { await navigator.clipboard.writeText(report); toast('Error report copied'); }
      catch (e) { toast('Could not access the clipboard'); }
    });
    return;
  }

  const warnings = built.warnings || [];
  const b = built.info;
  const musicOn = p.settings.music !== 'off' && p.settings.music !== false;
  const musicLabel = p.settings.music === 'custom' ? 'My chiptune · 128 steps' : MUSIC_OPTIONS[p.type].label;
  const warningHtml = warnings.map(w => `<div class="check-item warn"><span class="check-ico">!</span><span>${escapeHtml(w)}</span></div>`).join('');
  const checksHtml = [
    `<div class="check-item"><span class="check-ico">✓</span><span>Valid LoROM header and checksum <b class="mono">${b.checksumHex}</b></span></div>`,
    `<div class="check-item"><span class="check-ico">✓</span><span>${info.label} engine compiled — reset vector <b class="mono">${b.resetHex}</b>, NMI <b class="mono">${b.nmiHex}</b></span></div>`,
    `<div class="check-item"><span class="check-ico">✓</span><span>1 MiB (8 Mbit) .sfc image for NTSC (60 Hz) emulators and flash carts</span></div>`,
  ].join('');

  host.innerHTML = `<div class="tab-panel"><div class="panel-scroll"><div class="stack">
    <div class="export-hero">
      <span class="badge gold" style="align-self:flex-start">Cartridge ready</span>
      <h2>Your Super Nintendo ROM is ready.</h2>
      <p>Download the <b>.sfc</b> file and load it in any Super Nintendo emulator — Snes9x, bsnes / higan, Mesen-S, RetroArch, SNES9x EX+ on Android or iOS, or copy it to a flash cartridge like FX Pak Pro or EverDrive. No BIOS file is needed.</p>
      <div class="export-actions">
        <button class="btn btn-gold" id="btnExportRom">⬇ Download ${escapeHtml(built.fileName)}</button>
        <button class="btn btn-primary" id="btnTestRom">${ICONS.play} Test in browser</button>
      </div>
      <span class="hint small">In-browser play uses the open-source EmulatorJS core (a few MB download). Downloaded ROMs work offline everywhere.</span>
    </div>

    <div class="two-col">
      <div class="stack">
        <div class="form-card">
          <h3>Cartridge details</h3>
          <p class="sub">Everything an emulator checks when it loads your game.</p>
          <div class="stat-list">
            <div class="stat-row"><span>File</span><span>${escapeHtml(built.fileName)}</span></div>
            <div class="stat-row"><span>Format</span><span>${b.size.toLocaleString()} bytes (1 MiB) · .sfc</span></div>
            <div class="stat-row"><span>Memory map</span><span>${b.map}</span></div>
            <div class="stat-row"><span>Region</span><span>${escapeHtml(b.region)}</span></div>
            <div class="stat-row"><span>Header title</span><span>${escapeHtml(b.title)}</span></div>
            <div class="stat-row"><span>Maker · game code</span><span class="mono">${escapeHtml(b.makerCode)} · ${escapeHtml(b.gameCode)}</span></div>
            <div class="stat-row"><span>Revision</span><span>${escapeHtml(b.revision)}</span></div>
            <div class="stat-row"><span>Release date</span><span>${b.releaseDate ? escapeHtml(b.releaseDate) : 'Not set'}</span></div>
            <div class="stat-row"><span>Stages</span><span>${p.levels.length} stage${p.levels.length === 1 ? '' : 's'} · played in order</span></div>
            <div class="stat-row"><span>Sound effects</span><span>${p.settings.sfx !== false ? 'On · SPC700 driver' : 'Off'}</span></div>
            <div class="stat-row"><span>Music</span><span>${musicOn ? `${escapeHtml(musicLabel)} · SPC700 driver` : 'Off'}</span></div>
            <div class="stat-row"><span>Checksum</span><span class="mono">${b.checksumHex} (complement ${b.complementHex})</span></div>
            <div class="stat-row"><span>Program payload</span><span>${b.payloadBytes.toLocaleString()} / 32,688 bytes · ${b.bankFree.toLocaleString()} spare</span></div>
            <div class="stat-row"><span>Vectors</span><span class="mono">RESET ${b.resetHex} · NMI ${b.nmiHex}</span></div>
          </div>
        </div>
        <div class="form-card">
          <h3>In-game controls</h3>
          <p class="sub">Title screen: press Start, A or B to begin.</p>
          <div class="kbd-list">
            ${p.type === 'platformer'
              ? `<b><kbd>D-pad</kbd> or joystick</b><span>Move left / right</span><b><kbd>A</kbd> or <kbd>B</kbd></b><span>Jump — hold for a higher jump; land on enemies to stomp them</span><b><kbd>X</kbd></b><span>Hold to run faster and jump slightly higher</span><b><kbd>Y</kbd></b><span>Fire a bullet after collecting a Blaster power-up</span><b><kbd>Start</kbd></b><span>Start or replay</span>`
              : `<b><kbd>D-pad</kbd> or joystick</b><span>Fly · lasers fire automatically</span><b><kbd>Start</kbd></b><span>Start or replay</span>`}
          </div>
          <p class="hint small" style="margin-top:10px">Bluetooth &amp; USB controllers: pair your pad (Xbox, DualSense, Switch Pro or any standard gamepad), open it in <b>Test in browser</b> or the desktop app and press a button on the pad — the emulator maps the D-pad, analog joystick, face buttons, shoulders and Start for you.</p>
        </div>
      </div>

      <div class="stack">
        <div class="form-card">
          <h3>Pre-flight checks</h3>
          <p class="sub">${warnings.length ? `${warnings.length} thing${warnings.length === 1 ? '' : 's'} worth a look — the ROM still builds.` : 'Everything looks good. Ready to play.'}</p>
          <div class="checklist">${warningHtml}${checksHtml}</div>
        </div>
        <div class="form-card">
          <h3>How to play it</h3>
          <ol class="steps-list" style="margin-top:10px">
            <li><b>Download</b> the .sfc file with the gold button above.</li>
            <li><b>Open your SNES emulator</b> and load the file (File → Open ROM, or share it to SNES9x EX+ on a phone).</li>
            <li><b>Press Start, A or B</b> on the title screen to begin.</li>
            <li><b>Flash cartridge:</b> copy the .sfc to the root of the SD card and pick it from the menu — no patching or headers needed.</li>
          </ol>
          <p class="hint small" style="margin-top:12px">Sound effects and music are generated by a small SPC700 driver built into the ROM — toggle them in Settings before exporting.</p>
        </div>
      </div>
    </div>
  </div></div></div>`;

  $('#btnExportRom').addEventListener('click', () => {
    saveBytes(built.bytes, built.fileName);
    toast(`${built.fileName} downloaded`);
  });
  $('#btnTestRom').addEventListener('click', () => openEmulatorModal(built));
}

// ---------------------------------------------------------------------------
// Gamepad detection (Bluetooth / USB controllers, via the Gamepad API)
// ---------------------------------------------------------------------------
function connectedGamepads() {
  try {
    if (typeof navigator.getGamepads !== 'function') return [];
    return Array.from(navigator.getGamepads()).filter(Boolean);
  } catch (e) { return []; }
}
function gamepadPolicyAllows() {
  try {
    const policy = document.permissionsPolicy || document.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      if (policy.allowsFeature('gamepad')) return true;
      // Only trust a blocking answer when the studio really is inside an embed.
      return window.top === window;
    }
  } catch (e) { /* not exposed */ }
  return true;
}
function friendlyGamepadName(id) {
  let name = String(id || 'Gamepad').trim();
  name = name.replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '');
  name = name.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (/^standard gamepad$/i.test(name)) name = 'Standard gamepad';
  if (!name) name = 'Gamepad';
  return name.length > 44 ? `${name.slice(0, 43)}…` : name;
}
function gamepadStatus() {
  const pads = connectedGamepads();
  if (pads.length) {
    const names = [...new Set(pads.map(p => friendlyGamepadName(p.id)))];
    return { connected: true, text: `Controller ready: ${names.join(' / ')}${pads.length > 1 ? ` (${pads.length} connected)` : ''}` };
  }
  if (typeof navigator.getGamepads !== 'function') return { connected: false, text: 'No gamepad support in this browser' };
  if (!gamepadPolicyAllows()) return { connected: false, blocked: true, text: 'Controllers blocked in this embed — open in a new tab for Bluetooth pads' };
  return { connected: false, text: 'No controller — pair a Bluetooth pad, then press a button on it' };
}

function isTouchDevice() {
  try {
    return (navigator.maxTouchPoints || 0) > 0
      || ('ontouchstart' in window)
      || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  } catch (e) { return false; }
}

function buildEmulatorDoc(built, gameUrl, touchMode = false) {
  const title = String(built.info.displayTitle || 'SNES Game').replace(/[^A-Za-z0-9 _-]/g, ' ').trim() || 'SNES Game';
  const gameId = Math.floor(Math.random() * 2000000000);
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${escapeHtml(title)} — SNES</title>
<style>html,body{margin:0;width:100%;height:100%;background:#05060f;overflow:hidden}#game{width:100%;height:100%}${touchMode ? '#game .ejs_virtualGamepad_parent{display:none !important}' : ''}</style>
</head><body><div id="game"></div>
<script>
(function () {
  function post(type, extra) {
    try { parent.postMessage(Object.assign({ type: type }, extra || {}), '*'); } catch (e) {}
  }
  window.addEventListener('error', function (e) {
    post('sgm-emulator-error', { message: String((e && e.message) || 'The emulator failed to load.') });
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    post('sgm-emulator-error', { message: String((r && r.message) || r || 'The emulator failed to start.') });
  });
  window.EJS_player = '#game';
  window.EJS_core = 'snes';
  window.EJS_gameUrl = ${JSON.stringify(gameUrl)};
  window.EJS_gameName = ${JSON.stringify(title)};
  window.EJS_pathtodata = 'https://cdn.emulatorjs.org/stable/data/';
  window.EJS_startOnLoaded = false;
  window.EJS_startButtonName = ${JSON.stringify('Play ' + title)};
  window.EJS_backgroundColor = '#05060f';
  window.EJS_color = '#7c5cff';
  window.EJS_volume = 0.5;
  window.EJS_askBeforeExit = false;
  window.EJS_gameID = ${gameId};
  ${touchMode ? `window.EJS_defaultOptions = { 'virtual-gamepad': 'disabled' };
  window.EJS_Buttons = { fullscreen: false };` : ''}
  window.EJS_ready = function () {
    ${touchMode ? `try {
      var eu = window.EJS_emulator;
      if (eu) {
        if (eu.frontend) {
          eu.frontend.showVirtualGamepad = function () {
            if (this.virtualGamepad) {
              this.virtualGamepad.style.display = 'none';
              this.virtualGamepad.style.pointerEvents = 'none';
            }
          };
        }
        if (eu.virtualGamepad) {
          eu.virtualGamepad.style.display = 'none';
          eu.virtualGamepad.style.pointerEvents = 'none';
        }
      }
    } catch (e) {}` : ''}
    post('sgm-emulator-ready');
  };
  window.EJS_onGameStart = function () {
    ${touchMode ? `try {
      var emu = window.EJS_emulator;
      if (emu && emu.virtualGamepad) {
        emu.virtualGamepad.style.display = 'none';
        emu.virtualGamepad.style.pointerEvents = 'none';
      }
    } catch (e) {}` : ''}
    if (window.__sgmFlushInput) window.__sgmFlushInput();
    post('sgm-emulator-started');
  };
})();
</script>
<script>
// Map a connected controller's analog joystick to the SNES D-pad so the hero
// can be moved with the stick as well as the D-pad.
(function () {
  var held = { 4: 0, 5: 0, 6: 0, 7: 0 };
  var state = { up: false, down: false, left: false, right: false };
  var PRESS = 0.5, RELEASE = 0.35;
  function send(gm, idx, value) {
    if (held[idx] === value) return;
    held[idx] = value;
    try { gm.simulateInput(0, idx, value); } catch (e) {}
  }
  function releaseAll(gm) {
    send(gm, 4, 0);
    send(gm, 5, 0);
    send(gm, 6, 0);
    send(gm, 7, 0);
  }
  setInterval(function () {
    var ejs = window.EJS_emulator;
    if (!ejs || !ejs.gameManager) {
      for (var k in held) held[k] = 0;
      state.up = state.down = state.left = state.right = false;
      return;
    }
    var gm = ejs.gameManager;
    if (!ejs.started) {
      state.up = state.down = state.left = state.right = false;
      releaseAll(gm);
      return;
    }
    var front = ejs.frontend;
    var menuOpen = false;
    try {
      menuOpen = !!(front && ((front.isSettingsMenuOpen && front.isSettingsMenuOpen()) || (front.isPopupOpen && front.isPopupOpen())));
    } catch (e) {}
    var gp = null;
    try {
      var list = navigator.getGamepads ? navigator.getGamepads() : [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].axes && list[i].axes.length >= 2) { gp = list[i]; break; }
      }
    } catch (e) {}
    if (menuOpen || !gp) {
      state.up = state.down = state.left = state.right = false;
      releaseAll(gm);
      return;
    }
    var x = gp.axes[0] || 0, y = gp.axes[1] || 0;
    state.left = state.left ? x < -RELEASE : x < -PRESS;
    state.right = state.right ? x > RELEASE : x > PRESS;
    state.up = state.up ? y < -RELEASE : y < -PRESS;
    state.down = state.down ? y > RELEASE : y > PRESS;
    send(gm, 4, state.up ? 1 : 0);
    send(gm, 5, state.down ? 1 : 0);
    send(gm, 6, state.left ? 1 : 0);
    send(gm, 7, state.right ? 1 : 0);
  }, 16);
})();
</script>
<script>
// On-screen pad and buttons in the builder send their presses into the emulator.
(function () {
  var pending = {};
  function apply(d) {
    var ejs = window.EJS_emulator;
    if (!ejs || !ejs.started || !ejs.gameManager) return false;
    try { ejs.gameManager.simulateInput(0, Number(d.button) | 0, d.value ? 1 : 0); } catch (e) {}
    return true;
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.type !== 'sgm-input') return;
    var key = Number(d.button) | 0;
    if (apply(d)) delete pending[key];
    else pending[key] = d.value ? 1 : 0;
  });
  window.__sgmFlushInput = function () {
    var keys = Object.keys(pending);
    for (var i = 0; i < keys.length; i++) {
      var d = { button: Number(keys[i]), value: pending[keys[i]] };
      if (apply(d)) delete pending[keys[i]];
    }
  };
})();
</script>
<script src="https://cdn.emulatorjs.org/stable/data/loader.js" onerror="parent.postMessage({ type: 'sgm-emulator-error', message: 'The emulator script could not be loaded.' }, '*')"></script>
</body></html>`;
}

function closeEmulatorModal() {
  if (emulatorMsgHandler) { window.removeEventListener('message', emulatorMsgHandler); emulatorMsgHandler = null; }
  if (emulatorTouchRelease) { emulatorTouchRelease(); emulatorTouchRelease = null; }
  if (emulatorPadTimer) { clearInterval(emulatorPadTimer); emulatorPadTimer = null; }
  for (const [ev, fn] of emulatorPadListeners) window.removeEventListener(ev, fn);
  emulatorPadListeners = [];
  if (emulatorModal) { emulatorModal.remove(); emulatorModal = null; }
  if (emulatorBlobUrl) { URL.revokeObjectURL(emulatorBlobUrl); emulatorBlobUrl = null; }
  document.body.style.overflow = '';
}

function openEmulatorModal(built) {
  closeEmulatorModal();
  const touchMode = isTouchDevice();
  const wrap = document.createElement('div');
  wrap.className = `modal-backdrop${touchMode ? ' touch-play-backdrop' : ''}`;
  wrap.innerHTML = `<div class="modal${touchMode ? ' touch-play' : ''}" role="dialog" aria-modal="true" aria-label="In-browser SNES emulator">
    <div class="modal-head">
      <span class="badge green">Test</span>
      <h3>${escapeHtml(built.info.displayTitle)} — ${built.testLabel ? `${escapeHtml(built.testLabel)} test` : 'test'}</h3>
      <button class="btn btn-sm" id="btnCloseEmu">Close</button>
    </div>
    <div class="modal-body">
      <iframe id="emuFrame" title="SNES emulator" allow="autoplay; fullscreen; gamepad" allowfullscreen></iframe>
      <div class="emulator-loading" id="emuLoading">
        <div class="spinner"></div>
        <p id="emuMsg" style="max-width:420px">Loading the in-browser SNES core for <b>${escapeHtml(built.fileName)}</b>…</p>
        <span class="hint small" style="max-width:420px">${touchMode
          ? 'First launch downloads the EmulatorJS snes9x core. Tap <b>Play</b> when the emulator appears, then use the on-screen pad and buttons below the game.'
          : 'First launch downloads the EmulatorJS snes9x core. Tap <b>Play</b> when the emulator appears. Bluetooth and USB gamepads work too — pair your pad, then press any button on it.'}</span>
      </div>
    </div>
    ${touchMode ? `<div class="touch-controls" id="emuTouch" aria-label="On-screen game controls">
      <div class="tc-dpad" id="tcDpad" role="group" aria-label="Directional pad">
        <span class="tc-dpad-h"></span><span class="tc-dpad-v"></span><span class="tc-dpad-hub"></span>
        <span class="tc-dpad-arrow up"></span><span class="tc-dpad-arrow down"></span><span class="tc-dpad-arrow left"></span><span class="tc-dpad-arrow right"></span>
      </div>
      <div class="tc-mid">
        <button type="button" class="tc-pill" data-tc-btn="3">Start</button>
        <button type="button" class="tc-pill" data-tc-btn="2">Select</button>
      </div>
      <div class="tc-face" role="group" aria-label="Face buttons">
        <button type="button" class="tc-face-btn tc-x" data-tc-btn="9" aria-label="X button">X</button>
        <button type="button" class="tc-face-btn tc-y" data-tc-btn="1" aria-label="Y button">Y</button>
        <button type="button" class="tc-face-btn tc-a" data-tc-btn="8" aria-label="A button">A</button>
        <button type="button" class="tc-face-btn tc-b" data-tc-btn="0" aria-label="B button">B</button>
      </div>
    </div>` : ''}
    <div class="modal-foot">
      <span>${touchMode
        ? 'In-browser play: EmulatorJS · snes9x core · on-screen pad and buttons — D-pad move · A/B jump · X run · Y fire · Start'
        : 'In-browser play: EmulatorJS · snes9x core · D-pad or joystick move · A/B jump · X run · Y fire · Start — keyboard, USB or Bluetooth pad'}</span>
      <span class="gamepad-status" id="emuGamepad"><span class="gamepad-dot"></span><span id="emuGamepadText">Checking for controllers…</span><button class="gamepad-popout" id="emuPopout" type="button">Open in new tab</button></span>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  emulatorModal = wrap;
  document.body.style.overflow = 'hidden';

  wrap.querySelector('#btnCloseEmu').addEventListener('click', closeEmulatorModal);
  wrap.addEventListener('click', (e) => { if (e.target === wrap) closeEmulatorModal(); });

  const frame = wrap.querySelector('#emuFrame');
  const loading = wrap.querySelector('#emuLoading');
  const msg = wrap.querySelector('#emuMsg');
  const spin = wrap.querySelector('.spinner');
  let ready = false;
  const finish = () => {
    if (ready) return;
    ready = true;
    loading.style.display = 'none';
  };
  emulatorMsgHandler = (ev) => {
    if (!emulatorModal || ev.source !== frame.contentWindow) return;
    const d = ev.data || {};
    if (d.type === 'sgm-emulator-ready' || d.type === 'sgm-emulator-started') finish();
    else if (d.type === 'sgm-emulator-error' && !ready) {
      spin.style.display = 'none';
      msg.textContent = `Could not start the browser emulator (${d.message || 'load error'}). Check your internet connection, or download the .sfc file and open it in Snes9x, bsnes or RetroArch.`;
    }
  };
  window.addEventListener('message', emulatorMsgHandler);

  // On-screen pad and buttons for phones: send button presses into the emulator.
  const touchHeld = new Set();
  const sendTouchInput = (button, down) => {
    const key = Number(button) | 0;
    if (touchHeld.has(key) === !!down) return;
    if (down) touchHeld.add(key); else touchHeld.delete(key);
    try {
      if (frame.contentWindow) frame.contentWindow.postMessage({ type: 'sgm-input', button: key, value: down ? 1 : 0 }, '*');
    } catch (e) {}
  };
  let touchResetUi = () => {};
  const touchPad = wrap.querySelector('#emuTouch');
  if (touchPad) {
    const dpad = touchPad.querySelector('#tcDpad');
    const dpadState = { up: false, down: false, left: false, right: false };
    const applyDpad = (next) => {
      for (const dir of ['up', 'down', 'left', 'right']) {
        if (dpadState[dir] === next[dir]) continue;
        dpadState[dir] = next[dir];
        dpad.classList.toggle(`pressed-${dir}`, next[dir]);
      }
      sendTouchInput(4, next.up);
      sendTouchInput(5, next.down);
      sendTouchInput(6, next.left);
      sendTouchInput(7, next.right);
    };
    const clearDpad = () => applyDpad({ up: false, down: false, left: false, right: false });
    const trackDpadAt = (clientX, clientY) => {
      const rect = dpad.getBoundingClientRect();
      const radius = Math.max(1, Math.min(rect.width, rect.height) / 2);
      const nx = (clientX - (rect.left + rect.width / 2)) / radius;
      const ny = (clientY - (rect.top + rect.height / 2)) / radius;
      const center = Math.hypot(nx, ny) < 0.2;
      const t = 0.26;
      applyDpad({
        up: !center && ny < -t,
        down: !center && ny > t,
        left: !center && nx < -t,
        right: !center && nx > t,
      });
    };
    // Touch events track each finger by its identifier, so holding the D-pad
    // while pressing run, jump and fire all at once works reliably.
    let dpadTouchId = null;
    const touchById = (list, id) => {
      for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
      return null;
    };
    dpad.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (dpadTouchId !== null) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      dpadTouchId = touch.identifier;
      trackDpadAt(touch.clientX, touch.clientY);
    }, { passive: false });
    dpad.addEventListener('touchmove', (e) => {
      if (dpadTouchId === null) return;
      const touch = touchById(e.touches, dpadTouchId) || touchById(e.changedTouches, dpadTouchId);
      if (!touch) return;
      e.preventDefault();
      trackDpadAt(touch.clientX, touch.clientY);
    }, { passive: false });
    const endDpadTouch = (e) => {
      if (dpadTouchId === null || !touchById(e.changedTouches, dpadTouchId)) return;
      dpadTouchId = null;
      clearDpad();
    };
    dpad.addEventListener('touchend', endDpadTouch, { passive: false });
    dpad.addEventListener('touchcancel', endDpadTouch, { passive: false });

    // Mouse and pen input use pointer events (touch is handled above).
    let dpadPointer = null;
    const endDpadPointer = (e) => {
      if (e.pointerId !== dpadPointer) return;
      dpadPointer = null;
      clearDpad();
    };
    dpad.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || dpadPointer !== null) return;
      e.preventDefault();
      dpadPointer = e.pointerId;
      try { dpad.setPointerCapture(e.pointerId); } catch (err) {}
      trackDpadAt(e.clientX, e.clientY);
    });
    dpad.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || e.pointerId !== dpadPointer) return;
      e.preventDefault();
      trackDpadAt(e.clientX, e.clientY);
    });
    dpad.addEventListener('pointerup', endDpadPointer);
    dpad.addEventListener('pointercancel', endDpadPointer);
    dpad.addEventListener('lostpointercapture', endDpadPointer);

    const resets = [];
    touchPad.querySelectorAll('[data-tc-btn]').forEach(btn => {
      const code = Number(btn.dataset.tcBtn) | 0;
      const activeTouches = new Set();
      let pointerDown = false;
      const press = () => {
        btn.classList.add('pressed');
        sendTouchInput(code, true);
      };
      const release = () => {
        btn.classList.remove('pressed');
        sendTouchInput(code, false);
      };
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) activeTouches.add(e.changedTouches[i].identifier);
        if (activeTouches.size) press();
      }, { passive: false });
      const endTouch = (e) => {
        let ended = false;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (activeTouches.delete(e.changedTouches[i].identifier)) ended = true;
        }
        if (ended && !activeTouches.size && !pointerDown) release();
      };
      btn.addEventListener('touchend', endTouch, { passive: false });
      btn.addEventListener('touchcancel', endTouch, { passive: false });
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') return;
        e.preventDefault();
        pointerDown = true;
        try { btn.setPointerCapture(e.pointerId); } catch (err) {}
        press();
      });
      const endPointer = (e) => {
        if (e.pointerType === 'touch' || !pointerDown) return;
        pointerDown = false;
        if (!activeTouches.size) release();
      };
      btn.addEventListener('pointerup', endPointer);
      btn.addEventListener('pointercancel', endPointer);
      btn.addEventListener('lostpointercapture', endPointer);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
      resets.push(() => {
        activeTouches.clear();
        pointerDown = false;
        btn.classList.remove('pressed');
      });
    });

    // Stop iOS from scrolling or zooming the page while the pad is in use.
    touchPad.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    touchPad.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    touchResetUi = () => {
      dpadTouchId = null;
      dpadPointer = null;
      clearDpad();
      for (const reset of resets) reset();
    };
  }
  emulatorTouchRelease = () => {
    for (const key of Array.from(touchHeld)) sendTouchInput(key, false);
    touchResetUi();
  };
  const onTouchBlur = () => { if (emulatorTouchRelease) emulatorTouchRelease(); };
  window.addEventListener('blur', onTouchBlur);
  emulatorPadListeners.push(['blur', onTouchBlur]);

  const padBox = wrap.querySelector('#emuGamepad');
  const padText = wrap.querySelector('#emuGamepadText');
  const popout = wrap.querySelector('#emuPopout');
  popout.addEventListener('click', () => {
    try { window.open(location.href, '_blank', 'noopener'); } catch (e) { /* ignore */ }
  });
  const refreshGamepad = () => {
    if (!emulatorModal || emulatorModal !== wrap) return;
    const s = gamepadStatus();
    if (touchMode && !s.connected) { s.blocked = false; s.text = 'On-screen pad and buttons ready'; }
    padText.textContent = s.text;
    padBox.classList.toggle('connected', s.connected);
    padBox.classList.toggle('blocked', !!s.blocked);
  };
  refreshGamepad();
  emulatorPadTimer = setInterval(refreshGamepad, 600);
  const onPadChange = () => refreshGamepad();
  window.addEventListener('gamepadconnected', onPadChange);
  window.addEventListener('gamepaddisconnected', onPadChange);
  emulatorPadListeners.push(['gamepadconnected', onPadChange], ['gamepaddisconnected', onPadChange]);

  try {
    emulatorBlobUrl = URL.createObjectURL(new Blob([built.bytes], { type: 'application/octet-stream' }));
    frame.srcdoc = buildEmulatorDoc(built, emulatorBlobUrl, touchMode);
  } catch (e) {
    spin.style.display = 'none';
    msg.textContent = 'Could not prepare the ROM for the browser emulator. Download the .sfc file and use a desktop emulator.';
    return;
  }

  setTimeout(() => {
    if (ready || !emulatorModal || emulatorModal !== wrap) return;
    msg.textContent = 'Still loading the SNES core… This can take a little longer on a slow connection. You can close this window and download the ROM file instead.';
  }, 12000);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function init() {
  loadStore();
  const importInput = document.getElementById('importFile');
  if (importInput) importInput.addEventListener('change', () => handleProjectImportFile(importInput));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && emulatorModal) closeEmulatorModal(); });
  window.addEventListener('beforeunload', () => { clearTimeout(saveTimer); persistNow(); });
  renderHome();
}

init();
