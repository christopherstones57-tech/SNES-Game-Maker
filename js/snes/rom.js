// Builds a ready-to-run 256 KiB LoROM .sfc image from a studio project.

import { assemble } from './assembler.js';
import {
  buildBgTiles, buildSpriteTiles, buildFontTiles, buildTilemapPlatformer, buildTilemapShmup,
  buildCollision, buildPlatformerSpawns, buildShmupWaves, encodePalette, buildSpriteTileTable,
} from './encode.js';
import { buildPlatformerSource } from './platformer.js';
import { buildShmupSource } from './shmup.js';
import { textToTiles, cleanTitle } from '../font.js';

export const ROM_SIZE = 256 * 1024;

function centerX(text) {
  return Math.max(4, Math.floor((256 - text.length * 8) / 2));
}

export function analyzeProject(project) {
  const warnings = [];
  const isPlatformer = project.type === 'platformer';
  const L = project.level;
  const count = (id) => L.entities.reduce((n, v) => n + (v === id ? 1 : 0), 0);
  if (isPlatformer) {
    if (count(6) === 1) { /* ok */ } else if (count(6) === 0) warnings.push('No Start marker found — the hero will spawn at the default spot near the left edge.');
    else warnings.push('More than one Start marker found — the last one placed is used on export.');
    if (count(5) === 0) warnings.push('No Goal flag placed — the stage cannot be cleared until you paint one.');
    if (count(5) > 1) warnings.push('More than one Goal flag placed — every flag counts as a goal.');
    let total = 0;
    for (const v of L.entities) if (v) total++;
    if (total > 31) warnings.push(`This level has ${total} entity markers; the SNES engine exports the first 31. Remove a few enemies or coins.`);
    let platformTiles = 0;
    for (let i = 0; i < L.tiles.length; i++) if (L.tiles[i] && project.tiles[L.tiles[i]]?.solid) platformTiles++;
    if (platformTiles < 8) warnings.push('Very little solid ground — add terrain so the hero has something to stand on.');
  } else {
    const waveCount = L.entities.reduce((n, v) => n + (v ? 1 : 0), 0);
    if (waveCount === 0) warnings.push('No enemies or power-ups placed — the mission will end after 30 seconds with no opposition.');
    if (waveCount > 48) warnings.push(`There are ${waveCount} wave markers; the SNES engine exports the first 48.`);
    const titleLen = cleanTitle(project.settings.title || project.name).length;
    if (titleLen >= 21) warnings.push('The in-game title uses 21 characters — the SNES header title limit. Longer titles are shortened.');
  }
  const rawTitle = String(project.settings.title || project.name || '').toUpperCase().trim();
  if (rawTitle.length > 21) warnings.push('Game title is longer than 21 characters and will be shortened in the ROM header.');
  return warnings;
}

export function buildRom(project, { includeSource = false } = {}) {
  const type = project.type;
  const isPlatformer = type === 'platformer';
  const warnings = analyzeProject(project);

  const displayTitle = cleanTitle(project.settings.title || project.name, 'SNES GAME');
  const winText = isPlatformer ? 'STAGE CLEAR' : 'MISSION COMPLETE';
  const overText = 'GAME OVER';
  const promptText = 'PRESS START';
  const tileLen = (s) => Math.max(1, Math.min(21, s.length));

  const messages = {
    title: textToTiles(displayTitle),
    press: textToTiles(promptText),
    win: textToTiles(winText),
    over: textToTiles(overText),
  };
  const centers = {
    title: centerX(displayTitle.slice(0, 21)),
    prompt: centerX(promptText),
    win: centerX(winText),
    over: centerX(overText),
  };

  const asset = {
    bgTiles: buildBgTiles(project.tiles),
    sprTiles: buildSpriteTiles(project.sprites),
    fontTiles: buildFontTiles(),
    tilemap: isPlatformer ? buildTilemapPlatformer(project.level) : buildTilemapShmup(project.level),
    palBg: encodePalette(project.palettes.bg),
    palSpr: encodePalette(project.palettes.spr),
    collision: buildCollision(project),
    spawns: buildPlatformerSpawns(project).bytes,
    waves: buildShmupWaves(project).bytes,
    sprTileTable: buildSpriteTileTable(),
    messages,
    centers,
  };
  if (isPlatformer) {
    const sp = buildPlatformerSpawns(project);
    if (sp.truncated) warnings.push('Some entity markers were left out because the platformer entity limit (31) was reached.');
  } else {
    const wv = buildShmupWaves(project);
    if (wv.truncated) warnings.push('Some wave markers were left out because the 48-enemy limit was reached.');
  }

  let source = null;
  let assembled;
  try {
    source = isPlatformer ? buildPlatformerSource(project, asset) : buildShmupSource(project, asset);
    assembled = assemble(source, 0x8000);
  } catch (err) {
    const e = new Error(`ROM assembly failed: ${err.message}`);
    e.source = source;
    throw e;
  }

  const payload = assembled.bytes;
  if (payload.length > 0x7FC0) {
    const e = new Error(`ROM program is too large for bank 0 (${payload.length} bytes, limit ${0x7FC0}).`);
    e.source = source;
    throw e;
  }

  const rom = new Uint8Array(ROM_SIZE);
  rom.set(payload, 0);
  const sym = (name) => {
    const v = assembled.symbols.get(name.toLowerCase());
    if (v === undefined) throw new Error(`Missing symbol ${name}`);
    return v & 0xFFFF;
  };
  const nmiAddr = sym('nmi');
  const resetAddr = sym('reset');
  const irqAddr = sym('irq');

  // --- LoROM header at $7FC0 ---
  const titleAscii = displayTitle.slice(0, 21).padEnd(21, ' ');
  for (let i = 0; i < 21; i++) rom[0x7FC0 + i] = Math.max(0x20, Math.min(0x7E, titleAscii.charCodeAt(i) || 0x20));
  rom[0x7FD5] = 0x20; // LoROM, slow ROM
  rom[0x7FD6] = 0x00; // ROM only
  rom[0x7FD7] = 0x08; // 2 Mbit = 256 KiB
  rom[0x7FD8] = 0x00; // no SRAM
  rom[0x7FD9] = 0x01; // North America (NTSC)
  rom[0x7FDA] = 0x00; // license code
  rom[0x7FDB] = 0x00; // version 1.0
  // Maker code / reserved
  for (let i = 0; i < 0x30; i++) rom[0x7FC0 + 0x30 + i] = 0x00;

  const putVec = (addr, val) => { rom[addr] = val & 0xFF; rom[addr + 1] = (val >> 8) & 0xFF; };
  // Native vectors
  putVec(0x7FE4, irqAddr);  // COP
  putVec(0x7FE6, irqAddr);  // BRK
  putVec(0x7FE8, irqAddr);  // ABORT
  putVec(0x7FEA, nmiAddr);  // NMI
  putVec(0x7FEC, irqAddr);
  putVec(0x7FEE, irqAddr);  // IRQ
  putVec(0x7FF0, irqAddr);
  putVec(0x7FF2, irqAddr);
  // Emulation vectors
  putVec(0x7FF4, irqAddr);  // COP
  putVec(0x7FF6, irqAddr);  // BRK
  putVec(0x7FF8, irqAddr);  // ABORT
  putVec(0x7FFA, nmiAddr);  // NMI
  putVec(0x7FFC, resetAddr); // RESET
  putVec(0x7FFE, irqAddr);  // IRQ/BRK

  // Checksum: sum all bytes with checksum fields zeroed.
  rom[0x7FDC] = 0; rom[0x7FDD] = 0; rom[0x7FDE] = 0; rom[0x7FDF] = 0;
  let sum = 0;
  for (let i = 0; i < rom.length; i++) sum = (sum + rom[i]) & 0xFFFF;
  const checksum = sum;
  const complement = checksum ^ 0xFFFF;
  rom[0x7FDC] = complement & 0xFF;
  rom[0x7FDD] = (complement >> 8) & 0xFF;
  rom[0x7FDE] = checksum & 0xFF;
  rom[0x7FDF] = (checksum >> 8) & 0xFF;

  const safeName = (project.name || 'snes-game').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_') || 'snes-game';
  const fileName = `${safeName}.sfc`;
  const headerTitle = titleAscii.trim();

  const out = {
    bytes: rom, fileName, warnings,
    info: {
      size: ROM_SIZE,
      map: 'LoROM (slow, map mode $20)',
      region: 'NTSC / North America',
      title: headerTitle,
      displayTitle,
      checksum, checksumHex: '0x' + checksum.toString(16).toUpperCase().padStart(4, '0'),
      complementHex: '0x' + complement.toString(16).toUpperCase().padStart(4, '0'),
      payloadBytes: payload.length,
      bankFree: 0x7FC0 - payload.length,
      resetAddr, nmiAddr, irqAddr,
      resetHex: '$' + resetAddr.toString(16).toUpperCase().padStart(4, '0'),
      nmiHex: '$' + nmiAddr.toString(16).toUpperCase().padStart(4, '0'),
    },
  };
  if (includeSource) out.source = source;
  return out;
}

export function downloadRom(project) {
  const built = buildRom(project);
  const blob = new Blob([built.bytes], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = built.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return built;
}
