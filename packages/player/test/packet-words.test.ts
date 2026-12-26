// NEP-24 and NEP-25: the packet label is a full word. `sdc` reads the same table
// (crates/sdc/src/check/scene.rs), so the player and the lint cannot differ.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import test from 'node:test';
import { drawPacket, packetWidth } from '../src/render/svg/packet.ts';
import { makeContext } from '../src/render/svg/context.ts';
import { attr, type VNode } from '../src/render/svg/vtree.ts';
import { cases } from './render/cases.ts';
import { OP_WORDS, packetLabel } from '../src/scene/vocabulary.ts';

const ROOT = new URL('../../../', import.meta.url);
const table = JSON.parse(
  readFileSync(new URL('crates/sdc/tests/packet-words.json', ROOT), 'utf8'),
) as Record<'short' | 'full', Record<string, string>>;
const known: Readonly<Record<string, string>> = { ...table.short, ...table.full };

/** The ops of each lesson, from its golden traces. */
const lessons = readdirSync(new URL('lessons/', ROOT))
  .map((name) => ({ name, dir: new URL(`lessons/${name}/golden/`, ROOT) }))
  .filter(({ dir }) => existsSync(dir))
  .map(({ name, dir }) => {
    const ops = new Set<string>();
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.snap.json'))) {
      const { events } = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as {
        events: { kind: string; payload?: { op?: string } }[];
      };
      for (const e of events) if (e.kind === 'send' && e.payload?.op) ops.add(e.payload.op);
    }
    return { name, ops: [...ops] };
  });

void test('each op has its full word as its label (NEP-24)', () => {
  for (const [op, label] of Object.entries(known)) assert.equal(packetLabel(op), label, op);
  assert.deepEqual(Object.keys(OP_WORDS), Object.keys(table.short));
});

void test('each op of a lesson is in the table, so a new short op gets a full word', () => {
  assert.ok(lessons.length > 20);
  for (const { name, ops } of lessons)
    for (const op of ops) assert.ok(op in known, `${name}: add ${op} to packet-words.json`);
});

void test('no two ops of a lesson have one label (NEP-25)', () => {
  for (const { name, ops } of lessons) {
    const labels = ops.map(packetLabel);
    assert.equal(new Set(labels).size, labels.length, `${name}: ${labels.join()}`);
  }
});

/** The glyph and the label of a packet with `label`, and its width. */
function draw(
  label: string,
  form: 'flight' | 'failed',
): { glyph: VNode | undefined; text: VNode; w: number } {
  for (const { timeline } of cases())
    for (const state of timeline.frames)
      for (const own of state.packets.values()) {
        if (own.ghost || own.role !== 'in-flight') continue;
        const packet = { ...own, label, form };
        const ctx = makeContext(timeline.spec, state, 'full', null, '', 1);
        const parts = drawPacket(ctx, packet)?.children ?? [];
        const part = (name: string) =>
          parts.find((n) => String(attr(n, 'class')).includes(`ls-packet__${name}`));
        const text = part('label');
        assert.ok(text);
        return { glyph: part('glyph'), text, w: packetWidth(packet) };
      }
  throw new Error('no packet');
}

void test('each word fits in its slip, beside its glyph (NEP-23)', () => {
  for (const label of new Set(Object.values(known)))
    for (const form of ['flight', 'failed'] as const) {
      const { glyph, text, w } = draw(label, form);
      const [x, length] = [Number(attr(text, 'x')), Number(attr(text, 'textLength'))];
      assert.ok(x + length / 2 <= w / 2 - 5, `${label}: right end`);
      assert.ok(x - length / 2 >= -w / 2 + (glyph ? 6 + 12 + 3 : 5), `${label}: left end`);
      // A role that is not "in flight" keeps its glyph at each length (PAL-15).
      assert.equal(glyph !== undefined, form === 'failed' || label.length <= 5, label);
    }
});
