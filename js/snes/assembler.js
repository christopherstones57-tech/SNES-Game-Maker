// A compact two-pass 65816 assembler covering the instruction subset used by
// the built-in game engines. Output starts at CPU address $8000 (LoROM bank 0).

const BRANCHES = {
  bcc: 0x90, bcs: 0xB0, beq: 0xF0, bmi: 0x30, bne: 0xD0,
  bpl: 0x10, bra: 0x80, bvc: 0x50, bvs: 0x70,
};

const IMPLIED = {
  brk: 0x00, clc: 0x18, cld: 0xD8, cli: 0x58, clv: 0xB8, dex: 0xCA, dey: 0x88,
  inx: 0xE8, iny: 0xC8, nop: 0xEA, pha: 0x48, phb: 0x8B, phd: 0x0B, phk: 0x4B,
  php: 0x08, phx: 0xDA, phy: 0x5A, pla: 0x68, plb: 0xAB, pld: 0x2B, plp: 0x28,
  plx: 0xFA, ply: 0x7A, rti: 0x40, rts: 0x60, rtl: 0x6B, sec: 0x38, sed: 0xF8,
  sei: 0x78, stp: 0xDB, tax: 0xAA, tay: 0xA8, tcd: 0x5B, tcs: 0x1B, tdc: 0x7B,
  tsc: 0x3B, tsx: 0xBA, txa: 0x8A, txs: 0x9A, txy: 0x9B, tya: 0x98, tyx: 0xBB,
  wai: 0xCB, xba: 0xEB, xce: 0xFB,
};

// mode -> opcode
const OPS = {
  adc: { imm: 0x69, dp: 0x65, dpx: 0x75, abs: 0x6D, absx: 0x7D, absy: 0x79 },
  and: { imm: 0x29, dp: 0x25, dpx: 0x35, abs: 0x2D, absx: 0x3D, absy: 0x39 },
  asl: { acc: 0x0A, dp: 0x06, dpx: 0x16, abs: 0x0E, absx: 0x1E },
  bit: { imm: 0x89, dp: 0x24, dpx: 0x34, abs: 0x2C, absx: 0x3C },
  cmp: { imm: 0xC9, dp: 0xC5, dpx: 0xD5, abs: 0xCD, absx: 0xDD, absy: 0xD9 },
  cpx: { imm: 0xE0, dp: 0xE4, abs: 0xEC },
  cpy: { imm: 0xC0, dp: 0xC4, abs: 0xCC },
  dec: { acc: 0x3A, dp: 0xC6, dpx: 0xD6, abs: 0xCE, absx: 0xDE },
  eor: { imm: 0x49, dp: 0x45, dpx: 0x55, abs: 0x4D, absx: 0x5D, absy: 0x59 },
  inc: { acc: 0x1A, dp: 0xE6, dpx: 0xF6, abs: 0xEE, absx: 0xFE },
  jmp: { abs: 0x4C, ind: 0x6C, indx: 0x7C },
  jsr: { abs: 0x20 },
  lda: { imm: 0xA9, dp: 0xA5, dpx: 0xB5, abs: 0xAD, absx: 0xBD, absy: 0xB9, ind: 0xB2, indy: 0xB1 },
  ldx: { imm: 0xA2, dp: 0xA6, dpy: 0xB6, abs: 0xAE, absy: 0xBE },
  ldy: { imm: 0xA0, dp: 0xA4, dpx: 0xB4, abs: 0xAC, absx: 0xBC },
  lsr: { acc: 0x4A, dp: 0x46, dpx: 0x56, abs: 0x4E, absx: 0x5E },
  ora: { imm: 0x09, dp: 0x05, dpx: 0x15, abs: 0x0D, absx: 0x1D, absy: 0x19 },
  rol: { acc: 0x2A, dp: 0x26, dpx: 0x36, abs: 0x2E, absx: 0x3E },
  ror: { acc: 0x6A, dp: 0x66, dpx: 0x76, abs: 0x6E, absx: 0x7E },
  sbc: { imm: 0xE9, dp: 0xE5, dpx: 0xF5, abs: 0xED, absx: 0xFD, absy: 0xF9 },
  rep: { imm: 0xC2 },
  sep: { imm: 0xE2 },
  pea: { imm: 0xF4 },
  sta: { dp: 0x85, dpx: 0x95, abs: 0x8D, absx: 0x9D, absy: 0x99, ind: 0x92, indy: 0x91 },
  stx: { dp: 0x86, dpy: 0x96, abs: 0x8E },
  sty: { dp: 0x84, dpx: 0x94, abs: 0x8C },
  stz: { dp: 0x64, dpx: 0x74, abs: 0x9C, absx: 0x9E },
};

const IMM_A = new Set(['lda', 'and', 'ora', 'eor', 'adc', 'sbc', 'cmp', 'bit']);
const IMM_X = new Set(['ldx', 'ldy', 'cpx', 'cpy']);

// ---------------------------------------------------------------------------
// Expression parsing
// ---------------------------------------------------------------------------
function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '$') {
      let j = i + 1; while (j < src.length && /[0-9A-Fa-f]/.test(src[j])) j++;
      if (j === i + 1) throw new Error(`Bad hex number in "${src}"`);
      tokens.push({ t: 'num', v: parseInt(src.slice(i + 1, j), 16) }); i = j; continue;
    }
    if (ch === '%' && /[01]/.test(src[i + 1] || '')) {
      let j = i + 1; while (j < src.length && /[01]/.test(src[j])) j++;
      tokens.push({ t: 'num', v: parseInt(src.slice(i + 1, j), 2), raw: src.slice(i, j) }); i = j; continue;
    }
    if (ch === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
      let j = i + 2; while (j < src.length && /[0-9A-Fa-f]/.test(src[j])) j++;
      tokens.push({ t: 'num', v: parseInt(src.slice(i + 2, j), 16) }); i = j; continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i; while (j < src.length && /[0-9]/.test(src[j])) j++;
      tokens.push({ t: 'num', v: parseInt(src.slice(i, j), 10) }); i = j; continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      tokens.push({ t: 'sym', v: src.slice(i, j) }); i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (two === '<<' || two === '>>') { tokens.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/&|^(),~'.includes(ch)) { tokens.push({ t: 'op', v: ch }); i++; continue; }
    throw new Error(`Unexpected character '${ch}' in expression "${src}"`);
  }
  return tokens;
}

function parseExprAst(src) {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const eat = (v) => {
    const t = tokens[pos];
    if (!t || (v && t.v !== v)) throw new Error(`Expected ${v || 'token'} in "${src}"`);
    pos++; return t;
  };
  const isOp = (...ops) => { const t = peek(); return t && t.t === 'op' && ops.includes(t.v); };

  function primary() {
    const t = peek();
    if (!t) throw new Error(`Unexpected end of expression "${src}"`);
    if (t.t === 'num') { pos++; return { k: 'num', v: t.v }; }
    if (t.t === 'sym') {
      pos++;
      if (peek() && peek().v === '(') {
        eat('('); const arg = parseOr(); eat(')');
        const fn = t.v.toLowerCase();
        if (fn !== 'lo' && fn !== 'hi') throw new Error(`Unknown function "${t.v}"`);
        return { k: 'fn', fn, arg };
      }
      return { k: 'sym', name: t.v };
    }
    if (isOp('(')) { eat('('); const e = parseOr(); eat(')'); return e; }
    if (isOp('-')) { pos++; return { k: 'neg', arg: unary() }; }
    if (isOp('+')) { pos++; return unary(); }
    if (isOp('~')) { pos++; return { k: 'not', arg: unary() }; }
    throw new Error(`Unexpected token '${t.v}' in "${src}"`);
  }
  function unary() { return primary(); }
  function mul() { let a = unary(); while (isOp('*', '/')) { const op = eat().v; a = { k: 'bin', op, a, b: unary() }; } return a; }
  function add() { let a = mul(); while (isOp('+', '-')) { const op = eat().v; a = { k: 'bin', op, a, b: mul() }; } return a; }
  function shift() { let a = add(); while (isOp('<<', '>>')) { const op = eat().v; a = { k: 'bin', op, a, b: add() }; } return a; }
  function bitand() { let a = shift(); while (isOp('&')) { eat(); a = { k: 'bin', op: '&', a, b: shift() }; } return a; }
  function bitxor() { let a = bitand(); while (isOp('^')) { eat(); a = { k: 'bin', op: '^', a, b: bitand() }; } return a; }
  function parseOr() { let a = bitxor(); while (isOp('|')) { eat(); a = { k: 'bin', op: '|', a, b: bitxor() }; } return a; }

  const ast = parseOr();
  if (pos !== tokens.length) throw new Error(`Unexpected trailing text in expression "${src}"`);
  return ast;
}

function evalAst(node, symbols, allowUnknown = false) {
  switch (node.k) {
    case 'num': return node.v;
    case 'sym': {
      const key = node.name.toLowerCase();
      if (symbols.has(key)) return symbols.get(key);
      if (allowUnknown) return null;
      throw new Error(`Unknown symbol "${node.name}"`);
    }
    case 'neg': { const v = evalAst(node.arg, symbols, allowUnknown); return v === null ? null : -v; }
    case 'not': { const v = evalAst(node.arg, symbols, allowUnknown); return v === null ? null : (~v) & 0xFFFF; }
    case 'fn': {
      const v = evalAst(node.arg, symbols, allowUnknown); if (v === null) return null;
      return node.fn === 'lo' ? (v & 0xFF) : ((v >> 8) & 0xFF);
    }
    case 'bin': {
      const a = evalAst(node.a, symbols, allowUnknown), b = evalAst(node.b, symbols, allowUnknown);
      if (a === null || b === null) return null;
      switch (node.op) {
        case '+': return a + b; case '-': return a - b; case '*': return a * b;
        case '/': if (b === 0) throw new Error('Division by zero in expression'); return Math.trunc(a / b);
        case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
        case '<<': return a << b; case '>>': return a >> b;
        default: throw new Error(`Bad operator ${node.op}`);
      }
    }
    default: throw new Error('Bad expression');
  }
}

// ---------------------------------------------------------------------------
// Assembler
// ---------------------------------------------------------------------------
export function assemble(source, origin = 0x8000) {
  const symbols = new Map(); // lowercase name -> value
  const ir = [];
  let pc = origin;
  const lines = source.split(/\r?\n/);

  let aWidth = 8, xWidth = 8; // 65816 starts in emulation mode; our code switches early.
  const setWidth = (mask, isRep) => {
    // rep clears bits, sep sets bits
    const clearA = isRep && (mask & 0x20); const setA = !isRep && (mask & 0x20);
    const clearX = isRep && (mask & 0x10); const setX = !isRep && (mask & 0x10);
    if (clearA) aWidth = 16; if (setA) aWidth = 8;
    if (clearX) xWidth = 16; if (setX) xWidth = 8;
  };
  const immWidthFor = (mnem) => {
    if (mnem === 'rep' || mnem === 'sep') return 1;
    if (mnem === 'pea') return 2;
    if (IMM_A.has(mnem)) return aWidth === 16 ? 2 : 1;
    if (IMM_X.has(mnem)) return xWidth === 16 ? 2 : 1;
    return 1;
  };

  const err = (lineNo, msg) => { throw new Error(`Line ${lineNo}: ${msg}`); };

  for (let li = 0; li < lines.length; li++) {
    const lineNo = li + 1;
    let line = lines[li];
    // strip comments (no string literals in assembly source)
    const ci = line.indexOf(';');
    if (ci >= 0) line = line.slice(0, ci);
    line = line.trim();
    if (!line) continue;

    // labels (possibly followed by code)
    for (;;) {
      const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
      if (!m) break;
      const key = m[1].toLowerCase();
      if (symbols.has(key) && !key.startsWith('__')) {
        // Allow duplicate constant names only for labels? No: report mismatch.
        err(lineNo, `Duplicate symbol "${m[1]}"`);
      }
      symbols.set(key, pc);
      line = m[2].trim();
      if (!line) break;
    }
    if (!line) continue;

    if (line.startsWith('.')) {
      const m = line.match(/^\.([A-Za-z]+)\s*(.*)$/);
      if (!m) err(lineNo, `Bad directive: ${line}`);
      const d = m[1].toLowerCase(); const rest = m[2].trim();
      if (d === 'equ') {
        const mm = rest.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+(.+)$/);
        if (!mm) err(lineNo, 'Usage: .equ NAME expression');
        const ast = parseExprAst(mm[2]);
        let val;
        try { val = evalAst(ast, symbols, false); } catch (e) { err(lineNo, e.message); }
        symbols.set(mm[1].toLowerCase(), val);
        continue;
      }
      if (d === 'byte' || d === 'word') {
        const parts = splitList(rest);
        if (!parts.length) err(lineNo, `.${d} needs at least one value`);
        for (const p of parts) {
          const ast = parseExprAst(p);
          ir.push({ kind: d, ast, offset: pc - origin, lineNo });
          pc += d === 'byte' ? 1 : 2;
        }
        continue;
      }
      err(lineNo, `Unknown directive .${d}`);
    }

    // instruction
    const m = line.match(/^([A-Za-z]{3})\b\s*(.*)$/);
    if (!m) err(lineNo, `Cannot parse: ${line}`);
    const mnem = m[1].toLowerCase();
    let operand = m[2].trim();
    const offset = pc - origin;

    if (BRANCHES[mnem] !== undefined) {
      const ast = parseExprAst(operand);
      ir.push({ kind: 'branch', mnem, opcode: BRANCHES[mnem], ast, offset, lineNo });
      pc += 2; continue;
    }
    if (mnem === 'brl') {
      const ast = parseExprAst(operand);
      ir.push({ kind: 'brl', opcode: 0x82, ast, offset, lineNo });
      pc += 3; continue;
    }
    if (IMPLIED[mnem] !== undefined) {
      if (operand) err(lineNo, `${mnem} takes no operand`);
      ir.push({ kind: 'raw', bytes: [IMPLIED[mnem]], offset, lineNo });
      pc += 1; continue;
    }

    const table = OPS[mnem];
    if (!table) err(lineNo, `Unknown instruction "${mnem}"`);
    if (!operand) {
      if (table.acc !== undefined) {
        ir.push({ kind: 'raw', bytes: [table.acc], offset, lineNo }); pc += 1; continue;
      }
      err(lineNo, `${mnem} needs an operand`);
    }

    const low = operand.toLowerCase();
    if (low === 'a' && table.acc !== undefined) {
      ir.push({ kind: 'raw', bytes: [table.acc], offset, lineNo }); pc += 1; continue;
    }

    if (operand.startsWith('#')) {
      const ast = parseExprAst(operand.slice(1));
      if (table.imm === undefined) err(lineNo, `${mnem} has no immediate mode`);
      const width = immWidthFor(mnem);
      // Track SEP/REP constant flags during pass 1.
      if (mnem === 'rep' || mnem === 'sep') {
        let v;
        try { v = evalAst(ast, symbols, false); } catch (e) { err(lineNo, e.message); }
        if (v === null) err(lineNo, 'rep/sep operand must be a constant');
        setWidth(v, mnem === 'rep');
      }
      ir.push({ kind: 'imm', opcode: table.imm, ast, width, offset, lineNo });
      pc += 1 + width; continue;
    }

    // (expr,y) and (expr)
    let mm = operand.match(/^\((.+)\)\s*,\s*y$/i);
    if (mm) {
      if (table.indy === undefined) err(lineNo, `${mnem} has no (dp),y mode`);
      const ast = parseExprAst(mm[1].trim());
      ir.push({ kind: 'operand', opcode: table.indy, ast, width: 1, mode: 'dpind', offset, lineNo });
      pc += 2; continue;
    }
    mm = operand.match(/^\((.+)\)$/);
    if (mm) {
      if (table.ind === undefined) err(lineNo, `${mnem} has no (dp) mode`);
      const ast = parseExprAst(mm[1].trim());
      const width = (mnem === 'jmp' ? 2 : 1);
      ir.push({ kind: 'operand', opcode: table.ind, ast, width, mode: 'ind', offset, lineNo });
      pc += 1 + width; continue;
    }

    // index register
    let index = null;
    mm = operand.match(/^(.+?)\s*,\s*([xy])$/i);
    if (mm) { operand = mm[1].trim(); index = mm[2].toLowerCase(); }
    const ast = parseExprAst(operand);
    let val = null;
    try { val = evalAst(ast, symbols, true); } catch (e) { err(lineNo, e.message); }

    let mode;
    if (index === 'x') {
      if (val !== null && val >= 0 && val <= 0xFF && table.dpx !== undefined) mode = 'dp';
      else if (table.absx !== undefined) mode = 'abs';
      else if (table.dpx !== undefined) mode = 'dp';
      else err(lineNo, `${mnem} cannot use X indexing`);
      mode = mode === 'dp' ? 'dpx' : 'absx';
    } else if (index === 'y') {
      if (val !== null && val >= 0 && val <= 0xFF && table.dpy !== undefined) mode = 'dpy';
      else if (table.absy !== undefined) mode = 'absy';
      else if (table.dpy !== undefined) mode = 'dpy';
      else err(lineNo, `${mnem} cannot use Y indexing`);
    } else {
      if (table.abs === undefined && table.dp === undefined) err(lineNo, `${mnem} needs absolute addressing`);
      if (mnem === 'jmp' || mnem === 'jsr') mode = 'abs';
      else if (val !== null && val >= 0 && val <= 0xFF && table.dp !== undefined) mode = 'dp';
      else mode = 'abs';
    }
    const opcode = table[mode];
    if (opcode === undefined) err(lineNo, `${mnem} does not support mode ${mode}`);
    const width = (mode === 'dp' || mode === 'dpx' || mode === 'dpy') ? 1 : 2;
    ir.push({ kind: 'operand', opcode, ast, width, mode, offset, lineNo });
    pc += 1 + width;
  }

  // Pass 2: emit
  const out = [];
  const emit = (b) => { out.push(b & 0xFF); };
  const checkRange = (v, lo, hi, lineNo, what) => {
    if (v < lo || v > hi) err(lineNo, `${what} out of range: ${v} (allowed ${lo}..${hi})`);
  };
  for (const item of ir) {
    if (out.length !== item.offset) {
      throw new Error(`Internal assembler error at line ${item.lineNo}: layout mismatch ${out.length} vs ${item.offset}`);
    }
    if (item.kind === 'raw') { item.bytes.forEach(emit); continue; }
    if (item.kind === 'byte' || item.kind === 'word') {
      let v;
      try { v = evalAst(item.ast, symbols, false); } catch (e) { err(item.lineNo, e.message); }
      if (item.kind === 'byte') { checkRange(v, 0, 255, item.lineNo, '.byte value'); emit(v); }
      else { checkRange(v, -32768, 65535, item.lineNo, '.word value'); emit(v & 0xFF); emit((v >> 8) & 0xFF); }
      continue;
    }
    if (item.kind === 'branch' || item.kind === 'brl') {
      let target;
      try { target = evalAst(item.ast, symbols, false); } catch (e) { err(item.lineNo, e.message); }
      emit(item.opcode);
      if (item.kind === 'branch') {
        const rel = target - (origin + item.offset + 2);
        checkRange(rel, -128, 127, item.lineNo, `Branch to $${target.toString(16)}`);
        emit(rel & 0xFF);
      } else {
        const rel = target - (origin + item.offset + 3);
        checkRange(rel, -32768, 32767, item.lineNo, `Long branch to $${target.toString(16)}`);
        emit(rel & 0xFF); emit((rel >> 8) & 0xFF);
      }
      continue;
    }
    if (item.kind === 'imm') {
      let v;
      try { v = evalAst(item.ast, symbols, false); } catch (e) { err(item.lineNo, e.message); }
      emit(item.opcode);
      if (item.width === 1) { checkRange(v, -128, 255, item.lineNo, 'Immediate value'); emit(v); }
      else { checkRange(v, -32768, 65535, item.lineNo, 'Immediate value'); emit(v & 0xFF); emit((v >> 8) & 0xFF); }
      continue;
    }
    if (item.kind === 'operand') {
      let v;
      try { v = evalAst(item.ast, symbols, false); } catch (e) { err(item.lineNo, e.message); }
      emit(item.opcode);
      if (item.width === 1) { checkRange(v, 0, 255, item.lineNo, 'Direct page address'); emit(v); }
      else { checkRange(v, 0, 65535, item.lineNo, 'Address'); emit(v & 0xFF); emit((v >> 8) & 0xFF); }
      continue;
    }
  }

  return { bytes: Uint8Array.from(out), symbols, endPc: pc };
}

function splitList(s) {
  const parts = []; let depth = 0; let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

export const _testing = { OPS, IMPLIED, BRANCHES, parseExprAst, evalAst };
