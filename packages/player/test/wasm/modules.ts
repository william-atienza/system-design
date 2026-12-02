// A tiny assembler for hostile WebAssembly modules (P0-29 tests): each has the ABI's five exports
// by name, with one thing wrong. Written by hand so no tool is needed to build a test input.

function uleb(n: number): number[] {
  const out: number[] = [];
  let v = n;
  do {
    let b = v & 0x7f;
    v = Math.floor(v / 128);
    if (v > 0) b |= 0x80;
    out.push(b);
  } while (v > 0);
  return out;
}

function sleb(n: bigint): number[] {
  const out: number[] = [];
  let v = n;
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0)) {
      out.push(b);
      return out;
    }
    out.push(b | 0x80);
  }
}

const name = (s: string): number[] => [s.length, ...Array.from(new TextEncoder().encode(s))];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];

const I32 = 0x7f;
const I64 = 0x7e;
const fn = (params: number[], results: number[]): number[] => [
  0x60,
  ...uleb(params.length),
  ...params,
  ...uleb(results.length),
  ...results,
];

export interface Hostile {
  /** What the `memory` export is: a real memory, a function, or a global. */
  memory?: 'memory' | 'function' | 'global';
  /** `alloc` takes and returns an i64 instead of an i32. */
  allocI64?: boolean;
  /** The body of `run`: trap, return this packed i64, or point at `result` in memory. */
  run: { trap: true } | { packed: bigint } | { result: string };
}

const RESULT_AT = 256;

/** A module with the five ABI exports, built as `h` says. */
export function hostileModule(h: Hostile): Uint8Array {
  const types = [
    fn([I32], [I32]), // 0 alloc
    fn([I32, I32], []), // 1 dealloc
    fn([I32, I32], [I64]), // 2 run
    fn([], [I32]), // 3 version
    fn([I64], [I64]), // 4 alloc, mistyped
  ];
  const funcs = [h.allocI64 === true ? 4 : 0, 1, 2, 3];
  const memoryKind = h.memory ?? 'memory';
  const exportEntries = [
    [...name('memory'), memoryKind === 'memory' ? 2 : memoryKind === 'global' ? 3 : 0, 0],
    [...name('alloc'), 0, 0],
    [...name('dealloc'), 0, 1],
    [...name('run'), 0, 2],
    [...name('version'), 0, 3],
  ];
  const result = 'result' in h.run ? [...new TextEncoder().encode(h.run.result)] : [];
  const runBody =
    'trap' in h.run
      ? [0x00, 0x00, 0x0b] // unreachable
      : 'packed' in h.run
        ? [0x00, 0x42, ...sleb(h.run.packed), 0x0b]
        : [0x00, 0x42, ...sleb((BigInt(RESULT_AT) << 32n) | BigInt(result.length)), 0x0b];
  const code = [
    [0x00, h.allocI64 === true ? 0x42 : 0x41, 16, 0x0b], // alloc: return 16
    [0x00, 0x0b], // dealloc: nothing
    runBody,
    [0x00, 0x41, ...sleb(65536n), 0x0b], // version: 1.0
  ].map((body) => [...uleb(body.length), ...body]);
  const bytes = [
    0x00,
    0x61,
    0x73,
    0x6d,
    0x01,
    0x00,
    0x00,
    0x00,
    ...section(1, vec(types)),
    ...section(3, vec(funcs.map((t) => uleb(t)))),
    ...(memoryKind === 'memory' ? section(5, vec([[0x00, 0x01]])) : []),
    ...(memoryKind === 'global' ? section(6, vec([[I32, 0x00, 0x41, 0x00, 0x0b]])) : []),
    ...section(7, vec(exportEntries)),
    ...section(10, vec(code)),
    ...(memoryKind === 'memory' && result.length > 0
      ? section(
          11,
          vec([[0x00, 0x41, ...sleb(BigInt(RESULT_AT)), 0x0b, ...uleb(result.length), ...result]]),
        )
      : []),
  ];
  return Uint8Array.from(bytes);
}
