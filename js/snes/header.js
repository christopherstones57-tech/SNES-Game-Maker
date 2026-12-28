// SNES cartridge header metadata shared by the studio Settings panel and the ROM builder.

// Country codes for the ROM header ($FFD9) with the matching game-code region letter.
export const ROM_REGIONS = [
  { code: 0x00, label: 'Japan', letter: 'J', pal: false },
  { code: 0x01, label: 'North America', letter: 'E', pal: false },
  { code: 0x02, label: 'Europe', letter: 'P', pal: true },
  { code: 0x03, label: 'Scandinavia', letter: 'W', pal: true },
  { code: 0x06, label: 'France', letter: 'F', pal: true },
  { code: 0x07, label: 'Netherlands', letter: 'H', pal: true },
  { code: 0x08, label: 'Spain', letter: 'S', pal: true },
  { code: 0x09, label: 'Germany', letter: 'D', pal: true },
  { code: 0x0A, label: 'Italy', letter: 'I', pal: true },
  { code: 0x0D, label: 'South Korea', letter: 'K', pal: false },
  { code: 0x0F, label: 'Canada', letter: 'N', pal: false },
  { code: 0x10, label: 'Brazil', letter: 'B', pal: false },
  { code: 0x11, label: 'Australia', letter: 'U', pal: true },
];

export const DEFAULT_REGION = 0x01;
export const DEFAULT_MAKER = '01';
export const MAX_REVISION = 9;

// Uppercase A-Z / 0-9, truncated or padded to an exact header field width.
export function normalizeHeaderCode(value, length, fallback) {
  let text = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!text) text = fallback;
  return text.slice(0, length).padEnd(length, '0');
}

export function gameCodeFromTitle(title) {
  const text = String(title || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (text + 'GAM').slice(0, 3);
}

export function regionDef(code) {
  const n = Number(code);
  return ROM_REGIONS.find(r => r.code === n) || ROM_REGIONS.find(r => r.code === DEFAULT_REGION);
}

export function normalizeRomSettings(settings, fallbackTitle = '') {
  const src = settings && typeof settings === 'object' ? settings : {};
  const region = regionDef(src.region).code;
  const maker = normalizeHeaderCode(src.maker, 2, DEFAULT_MAKER);
  const gameCode = normalizeHeaderCode(src.gameCode, 3, gameCodeFromTitle(src.title || fallbackTitle));
  const parsedRevision = parseInt(src.revision, 10);
  const revision = Number.isFinite(parsedRevision) ? Math.max(0, Math.min(MAX_REVISION, parsedRevision)) : 0;
  const rawDate = typeof src.releaseDate === 'string' ? src.releaseDate.trim() : '';
  const releaseDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
  return { maker, gameCode, region, revision, releaseDate };
}
