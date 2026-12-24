// Canvas rendering helpers for art thumbnails, pixel editor and live previews.

import { ENTITIES } from './art.js';

export function pixelsToCanvas(pixels, palette, transparentZero = false) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const v = (pixels[y * 16 + x] | 0) & 15;
      if (transparentZero && v === 0) continue;
      ctx.fillStyle = palette[v] || '#000000';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

// Draw pixels into an existing canvas element (usually 16x16 logical size).
export function drawMiniCanvas(canvas, pixels, palette, transparentZero = false) {
  if (!canvas) return;
  const w = canvas.width || 16, h = canvas.height || 16;
  const sx = w / 16, sy = h / 16;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const v = (pixels[y * 16 + x] | 0) & 15;
      if (transparentZero && v === 0) continue;
      ctx.fillStyle = palette[v] || '#000000';
      ctx.fillRect(Math.floor(x * sx), Math.floor(y * sy), Math.ceil(sx), Math.ceil(sy));
    }
  }
}

function drawCheckerCell(ctx, x, y, size) {
  const half = size / 2;
  ctx.fillStyle = '#232a52';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#161b38';
  ctx.fillRect(x, y, half, half);
  ctx.fillRect(x + half, y + half, half, half);
}

export function drawPixelEditorCanvas(canvas, pixels, palette, { transparentZero = false } = {}) {
  const S = 32;
  canvas.width = 16 * S; canvas.height = 16 * S;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const v = (pixels[y * 16 + x] | 0) & 15;
      const px = x * S, py = y * S;
      if (transparentZero && v === 0) {
        drawCheckerCell(ctx, px, py, S);
      } else {
        ctx.fillStyle = palette[v] || '#000000';
        ctx.fillRect(px, py, S, S);
      }
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 16; i++) {
    ctx.beginPath(); ctx.moveTo(i * S + 0.5, 0); ctx.lineTo(i * S + 0.5, canvas.height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * S + 0.5); ctx.lineTo(canvas.width, i * S + 0.5); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  for (let i = 4; i < 16; i += 4) {
    ctx.beginPath(); ctx.moveTo(i * S + 0.5, 0); ctx.lineTo(i * S + 0.5, canvas.height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * S + 0.5); ctx.lineTo(canvas.width, i * S + 0.5); ctx.stroke();
  }
}

// Render a 256x144 gameplay-style preview into a canvas.
export function drawPreview(canvas, project, opts = {}) {
  if (!canvas) return;
  canvas.width = 256; canvas.height = 144;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const tiles = project.tiles.map(t => pixelsToCanvas(t.pixels, project.palettes.bg, false));
  const sprites = project.sprites.map(s => pixelsToCanvas(s.pixels, project.palettes.spr, true));
  ctx.fillStyle = project.palettes.bg[0] || '#000';
  ctx.fillRect(0, 0, 256, 144);
  if (project.type === 'platformer') drawPlatformerPreview(ctx, project, tiles, sprites);
  else drawShmupPreview(ctx, project, tiles, sprites);
  if (opts.dim) { ctx.fillStyle = 'rgba(5,7,18,0.25)'; ctx.fillRect(0, 0, 256, 144); }
}

function drawPlatformerPreview(ctx, project, tiles, sprites) {
  const L = project.levels[0];
  let startCol = 2, startRow = 12;
  for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
    if (L.entities[r * L.cols + c] === 6) { startCol = c; startRow = r; }
  }
  const maxCam = Math.max(0, (L.cols * 16) - 256);
  const camX = Math.max(0, Math.min(maxCam, startCol * 16 - 100));
  const yOffset = 80; // show the lower part of the 224px game screen
  for (let r = 0; r < L.rows; r++) {
    const py = r * 16 - yOffset;
    if (py <= -16 || py >= 144) continue;
    for (let c = 0; c < L.cols; c++) {
      const px = c * 16 - camX;
      if (px <= -16 || px >= 256) continue;
      const t = L.tiles[r * L.cols + c] | 0;
      ctx.drawImage(tiles[t] || tiles[0], px, py, 16, 16);
    }
  }
  const ents = ENTITIES.platformer;
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const id = L.entities[r * L.cols + c] | 0;
      if (!id) continue;
      const px = c * 16 - camX, py = r * 16 - yOffset;
      if (px <= -16 || px >= 256 || py <= -16 || py >= 144) continue;
      const def = id === 6 ? { sprite: 0 } : ents.find(e => e.id === id);
      const spr = def ? sprites[def.sprite] : null;
      if (spr) {
        // small dark base shadow so markers stay readable on bright sky
        ctx.fillStyle = 'rgba(9,11,25,0.20)';
        ctx.fillRect(px + 2, py + 13, 12, 3);
        ctx.drawImage(spr, px, py, 16, 16);
      }
    }
  }
  // Make sure the hero is visible even if the level has no Start marker.
  if (!L.entities.includes(6)) {
    const hero = sprites[0];
    const hx = 2 * 16 - camX, hy = 12 * 16 - yOffset;
    if (hero && hx > -16 && hx < 256) ctx.drawImage(hero, hx, hy, 16, 16);
  }
}

function drawShmupPreview(ctx, project, tiles, sprites) {
  const L = project.levels[0];
  const offset = 26;
  for (let row = -2; row < 11; row++) {
    for (let col = 0; col < 16; col++) {
      const wy = ((row * 16 - offset) % 256 + 256) % 256;
      const gridRow = Math.floor(wy / 16) & 15;
      const t = L.tiles[gridRow * 16 + col] | 0;
      ctx.drawImage(tiles[t] || tiles[0], col * 16, row * 16 - offset, 16, 16);
    }
  }
  // A few decorative ships and shots to sell the genre.
  const ship = sprites[0];
  if (ship) {
    const sx = 120, sy = 100;
    ctx.drawImage(ship, sx, sy, 16, 16);
    // twin laser bolts
    for (const by of [84, 70]) {
      ctx.fillStyle = '#2a9df4'; ctx.fillRect(sx + 4, by, 2, 8);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(sx + 5, by + 1, 1, 5);
    }
    ctx.drawImage(ship, sx + 26, sy + 4, 16, 16);
    // enemy scouts at the top
    const scout = sprites[1], weaver = sprites[2], tank = sprites[3];
    if (scout) { ctx.drawImage(scout, 40, 22, 16, 16); ctx.drawImage(scout, 200, 34, 16, 16); }
    if (weaver) ctx.drawImage(weaver, 164, 14, 16, 16);
    if (tank) ctx.drawImage(tank, 64, 46, 16, 16);
    // enemy shots
    ctx.fillStyle = '#ef476f';
    for (const [bx, by] of [[72, 66], [72, 78], [48, 44], [208, 58]]) {
      ctx.fillRect(bx, by, 4, 4); ctx.fillStyle = '#ffd166'; ctx.fillRect(bx + 1, by + 1, 2, 2); ctx.fillStyle = '#ef476f';
    }
  }
}
