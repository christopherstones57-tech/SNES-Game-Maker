// Builds a ready-to-run 1 MiB LoROM .sfc image from a studio project.

import { assemble } from './assembler.js';
import {
  buildBgTiles, buildSpriteTiles, buildFontTiles, buildTilemapPlatformer, buildTilemapShmup,
  buildCollision, buildPlatformerSpawns, buildPlatformerClouds, buildShmupWaves, encodePalette,
  buildSpikeFrames, buildSpriteTileTable, planStageLayout, PLATFORMER_STAGE_STRIDE, SHMUP_STAGE_STRIDE,
  PLATFORMER_OFF_COLLISION, PLATFORMER_OFF_SPAWNS, PLATFORMER_OFF_CLOUDS,
} from './encode.js';
import { MOVING_CLOUD_TILE } from '../art.js';
import { buildPlatformerSource } from './platformer.js';
import { buildShmupSource } from './shmup.js';
import { buildSpcBlob, normalizeChiptune } from './spc.js';
import { normalizeRomSettings, regionDef } from './header.js';
import { textToTiles, cleanTitle } from '../font.js';

export const ROM_SIZE = 1024 * 1024; // 8 Mbit LoROM: 32 banks (program in bank 0, stages in banks 1-31)

function centerX(text) {
  return Math.max(4, Math.floor((256 - text.length * 8) / 2));
}

export function analyzeProject(project) {
  const warnings = [];
  const isPlatformer = project.type === 'platformer';
  const levels = project.levels && project.levels.length ? project.levels : [];
  const multi = levels.length > 1;
  levels.forEach((L, idx) => {
    const pre = multi ? `Stage ${idx + 1}: ` : '';
    const count = (id) => L.entities.reduce((n, v) => n + (v === id ? 1 : 0), 0);
    if (isPlatformer) {
      if (count(6) === 1) { /* ok */ } else if (count(6) === 0) warnings.push(`${pre}No Start marker found — the hero will spawn at the default spot near the left edge.`);
      else warnings.push(`${pre}More than one Start marker found — the last one placed is used on export.`);
      if (count(5) === 0) warnings.push(`${pre}No Goal flag placed — the stage cannot be cleared until you paint one.`);
      if (count(5) > 1) warnings.push(`${pre}More than one Goal flag placed — every flag counts as a goal.`);
      let total = 0;
      for (const v of L.entities) if (v) total++;
      if (total > 127) warnings.push(`${pre}This level has ${total} entity markers; the SNES engine exports the first 127. Remove a few enemies or coins.`);
      let platformTiles = 0;
      for (let i = 0; i < L.tiles.length; i++) if (L.tiles[i] && project.tiles[L.tiles[i]]?.solid) platformTiles++;
      if (platformTiles < 8) warnings.push(`${pre}Very little solid ground — add terrain so the hero has something to stand on.`);
      let cloudCount = 0;
      for (let i = 0; i < L.tiles.length; i++) if ((L.tiles[i] | 0) === MOVING_CLOUD_TILE) cloudCount++;
      if (cloudCount > 16) warnings.push(`${pre}This stage has ${cloudCount} moving-cloud blocks; the SNES engine animates the first 16.`);
    } else {
      const waveCount = L.entities.reduce((n, v) => n + (v ? 1 : 0), 0);
      if (waveCount === 0) warnings.push(`${pre}No enemies or power-ups placed — the mission will end after 30 seconds with no opposition.`);
      if (waveCount > 48) warnings.push(`${pre}There are ${waveCount} wave markers; the SNES engine exports the first 48.`);
    }
  });
  if (project.settings.music === 'custom') {
    const tune = normalizeChiptune(project.settings.chiptune);
    if (!tune.lead.some(Boolean) && !tune.bass.some(Boolean)) {
      warnings.push('Your custom chiptune is empty. Add notes in Music or select a theme in Settings.');
    }
  }
  const rawTitle = String(project.settings.title || project.name || '').toUpperCase().trim();
  if (rawTitle.length > 21) warnings.push('Game title is longer than 21 characters and will be shortened in the ROM header.');
  const romMeta = normalizeRomSettings(project.settings, project.name);
  const region = regionDef(romMeta.region);
  if (region.pal) {
    warnings.push(`Region is set to ${region.label} (PAL) — emulators run PAL cartridges at 50 Hz, about 17% slower than NTSC.`);
  }
  return warnings;
}

export function buildRom(project, { includeSource = false } = {}) {
  const type = project.type;
  const isPlatformer = type === 'platformer';
  const warnings = analyzeProject(project);

  const displayTitle = cleanTitle(project.settings.title || project.name, 'SNES GAME');
  const romMeta = normalizeRomSettings(project.settings, project.name);
  const region = regionDef(romMeta.region);
  const makerCode = romMeta.maker;
  const gameCode = romMeta.gameCode + region.letter;
  const revisionLabel = `1.${romMeta.revision}`;
  const winText = isPlatformer ? 'STAGE CLEAR' : 'MISSION COMPLETE';
  const overText = 'GAME OVER';
  const endText = isPlatformer ? 'YOU WIN!' : 'ALL CLEAR!';
  const promptText = 'PRESS START';
  const stages = project.levels && project.levels.length ? project.levels : [];

  const messages = {
    title: textToTiles(displayTitle),
    press: textToTiles(promptText),
    win: textToTiles(winText),
    over: textToTiles(overText),
    end: textToTiles(endText),
  };
  const centers = {
    title: centerX(displayTitle.slice(0, 21)),
    prompt: centerX(promptText),
    win: centerX(winText),
    over: centerX(overText),
    end: centerX(endText),
  };

  // Stage data lives in LoROM banks 1+ (see encode.js planStageLayout).
  const stageStride = isPlatformer ? PLATFORMER_STAGE_STRIDE : SHMUP_STAGE_STRIDE;
  const stageDma = planStageLayout(stages.length, stageStride);
  const stageBlobs = stages.map((level, idx) => {
    const pre = stages.length > 1 ? `Stage ${idx + 1}: ` : '';
    const blob = new Uint8Array(stageStride);
    if (isPlatformer) {
      blob.set(buildTilemapPlatformer(level), 0);
      blob.set(buildCollision(project, level), PLATFORMER_OFF_COLLISION);
      const sp = buildPlatformerSpawns(project, level);
      blob.set(sp.bytes.subarray(0, PLATFORMER_OFF_CLOUDS - PLATFORMER_OFF_SPAWNS), PLATFORMER_OFF_SPAWNS);
      const cl = buildPlatformerClouds(level);
      blob.set(cl.bytes.subarray(0, 0x40), PLATFORMER_OFF_CLOUDS);
    } else {
      blob.set(buildTilemapShmup(level), 0);
      const wv = buildShmupWaves(project, level);
      blob.set(wv.bytes.subarray(0, 0x188), 0x0800);
    }
    return blob;
  });

  const sfxEnabled = project.settings.sfx !== false;
  const musicEnabled = project.settings.music !== 'off' && project.settings.music !== false;
  const musicTrack = !musicEnabled ? null : project.settings.music === 'custom' ? 'custom' : type;
  const spcBlob = (sfxEnabled || musicEnabled)
    ? buildSpcBlob({ musicTrack, chiptune: project.settings.chiptune }) : null;

  const asset = {
    bgTiles: buildBgTiles(project.tiles),
    sprTiles: buildSpriteTiles(project.sprites),
    fontTiles: buildFontTiles(),
    palBg: encodePalette(project.palettes.bg),
    palSpr: encodePalette(project.palettes.spr),
    sprTileTable: buildSpriteTileTable(),
    spikeFrames: isPlatformer ? buildSpikeFrames(project.tiles) : null,
    stageDma,
    stageCount: stages.length,
    sfxEnabled,
    musicEnabled,
    sfxBlob: spcBlob,
    messages,
    centers,
  };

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
  if (payload.length > 0x7FB0) {
    const e = new Error(`ROM program is too large for bank 0 (${payload.length} bytes, limit ${0x7FB0}).`);
    e.source = source;
    throw e;
  }

  const rom = new Uint8Array(ROM_SIZE);
  rom.set(payload, 0);
  // Place each stage's data block in its LoROM bank (bank N = file offset N * $8000).
  stageDma.forEach((slot, i) => {
    const fileOff = slot.bank * 0x8000 + (slot.addr - 0x8000);
    if (fileOff + stageBlobs[i].length > ROM_SIZE) {
      throw new Error('Stage data does not fit in the 1 MiB ROM. Reduce the number of stages.');
    }
    rom.set(stageBlobs[i], fileOff);
  });
  const sym = (name) => {
    const v = assembled.symbols.get(name.toLowerCase());
    if (v === undefined) throw new Error(`Missing symbol ${name}`);
    return v & 0xFFFF;
  };
  const nmiAddr = sym('nmi');
  const resetAddr = sym('reset');
  const irqAddr = sym('irq');

  // --- Expanded header at $7FB0 (used when developer ID $7FDA is $33) ---
  for (let i = 0; i < 2; i++) rom[0x7FB0 + i] = makerCode.charCodeAt(i);
  for (let i = 0; i < 4; i++) rom[0x7FB2 + i] = gameCode.charCodeAt(i);
  // Reserved bytes and expansion flash/RAM/special version/chipset subtype stay zero.
  for (let i = 0; i < 10; i++) rom[0x7FB6 + i] = 0x00;

  // --- LoROM header at $7FC0 ---
  const titleAscii = displayTitle.slice(0, 21).padEnd(21, ' ');
  for (let i = 0; i < 21; i++) rom[0x7FC0 + i] = Math.max(0x20, Math.min(0x7E, titleAscii.charCodeAt(i) || 0x20));
  rom[0x7FD5] = 0x20; // LoROM, slow ROM
  rom[0x7FD6] = 0x00; // ROM only
  rom[0x7FD7] = 0x0A; // 8 Mbit = 1 MiB
  rom[0x7FD8] = 0x00; // no SRAM
  rom[0x7FD9] = region.code; // country / region
  rom[0x7FDA] = 0x33; // developer ID: expanded header (maker + game code above)
  rom[0x7FDB] = romMeta.revision; // version 1.x
  // $7FE0–$7FE3 are unused by the SNES: carry the optional release date.
  if (romMeta.releaseDate) {
    const [year, month, day] = romMeta.releaseDate.split('-').map(Number);
    rom[0x7FE0] = Math.max(0, Math.min(255, year - 1900));
    rom[0x7FE1] = Math.max(1, Math.min(12, month));
    rom[0x7FE2] = Math.max(1, Math.min(31, day));
  }
  rom[0x7FE3] = 0x00;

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
      region: region.pal ? `${region.label} · PAL 50 Hz` : `${region.label} · NTSC 60 Hz`,
      regionLabel: region.label,
      regionLetter: region.letter,
      regionCode: region.code,
      pal: region.pal,
      makerCode,
      gameCode,
      revision: revisionLabel,
      revisionNumber: romMeta.revision,
      releaseDate: romMeta.releaseDate,
      title: headerTitle,
      displayTitle,
      checksum, checksumHex: '0x' + checksum.toString(16).toUpperCase().padStart(4, '0'),
      complementHex: '0x' + complement.toString(16).toUpperCase().padStart(4, '0'),
      payloadBytes: payload.length,
      bankFree: 0x7FB0 - payload.length,
      stages: stages.length,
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
