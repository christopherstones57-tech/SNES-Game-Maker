// Built-in 16-bit art: palettes, tiles, sprites and the two starter projects.

export const SIZE = 16;

export const BG_PALETTE_PLATFORMER = [
  '#6ec6ff', '#ffffff', '#b8e8ff', '#1a7a3a', '#3fcf5a', '#9be564', '#7a4a1e', '#b87333',
  '#e0a95a', '#5b6478', '#9aa5bd', '#d8e0f0', '#c8323c', '#f4c430', '#9b4dca', '#171a2b',
];

export const SPR_PALETTE_PLATFORMER = [
  '#000000', '#ffffff', '#c9d4e8', '#7c8aa8', '#3e4a66', '#141826', '#ffd166', '#f6a43a',
  '#ef476f', '#c9184a', '#4cc9f0', '#2a9df4', '#1d5fbf', '#7bd389', '#2fbf71', '#8e5bd9',
];

export const BG_PALETTE_SHMUP = [
  '#05060f', '#ffffff', '#7fe7ff', '#1b2a6b', '#2a47b8', '#5b6cf0', '#7a3bd1', '#b967ff',
  '#3b1e5e', '#1e3a4c', '#2c6e8f', '#6fd6c8', '#ffd166', '#ff8c42', '#e85d75', '#141b3d',
];

export const SPR_PALETTE_SHMUP = SPR_PALETTE_PLATFORMER.slice();
SPR_PALETTE_SHMUP[2] = '#bfe9ff';
SPR_PALETTE_SHMUP[3] = '#6f8fb8';
SPR_PALETTE_SHMUP[4] = '#2c3f66';

// ---------------------------------------------------------------------------
// Pixel helpers
// ---------------------------------------------------------------------------
export function blankPixels(color = 0) {
  return new Uint8Array(256).fill(color);
}
function px(p, x, y, c) {
  if (x < 0 || y < 0 || x >= 16 || y >= 16) return;
  p[y * 16 + x] = c;
}
function rect(p, x, y, w, h, c) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) px(p, xx, yy, c);
}
function ellipse(p, cx, cy, rx, ry, c) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy <= 1) px(p, x, y, c);
  }
}
function row(p, y, x1, x2, c) {
  for (let x = x1; x <= x2; x++) px(p, x, y, c);
}
function outline(p, c = 5, eight = false) {
  const src = p.slice();
  const dirs = eight
    ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
    : [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (src[y * 16 + x] !== 0) continue;
    if (dirs.some(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < 16 && ny < 16 && src[ny * 16 + nx] !== 0;
    })) p[y * 16 + x] = c;
  }
  return p;
}
function hash(x, y, seed = 1) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function hexRows(rows) {
  const p = new Uint8Array(256);
  for (let y = 0; y < 16; y++) {
    const r = (rows[y] || '').padEnd(16, '0');
    for (let x = 0; x < 16; x++) {
      const ch = r[x];
      p[y * 16 + x] = parseInt(ch, 16) || 0;
    }
  }
  return p;
}

// ---------------------------------------------------------------------------
// Platformer tiles (background palette indices 0-15)
// ---------------------------------------------------------------------------
function tileSky() {
  const p = blankPixels(0);
  // Soft dithered horizon glow so flat sky feels 16-bit.
  for (let y = 8; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (((x + y) % 4 === 0) || (y >= 12 && (x + y) % 2 === 0)) px(p, x, y, 2);
  }
  return p;
}
function tileGrass() {
  const p = blankPixels(7);
  const edge = [2, 1, 2, 1, 3, 2, 1, 2, 1, 2, 1, 3, 2, 1, 2, 1];
  for (let x = 0; x < 16; x++) {
    px(p, x, 0, 5);
    px(p, x, 1, x % 3 === 0 ? 5 : 4);
    for (let y = 2; y <= edge[x]; y++) px(p, x, y, y === edge[x] ? 3 : 4);
  }
  for (let y = 4; y < 16; y++) for (let x = 0; x < 16; x++) {
    const h = hash(x >> 1, y >> 1, 3);
    if (h > 0.82) px(p, x, y, 6);
    else if (h < 0.16) px(p, x, y, 8);
  }
  return p;
}
function tileDirt() {
  const p = blankPixels(7);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const h = hash(x >> 1, y >> 1, 7);
    if (h > 0.8) px(p, x, y, 6);
    else if (h < 0.18) px(p, x, y, 8);
    else if (h > 0.56 && h < 0.62) px(p, x, y, 13);
  }
  return p;
}
function tileBrick() {
  const p = blankPixels(6);
  for (let y = 0; y < 16; y++) {
    const by = y % 4;
    const off = (Math.floor(y / 4) % 2) * 4;
    for (let x = 0; x < 16; x++) {
      const bx = (x + off) % 8;
      if (by === 3 || bx === 7) { px(p, x, y, 6); continue; }
      px(p, x, y, 12);
      if (by === 0 || bx === 0) px(p, x, y, 8);
      if (by === 2 && bx > 0 && bx < 6) px(p, x, y, 9);
    }
  }
  return p;
}
function tileStone() {
  const p = blankPixels(9);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    const cut = (x + y === 2) || (x + y === 29) || (x === 15 - y) && (x === 1 || x === 14);
    if (edge) px(p, x, y, 15);
    else if (x === 1 || y === 1) px(p, x, y, 11);
    else if (x === 14 || y === 14) px(p, x, y, 10);
    else px(p, x, y, hash(x >> 1, y >> 1, 11) > 0.7 ? 10 : 9);
    if (cut) px(p, x, y, 10);
  }
  // chisel crack
  px(p, 7, 5, 10); px(p, 8, 6, 10); px(p, 8, 7, 15); px(p, 9, 8, 10);
  return p;
}
function tilePlatform() {
  const p = blankPixels(9);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px(p, x, y, y < 2 ? 11 : y < 4 ? 10 : y < 11 ? 9 : 15);
  row(p, 0, 0, 15, 11);
  row(p, 2, 0, 15, 15);
  for (let x = 0; x < 16; x += 4) { px(p, x, 5, 13); px(p, x + 2, 9, 15); }
  row(p, 12, 0, 15, 15);
  for (let x = 1; x < 16; x += 4) row(p, 13, x, x + 1, 10);
  return p;
}
function tileGold() {
  const p = blankPixels(13);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (x === 0 || y === 0 || x === 15 || y === 15) px(p, x, y, 15);
    else if (x === 1 || y === 1) px(p, x, y, 1);
    else if (x === 14 || y === 14) px(p, x, y, 8);
    else if (x === 2 || y === 2) px(p, x, y, 8);
  }
  // embossed star
  const star = ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '..XXX..', '.XX.XX.', 'XX...XX'];
  for (let sy = 0; sy < 7; sy++) for (let sx = 0; sx < 7; sx++) if (star[sy][sx] === 'X') px(p, 4 + sx, 4 + sy, (sx + sy) % 2 ? 1 : 8);
  px(p, 11, 3, 1); px(p, 3, 11, 8);
  return p;
}
function tileSpikes() {
  const p = blankPixels(0);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const local = x % 4;
    const top = local === 1 || local === 2 ? 3 : 6;
    if (y >= 13) px(p, x, y, y === 13 ? 11 : 9);
    if (y >= top && y < 13) {
      if (y === top || local === 0 || local === 3) px(p, x, y, 15);
      else px(p, x, y, local === 1 ? 11 : 10);
    }
  }
  for (let x = 0; x < 16; x++) px(p, x, 15, x % 2 ? 15 : 9);
  return p;
}
function tileGrate() {
  const p = blankPixels(9);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    const bar = x % 4 === 0 || y % 4 === 0;
    px(p, x, y, border ? 15 : bar ? 10 : 9);
    if ((x % 4 === 1 && y % 4 === 1)) px(p, x, y, 15);
    if ((x === 1 && y === 1) || (x === 13 && y === 1) || (x === 1 && y === 13) || (x === 13 && y === 13)) px(p, x, y, 13);
  }
  return p;
}
function tilePipe() {
  const p = blankPixels(0);
  for (let x = 2; x <= 13; x++) {
    for (let y = 0; y < 16; y++) {
      if (x === 2 || x === 13) px(p, x, y, 15);
      else if (x === 3) px(p, x, y, 5);
      else if (x === 4 || x === 5) px(p, x, y, 4);
      else if (x === 11) px(p, x, y, 3);
      else px(p, x, y, 4);
    }
  }
  // rim
  for (let x = 1; x <= 14; x++) {
    row(p, 0, x, x, 15); row(p, 4, x, x, 15);
    px(p, x, 1, x === 1 || x === 14 ? 15 : x <= 4 ? 5 : 4);
    px(p, x, 2, x === 1 || x === 14 ? 15 : x <= 4 ? 4 : 3);
    px(p, x, 3, x === 1 || x === 14 ? 15 : x <= 4 ? 4 : 3);
  }
  px(p, 5, 1, 1); px(p, 5, 2, 1);
  return p;
}
function tileCrate() {
  const p = blankPixels(7);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (x === 0 || y === 0 || x === 15 || y === 15) px(p, x, y, 6);
    else if (x === 1 || y === 1) px(p, x, y, 8);
    else px(p, x, y, 7);
  }
  for (let i = 2; i < 14; i++) { px(p, i, i, 6); px(p, 15 - i, i, 6); px(p, i + 1, i, 8); }
  row(p, 7, 2, 2, 15); row(p, 7, 13, 13, 15); row(p, 7, 7, 8, 15);
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) px(p, x, y, 8);
  return p;
}
function tileLava() {
  const p = blankPixels(12);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const wave = Math.sin((x + y * 0.7) * 0.9) + Math.cos((x * 0.4 - y) * 0.8);
    if (y < 2 && wave > 0.2) px(p, x, y, 13);
    else if (wave > 0.9) px(p, x, y, 13);
    else if (wave < -0.8) px(p, x, y, 6);
    else px(p, x, y, 12);
    if (y === 0 && wave < -0.5) px(p, x, y, 0);
  }
  ellipse(p, 5, 6, 1.4, 1.1, 13); ellipse(p, 11, 11, 1.7, 1.3, 13);
  px(p, 5, 6, 1); px(p, 11, 11, 1);
  return p;
}
function tilePillar() {
  const p = blankPixels(10);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (x < 2 || x > 13 || y < 2 || y > 13) px(p, x, y, 9);
    else if (x === 2 || y === 2) px(p, x, y, 11);
    else if (x === 13 || y === 13) px(p, x, y, 15);
    else px(p, x, y, x % 3 === 0 ? 10 : 9);
  }
  for (let y = 3; y < 13; y++) { px(p, 5, y, 15); px(p, 6, y, 10); px(p, 10, y, 15); px(p, 11, y, 10); }
  row(p, 0, 0, 15, 11); row(p, 15, 0, 15, 15);
  for (const x of [3, 12]) { px(p, x, 1, 13); px(p, x, 14, 13); }
  return p;
}
function tileCloud() {
  const p = blankPixels(0);
  ellipse(p, 5, 10, 4.2, 3, 1); ellipse(p, 10.5, 9, 4.6, 3.8, 1); ellipse(p, 8, 11, 6.4, 2.8, 1);
  ellipse(p, 7, 8, 3.2, 2.4, 1);
  for (let x = 2; x < 15; x++) if (p[13 * 16 + x] === 1) px(p, x, 14, 2);
  px(p, 9, 7, 2); px(p, 10, 7, 2); px(p, 11, 8, 2);
  return p;
}
function tileCastle() {
  const p = blankPixels(14);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const by = y % 4, off = (Math.floor(y / 4) % 2) * 4, bx = (x + off) % 8;
    if (by === 3 || bx === 7) px(p, x, y, 15);
    else px(p, x, y, (by === 0 || bx === 0) ? 10 : 14);
    if (by === 2 && bx >= 2 && bx <= 5) px(p, x, y, 2);
  }
  return p;
}
function tileCrystal() {
  const p = blankPixels(0);
  const shard = (cx, top, bot, w, c1, c2) => {
    for (let y = top; y <= bot; y++) {
      const t = (y - top) / Math.max(1, bot - top);
      const half = Math.max(0, Math.min(w, Math.round(w * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08)))));
      for (let x = cx - half; x <= cx + half; x++) px(p, x, y, x < cx ? c1 : c2);
    }
    px(p, cx - 1, top + 2, 1);
  };
  shard(5, 4, 15, 3, 2, 14); shard(11, 2, 15, 3, 11, 14); shard(8, 7, 15, 2, 2, 11);
  px(p, 3, 14, 1); px(p, 12, 1, 1);
  return p;
}

// Background hill tiles (non-solid scenery, painted behind the stage).
function tileHillTop() {
  const p = blankPixels(0);
  for (let x = 0; x < 16; x++) {
    const t = Math.max(-1, Math.min(1, (x - 7.5) / 8));
    const top = 3 + Math.round(5 * (1 - Math.cos(t * Math.PI / 2)));
    for (let y = top; y < 16; y++) {
      let c = 9;
      if (y === top) c = 11;
      else if (y === top + 1) c = 10;
      else if (hash(x >> 1, y >> 1, 31) > 0.78) c = 10;
      else if (hash(x >> 1, y >> 1, 37) < 0.12) c = 15;
      px(p, x, y, c);
    }
  }
  return p;
}
function tileHill() {
  const p = blankPixels(9);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const h = hash(x >> 1, y >> 1, 41);
    if (h > 0.8) px(p, x, y, 10);
    else if (h < 0.13) px(p, x, y, 15);
  }
  return p;
}
function tileFarHillTop() {
  const p = blankPixels(0);
  for (let x = 0; x < 16; x++) {
    const t = Math.max(-1, Math.min(1, (x - 7.5) / 8));
    const top = 2 + Math.round(6 * (1 - Math.cos(t * Math.PI / 2)));
    for (let y = top; y < 16; y++) {
      let c = 14;
      if (y === top) c = 11;
      else if (y === top + 1) c = 10;
      else if (hash(x >> 1, y >> 1, 47) > 0.84) c = 15;
      px(p, x, y, c);
    }
  }
  return p;
}
function tileFarHill() {
  const p = blankPixels(14);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const h = hash(x >> 1, y >> 1, 53);
    if (h > 0.84) px(p, x, y, 15);
    else if (h < 0.12) px(p, x, y, 10);
  }
  return p;
}
function tileMovingCloud() {
  const p = blankPixels(0);
  ellipse(p, 5, 9, 4.2, 3, 1); ellipse(p, 10.5, 8.5, 4.4, 3.6, 1); ellipse(p, 8, 10.5, 6.2, 2.6, 1);
  ellipse(p, 7, 7, 3.1, 2.3, 1);
  for (let x = 3; x < 14; x++) if (p[12 * 16 + x] === 1) px(p, x, 13, 2);
  // wind wisps so the block reads as a moving cloud in the editor
  row(p, 6, 0, 3, 11); row(p, 10, 1, 3, 2); px(p, 9, 7, 2); px(p, 10, 7, 2);
  return p;
}
// Solid gold block embossed with a coin; bumped from below to knock coins out.
function tileCoinBlock() {
  const p = blankPixels(13);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (x === 0 || y === 0 || x === 15 || y === 15) px(p, x, y, 15);
    else if (x === 1 || y === 1) px(p, x, y, 1);
    else if (x === 14 || y === 14) px(p, x, y, 8);
    else if (x === 2 || y === 2) px(p, x, y, 8);
  }
  // embossed coin: ring, bright rim and slot
  ellipse(p, 8, 8, 4.6, 5.2, 8);
  ellipse(p, 8, 8, 3.4, 4, 13);
  rect(p, 7, 5, 2, 6, 1);
  px(p, 6, 6, 1); px(p, 6, 5, 1);
  // corner rivets
  px(p, 3, 3, 1); px(p, 12, 3, 1); px(p, 3, 12, 1); px(p, 12, 12, 1);
  return p;
}

// One 80x32 scene split into ten 16x16 background pieces. Painted together in
// a 5-wide by 2-tall block (tiles 22-31) they connect seamlessly into a giant
// castle backdrop. Colour 0 is the sky showing through.
let bigCastlePieces = null;
function buildBigCastlePixels() {
  const W = 80, H = 32;
  const d = new Uint8Array(W * H);
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) d[y * W + x] = c; };
  const fill = (x1, y1, x2, y2, c) => {
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) set(x, y, c);
  };
  const wall = (x1, y1, x2, y2) => {
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) {
      let c;
      if (x === x1 || x === x2 || y === y2) c = 15;
      else if (y === y1) c = 11;
      else {
        const row = Math.floor((y - y1) / 4);
        const bx = (x + (row & 1) * 4) % 8;
        if ((y - y1) % 4 === 3 || bx === 7) c = 9;
        else if ((y - y1) % 4 === 0 || bx === 0) c = 11;
        else c = 10;
      }
      set(x, y, c);
    }
  };
  // Main keep and the two outer towers.
  wall(20, 14, 59, 28);
  wall(4, 12, 19, 28);
  wall(60, 12, 75, 28);
  // Crenellated battlements along the top of the keep.
  for (let x = 20; x <= 59; x++) {
    const m = (x - 20) % 8;
    if (m >= 4) continue;
    for (let y = 9; y <= 13; y++) {
      let c = y === 9 ? 11 : (y === 13 ? 15 : 10);
      if (m === 0 || m === 3) c = 15;
      set(x, y, c);
    }
  }
  // Pointed roofs (purple tiles with dark shingle texture and gold eaves).
  const roof = (cx, y2, slope) => {
    for (let y = 0; y <= y2; y++) {
      const half = 0.5 + slope * y;
      const x1 = Math.round(cx - half), x2 = Math.round(cx + half);
      for (let x = x1; x <= x2; x++) {
        let c = 14;
        if (x === x1 || x === x2) c = 15;
        else if (y % 3 === 1 && (x + y) % 4 === 0) c = 15;
        set(x, y, c);
      }
      if (y === y2) for (let x = x1; x <= x2; x++) set(x, y, x % 2 === 0 ? 13 : 15);
    }
  };
  roof(39.5, 13, 1.45);
  roof(11.5, 12, 0.85);
  roof(67.5, 12, 0.85);
  // Gold finials on the roof peaks and red pennants flying to the right.
  fill(39, 0, 40, 1, 13);
  fill(41, 0, 45, 0, 12); set(41, 1, 12); set(42, 1, 12);
  fill(11, 0, 12, 1, 13);
  fill(13, 0, 16, 0, 12); set(13, 1, 12); set(14, 1, 12);
  fill(67, 0, 68, 1, 13);
  fill(69, 0, 72, 0, 12); set(69, 1, 12); set(70, 1, 12);
  // Arched windows with warm gold glass and a pale reflection.
  const archWindow = (cx, top, bot, half) => {
    for (let y = top; y <= bot; y++) {
      const oh = y === top ? half : half + 1;
      const ih = y === top ? Math.max(0, half - 1) : half;
      for (let x = cx - oh; x <= cx + oh; x++) set(x, y, 15);
      for (let x = cx - ih; x <= cx + ih; x++) {
        let c = 13;
        if (y === top + 1 && x === cx - ih) c = 2;
        if (y > top && half >= 2 && x === cx) c = 15;
        set(x, y, c);
      }
    }
  };
  archWindow(11, 16, 23, 1);
  archWindow(68, 16, 23, 1);
  archWindow(27, 16, 21, 2);
  archWindow(52, 16, 21, 2);
  // Red banners flanking the gate.
  const banner = (x, y) => {
    fill(x, y, x + 2, y + 6, 12);
    set(x, y, 13); set(x + 1, y, 13); set(x + 2, y, 13);
    set(x + 1, y + 3, 13); set(x, y + 5, 13); set(x + 2, y + 5, 13);
    set(x, y + 7, 12); set(x + 2, y + 7, 12);
  };
  banner(23, 16);
  banner(54, 16);
  // Grand arched gate with a gold portcullis.
  for (let y = 21; y <= 28; y++) {
    const bx = y === 21 ? 37 : 35;
    const bx2 = y === 21 ? 42 : 44;
    const ix = y === 21 ? 38 : (y === 22 ? 36 : 35);
    const ix2 = y === 21 ? 41 : (y === 22 ? 43 : 44);
    for (let x = bx - 1; x <= bx2 + 1; x++) set(x, y, 11);
    for (let x = ix; x <= ix2; x++) set(x, y, 15);
    if (y >= 23 && y <= 27) {
      for (const gx of [38, 41]) if (gx >= ix && gx <= ix2) set(gx, y, 13);
      if (y === 25) for (let x = ix; x <= ix2; x++) set(x, y, 13);
    }
  }
  // Stone plinth tying all ten pieces together along the bottom.
  for (let x = 2; x <= 77; x++) {
    set(x, 29, 11);
    set(x, 30, (x - 2) % 8 === 0 ? 15 : 9);
    set(x, 31, 15);
  }
  // Slice the scene into row-major 16x16 pieces.
  const pieces = [];
  for (let row = 0; row < 2; row++) for (let col = 0; col < 5; col++) {
    const tile = new Uint8Array(256);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      tile[y * 16 + x] = d[(row * 16 + y) * W + col * 16 + x];
    }
    pieces.push(tile);
  }
  return pieces;
}
function tileBigCastle(index) {
  if (!bigCastlePieces) bigCastlePieces = buildBigCastlePixels();
  return bigCastlePieces[index];
}
const BIG_CASTLE_TILE_DEFS = [
  'Castle Picture Top 1', 'Castle Picture Top 2', 'Castle Picture Top 3', 'Castle Picture Top 4', 'Castle Picture Top 5',
  'Castle Picture Bottom 1', 'Castle Picture Bottom 2', 'Castle Picture Bottom 3', 'Castle Picture Bottom 4', 'Castle Picture Bottom 5',
].map((name, i) => [name, false, false, () => tileBigCastle(i)]);
// Twenty blank, non-solid canvas tiles for players to draw their own scenery.
function tileCustomBackground() { return blankPixels(0); }
const CUSTOM_BG_TILE_DEFS = Array.from({ length: 20 }, (_, i) => [
  `Custom Background ${i + 1}`, false, false, tileCustomBackground,
]);

export const PLATFORMER_TILE_DEFS = [
  ['Sky', false, false, tileSky],
  ['Grass', true, false, tileGrass],
  ['Dirt', true, false, tileDirt],
  ['Brick', true, false, tileBrick],
  ['Stone', true, false, tileStone],
  ['Platform', true, false, tilePlatform],
  ['Gold Block', true, false, tileGold],
  ['Spikes', false, true, tileSpikes],
  ['Grate', true, false, tileGrate],
  ['Pipe', true, false, tilePipe],
  ['Crate', true, false, tileCrate],
  ['Lava', false, true, tileLava],
  ['Pillar', true, false, tilePillar],
  ['Cloud', false, false, tileCloud],
  ['Castle', true, false, tileCastle],
  ['Crystal', false, false, tileCrystal],
  ['Hill Top', false, false, tileHillTop],
  ['Hill', false, false, tileHill],
  ['Far Hill Top', false, false, tileFarHillTop],
  ['Far Hill', false, false, tileFarHill],
  ['Moving Cloud', false, false, tileMovingCloud],
  ['Coin Block', true, false, tileCoinBlock],
  ...BIG_CASTLE_TILE_DEFS,
  ...CUSTOM_BG_TILE_DEFS,
];
export const SPIKES_TILE = 7;
export const MOVING_CLOUD_TILE = 20;
export const COIN_BLOCK_TILE = 21;
export const BIG_CASTLE_START_TILE = 22;
export const CUSTOM_BG_START_TILE = 32;
export const CUSTOM_BG_COUNT = 20;

// ---------------------------------------------------------------------------
// Shmup tiles (space palette indices 0-15)
// ---------------------------------------------------------------------------
function starTile(seed, count, bright = false) {
  const p = blankPixels(0);
  let placed = 0;
  for (let i = 0; i < 400 && placed < count; i++) {
    const x = Math.floor(hash(i, 3, seed) * 16), y = Math.floor(hash(i, 9, seed) * 16);
    if (p[y * 16 + x] !== 0) continue;
    const h = hash(i, 17, seed);
    px(p, x, y, h > 0.86 ? 1 : h > 0.55 ? 2 : 10);
    placed++;
  }
  if (bright) {
    const flare = (x, y, c) => { px(p, x, y, 1); px(p, x - 1, y, c); px(p, x + 1, y, c); px(p, x, y - 1, c); px(p, x, y + 1, c); };
    flare(4, 4, 12); flare(12, 11, 7); px(p, 2, 12, 2); px(p, 13, 2, 1);
  }
  return p;
}
function nebulaTile(colors, seed) {
  const p = blankPixels(0);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const u = (x / 16) * Math.PI * 2, v = (y / 16) * Math.PI * 2;
    let d = 0.5 + 0.32 * Math.sin(u + seed * 0.7) * Math.cos(v - seed * 0.4) + 0.22 * Math.sin(u * 2 + v + seed) + (hash(x, y, seed) - 0.5) * 0.28;
    if (d > 0.86) px(p, x, y, colors[2]);
    else if (d > 0.63) px(p, x, y, colors[1]);
    else if (d > 0.48) { if ((x + y) % 2 === 0) px(p, x, y, colors[0]); }
    else if (d > 0.42) { if ((x + y) % 4 === 0) px(p, x, y, colors[0]); }
  }
  for (let i = 0; i < 4; i++) {
    const x = Math.floor(hash(i, 4, seed + 2) * 16), y = Math.floor(hash(i, 8, seed + 2) * 16);
    if (p[y * 16 + x] === 0) px(p, x, y, 1);
  }
  return p;
}
function tilePlanet() {
  const p = blankPixels(0);
  // ring behind
  for (let a = 0; a < 360; a += 2) {
    const rad = a * Math.PI / 180;
    const x = Math.round(8 + Math.cos(rad) * 7.2), y = Math.round(9 + Math.sin(rad) * 2.8);
    if (x >= 0 && x < 16 && y >= 0 && y < 16) px(p, x, y, (a % 10 < 5) ? 11 : 10);
  }
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = (x + 0.5 - 8) / 5.4, dy = (y + 0.5 - 8) / 5.4;
    if (dx * dx + dy * dy <= 1) {
      const band = Math.sin((y + Math.sin(x * 0.6) * 1.2) * 1.2) > 0.2;
      let c = band ? 13 : 12;
      if (dx + dy * 0.4 > 0.55) c = band ? 9 : 14;
      if (dx + dy * 0.4 > 1.05) c = 8;
      if (dx < -0.5 && dy < -0.4) c = 1;
      px(p, x, y, c);
    }
  }
  // ring in front
  for (let x = 3; x <= 12; x++) {
    const y = Math.round(9 + Math.sin((x - 3) / 9 * Math.PI) * 2.4);
    if (y >= 0 && y < 16) px(p, x, y, x % 3 === 0 ? 1 : 11);
  }
  return p;
}
function tileAsteroid() {
  const p = blankPixels(0);
  const rocks = [[6, 7, 4.1, 3.6], [11, 11, 2.8, 2.5], [11, 4, 2.2, 2.0], [4, 12, 1.8, 1.6]];
  for (const [cx, cy, rx, ry] of rocks) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) {
        let c = 10;
        if (dx + dy > 0.55) c = 9;
        if (dx + dy < -0.65) c = 11;
        if (dx * dx + dy * dy > 0.72 && dx + dy < -0.1) c = 1;
        px(p, x, y, c);
      }
    }
  }
  ellipse(p, 5, 6, 1.2, 1, 9); ellipse(p, 11, 11, 0.9, 0.8, 15);
  return p;
}
function tileStation() {
  const p = blankPixels(15);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (x === 0 || y === 0 || x === 15 || y === 15) px(p, x, y, 10);
    else if (x === 1 || y === 1) px(p, x, y, 11);
    else if (x === 7 || y === 7) px(p, x, y, 9);
    else px(p, x, y, 15);
  }
  row(p, 7, 2, 13, 10); row(p, 8, 2, 13, 9);
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]]) { px(p, x, y, 1); px(p, x + 1, y, 11); }
  rect(p, 10, 10, 3, 2, 12); px(p, 11, 10, 1); px(p, 10, 11, 13);
  return p;
}
function tileHull() {
  const p = blankPixels(15);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const seam = y % 8 === 0;
    if (seam) px(p, x, y, 10);
    else if (y % 8 === 1) px(p, x, y, 11);
    else if (x === 0 || x === 15) px(p, x, y, 9);
    else px(p, x, y, 15);
  }
  for (const y of [3, 11]) for (let x = 2; x < 16; x += 4) px(p, x, y, 2);
  for (let i = 0; i < 6; i++) px(p, 2 + i, 12 + i, 10);
  return p;
}
function tileWarp() {
  const p = blankPixels(0);
  for (let i = 0; i < 7; i++) {
    const y = 1 + i * 2 + Math.floor(hash(i, 2, 31) * 2);
    const x = Math.floor(hash(i, 5, 31) * 9);
    const len = 4 + Math.floor(hash(i, 7, 31) * 6);
    for (let xx = x; xx < Math.min(16, x + len); xx++) px(p, xx, y, xx === x ? 1 : (i % 2 ? 2 : 10));
  }
  px(p, 2, 0, 1); px(p, 13, 15, 2);
  return p;
}
function tileComet() {
  const p = blankPixels(0);
  for (let i = 0; i < 12; i++) {
    const x = 14 - i, y = 2 + Math.floor(i * 0.8);
    if (x >= 1 && y < 15) {
      px(p, x, y, i < 3 ? 12 : i < 7 ? 2 : 5);
      if (i % 3 === 0) px(p, x, y + 1, 10);
      if (i % 4 === 1) px(p, x - 1, y, 4);
    }
  }
  ellipse(p, 5, 12, 2.4, 2.4, 12); ellipse(p, 5, 12, 1.4, 1.4, 1); px(p, 7, 14, 13); px(p, 4, 10, 13);
  return p;
}
function tileGalaxy() {
  const p = blankPixels(0);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = x + 0.5 - 8, dy = y + 0.5 - 8;
    const r = Math.sqrt(dx * dx + dy * dy);
    const theta = Math.atan2(dy, dx);
    const arm = Math.sin(theta * 2 - r * 1.15);
    const arm2 = Math.sin(theta * 2 - r * 1.15 + Math.PI);
    if (r < 1.6) px(p, x, y, 1);
    else if (arm > 0.82 - r * 0.035) px(p, x, y, r < 4.5 ? 7 : 6);
    else if (arm2 > 0.86 - r * 0.035) px(p, x, y, r < 4 ? 5 : 4);
    else if (arm > 0.5 && (x + y) % 2 === 0) px(p, x, y, 8);
  }
  px(p, 3, 3, 1); px(p, 13, 12, 2); px(p, 12, 4, 1);
  return p;
}
function tileCrystalField() {
  const p = blankPixels(0);
  const gem = (cx, cy, r, c1, c2) => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      if (Math.abs(x) + Math.abs(y) <= r) px(p, cx + x, cy + y, x + y < 0 ? c1 : c2);
    }
    px(p, cx - 1, cy - 1, 1);
  };
  gem(5, 6, 3, 2, 5); gem(11, 10, 4, 11, 4); gem(11, 4, 2, 7, 6); gem(4, 12, 2, 5, 8);
  return p;
}
function tileVoid() {
  const p = blankPixels(0);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if ((x + y * 2) % 8 === 0) px(p, x, y, 15);
    else if ((x * 2 - y + 32) % 8 === 0) px(p, x, y, 8);
    else if (hash(x, y, 71) > 0.93) px(p, x, y, 10);
  }
  return p;
}
function tileGrid() {
  const p = blankPixels(0);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (x === 0 || y === 0) px(p, x, y, 5);
    else if (x === 1 || y === 1) px(p, x, y, 4);
    else if (x === 8 || y === 8) px(p, x, y, 3);
    else if (x % 8 === 4 && y % 8 === 4) px(p, x, y, 2);
  }
  return p;
}

export const SHMUP_TILE_DEFS = [
  ['Deep Space', false, false, () => starTile(1, 5)],
  ['Starfield', false, false, () => starTile(2, 14)],
  ['Blue Nebula', false, false, () => nebulaTile([3, 4, 5], 1)],
  ['Violet Nebula', false, false, () => nebulaTile([8, 6, 7], 2)],
  ['Planet', false, false, tilePlanet],
  ['Asteroids', false, false, tileAsteroid],
  ['Station', false, false, tileStation],
  ['Hull Plate', false, false, tileHull],
  ['Warp Trail', false, false, tileWarp],
  ['Comet', false, false, tileComet],
  ['Red Cloud', false, false, () => nebulaTile([8, 14, 12], 3)],
  ['Galaxy', false, false, tileGalaxy],
  ['Crystal Field', false, false, tileCrystalField],
  ['Bright Stars', false, false, () => starTile(4, 3, true)],
  ['Void', false, false, tileVoid],
  ['Energy Grid', false, false, tileGrid],
];

// ---------------------------------------------------------------------------
// Sprites (sprite palette indices 0-15, 0 = transparent)
// ---------------------------------------------------------------------------
function sprHero() {
  const p = blankPixels(0);
  // legs and boots
  rect(p, 5, 11, 3, 4, 12); rect(p, 9, 11, 3, 4, 12);
  rect(p, 4, 14, 4, 2, 4); rect(p, 9, 14, 4, 2, 4);
  // torso
  rect(p, 4, 7, 8, 5, 8); rect(p, 4, 7, 2, 5, 9);
  rect(p, 6, 9, 5, 3, 11); px(p, 7, 9, 7); px(p, 10, 9, 7); row(p, 11, 6, 10, 12);
  // arms
  rect(p, 2, 8, 2, 4, 6); rect(p, 12, 8, 2, 4, 6); px(p, 2, 11, 8); px(p, 13, 11, 8);
  rect(p, 2, 8, 2, 2, 8); rect(p, 12, 8, 2, 2, 8);
  // head
  ellipse(p, 8, 4.3, 3.7, 3.7, 6);
  // cap
  ellipse(p, 8, 2.7, 4.3, 2.4, 8); row(p, 3, 8, 13, 8); row(p, 3, 4, 7, 9); px(p, 12, 3, 1);
  px(p, 10, 4, 5); px(p, 11, 4, 5); px(p, 9, 3, 8);
  px(p, 6, 5, 7); px(p, 11, 5, 7);
  outline(p, 5);
  return p;
}
// Hero run cycle, frame 1: stride with the front leg and opposite arm forward.
function sprHeroRun1() {
  const p = blankPixels(0);
  // legs and boots
  rect(p, 4, 11, 3, 3, 12); rect(p, 3, 13, 3, 2, 4);
  rect(p, 9, 11, 3, 3, 12); rect(p, 10, 13, 4, 2, 4);
  // torso
  rect(p, 4, 7, 8, 5, 8); rect(p, 4, 7, 2, 5, 9);
  rect(p, 6, 9, 5, 3, 11); px(p, 7, 9, 7); px(p, 10, 9, 7); row(p, 11, 6, 10, 12);
  // arms
  rect(p, 2, 8, 2, 3, 6); px(p, 2, 11, 8); px(p, 1, 11, 8);
  rect(p, 12, 8, 2, 4, 6); px(p, 13, 12, 8);
  rect(p, 2, 8, 2, 2, 8); rect(p, 12, 8, 2, 2, 8);
  // head
  ellipse(p, 8, 4.3, 3.7, 3.7, 6);
  // cap
  ellipse(p, 8, 2.7, 4.3, 2.4, 8); row(p, 3, 8, 13, 8); row(p, 3, 4, 7, 9); px(p, 12, 3, 1);
  px(p, 10, 4, 5); px(p, 11, 4, 5); px(p, 9, 3, 8);
  px(p, 6, 5, 7); px(p, 11, 5, 7);
  outline(p, 5);
  return p;
}
// Hero run cycle, frame 2: passing pose with one knee lifted.
function sprHeroRun2() {
  const p = blankPixels(0);
  // legs and boots
  rect(p, 5, 11, 3, 4, 12); rect(p, 4, 14, 4, 2, 4);
  rect(p, 9, 11, 3, 2, 12); rect(p, 9, 13, 4, 2, 4);
  // torso
  rect(p, 4, 7, 8, 5, 8); rect(p, 4, 7, 2, 5, 9);
  rect(p, 6, 9, 5, 3, 11); px(p, 7, 9, 7); px(p, 10, 9, 7); row(p, 11, 6, 10, 12);
  // arms
  rect(p, 2, 8, 2, 4, 6); rect(p, 12, 8, 2, 4, 6); px(p, 2, 11, 8); px(p, 13, 11, 8);
  rect(p, 2, 8, 2, 2, 8); rect(p, 12, 8, 2, 2, 8);
  // head
  ellipse(p, 8, 4.3, 3.7, 3.7, 6);
  // cap
  ellipse(p, 8, 2.7, 4.3, 2.4, 8); row(p, 3, 8, 13, 8); row(p, 3, 4, 7, 9); px(p, 12, 3, 1);
  px(p, 10, 4, 5); px(p, 11, 4, 5); px(p, 9, 3, 8);
  px(p, 6, 5, 7); px(p, 11, 5, 7);
  outline(p, 5);
  return p;
}
// Hero run cycle, frame 3: opposite stride with the other arm forward.
function sprHeroRun3() {
  const p = blankPixels(0);
  // legs and boots
  rect(p, 4, 11, 3, 3, 12); rect(p, 2, 13, 4, 2, 4);
  rect(p, 9, 11, 3, 3, 12); rect(p, 9, 13, 3, 2, 4);
  // torso
  rect(p, 4, 7, 8, 5, 8); rect(p, 4, 7, 2, 5, 9);
  rect(p, 6, 9, 5, 3, 11); px(p, 7, 9, 7); px(p, 10, 9, 7); row(p, 11, 6, 10, 12);
  // arms
  rect(p, 2, 8, 2, 4, 6); px(p, 2, 12, 8);
  rect(p, 12, 8, 2, 3, 6); px(p, 13, 11, 8); px(p, 14, 11, 8);
  rect(p, 2, 8, 2, 2, 8); rect(p, 12, 8, 2, 2, 8);
  // head
  ellipse(p, 8, 4.3, 3.7, 3.7, 6);
  // cap
  ellipse(p, 8, 2.7, 4.3, 2.4, 8); row(p, 3, 8, 13, 8); row(p, 3, 4, 7, 9); px(p, 12, 3, 1);
  px(p, 10, 4, 5); px(p, 11, 4, 5); px(p, 9, 3, 8);
  px(p, 6, 5, 7); px(p, 11, 5, 7);
  outline(p, 5);
  return p;
}
function sprSlime() {
  const p = blankPixels(0);
  ellipse(p, 8, 11, 6.3, 5.2, 13);
  ellipse(p, 8, 13.5, 5.4, 3.2, 14);
  // face
  px(p, 5, 9, 5); px(p, 6, 9, 5); px(p, 6, 10, 5);
  px(p, 10, 9, 5); px(p, 11, 9, 5); px(p, 10, 10, 5);
  px(p, 5, 8, 1); px(p, 6, 8, 1); px(p, 10, 8, 1); px(p, 11, 8, 1);
  row(p, 12, 7, 9, 5); px(p, 8, 11, 5);
  px(p, 4, 6, 1); px(p, 5, 5, 1);
  outline(p, 5);
  return p;
}
function sprCoin() {
  const p = blankPixels(0);
  ellipse(p, 8, 8, 5.7, 6.5, 6);
  ellipse(p, 8.4, 8, 4.2, 5.1, 7);
  ellipse(p, 8.4, 8, 2.6, 3.5, 6);
  rect(p, 7, 6, 2, 5, 1);
  px(p, 5, 5, 1); px(p, 6, 4, 1); px(p, 5, 6, 1);
  outline(p, 5);
  return p;
}
function sprFlag() {
  const p = blankPixels(0);
  rect(p, 3, 1, 2, 14, 2); rect(p, 3, 1, 1, 14, 1);
  rect(p, 2, 14, 5, 2, 4); px(p, 2, 14, 3);
  // waving flag
  for (let y = 2; y <= 9; y++) {
    const wave = Math.round(Math.sin(y * 0.9) * 1.2);
    for (let x = 5; x <= 13 - Math.max(0, y - 6); x++) {
      const edge = x === 5 || y === 2 || y === 9 || x === 13 - Math.max(0, y - 6);
      px(p, x + (x > 6 ? wave : 0), y, edge ? 9 : (y < 5 ? 8 : 9));
    }
  }
  px(p, 8, 4, 1); px(p, 9, 5, 1); px(p, 8, 6, 1); px(p, 7, 5, 1);
  outline(p, 5);
  return p;
}
function sprHeart() {
  const p = blankPixels(0);
  ellipse(p, 5.4, 6, 3.3, 3.1, 8); ellipse(p, 10.6, 6, 3.3, 3.1, 8);
  for (let y = 6; y <= 14; y++) {
    const half = Math.max(0, 6.5 - (y - 6) * 0.95);
    for (let x = Math.round(8 - half); x <= Math.round(8 + half) - 1; x++) px(p, x, y, y > 10 ? 9 : 8);
  }
  px(p, 4, 5, 1); px(p, 5, 4, 1); px(p, 4, 6, 1); px(p, 6, 5, 1);
  outline(p, 5);
  return p;
}
function sprSpiker() {
  const p = blankPixels(0);
  // spines
  for (const [x, y] of [[2, 6], [5, 4], [8, 3], [11, 4], [13, 6], [3, 10], [12, 10]]) {
    px(p, x, y, 2); px(p, x, y + 1, 1); px(p, x + (x < 8 ? 1 : -1), y + 2, 2);
  }
  ellipse(p, 8, 10.5, 5.8, 4.2, 9);
  ellipse(p, 8, 9.5, 4.6, 2.6, 8);
  // eyes
  px(p, 5, 9, 1); px(p, 6, 9, 5); px(p, 10, 9, 5); px(p, 11, 9, 1);
  row(p, 12, 6, 9, 5); px(p, 7, 11, 1); px(p, 8, 11, 1);
  row(p, 14, 4, 5, 5); row(p, 14, 10, 11, 5);
  outline(p, 5);
  return p;
}

function sprShip() {
  const p = blankPixels(0);
  // swept wings
  row(p, 8, 5, 10, 11);
  row(p, 9, 3, 12, 11);
  row(p, 10, 1, 14, 12);
  row(p, 11, 1, 14, 11);
  row(p, 12, 2, 4, 8); row(p, 12, 11, 13, 8);
  row(p, 13, 3, 4, 9); row(p, 13, 11, 12, 9);
  // fuselage
  rect(p, 6, 3, 4, 11, 1); rect(p, 5, 5, 6, 8, 2); rect(p, 7, 2, 2, 2, 2);
  rect(p, 6, 6, 4, 7, 1); rect(p, 6, 4, 4, 2, 1);
  // cockpit
  rect(p, 7, 5, 2, 4, 10); px(p, 7, 5, 1); px(p, 8, 7, 11);
  // wing accents
  px(p, 3, 10, 8); px(p, 4, 10, 8); px(p, 11, 10, 8); px(p, 12, 10, 8);
  px(p, 2, 11, 13); px(p, 13, 11, 13);
  // engines
  rect(p, 6, 14, 1, 2, 7); rect(p, 9, 14, 1, 2, 7); px(p, 7, 14, 7); px(p, 8, 14, 7);
  outline(p, 5);
  return p;
}
function sprScout() {
  const p = blankPixels(0);
  ellipse(p, 8, 8, 6.2, 3.2, 9);
  ellipse(p, 8, 7, 6.2, 2.8, 8);
  ellipse(p, 8, 7.5, 2.7, 2.7, 10);
  ellipse(p, 8, 7, 1.5, 1.5, 1); px(p, 7, 8, 11);
  row(p, 10, 2, 5, 9); row(p, 10, 10, 13, 9); row(p, 11, 4, 5, 5); row(p, 11, 10, 11, 5);
  px(p, 3, 7, 1); px(p, 12, 7, 1);
  outline(p, 5);
  return p;
}
function sprWeaver() {
  const p = blankPixels(0);
  // wings
  row(p, 6, 4, 11, 10); row(p, 7, 1, 14, 10); row(p, 8, 1, 14, 11); row(p, 9, 3, 12, 11); row(p, 10, 5, 6, 12); row(p, 10, 9, 10, 12);
  // body
  ellipse(p, 8, 8, 2.6, 5.2, 14); ellipse(p, 8, 6, 2, 2, 13);
  px(p, 7, 5, 1); px(p, 9, 5, 1); rect(p, 7, 10, 2, 2, 13);
  px(p, 2, 8, 2); px(p, 13, 8, 2); px(p, 2, 7, 1); px(p, 13, 7, 1);
  outline(p, 5);
  return p;
}
function sprTank() {
  const p = blankPixels(0);
  rect(p, 2, 4, 12, 8, 15); rect(p, 3, 5, 10, 6, 3);
  rect(p, 4, 6, 8, 4, 4); rect(p, 1, 6, 2, 4, 4); rect(p, 13, 6, 2, 4, 4);
  ellipse(p, 8, 8, 2.5, 2.5, 7); ellipse(p, 8, 8, 1.3, 1.3, 1);
  // cannons
  rect(p, 3, 12, 2, 3, 9); rect(p, 11, 12, 2, 3, 9); px(p, 3, 15, 8); px(p, 12, 15, 8);
  px(p, 4, 5, 1); px(p, 11, 10, 1); px(p, 2, 4, 2); px(p, 13, 11, 5);
  outline(p, 5);
  return p;
}
function sprPowerup() {
  const p = blankPixels(0);
  ellipse(p, 8, 8, 6.2, 6.2, 6);
  ellipse(p, 8, 8, 4.5, 4.5, 1);
  ellipse(p, 8, 8, 3.5, 3.5, 6);
  rect(p, 7, 5, 2, 6, 1); rect(p, 5, 7, 6, 2, 1);
  px(p, 4, 4, 1); px(p, 12, 12, 7); px(p, 5, 11, 7);
  outline(p, 5);
  return p;
}
function sprAsteroid() {
  const p = blankPixels(0);
  ellipse(p, 8, 8.5, 6.4, 5.8, 3);
  ellipse(p, 6, 6, 3.4, 2.6, 2);
  ellipse(p, 10.5, 11, 3.2, 3, 4);
  ellipse(p, 5, 10, 1.3, 1.1, 4); ellipse(p, 11, 5, 1.3, 1.1, 4); px(p, 8, 9, 4);
  px(p, 4, 5, 2); px(p, 5, 4, 1); px(p, 11, 12, 2);
  outline(p, 5);
  return p;
}
function sprBossCore() {
  const p = blankPixels(0);
  // horns
  rect(p, 2, 2, 2, 4, 15); rect(p, 12, 2, 2, 4, 15);
  px(p, 2, 1, 2); px(p, 13, 1, 2);
  // armoured dome
  ellipse(p, 8, 8.2, 6.4, 5.4, 15);
  ellipse(p, 8, 7.8, 5, 4.2, 3);
  ellipse(p, 8, 8.2, 3.7, 3.7, 4);
  // glowing eye
  ellipse(p, 8, 8.2, 2.4, 2.4, 8);
  ellipse(p, 8, 8.2, 1.3, 1.3, 1);
  px(p, 8, 8, 9);
  // cheek lights and jaw
  px(p, 1, 7, 10); px(p, 14, 7, 10);
  rect(p, 5, 12, 2, 2, 4); rect(p, 9, 12, 2, 2, 4);
  px(p, 7, 13, 8); px(p, 8, 13, 8);
  outline(p, 5);
  return p;
}
function sprBossWing() {
  const p = blankPixels(0);
  // swept wing blade
  row(p, 2, 10, 13, 15);
  row(p, 3, 7, 14, 15);
  row(p, 4, 5, 14, 3);
  row(p, 5, 4, 14, 15);
  row(p, 6, 3, 15, 3);
  row(p, 7, 4, 14, 15);
  row(p, 8, 5, 12, 4);
  // wingtip lights
  rect(p, 12, 3, 2, 2, 8); px(p, 13, 3, 1); px(p, 13, 4, 9);
  // cannon pod under the wing
  rect(p, 5, 9, 6, 5, 3);
  rect(p, 6, 10, 4, 3, 4);
  px(p, 6, 10, 10); px(p, 9, 10, 10);
  rect(p, 7, 13, 2, 2, 5);
  px(p, 7, 14, 8); px(p, 8, 14, 8);
  row(p, 6, 5, 10, 7);
  outline(p, 5);
  return p;
}
function sprBossPod() {
  const p = blankPixels(0);
  // armoured housing
  ellipse(p, 8, 7, 5.6, 4.4, 15);
  ellipse(p, 8, 6.4, 4.2, 2.8, 3);
  // side fins
  rect(p, 1, 6, 2, 5, 4); rect(p, 13, 6, 2, 5, 4);
  px(p, 1, 6, 10); px(p, 14, 6, 10);
  // twin barrels
  rect(p, 5, 10, 2, 5, 3); rect(p, 9, 10, 2, 5, 3);
  px(p, 5, 14, 8); px(p, 6, 14, 8); px(p, 9, 14, 8); px(p, 10, 14, 8);
  rect(p, 7, 11, 2, 3, 4);
  // eye
  ellipse(p, 8, 6, 1.8, 1.8, 8); px(p, 8, 6, 1);
  outline(p, 5);
  return p;
}
function sprPlatform() {
  const p = blankPixels(0);
  // metallic deck (top row is the landing surface)
  row(p, 0, 1, 14, 2);
  row(p, 1, 0, 15, 3);
  row(p, 2, 0, 15, 4);
  row(p, 3, 1, 14, 5);
  px(p, 1, 1, 6); px(p, 14, 1, 6);
  px(p, 2, 2, 1); px(p, 13, 2, 1);
  // hover thrusters underneath
  rect(p, 3, 4, 2, 4, 4); rect(p, 11, 4, 2, 4, 4);
  px(p, 3, 8, 10); px(p, 4, 8, 10); px(p, 11, 8, 10); px(p, 12, 8, 10);
  rect(p, 7, 4, 2, 3, 3);
  px(p, 7, 7, 10); px(p, 8, 7, 10);
  return p;
}
function sprSpring() {
  const p = blankPixels(0);
  // top plate
  rect(p, 2, 1, 12, 3, 6);
  row(p, 1, 2, 13, 7);
  px(p, 3, 2, 1); px(p, 12, 2, 1);
  // spring coil
  for (let y = 5; y <= 10; y += 2) {
    row(p, y, 4, 11, 2);
    row(p, y + 1, 6, 9, 3);
  }
  // base plate
  rect(p, 1, 12, 14, 3, 4);
  row(p, 12, 1, 14, 3);
  px(p, 2, 14, 5); px(p, 13, 14, 5);
  outline(p, 5);
  return p;
}
function sprTurret() {
  const p = blankPixels(0);
  // base
  rect(p, 2, 11, 12, 4, 4);
  row(p, 11, 2, 13, 3);
  px(p, 3, 14, 5); px(p, 12, 14, 5);
  // dome
  ellipse(p, 8, 9, 5.2, 4.2, 15);
  ellipse(p, 8, 8.4, 3.8, 2.8, 3);
  ellipse(p, 8, 8.4, 2, 2, 4);
  // barrel pointing right
  rect(p, 9, 6, 6, 4, 3);
  rect(p, 10, 7, 5, 2, 4);
  px(p, 14, 7, 1); px(p, 14, 8, 1);
  px(p, 14, 6, 5); px(p, 14, 9, 5);
  // eye and top lights
  ellipse(p, 7, 8, 1.6, 1.6, 8); px(p, 7, 8, 1);
  px(p, 5, 5, 10); px(p, 10, 5, 10);
  outline(p, 5);
  return p;
}

function sprCloud() {
  const p = blankPixels(0);
  ellipse(p, 5, 9, 4.2, 3, 1); ellipse(p, 10.5, 8.5, 4.4, 3.6, 1); ellipse(p, 8, 10.5, 6.2, 2.6, 1);
  ellipse(p, 7, 7, 3.1, 2.3, 1);
  for (let x = 2; x < 15; x++) if (p[12 * 16 + x] === 1) px(p, x, 13, 2);
  px(p, 9, 7, 2); px(p, 10, 7, 2);
  return p;
}
// Checkpoint flag, unclaimed: muted grey checker so it reads as "off".
function sprCheckpoint() {
  const p = blankPixels(0);
  rect(p, 3, 1, 2, 13, 2); rect(p, 3, 1, 1, 13, 4);
  rect(p, 1, 14, 6, 2, 4); row(p, 14, 2, 5, 3);
  px(p, 3, 0, 3); px(p, 4, 0, 4);
  for (let y = 2; y <= 8; y++) {
    const right = 11 - Math.max(0, y - 6);
    for (let x = 5; x <= right; x++) px(p, x, y, ((x + y) & 1) ? 3 : 4);
  }
  outline(p, 5);
  return p;
}
// Blaster power-up pickup: a compact ray gun with a glowing muzzle.
function sprBlaster() {
  const p = blankPixels(0);
  // energy spark at the muzzle
  px(p, 13, 4, 10); px(p, 14, 5, 1); px(p, 14, 6, 10); px(p, 14, 7, 1); px(p, 13, 8, 10);
  // blue blaster body and barrel
  rect(p, 2, 5, 11, 3, 11);
  row(p, 5, 3, 11, 10);
  rect(p, 10, 5, 3, 3, 1);
  px(p, 12, 6, 10); px(p, 12, 7, 10);
  // frame and gold grip
  rect(p, 3, 8, 5, 2, 12);
  rect(p, 4, 9, 3, 4, 6);
  row(p, 10, 4, 6, 7);
  row(p, 12, 3, 6, 7);
  // charge cell and highlights
  rect(p, 7, 6, 3, 1, 1);
  px(p, 4, 6, 1); px(p, 3, 6, 1);
  px(p, 2, 6, 10); px(p, 2, 7, 10);
  outline(p, 5);
  return p;
}
// Checkpoint flag, claimed: bright checkered flag, gold cap and green base.
function sprCheckpointLit() {
  const p = blankPixels(0);
  rect(p, 3, 1, 2, 13, 1); rect(p, 3, 2, 1, 12, 2);
  rect(p, 1, 14, 6, 2, 14); row(p, 15, 2, 5, 13);
  rect(p, 2, 0, 4, 2, 6); px(p, 3, 0, 7); px(p, 4, 1, 7);
  for (let y = 2; y <= 8; y++) {
    const right = 11 - Math.max(0, y - 6);
    for (let x = 5; x <= right; x++) px(p, x, y, ((x + y) & 1) ? 1 : 4);
  }
  px(p, 12, 2, 6); px(p, 13, 3, 6); px(p, 12, 4, 7);
  outline(p, 5);
  return p;
}

// Bouncer enemy: a rubbery red ball that hops up and down on the spot.
function sprBouncer() {
  const p = blankPixels(0);
  ellipse(p, 8, 8.4, 5.8, 5.8, 8);
  ellipse(p, 8, 7.6, 4.6, 4.2, 9);
  ellipse(p, 6.8, 5.8, 2.2, 1.6, 8);
  px(p, 5, 5, 1); px(p, 6, 4, 1); px(p, 4, 6, 1);
  // eyes
  ellipse(p, 5.5, 8.2, 1.3, 1.6, 1);
  ellipse(p, 10.5, 8.2, 1.3, 1.6, 1);
  px(p, 6, 8, 5); px(p, 6, 9, 5); px(p, 10, 8, 5); px(p, 10, 9, 5);
  // grin and little feet
  row(p, 11, 6, 9, 5); px(p, 6, 12, 5); px(p, 9, 12, 5);
  rect(p, 4, 13, 2, 2, 9); rect(p, 10, 13, 2, 2, 9);
  outline(p, 5);
  return p;
}
// Flyer enemy: a purple bat that loops around its marker in the air.
function sprFlyer() {
  const p = blankPixels(0);
  // left wing
  row(p, 4, 3, 6, 15); row(p, 5, 1, 6, 15); row(p, 6, 1, 7, 15);
  row(p, 7, 2, 6, 11); px(p, 2, 8, 15); px(p, 3, 7, 11); px(p, 4, 6, 11);
  // right wing
  row(p, 4, 9, 12, 15); row(p, 5, 9, 14, 15); row(p, 6, 8, 14, 15);
  row(p, 7, 9, 13, 11); px(p, 13, 8, 15); px(p, 12, 7, 11); px(p, 11, 6, 11);
  // ears and body
  rect(p, 5, 2, 2, 3, 15); rect(p, 9, 2, 2, 3, 15);
  ellipse(p, 8, 8.5, 2.9, 4.2, 15);
  ellipse(p, 8, 8.5, 1.9, 3.1, 11);
  // golden eyes, fangs and nose
  px(p, 7, 8, 6); px(p, 9, 8, 6);
  px(p, 7, 11, 1); px(p, 9, 11, 1);
  px(p, 8, 10, 5);
  outline(p, 5);
  return p;
}
// Hopper enemy: a bright green frog that leaps along its platform.
function sprHopper() {
  const p = blankPixels(0);
  // hind legs and feet
  rect(p, 2, 10, 3, 4, 14); rect(p, 11, 10, 3, 4, 14);
  row(p, 14, 1, 5, 4); row(p, 14, 10, 14, 4);
  // body
  ellipse(p, 8, 9.5, 5.2, 4.1, 14);
  ellipse(p, 8, 8.4, 3.9, 2.7, 13);
  // head and eye bumps
  ellipse(p, 8, 5.4, 4.6, 3.1, 14);
  ellipse(p, 5.4, 3.4, 1.9, 1.9, 1); ellipse(p, 10.6, 3.4, 1.9, 1.9, 1);
  px(p, 5, 3, 5); px(p, 6, 4, 5); px(p, 10, 3, 5); px(p, 11, 4, 5);
  // wide mouth and belly spots
  row(p, 7, 6, 9, 5); px(p, 4, 7, 5); px(p, 11, 7, 5);
  px(p, 5, 10, 1); px(p, 11, 9, 1); px(p, 8, 12, 4);
  outline(p, 5);
  return p;
}
// Spitter enemy: a stationary purple plant that spits shots at the hero.
function sprSpitter() {
  const p = blankPixels(0);
  // stem and leaves
  rect(p, 7, 9, 2, 6, 14);
  row(p, 13, 3, 6, 14); row(p, 12, 4, 6, 13); px(p, 3, 13, 4);
  row(p, 13, 9, 12, 14); row(p, 12, 9, 11, 13); px(p, 12, 13, 4);
  // bulb head
  ellipse(p, 8, 6, 5.2, 4.2, 15);
  ellipse(p, 8, 4.8, 3.9, 2.5, 7);
  // open mouth and teeth
  ellipse(p, 8, 7.8, 3.4, 2.2, 5);
  ellipse(p, 8, 7.8, 2.4, 1.2, 8);
  px(p, 6, 6, 1); px(p, 8, 6, 1); px(p, 10, 6, 1);
  px(p, 7, 9, 1); px(p, 9, 9, 1);
  // spit glob flying to the right
  px(p, 14, 2, 10); px(p, 15, 3, 1); px(p, 14, 4, 10);
  outline(p, 5);
  return p;
}
// Charger enemy: a red bull that charges at the hero when close.
function sprCharger() {
  const p = blankPixels(0);
  // hooves
  rect(p, 3, 13, 3, 2, 4); rect(p, 10, 13, 3, 2, 4);
  // body
  ellipse(p, 8, 9.8, 6, 4.2, 8);
  ellipse(p, 8, 10.8, 4.2, 2.4, 9);
  // head
  ellipse(p, 8, 5.8, 4.2, 3.4, 8);
  // sweeping yellow horns
  rect(p, 2, 3, 2, 3, 6); px(p, 1, 2, 7); px(p, 2, 1, 6);
  rect(p, 12, 3, 2, 3, 6); px(p, 14, 2, 7); px(p, 13, 1, 6);
  // angry eyes and brows
  px(p, 5, 5, 1); px(p, 6, 5, 1); px(p, 10, 5, 1); px(p, 11, 5, 1);
  px(p, 5, 6, 5); px(p, 10, 6, 5); row(p, 4, 4, 6, 5); row(p, 4, 9, 11, 5);
  // snout, nostrils and mouth
  ellipse(p, 8, 7.8, 2.6, 1.7, 7);
  px(p, 7, 8, 5); px(p, 9, 8, 5); row(p, 10, 6, 9, 4);
  outline(p, 5);
  return p;
}
// Phantom enemy: a blue ghost that drifts through walls toward the hero.
function sprPhantom() {
  const p = blankPixels(0);
  // hooded body and trailing wisps
  ellipse(p, 8, 6.8, 5.4, 5.4, 11);
  ellipse(p, 8, 6.2, 4.1, 4, 10);
  row(p, 12, 4, 11, 11); row(p, 13, 5, 10, 12);
  px(p, 4, 14, 11); px(p, 7, 14, 11); px(p, 11, 14, 11);
  px(p, 6, 15, 12); px(p, 9, 15, 12); px(p, 8, 15, 11);
  // hollow eyes and mouth
  ellipse(p, 5.8, 7, 1.4, 1.8, 5); ellipse(p, 10.2, 7, 1.4, 1.8, 5);
  px(p, 6, 8, 1); px(p, 10, 8, 1);
  row(p, 9, 7, 8, 5); px(p, 8, 10, 5);
  px(p, 4, 5, 1); px(p, 12, 6, 1);
  outline(p, 5);
  return p;
}
// Bomber enemy: a yellow wasp that patrols the air and drops bombs.
function sprBomber() {
  const p = blankPixels(0);
  // wings
  row(p, 2, 2, 6, 15); row(p, 3, 1, 6, 15); row(p, 4, 3, 5, 11);
  row(p, 2, 9, 13, 15); row(p, 3, 9, 14, 15); row(p, 4, 10, 12, 11);
  // striped abdomen
  ellipse(p, 8, 9.6, 4, 4.4, 6);
  row(p, 9, 5, 10, 4); row(p, 11, 5, 10, 4); row(p, 13, 6, 9, 4);
  // thorax and head
  ellipse(p, 8, 5, 3.2, 2.6, 7);
  px(p, 5, 4, 1); px(p, 6, 4, 5); px(p, 10, 4, 1); px(p, 11, 4, 5);
  // antennae and stinger
  px(p, 5, 2, 4); px(p, 4, 1, 4); px(p, 11, 2, 4); px(p, 12, 1, 4);
  px(p, 8, 14, 1); px(p, 8, 15, 5);
  outline(p, 5);
  return p;
}

// Blank 16x16 sprite used by the custom enemy animation slots.
function sprEmpty() {
  return new Array(256).fill(0);
}

const CUSTOM_ENEMY_SPRITE_DEFS = [];
for (let slot = 1; slot <= 5; slot++) {
  for (let frame = 1; frame <= 3; frame++) {
    CUSTOM_ENEMY_SPRITE_DEFS.push([`Custom Enemy ${slot} F${frame}`, sprEmpty]);
  }
}

const PLATFORMER_SPRITE_DEFS = [
  ['Hero', sprHero], ['Slime', sprSlime], ['Coin', sprCoin],
  ['Goal Flag', sprFlag], ['Heart', sprHeart], ['Spiker', sprSpiker],
  ['Moving Platform', sprPlatform], ['Spring', sprSpring], ['Turret', sprTurret],
  ['Cloud Sprite', sprCloud],
  ['Hero Run 1', sprHeroRun1], ['Hero Run 2', sprHeroRun2], ['Hero Run 3', sprHeroRun3],
  ['Checkpoint', sprCheckpoint], ['Checkpoint Lit', sprCheckpointLit],
  ['Blaster Power-Up', sprBlaster],
  ['Bouncer', sprBouncer], ['Flyer', sprFlyer],
  ['Hopper', sprHopper], ['Spitter', sprSpitter], ['Charger', sprCharger],
  ['Phantom', sprPhantom], ['Bomber', sprBomber],
  ...CUSTOM_ENEMY_SPRITE_DEFS,
];
const SHMUP_SPRITE_DEFS = [
  ['Star Ship', sprShip], ['Scout', sprScout], ['Weaver', sprWeaver],
  ['Tank', sprTank], ['Power-Up', sprPowerup], ['Asteroid', sprAsteroid],
  ['Boss Core', sprBossCore], ['Boss Wing', sprBossWing], ['Boss Pod', sprBossPod],
  ...CUSTOM_ENEMY_SPRITE_DEFS,
];

export const PLATFORMER_ENTITIES = [
  { id: 1, key: 'slime', name: 'Slime', sprite: 1 },
  { id: 2, key: 'spiker', name: 'Spiker', sprite: 5 },
  { id: 3, key: 'coin', name: 'Coin', sprite: 2 },
  { id: 4, key: 'heart', name: 'Heart', sprite: 4 },
  { id: 5, key: 'goal', name: 'Goal', sprite: 3 },
  { id: 6, key: 'start', name: 'Start', sprite: 0 },
  { id: 7, key: 'platform', name: 'Moving Platform', sprite: 6 },
  { id: 8, key: 'spring', name: 'Spring', sprite: 7 },
  { id: 9, key: 'turret', name: 'Turret', sprite: 8 },
  { id: 10, key: 'checkpoint', name: 'Checkpoint', sprite: 13 },
  { id: 11, key: 'blaster', name: 'Blaster', sprite: 15 },
  { id: 12, key: 'bouncer', name: 'Bouncer', sprite: 16 },
  { id: 13, key: 'flyer', name: 'Flyer', sprite: 17 },
  { id: 14, key: 'hopper', name: 'Hopper', sprite: 18 },
  { id: 15, key: 'spitter', name: 'Spitter', sprite: 19 },
  { id: 16, key: 'charger', name: 'Charger', sprite: 20 },
  { id: 17, key: 'phantom', name: 'Phantom', sprite: 21 },
  { id: 18, key: 'bomber', name: 'Bomber', sprite: 22 },
  { id: 19, key: 'custom1', name: 'Custom 1', sprite: 23 },
  { id: 20, key: 'custom2', name: 'Custom 2', sprite: 26 },
  { id: 21, key: 'custom3', name: 'Custom 3', sprite: 29 },
  { id: 22, key: 'custom4', name: 'Custom 4', sprite: 32 },
  { id: 23, key: 'custom5', name: 'Custom 5', sprite: 35 },
];
export const SHMUP_ENTITIES = [
  { id: 1, key: 'scout', name: 'Scout', sprite: 1 },
  { id: 2, key: 'weaver', name: 'Weaver', sprite: 2 },
  { id: 3, key: 'tank', name: 'Tank', sprite: 3 },
  { id: 4, key: 'asteroid', name: 'Asteroid', sprite: 5 },
  { id: 5, key: 'powerup', name: 'Power-Up', sprite: 4 },
  { id: 6, key: 'boss', name: 'Boss', sprite: 6 },
  { id: 7, key: 'custom1', name: 'Custom 1', sprite: 9 },
  { id: 8, key: 'custom2', name: 'Custom 2', sprite: 12 },
  { id: 9, key: 'custom3', name: 'Custom 3', sprite: 15 },
  { id: 10, key: 'custom4', name: 'Custom 4', sprite: 18 },
  { id: 11, key: 'custom5', name: 'Custom 5', sprite: 21 },
];

export const TILE_DEFS = {
  platformer: PLATFORMER_TILE_DEFS,
  shmup: SHMUP_TILE_DEFS,
};
export const SPRITE_DEFS = {
  platformer: PLATFORMER_SPRITE_DEFS,
  shmup: SHMUP_SPRITE_DEFS,
};
export const ENTITIES = {
  platformer: PLATFORMER_ENTITIES,
  shmup: SHMUP_ENTITIES,
};
export const PALETTES = {
  platformer: { bg: BG_PALETTE_PLATFORMER, spr: SPR_PALETTE_PLATFORMER },
  shmup: { bg: BG_PALETTE_SHMUP, spr: SPR_PALETTE_SHMUP },
};
export const GRID = {
  platformer: { cols: 320, rows: 16 },
  shmup: { cols: 16, rows: 16 },
};
export const MAX_STAGES = 60;
export const PLATFORMER_STARTER_STAGES = 20;
export const MUSIC_OPTIONS = {
  platformer: { id: 'pixel-adventure', label: 'Adventure Theme' },
  shmup: { id: 'star-battle', label: 'Star Battle' },
};
export const TYPE_INFO = {
  platformer: {
    label: 'Platformer', icon: '🏃', tag: 'Side-scrolling action',
    desc: 'Run, jump, stomp enemies and grab coins. Paint 16×16 terrain, place hazards and build a level up to four screens wide.',
  },
  shmup: {
    label: 'Space Shooter', icon: '🚀', tag: 'Vertical shoot ’em up',
    desc: 'Auto-fire at waves of alien ships, dodge asteroids and collect power-ups. Paint a looping starfield and direct enemy waves.',
  },
};

export function makeTiles(type) { return TILE_DEFS[type].map(([name, solid, hazard, fn]) => ({ name, solid, hazard, pixels: Array.from(fn()) })); }
export function makeSprites(type) { return SPRITE_DEFS[type].map(([name, fn]) => ({ name, pixels: Array.from(fn()) })); }

// ---------------------------------------------------------------------------
// Starter projects
// ---------------------------------------------------------------------------
function emptyLevel(type) {
  const { cols, rows } = GRID[type];
  return {
    cols, rows,
    tiles: new Array(cols * rows).fill(0),
    entities: new Array(cols * rows).fill(0), // entity type id per cell (0 = none)
    entityProps: {}, // per-marker behaviour for platformer markers
  };
}
function putTile(level, c, r, t) {
  if (c >= 0 && r >= 0 && c < level.cols && r < level.rows) level.tiles[r * level.cols + c] = t;
}
function putEntity(level, c, r, id) {
  if (c < 0 || r < 0 || c >= level.cols || r >= level.rows) return;
  // Only one Start and one Goal in platformers.
  if (id === 5 || id === 6) {
    for (let i = 0; i < level.entities.length; i++) if (level.entities[i] === id) level.entities[i] = 0;
  }
  level.entities[r * level.cols + c] = id;
}

export function createStarterStage(type, stageNum = 0) {
  const level = emptyLevel(type);
  if (type === 'platformer') buildPlatformerStageInto(level, ((stageNum | 0) % PLATFORMER_STARTER_STAGES + PLATFORMER_STARTER_STAGES) % PLATFORMER_STARTER_STAGES);
  else buildShmupDemo(level);
  return level;
}

export function createProject(type, name, singleStage = false) {
  const isPlatformer = type === 'platformer';
  const title = isPlatformer ? 'PIXEL QUEST' : 'STAR RAIDER';
  const gameCode = (title.replace(/[^A-Z0-9]/g, '') + 'GAM').slice(0, 3);
  const project = {
    version: 1,
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    type,
    name: name || (isPlatformer ? 'Pixel Quest' : 'Star Raider'),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    settings: isPlatformer
      ? { title, maker: '01', gameCode, revision: 0, region: 1, releaseDate: '', lives: 3, sfx: true, music: MUSIC_OPTIONS.platformer.id }
      : { title, maker: '01', gameCode, revision: 0, region: 1, releaseDate: '', lives: 3, scrollSpeed: 1, sfx: true, music: MUSIC_OPTIONS.shmup.id },
    palettes: {
      bg: PALETTES[type].bg.slice(),
      spr: PALETTES[type].spr.slice(),
    },
    tiles: makeTiles(type),
    sprites: makeSprites(type),
    levels: isPlatformer
      ? (singleStage ? [createStarterStage('platformer')] : createPlatformerCampaign())
      : [createStarterStage(type)],
  };
  return project;
}

// ---------------------------------------------------------------------------
// Starter platformer campaign: 20 long stages (320 tiles / 5120 px wide each),
// assembled from 64-tile sections so every stage stays beatable.
// ---------------------------------------------------------------------------
const PLATFORMER_THEMES = [
  { top: 1, fill: 2, platform: 5, solid: 4 },   // meadow
  { top: 3, fill: 4, platform: 5, solid: 3 },   // brick ruins
  { top: 4, fill: 12, platform: 5, solid: 4 },  // stone highlands
  { top: 14, fill: 4, platform: 5, solid: 14 }, // castle
  { top: 6, fill: 2, platform: 8, solid: 4 },   // gold & grate works
];
const PLATFORMER_SECTION_RECIPES = [
  ['flat', 'pits3', 'stairs', 'sky'],
  ['pipes', 'flat', 'pits3', 'spring'],
  ['pits3', 'stairs', 'sky', 'pipes'],
  ['spikes', 'flat', 'pits3', 'movers'],
  ['sky', 'pipes', 'spikes', 'turrets'],
  ['pits4', 'movers', 'stairs', 'spikes'],
  ['spring', 'turrets', 'pits3', 'sky'],
  ['pipes', 'movers', 'spikes', 'pits4'],
  ['turrets', 'sky', 'stairs', 'movers'],
  ['spikes', 'pits4', 'turrets', 'spring'],
  ['movers', 'pipes', 'spikes', 'sky'],
  ['pits4', 'turrets', 'spring', 'spikes'],
  ['sky', 'movers', 'spikes', 'pits4'],
  ['turrets', 'spikes', 'movers', 'pits4'],
  ['movers', 'spikes', 'turrets', 'pits4'],
  ['stairs', 'spring', 'pipes', 'movers'],
  ['turrets', 'pits4', 'movers', 'spikes'],
  ['spring', 'pipes', 'spikes', 'movers'],
  ['pits4', 'sky', 'turrets', 'spikes'],
  ['movers', 'pits4', 'turrets', 'spikes'],
];

function createPlatformerCampaign() {
  const stages = [];
  for (let i = 0; i < PLATFORMER_STARTER_STAGES; i++) {
    const level = emptyLevel('platformer');
    buildPlatformerStageInto(level, i);
    stages.push(level);
  }
  return stages;
}

function fillGround(L, base, th, a = 0, b = 63) {
  for (let c = a; c <= b; c++) {
    putTile(L, base + c, 13, th.top);
    putTile(L, base + c, 14, th.fill);
    putTile(L, base + c, 15, th.fill);
  }
}
function carvePit(L, base, a, b) {
  for (let c = a; c <= b; c++) {
    putTile(L, base + c, 13, 11);
    putTile(L, base + c, 14, 11);
    putTile(L, base + c, 15, 11);
  }
}
function putPlat(L, base, c, r, w, tile) {
  for (let i = 0; i < w; i++) putTile(L, base + c + i, r, tile);
}

function secFlat(L, base, th, place, d) {
  fillGround(L, base, th);
  place(base + 14, 12, 3);
  place(base + 16, 12, 3);
  place(base + 18, 12, 3);
  place(base + 36, 12, d >= 8 ? 2 : 1);
  place(base + 50, 12, d >= 12 ? 2 : 1);
  putTile(L, base + 24, 8, COIN_BLOCK_TILE);
  putTile(L, base + 25, 8, COIN_BLOCK_TILE);
}
function secPits(L, base, th, place, d, w) {
  fillGround(L, base, th);
  carvePit(L, base, 18, 18 + w - 1);
  carvePit(L, base, 42, 42 + w - 1);
  place(base + 19, 10, 3);
  place(base + 42 + Math.min(1, w - 1), 10, 3);
  place(base + 43 + Math.min(1, w - 1), 10, 3);
  place(base + 34, 12, d >= 6 ? 2 : 1);
  place(base + 55, 12, 1);
}
function secStairs(L, base, th, place, d) {
  fillGround(L, base, th);
  const block = th.solid;
  const col = (c, r0, r1) => { for (let r = r0; r <= r1; r++) putTile(L, base + c, r, block); };
  col(17, 12, 12);
  for (let c = 18; c <= 19; c++) col(c, 11, 12);
  for (let c = 20; c <= 27; c++) col(c, 10, 12);
  for (let c = 28; c <= 29; c++) col(c, 11, 12);
  col(30, 12, 12);
  place(base + 21, 9, 3);
  place(base + 23, 9, 3);
  place(base + 26, 9, 4);
  place(base + 25, 9, d >= 7 ? 2 : 1);
  place(base + 40, 12, 1);
}
function secSky(L, base, th, place, d) {
  fillGround(L, base, th);
  putPlat(L, base, 12, 11, 5, th.platform);
  putPlat(L, base, 20, 9, 5, th.platform);
  putPlat(L, base, 29, 11, 5, th.platform);
  putPlat(L, base, 37, 9, 5, th.platform);
  place(base + 13, 10, 3);
  place(base + 15, 10, 3);
  place(base + 22, 8, 4);
  place(base + 31, 10, 3);
  place(base + 45, 12, d >= 5 ? 2 : 1);
}
function secPipes(L, base, th, place, d) {
  fillGround(L, base, th);
  for (const c of [14, 15]) { putTile(L, base + c, 11, 9); putTile(L, base + c, 12, 9); }
  putTile(L, base + 26, 11, 10); putTile(L, base + 26, 12, 10); putTile(L, base + 27, 12, 10);
  for (const c of [40, 41]) for (let r = 10; r <= 12; r++) putTile(L, base + c, r, 9);
  putTile(L, base + 52, 12, 10);
  place(base + 14, 9, 3);
  place(base + 40, 9, 3);
  place(base + 21, 12, d >= 7 ? 2 : 1);
  place(base + 34, 12, 1);
  place(base + 47, 12, d >= 10 ? 2 : 1);
}
function secSpikes(L, base, th, place, d) {
  fillGround(L, base, th);
  for (let c = 18; c <= 19; c++) putTile(L, base + c, 12, 7);
  for (let c = 34; c <= 36; c++) putTile(L, base + c, 12, 7);
  place(base + 18, 10, 3);
  place(base + 34, 10, 3);
  place(base + 11, 12, 4);
  place(base + 45, 12, d >= 6 ? 2 : 1);
  place(base + 54, 12, 1);
}
function secSpring(L, base, th, place, d) {
  fillGround(L, base, th);
  putPlat(L, base, 19, 8, 7, th.platform);
  place(base + 16, 12, 8, { power: 1 });
  place(base + 21, 7, 4);
  place(base + 23, 7, 3);
  place(base + 42, 12, d >= 8 ? 2 : 1);
  place(base + 52, 12, 3);
}
function secMovers(L, base, th, place, d) {
  fillGround(L, base, th);
  carvePit(L, base, 22, 26);
  place(base + 22, 13, 7, { axis: 0, dist: 3, speed: 2 });
  place(base + 24, 10, 3);
  place(base + 11, 12, 1);
  place(base + 38, 12, d >= 6 ? 2 : 1);
  place(base + 52, 12, 1);
}
function secTurrets(L, base, th, place, d) {
  fillGround(L, base, th);
  place(base + 24, 12, 9, { face: 0, rate: 1 });
  place(base + 44, 12, 9, { face: 0, rate: d >= 10 ? 2 : 1 });
  place(base + 12, 12, 3);
  place(base + 34, 11, 3);
  place(base + 38, 12, d >= 8 ? 2 : 1);
}
function secFinish(L, base, th, place, d) {
  fillGround(L, base, th);
  // Decorative battlement high above the path near the goal
  for (let c = 48; c <= 55; c++) putTile(L, base + c, 8, 14);
  place(base + 28, 12, 3);
  place(base + 30, 12, 3);
  place(base + 38, 12, 4);
  place(base + 22, 12, d >= 9 ? 2 : 1);
}

function addPlatformerBackdrop(L, index) {
  const bg = (c, r, t) => {
    if (c < 0 || c >= L.cols || r < 0 || r > 12) return;
    const i = r * L.cols + c;
    if ((L.tiles[i] | 0) === 0) L.tiles[i] = t;
  };
  // Distant purple hills along the horizon
  for (let k = 0; k < 6; k++) {
    const cx = 22 + k * 52 + Math.floor(hash(k, 3, index + 11) * 20);
    const w = 7 + Math.floor(hash(k, 5, index + 17) * 6);
    const top = 9 + Math.floor(hash(k, 7, index + 23) * 2);
    for (let x = cx - w; x <= cx + w; x++) {
      const t = 1 - Math.abs(x - cx) / (w + 1);
      const r0 = top + Math.round(2 * (1 - t));
      for (let r = r0; r <= 12; r++) bg(x, r, r === r0 ? 18 : 19);
    }
  }
  // Nearer slate hills
  for (let k = 0; k < 5; k++) {
    const cx = 36 + k * 60 + Math.floor(hash(k, 13, index + 31) * 18);
    const w = 5 + Math.floor(hash(k, 19, index + 37) * 5);
    for (let x = cx - w; x <= cx + w; x++) {
      const t = 1 - Math.abs(x - cx) / (w + 1);
      const r0 = 10 + Math.round(2 * (1 - t));
      for (let r = r0; r <= 12; r++) bg(x, r, r === r0 ? 16 : 17);
    }
  }
  // Drifting cloud blocks high in the sky
  for (let k = 0; k < 10; k++) {
    const c = 10 + Math.floor(hash(k, 29, index + 41) * 300);
    const r = 1 + Math.floor(hash(k, 31, index + 43) * 4);
    bg(c, r, MOVING_CLOUD_TILE);
  }
  // Static cloud puffs
  for (let k = 0; k < 5; k++) {
    const c = 14 + Math.floor(hash(k, 41, index + 47) * 292);
    const r = 2 + Math.floor(hash(k, 43, index + 53) * 3);
    bg(c, r, 13);
  }
}

function buildPlatformerStageInto(L, index) {
  const d = ((index | 0) % PLATFORMER_STARTER_STAGES + PLATFORMER_STARTER_STAGES) % PLATFORMER_STARTER_STAGES;
  const th = PLATFORMER_THEMES[Math.floor(d / 4) % PLATFORMER_THEMES.length];
  const recipe = PLATFORMER_SECTION_RECIPES[d % PLATFORMER_SECTION_RECIPES.length];
  let placed = 0;
  const place = (col, row, id, props) => {
    if (col < 5 || col > 315) return;
    if (placed >= 29) return;
    putEntity(L, col, row, id);
    const idx = row * L.cols + col;
    if (props) {
      if (!L.entityProps) L.entityProps = {};
      L.entityProps[idx] = { ...props };
    }
    placed++;
  };
  for (let s = 0; s < 4; s++) {
    const base = s * 64;
    const key = recipe[s];
    if (key === 'flat') secFlat(L, base, th, place, d);
    else if (key === 'pits3') secPits(L, base, th, place, d, 3);
    else if (key === 'pits4') secPits(L, base, th, place, d, 4);
    else if (key === 'stairs') secStairs(L, base, th, place, d);
    else if (key === 'sky') secSky(L, base, th, place, d);
    else if (key === 'pipes') secPipes(L, base, th, place, d);
    else if (key === 'spikes') secSpikes(L, base, th, place, d);
    else if (key === 'spring') secSpring(L, base, th, place, d);
    else if (key === 'movers') secMovers(L, base, th, place, d);
    else secTurrets(L, base, th, place, d);
  }
  secFinish(L, 256, th, place, d);
  addPlatformerBackdrop(L, d);
  place(8, 12, 11);           // Blaster power-up close to the start
  putEntity(L, 2, 12, 6);     // Start
  putEntity(L, 160, 12, 10);  // Checkpoint half-way through the stage
  putEntity(L, 317, 12, 5);   // Goal near the far right edge
}

function buildShmupDemo(L) {
  const setT = (c, r, t) => putTile(L, c, r, t);
  // Blue nebula cloud
  for (const [c, r, t] of [[1, 2, 2], [2, 2, 2], [2, 3, 2], [1, 3, 3], [3, 2, 3], [10, 10, 3], [11, 10, 2], [10, 11, 2]])
    setT(c, r, t);
  // Purple nebula cluster
  for (const [c, r, t] of [[12, 1, 3], [13, 2, 3], [12, 2, 2], [3, 11, 3], [4, 12, 3]])
    setT(c, r, t);
  // Hero scenery
  setT(12, 4, 4); // planet
  setT(5, 6, 5); setT(6, 7, 5); setT(2, 8, 5);
  setT(9, 13, 11); // galaxy
  setT(14, 9, 12); // crystal field
  setT(7, 3, 13); // bright stars
  // Starfields and warp trails
  for (const [c, r, t] of [[0, 4, 1], [4, 0, 1], [8, 1, 1], [9, 6, 1], [14, 7, 1], [6, 12, 1], [0, 14, 1], [13, 14, 1],
    [0, 9, 8], [6, 4, 8], [10, 5, 8], [1, 12, 8], [15, 3, 8], [8, 15, 8]])
    setT(c, r, t);
  setT(11, 6, 9); // comet
  // Red cloud accents
  setT(7, 14, 10); setT(8, 14, 10); setT(14, 13, 10);

  // Enemy waves: rows are moments in the mission, columns are horizontal positions.
  const wave = (r, list) => { for (const [c, id] of list) putEntity(L, c, r, id); };
  wave(0, [[3, 1], [8, 1], [13, 1]]);
  wave(2, [[2, 1], [4, 1], [11, 1], [13, 1]]);
  wave(4, [[7, 2], [3, 2], [12, 2]]);
  wave(5, [[8, 5]]); // power-up
  wave(6, [[1, 1], [5, 1], [10, 1], [14, 1]]);
  wave(8, [[4, 3], [11, 3]]);
  wave(9, [[0, 2], [6, 1], [9, 1], [15, 2]]);
  wave(11, [[2, 1], [4, 1], [7, 1], [9, 1], [12, 1], [14, 1]]);
  wave(12, [[7, 4], [8, 4]]); // asteroid pair
  wave(13, [[7, 5]]);
  wave(14, [[5, 3], [10, 3]]);
  wave(15, [[3, 2], [12, 2]]);
  putEntity(L, 7, 15, 6); // boss guards the last wave row
}
