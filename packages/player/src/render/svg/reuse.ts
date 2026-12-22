// Reuse of what a frame draws (#250). Most of a scene is the same from one frame to the next, and
// building it again was more than half of what a play in compare mode allocated. A part that is
// drawn from the same inputs is now the same virtual node, and patch.ts passes over it.
//
// The key is an object of the scene spec, held weakly, so what is kept goes with its timeline. Two
// results are kept for each key: the still frame at a step's end and the next step's staging draw
// in turn. The inputs are compared each time, so a seek, a scale or a theme can never show a
// part of another frame.

interface Entry<T> {
  readonly inputs: readonly unknown[];
  readonly value: T;
}

function same(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** `draw()`, or what it gave for this key and the same inputs in one of its last two results. */
export type Reuse<T> = (key: object, inputs: readonly unknown[], draw: () => T) => T;

export function reuse<T>(): Reuse<T> {
  const kept = new WeakMap<object, [Entry<T>, Entry<T>]>();
  return (key, inputs, draw) => {
    const pair = kept.get(key);
    if (pair) {
      if (same(pair[0].inputs, inputs)) return pair[0].value;
      const [newer, older] = pair;
      pair[1] = newer;
      if (same(older.inputs, inputs)) return (pair[0] = older).value;
    }
    const entry = { inputs, value: draw() };
    if (pair) pair[0] = entry;
    else kept.set(key, [entry, entry]);
    return entry.value;
  };
}
