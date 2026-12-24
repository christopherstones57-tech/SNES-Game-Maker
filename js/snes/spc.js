// SPC700 sound-effect driver: a tiny APU RAM program + BRR loop waveforms +
// per-frame effect scripts that the 65816 engine uploads at boot and triggers
// through the APU I/O ports.

export const SFX = { JUMP: 1, STOMP: 2, COIN: 3, SHOT: 4, HIT: 5, CLEAR: 6 };

const ORIGIN = 0x0200;
const CODE_LIMIT = 0x0400;
const DIR_ADDR = 0x0400;
const WAVE_SQUARE = 0x0410;
const WAVE_PULSE = 0x0419;
const SRC_TBL = 0x0430;
const KON_TBL = 0x0436;
const PTR_LO_TBL = 0x043C;
const PTR_HI_TBL = 0x0442;
const SCRIPT_BASE = 0x0450;
const SCRIPT_LIMIT = 0x0600;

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
  mov a, #$04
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
  ; init voices 0..5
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
  cmp x, #6
  bne init_voice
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
  cmp a, #6
  bcs no_cmd
  mov x, a
  call trigger
no_cmd:
  mov a, $F6
  cmp a, $01
  beq main_loop
  mov $01, a
  call tick
  bra main_loop

; X = effect / voice index 0..5
trigger:
  mov a, x
  xcn a
  mov $03, a
  mov a, $0430+x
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
  mov a, $043C+x
  mov $10+x, a
  mov a, $0442+x
  mov $16+x, a
  mov a, #1
  mov $1C+x, a
  mov a, $0436+x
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
  mov a, $02
  beq tick_done
  mov y, a
  mov a, #$4C
  movw $F2, ya
  mov a, #0
  mov $02, a
tick_done:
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
  return [jump, stomp, coin, shot, hit, clear].map(toBytes);
}

export function buildSpcBlob() {
  const assembled = spcAssemble(SPC_SOURCE, ORIGIN);
  if (assembled.bytes.length > CODE_LIMIT - ORIGIN) {
    throw new Error('SPC700 sound driver code does not fit in its reserved area.');
  }
  const scripts = makeScripts();
  const scriptAddrs = [];
  let cursor = SCRIPT_BASE;
  for (const bytes of scripts) {
    scriptAddrs.push(cursor);
    cursor += bytes.length;
  }
  if (cursor > SCRIPT_LIMIT) throw new Error('SPC700 sound-effect scripts are too large.');

  const blob = new Uint8Array(cursor - ORIGIN);
  const put = (addr, bytes) => blob.set(bytes, addr - ORIGIN);
  put(ORIGIN, assembled.bytes);

  // Sample directory (page 4): square, pulse, square again for noise voices.
  const dir = new Uint8Array(12);
  const entry = (i, addr) => {
    dir[i * 4] = addr & 0xFF; dir[i * 4 + 1] = (addr >> 8) & 0xFF;
    dir[i * 4 + 2] = addr & 0xFF; dir[i * 4 + 3] = (addr >> 8) & 0xFF;
  };
  entry(0, WAVE_SQUARE);
  entry(1, WAVE_PULSE);
  entry(2, WAVE_SQUARE);
  put(DIR_ADDR, dir);

  put(WAVE_SQUARE, brrLoop([5, 5, 5, 5, 5, 5, 5, 5, -5, -5, -5, -5, -5, -5, -5, -5]));
  put(WAVE_PULSE, brrLoop([5, 5, 5, 5, -5, -5, -5, -5, -5, -5, -5, -5, -5, -5, -5, -5]));

  // Per-voice tables, indexed by effect id - 1.
  put(SRC_TBL, Uint8Array.from([0, 0, 1, 1, 0, 0]));
  put(KON_TBL, Uint8Array.from([0x01, 0x02, 0x04, 0x08, 0x10, 0x20]));
  put(PTR_LO_TBL, Uint8Array.from(scriptAddrs.map(a => a & 0xFF)));
  put(PTR_HI_TBL, Uint8Array.from(scriptAddrs.map(a => (a >> 8) & 0xFF)));
  scripts.forEach((bytes, i) => put(scriptAddrs[i], Uint8Array.from(bytes)));
  return blob;
}
