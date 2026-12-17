/**
 * Minimal parser for SimulationCraft's generated C++ data files (engine/dbc/generated/*.inc).
 * They are brace-initialised arrays of structs: `static ... __name[...] = { {..}, {..} };`
 * or `static constexpr std::array<T, N> __name { { {..}, {..} } };`.
 * Values come back as nested arrays of numbers / strings / raw tokens.
 */
export type IncValue = number | string | IncValue[];

/** Parse the initialiser of the array named `name`. `stdArray` unwraps the extra brace pair of std::array. */
export function parseIncArray(text: string, name: string, stdArray: boolean): IncValue[] {
  const at = findDecl(text, name);
  const open = text.indexOf('{', at);
  if (open < 0) throw new Error(`no initialiser for ${name}`);
  const p = new P(text, open);
  const v = p.value();
  if (!Array.isArray(v)) throw new Error(`${name} is not an array`);
  if (stdArray) {
    if (v.length !== 1 || !Array.isArray(v[0])) throw new Error(`${name}: expected std::array double braces`);
    return v[0] as IncValue[];
  }
  return v;
}

const declRe = (name: string) => new RegExp(`\\b${name}\\b\\s*(\\[|\\{|=)`);

/** Whether `text` declares an array called `name`. */
export const hasIncArray = (text: string, name: string): boolean => declRe(name).test(text);

function findDecl(text: string, name: string): number {
  // Match the declaration, not a use: the name followed by `[`, ` {` or ` =`.
  const m = declRe(name).exec(text);
  if (!m) throw new Error(`array ${name} not found`);
  return m.index;
}

class P {
  constructor(private s: string, private i: number) {}

  private skip(): void {
    const s = this.s;
    for (;;) {
      const c = s.charCodeAt(this.i);
      if (c === 32 || c === 9 || c === 10 || c === 13) { this.i++; continue; }
      if (c === 47 && s.charCodeAt(this.i + 1) === 42) { // /* */
        const e = s.indexOf('*/', this.i + 2);
        this.i = e < 0 ? s.length : e + 2; continue;
      }
      if (c === 47 && s.charCodeAt(this.i + 1) === 47) { // //
        const e = s.indexOf('\n', this.i);
        this.i = e < 0 ? s.length : e + 1; continue;
      }
      return;
    }
  }

  value(): IncValue {
    this.skip();
    const s = this.s;
    const c = s[this.i];
    if (c === '{') {
      this.i++;
      const out: IncValue[] = [];
      for (;;) {
        this.skip();
        if (s[this.i] === '}') { this.i++; return out; }
        out.push(this.value());
        this.skip();
        if (s[this.i] === ',') this.i++;
        else if (s[this.i] !== '}') throw new Error(`unexpected "${s[this.i]}" at ${this.i}`);
      }
    }
    if (c === '"') {
      let j = this.i + 1;
      let str = '';
      while (s[j] !== '"') {
        if (s[j] === '\\') { const n = s[j + 1]; str += n === 'n' ? '\n' : n === 'r' ? '\r' : n === 't' ? '\t' : n; j += 2; }
        else str += s[j++];
      }
      this.i = j + 1;
      // Adjacent string literals concatenate.
      this.skip();
      if (s[this.i] === '"') { const rest = this.value() as string; return str + rest; }
      return str;
    }
    // Scalar token up to , or }
    let j = this.i;
    while (j < s.length && s[j] !== ',' && s[j] !== '}') j++;
    const raw = s.slice(this.i, j).trim();
    this.i = j;
    return scalar(raw);
  }
}

function scalar(raw: string): IncValue {
  if (raw === 'nullptr') return 0;
  if (/^-?0x[0-9a-f]+$/i.test(raw)) return raw.length > 12 ? raw : parseInt(raw, 16); // keep 64-bit masks as text
  const f = raw.replace(/f$/, '');
  if (/^-?\d+(\.\d+)?(e[-+]?\d+)?u?$/i.test(f)) return Number(f.replace(/u$/i, ''));
  return raw;
}

/** 64-bit hex mask (kept as text by the parser) or number → BigInt. */
export const toBig = (v: IncValue): bigint => (typeof v === 'string' ? BigInt(v) : BigInt(v as number));
