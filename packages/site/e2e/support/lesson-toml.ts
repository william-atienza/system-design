// A reader for the subset of TOML that `lesson.toml` files use: comments, `[table]` and
// `[[array-of-tables]]` headers with dotted names, and `key = value` lines whose value is a basic
// string, an integer, a boolean, an array or an inline table (arrays may span lines). It exists so
// the reduced-motion stills spec can draw a draft lesson that the site does not build (B1 is
// `draft` until P1-18.B1), from its source, with no compiler in the e2e job and no dependency.
// Anything outside the subset is an error, so a new construct fails loudly instead of misreading.

export type TomlValue = string | number | boolean | TomlValue[] | TomlTable;
export interface TomlTable {
  [key: string]: TomlValue;
}

class Reader {
  #i = 0;
  readonly #s: string;

  constructor(source: string) {
    this.#s = source;
  }

  #fail(what: string): never {
    const line = this.#s.slice(0, this.#i).split('\n').length;
    throw new Error(`lesson.toml line ${String(line)}: ${what}`);
  }

  #peek(): string {
    return this.#s.charAt(this.#i);
  }

  /** Skip spaces and tabs, and also newlines and comments when `lines` is true. */
  #skip(lines: boolean): void {
    for (;;) {
      const c = this.#peek();
      if (c === ' ' || c === '\t' || c === '\r' || (lines && c === '\n')) this.#i += 1;
      else if (c === '#') while (this.#i < this.#s.length && this.#peek() !== '\n') this.#i += 1;
      else return;
    }
  }

  #key(): string {
    const m = /^[A-Za-z0-9_-]+/.exec(this.#s.slice(this.#i));
    if (m) {
      this.#i += m[0].length;
      return m[0];
    }
    if (this.#peek() === '"') return this.#string();
    return this.#fail('expected a key');
  }

  #dotted(): string[] {
    const parts = [this.#key()];
    while (this.#peek() === '.') {
      this.#i += 1;
      parts.push(this.#key());
    }
    return parts;
  }

  #string(): string {
    this.#i += 1;
    let out = '';
    for (;;) {
      const c = this.#peek();
      if (c === '' || c === '\n') this.#fail('unterminated string');
      this.#i += 1;
      if (c === '"') return out;
      if (c === '\\') {
        const e = this.#peek();
        this.#i += 1;
        const map: Record<string, string> = { n: '\n', t: '\t', '"': '"', '\\': '\\' };
        const v = map[e];
        if (v === undefined) this.#fail(`unsupported escape \\${e}`);
        out += v;
      } else out += c;
    }
  }

  #value(): TomlValue {
    const c = this.#peek();
    if (c === '"') return this.#string();
    if (c === '[') {
      this.#i += 1;
      const items: TomlValue[] = [];
      for (;;) {
        this.#skip(true);
        if (this.#peek() === ']') {
          this.#i += 1;
          return items;
        }
        items.push(this.#value());
        this.#skip(true);
        if (this.#peek() === ',') this.#i += 1;
        else if (this.#peek() !== ']') this.#fail('expected , or ] in an array');
      }
    }
    if (c === '{') {
      this.#i += 1;
      const table: TomlTable = {};
      for (;;) {
        this.#skip(false);
        if (this.#peek() === '}') {
          this.#i += 1;
          return table;
        }
        const key = this.#key();
        this.#skip(false);
        if (this.#peek() !== '=') this.#fail('expected = in an inline table');
        this.#i += 1;
        this.#skip(false);
        table[key] = this.#value();
        this.#skip(false);
        if (this.#peek() === ',') this.#i += 1;
        else if (this.#peek() !== '}') this.#fail('expected , or } in an inline table');
      }
    }
    const m = /^(true|false|-?[0-9]+)(?![A-Za-z0-9_.:-])/.exec(this.#s.slice(this.#i));
    if (!m?.[1]) return this.#fail('unsupported value');
    this.#i += m[1].length;
    if (m[1] === 'true' || m[1] === 'false') return m[1] === 'true';
    return Number(m[1]);
  }

  read(): TomlTable {
    const root: TomlTable = {};
    let current = root;
    const descend = (path: readonly string[], array: boolean): TomlTable => {
      let t = root;
      path.forEach((part, n) => {
        const last = n === path.length - 1;
        const existing = t[part];
        if (last && array) {
          const list = existing ?? [];
          if (!Array.isArray(list)) this.#fail(`${part} is not an array of tables`);
          const fresh: TomlTable = {};
          list.push(fresh);
          t[part] = list;
          t = fresh;
          return;
        }
        if (existing === undefined) {
          const fresh: TomlTable = {};
          t[part] = fresh;
          t = fresh;
        } else if (Array.isArray(existing)) {
          const end = existing.at(-1);
          if (typeof end !== 'object' || Array.isArray(end)) this.#fail(`${part} is not a table`);
          t = end;
        } else if (typeof existing === 'object') t = existing;
        else this.#fail(`${part} is not a table`);
      });
      return t;
    };
    for (;;) {
      this.#skip(true);
      if (this.#i >= this.#s.length) return root;
      if (this.#peek() === '[') {
        const array = this.#s.startsWith('[[', this.#i);
        this.#i += array ? 2 : 1;
        const path = this.#dotted();
        if (!this.#s.startsWith(array ? ']]' : ']', this.#i))
          this.#fail('expected ] after a header');
        this.#i += array ? 2 : 1;
        current = descend(path, array);
        continue;
      }
      const path = this.#dotted();
      this.#skip(false);
      if (this.#peek() !== '=') this.#fail('expected =');
      this.#i += 1;
      this.#skip(false);
      let t = current;
      for (const part of path.slice(0, -1)) {
        const next = t[part] ?? {};
        if (typeof next !== 'object' || Array.isArray(next)) this.#fail(`${part} is not a table`);
        t[part] = next;
        t = next;
      }
      t[path.at(-1) ?? ''] = this.#value();
    }
  }
}

/** Parse the lesson.toml subset into plain objects. */
export function readLessonToml(source: string): TomlTable {
  return new Reader(source).read();
}
