// Binary encoders that turn the studio's editable art and levels into SNES data.

import { FONT_ORDER, HEART_GLYPH, FONT_TILE_COUNT, glyphFor } from '../font.js';
import { MOVING_CLOUD_TILE, COIN_BLOCK_TILE, SPIKES_TILE } from '../art.js';

export const BG_TILES_WORDS = 0x1000;   // 256 tiles (4bpp) at VRAM $0000 — 64 16x16 meta tiles
export const SPR_TILES_WORDS = 0x1000;  // 256 tiles (4bpp) at VRAM $4000 — 64 16x16 sprites
export const FONT_TILES_WORDS = 0x0400; // 64 tiles (4bpp) at VRAM $5000
export const TILEMAP_WORD = 0x2000;

// 16x16 meta tiles are packed 8 across in 16x16-tile blocks (8x8 hardware tiles).
export function metaTileTopLeft(t) {
  return ((t >> 3) & 7) * 32 + (t & 7) * 2;
}
// 16x16 sprites use the same packing inside the object character table.
export function spriteTileTopLeft(i) {
  return ((i >> 3) & 7) * 32 + (i & 7) * 2;
}
export function buildSpriteTileTable() {
  const a = new Array(64).fill(0);
  for (let i = 0; i < 64; i++) a[i] = spriteTileTopLeft(i);
  return a;
}

export function encodeTile8(pixels, ox = 0, oy = 0, stride = 16) {
  const out = new Uint8Array(32);
  for (let y = 0; y < 8; y++) {
    let p0 = 0, p1 = 0, p2 = 0, p3 = 0;
    for (let x = 0; x < 8; x++) {
      const c = (pixels[(oy + y) * stride + ox + x] | 0) & 15;
      const bit = 0x80 >> x;
      if (c & 1) p0 |= bit;
      if (c & 2) p1 |= bit;
      if (c & 4) p2 |= bit;
      if (c & 8) p3 |= bit;
    }
    out[y * 2] = p0; out[y * 2 + 1] = p1;
    out[16 + y * 2] = p2; out[16 + y * 2 + 1] = p3;
  }
  return out;
}

export function buildBgTiles(tiles) {
  const out = new Uint8Array(256 * 32);
  for (let t = 0; t < 64 && t < tiles.length; t++) {
    // The moving-cloud block is animated as a drifting sprite, so its static BG
    // tile is left transparent and the cloud sprite does the drawing at runtime.
    const px = t === MOVING_CLOUD_TILE ? new Uint8Array(256) : tiles[t].pixels;
    const base = metaTileTopLeft(t);
    const put = (tileIndex, ox, oy) => out.set(encodeTile8(px, ox, oy, 16), tileIndex * 32);
    put(base, 0, 0);
    put(base + 1, 8, 0);
    put(base + 16, 0, 8);
    put(base + 17, 8, 8);
  }
  return out;
}

// 4 blocks in the order the platformer engine DMAs into tile 7's VRAM slot.
function encodeMetaTileBlocks(pixels) {
  const out = new Uint8Array(128);
  out.set(encodeTile8(pixels, 0, 0, 16), 0);
  out.set(encodeTile8(pixels, 8, 0, 16), 32);
  out.set(encodeTile8(pixels, 0, 8, 16), 64);
  out.set(encodeTile8(pixels, 8, 8, 16), 96);
  return out;
}

// Two animation frames for the Spikes tile: the painted frame is popped up;
// the down frame compresses everything above the base into three short nubs.
export function buildSpikeFrames(tiles) {
  const tile = tiles[SPIKES_TILE];
  const src = tile && tile.pixels ? tile.pixels : new Uint8Array(256);
  const down = new Uint8Array(256);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const c = src[y * 16 + x] | 0;
    if (!c) continue;
    const dy = y >= 13 ? y : 10 + Math.floor(y * 3 / 13);
    down[dy * 16 + x] = c;
  }
  return { up: encodeMetaTileBlocks(src), down: encodeMetaTileBlocks(down) };
}

export function buildSpriteTiles(sprites) {
  const count = Math.max(1, Math.min(64, sprites ? sprites.length : 0));
  const rows = Math.ceil(count / 8);
  const out = new Uint8Array(rows * 32 * 32);
  for (let i = 0; i < count; i++) {
    const px = sprites[i] ? sprites[i].pixels : new Uint8Array(256);
    const base = spriteTileTopLeft(i);
    const put = (tileIndex, ox, oy) => out.set(encodeTile8(px, ox, oy, 16), tileIndex * 32);
    put(base, 0, 0);
    put(base + 1, 8, 0);
    put(base + 16, 0, 8);
    put(base + 17, 8, 8);
  }
  return out;
}

export function buildFontTiles() {
  const out = new Uint8Array(FONT_TILE_COUNT * 32);
  const putGlyph = (idx, rows) => {
    // 5x7 glyph sits at x=1..5, y=0..6. A one-pixel drop shadow (palette colour 4)
    // keeps text readable over bright skies and busy backgrounds.
    const grid = new Uint8Array(64);
    for (let y = 0; y < 7; y++) {
      const row = rows[y] || '.....';
      for (let x = 0; x < 5; x++) if (row[x] === '#') grid[y * 8 + (x + 1)] = 1;
    }
    const shaded = grid.slice();
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      if (grid[y * 8 + x] !== 1) continue;
      const nx = x + 1, ny = y + 1;
      if (nx < 8 && ny < 8 && grid[ny * 8 + nx] === 0) shaded[ny * 8 + nx] = 4;
    }
    const px = new Uint8Array(256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px[y * 16 + x] = shaded[y * 8 + x];
    out.set(encodeTile8(px, 0, 0, 16), idx * 32);
  };
  for (let i = 0; i < FONT_ORDER.length; i++) {
    putGlyph(i, glyphFor(FONT_ORDER[i]));
  }
  putGlyph(HEART_GLYPH, glyphFor('\u2665'));
  // Tiles 50 and 51: 8x8 projectile sprites used by the shoot 'em up engine.
  const putPattern = (idx, rows) => {
    const px = new Uint8Array(256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const ch = rows[y][x];
      px[y * 16 + x] = ch === '.' ? 0 : parseInt(ch, 16);
    }
    out.set(encodeTile8(px, 0, 0, 16), idx * 32);
  };
  putPattern(50, [
    '........',
    '..0AA0..',
    '..A11A..',
    '..A11A..',
    '..A11A..',
    '..A11A..',
    '..0AA0..',
    '........',
  ]);
  putPattern(51, [
    '........',
    '..9999..',
    '.988889.',
    '.981189.',
    '.981189.',
    '.988889.',
    '..9999..',
    '........',
  ]);
  // Tiles 52 and 53: boss health bar segments (filled and empty).
  putPattern(52, [
    '44444444',
    '41111114',
    '41111114',
    '41111114',
    '41111114',
    '41111114',
    '41111114',
    '44444444',
  ]);
  putPattern(53, [
    '44444444',
    '44444444',
    '44444444',
    '44444444',
    '44444444',
    '44444444',
    '44444444',
    '44444444',
  ]);
  // Tile 54: bomber bomb.
  putPattern(54, [
    '......6.',
    '.....6..',
    '..5555..',
    '.544445.',
    '.541145.',
    '.544445.',
    '..5555..',
    '........',
  ]);
  return out;
}

function screenWord(out, wordIndex, value) {
  out[wordIndex * 2] = value & 0xFF;
  out[wordIndex * 2 + 1] = (value >> 8) & 0xFF;
}

// Platformer: column-major map of 4bpp tile ids, one byte per cell. The engine
// streams one column at a time into a 32-column VRAM ring as the camera scrolls.
export function buildTilemapPlatformer(level) {
  const cols = level.cols, rows = level.rows;
  const out = new Uint8Array(cols * rows);
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      out[c * rows + r] = (level.tiles[r * cols + c] | 0) & 63;
    }
  }
  return out;
}

// Shmup: 32x32 meta-tile map; the painted 16x16 pattern repeats seamlessly.
export function buildTilemapShmup(level) {
  const out = new Uint8Array(32 * 32 * 2);
  for (let r = 0; r < 32; r++) {
    for (let c = 0; c < 32; c++) {
      const t = level.tiles[(r & 15) * 16 + (c & 15)] | 0;
      screenWord(out, r * 32 + c, metaTileTopLeft(t) & 0x3FF);
    }
  }
  return out;
}

export const COIN_BLOCK_COINS = 5; // coins each Coin Block gives before it runs dry

export function buildCollision(project, level) {
  const L = level || project.levels[0];
  const cols = L.cols, rows = L.rows;
  const out = new Uint8Array(cols * rows);
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const t = L.tiles[r * cols + c] | 0;
      const def = project.tiles[t] || {};
      // Collision bits: 1 solid, 2 hazard, 4 coin block; bits 3-6 count the
      // coins a coin block has left; bit 7 marks animated Spikes (deadly only
      // while popped up).
      const coinBlock = t === COIN_BLOCK_TILE ? (5 | (COIN_BLOCK_COINS << 3)) : 0;
      const spike = t === SPIKES_TILE ? 0x80 : 0;
      out[c * rows + r] = spike | coinBlock | (def.solid ? 1 : 0) | (def.hazard ? 2 : 0);
    }
  }
  return out;
}

// Platformer marker behaviour configs (packed into the spawn record's extra word).
export const PLATFORMER_MARKER_DEFAULTS = {
  platform: { axis: 0, dist: 3, speed: 1 },
  spring: { power: 1 },
  turret: { face: 1, rate: 1 },
};
const PLATFORMER_MARKER_KEYS = { 7: 'platform', 8: 'spring', 9: 'turret' };
export function platformerMarkerKey(type) { return PLATFORMER_MARKER_KEYS[type | 0] || null; }
function markerInt(v, lo, hi, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.trunc(n))) : fallback;
}
export function normalizePlatformerMarkerProps(key, raw) {
  const d = PLATFORMER_MARKER_DEFAULTS[key];
  if (!d) return null;
  const r = raw && typeof raw === 'object' ? raw : {};
  if (key === 'platform') {
    return {
      axis: markerInt(r.axis, 0, 1, d.axis),
      dist: markerInt(r.dist, 1, 6, d.dist),
      speed: markerInt(r.speed, 0, 2, d.speed),
    };
  }
  if (key === 'spring') return { power: markerInt(r.power, 0, 2, d.power) };
  return {
    face: markerInt(r.face, 0, 2, d.face),
    rate: markerInt(r.rate, 0, 2, d.rate),
  };
}
export function packPlatformerMarkerExtra(key, raw) {
  const props = normalizePlatformerMarkerProps(key, raw);
  if (!props) return 0;
  if (key === 'platform') return (props.dist & 0x0F) | ((props.axis & 1) << 4) | ((props.speed & 3) << 5);
  if (key === 'spring') return props.power & 3;
  if (key === 'turret') return (props.face & 3) | ((props.rate & 3) << 2);
  return 0;
}

// Spawn table records are 8 bytes: type(2), x(2), y(2), extra(2); type 0 ends it.
export function buildPlatformerSpawns(project, level) {
  const recs = [];
  const L = level || project.levels[0];
  const cols = L.cols, rows = L.rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const type = L.entities[idx] | 0;
      if (!type) continue;
      const key = platformerMarkerKey(type);
      const extra = key && L.entityProps ? packPlatformerMarkerExtra(key, L.entityProps[idx]) : 0;
      recs.push({ type, x: c * 16, y: r * 16, extra });
    }
  }
  const out = [];
  let count = 0;
  for (const rec of recs) {
    // Keep enough room for a trailing terminator; allow 127 entity markers total.
    if (count >= 127) break;
    out.push(rec.type & 0xFF, 0, rec.x & 0xFF, (rec.x >> 8) & 0xFF, rec.y & 0xFF, (rec.y >> 8) & 0xFF, rec.extra & 0xFF, (rec.extra >> 8) & 0xFF);
    count++;
  }
  out.push(0, 0, 0, 0, 0, 0, 0, 0);
  return { bytes: Uint8Array.from(out), count, truncated: recs.length > 127, order: recs.slice(0, 127) };
}

// Moving-cloud positions: 16 records of x(2), y(2) in pixels; x = $FFFF ends the list.
export function buildPlatformerClouds(level) {
  const L = level;
  const cols = L.cols, rows = L.rows;
  const spots = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((L.tiles[r * cols + c] | 0) === MOVING_CLOUD_TILE) spots.push({ x: c * 16, y: r * 16 });
    }
  }
  const out = [];
  for (let i = 0; i < 16; i++) {
    if (i < spots.length) out.push(spots[i].x & 0xFF, (spots[i].x >> 8) & 0xFF, spots[i].y & 0xFF, (spots[i].y >> 8) & 0xFF);
    else out.push(0xFF, 0xFF, 0x00, 0x00);
  }
  return { bytes: Uint8Array.from(out), count: Math.min(spots.length, 16), truncated: spots.length > 16 };
}

// Shmup wave records: type(2), x(2), trigger distance(2), extra(2); type 0 ends it.
export function buildShmupWaves(project, level) {
  const recs = [];
  const L = level || project.levels[0];
  for (let r = 0; r < 16; r++) {
    for (let c = 0; c < 16; c++) {
      const type = L.entities[r * 16 + c] | 0;
      if (!type) continue;
      const x = Math.max(0, Math.min(240, c * 16));
      recs.push({ type, x, dist: r * 96, row: r, col: c });
    }
  }
  const MAX = 48;
  const out = [];
  for (let i = 0; i < Math.min(recs.length, MAX); i++) {
    const rec = recs[i];
    out.push(rec.type & 0xFF, 0, rec.x & 0xFF, (rec.x >> 8) & 0xFF, rec.dist & 0xFF, (rec.dist >> 8) & 0xFF, 0, 0);
  }
  out.push(0, 0, 0, 0, 0, 0, 0, 0); // at least one terminator record
  return { bytes: Uint8Array.from(out), count: Math.min(recs.length, MAX), truncated: recs.length > MAX, order: recs.slice(0, MAX) };
}

// Per-stage ROM layouts: tilemap + collision/spawn/cloud data live in banks 1
// and up. A 1 MiB (8 Mbit) LoROM has 31 stage banks, enough for 62 stages.
export const PLATFORMER_STAGE_STRIDE = 0x2C40; // tilemap $1400 + collision $1400 + spawns $0400 + clouds $0040
export const PLATFORMER_OFF_COLLISION = 0x1400;
export const PLATFORMER_OFF_SPAWNS = 0x2800;
export const PLATFORMER_OFF_CLOUDS = 0x2C00;
export const SHMUP_STAGE_STRIDE = 0x0988;      // tilemap $0800 + waves $0188

export function planStageLayout(count, stride) {
  const perBank = Math.floor(0x8000 / stride);
  const slots = [];
  for (let k = 0; k < count; k++) {
    slots.push({ bank: 1 + Math.floor(k / perBank), addr: 0x8000 + (k % perBank) * stride });
  }
  return slots;
}

export function encodePalette(hexColors) {
  const out = new Uint8Array(32);
  for (let i = 0; i < 16; i++) {
    const hex = normalizeHex(hexColors[i] || '#000000');
    const r = parseInt(hex.slice(1, 3), 16) >> 3;
    const g = parseInt(hex.slice(3, 5), 16) >> 3;
    const b = parseInt(hex.slice(5, 7), 16) >> 3;
    const w = (b << 10) | (g << 5) | r;
    out[i * 2] = w & 0xFF;
    out[i * 2 + 1] = (w >> 8) & 0xFF;
  }
  return out;
}

export function normalizeHex(s) {
  let h = String(s || '#000000').trim();
  if (h[0] !== '#') h = '#' + h;
  if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  if (!/^#[0-9a-fA-F]{6}$/.test(h)) return '#000000';
  return h.toLowerCase();
}

// Return ROM bytes formatted as .byte lines for the assembler.
export function dataLines(bytes, bytesPerLine = 16) {
  const lines = [];
  for (let i = 0; i < bytes.length; i += bytesPerLine) {
    const chunk = [];
    for (let j = i; j < Math.min(bytes.length, i + bytesPerLine); j++) chunk.push('$' + bytes[j].toString(16).padStart(2, '0'));
    lines.push('  .byte ' + chunk.join(','));
  }
  return lines;
}
