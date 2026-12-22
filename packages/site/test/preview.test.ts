// The living previews of the lesson cards (HOME-9, P1-139): each shows real messages of its trace,
// and the generated CSS holds only numbers and names that the build made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkStylesheet } from '../src/lib/dist-check.ts';
import {
  moveSpans,
  previewCss,
  previewOf,
  PREVIEW_MOVES_MAX,
  PREVIEW_MOVES_MIN,
  stopX,
  type SceneActor,
} from '../src/lib/preview.ts';
import type { Trace } from '../../player/src/generated/trace-v1.ts';

const TOY = readFileSync(
  fileURLToPath(new URL('../fixtures/traces/toy/fixed-reply-lost.json', import.meta.url)),
  'utf8',
);
const toy = (): Trace => JSON.parse(TOY) as Trace;
const actorsOf = (trace: Trace): SceneActor[] =>
  [...new Set(trace.edges.flatMap((e) => [e.from, e.to]))].map((id) => ({
    id,
    name: id,
    icon: 'bank',
  }));

/** Every selector, property and function a preview may use. Anything else fails. */
const RULES = new RegExp(
  '^(?:' +
    [
      String.raw`\.pv\d+[mxs]\d+\{`,
      String.raw`@keyframes pv\d+[mxs]\d+\{`,
      String.raw`-?\d+(?:\.\d+)?%\{`,
      String.raw`@media \(prefers-reduced-motion:no-preference\)\{`,
      String.raw`animation-name:pv\d+[mxs]\d+`,
      String.raw`animation-timing-function:cubic-bezier\([\d., ]+\)`,
      String.raw`transform:translate\(-?\d+(?:\.\d+)?px,-?\d+(?:\.\d+)?px\)`,
      String.raw`opacity:(?:0|1)`,
      ';',
      String.raw`\}`,
    ].join('|') +
    ')*$',
);

void test('a preview shows three to five messages of the trace, with the lost one', () => {
  const trace = toy();
  const preview = previewOf(trace, actorsOf(trace), false);
  assert.ok(preview.moves.length >= PREVIEW_MOVES_MIN && preview.moves.length <= PREVIEW_MOVES_MAX);
  assert.equal(preview.moves.filter((m) => m.lost).length, 1);
  assert.equal(preview.amount, '120.00 EUR');
  const spans = moveSpans(preview.moves);
  spans.forEach((s, i) => {
    assert.ok(s.end > s.start && s.start >= (spans[i - 1]?.end ?? 0), 'one after another');
  });
  assert.ok((spans.at(-1)?.end ?? 100) < 100);
});

for (const [lesson, scenario, moves] of [
  ['a1-anatomy-of-a-payment-request', 'happy-path', 5],
  ['a2-timeouts-retries-unknown-outcome', 'unknown-aware-answer-lost', 4],
  ['b1-idempotency-keys', 'keyed-reply-lost', 4],
] as const) {
  void test(`the preview of ${lesson} is built from its own trace`, () => {
    const file = new URL(
      `../../../lessons/${lesson}/golden/${scenario}.snap.json`,
      import.meta.url,
    );
    const trace = JSON.parse(readFileSync(fileURLToPath(file), 'utf8')) as Trace;
    const preview = previewOf(trace, actorsOf(trace), false);
    assert.equal(preview.moves.length, moves);
    assert.equal(preview.amount, '120.00 EUR');
    // Each movement joins two actors that an edge of the trace joins, in the same direction.
    for (const move of preview.moves) {
      const [from, to] = [preview.stops[move.from]?.name, preview.stops[move.to]?.name];
      assert.ok(trace.edges.some((e) => e.from === from && e.to === to));
    }
    assert.equal(
      preview.moves.some((m) => m.lost),
      trace.events.some((e) => e.kind === 'drop'),
    );
    assert.match(previewCss(preview, 1), RULES);
  });
}

void test('a message travels from its sender to its receiver', () => {
  const trace = toy();
  const actors = actorsOf(trace);
  const preview = previewOf(trace, actors, true);
  const css = previewCss(preview, 0);
  // The messages of the trace, in order: the lost ones end half way.
  const sent = trace.events.flatMap((e) => (e.kind === 'send' ? [e.edge] : []));
  assert.equal(preview.moves.length, sent.length, 'the toy run shows every message');
  sent.forEach((id, i) => {
    const edge = trace.edges.find((e) => e.id === id);
    const at = (actor: string | undefined) =>
      stopX(
        preview,
        actors.findIndex((a) => a.id === actor),
      );
    const frames = new RegExp(`@keyframes pv0m${String(i)}\\{(.*?)\\}\\}`).exec(css)?.[1] ?? '';
    const xs = [...frames.matchAll(/translate\((-?[\d.]+)px/g)].map((m) => Number(m[1]));
    const [from, to] = [at(edge?.from), at(edge?.to)];
    const end = preview.moves[i]?.lost === true ? (from + to) / 2 : to;
    assert.ok(Math.abs((xs[0] ?? NaN) - from) < 0.01, `message ${String(i)} starts at its sender`);
    assert.ok(Math.abs((xs.at(-1) ?? NaN) - end) < 0.01, `message ${String(i)} ends in its place`);
    assert.equal(Math.sign((xs.at(-1) ?? NaN) - (xs[0] ?? NaN)), Math.sign(to - from));
  });
});

void test('the CSS has only transform, opacity, numbers and names made by the build', () => {
  const trace = toy();
  const css = previewCss(previewOf(trace, actorsOf(trace), true), 0);
  assert.match(css, RULES);
  assert.deepEqual(checkStylesheet(css), []);
});

void test('no text of a trace or a lesson reaches the CSS', () => {
  const evil = '}*{background:url(//x)}/*"</style>';
  const rename = (value: unknown): unknown => {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(rename);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        ['id', 'from', 'to', 'edge', 'actor', 'msg', 'label', 'name', 'scenario'].includes(k) &&
        typeof v === 'string'
          ? evil + v
          : rename(v),
      ]),
    );
  };
  const clean = toy();
  const hostile = rename(clean) as Trace;
  const actors = actorsOf(hostile).map((a) => ({ ...a, name: evil, icon: evil }));
  const css = previewCss(previewOf(hostile, actors, true), 2);
  assert.match(css, RULES);
  assert.equal(css, previewCss(previewOf(clean, actorsOf(clean), true), 2), 'the same rules');
});

void test('a number that is not finite fails the build', () => {
  const trace = toy();
  const preview = previewOf(trace, actorsOf(trace), true);
  assert.throws(() => previewCss(preview, Number.NaN), /finite/);
  assert.throws(() => previewCss(preview, 'x{}' as unknown as number), /finite/);
});

void test('a trace with fewer than three messages fails the build', () => {
  const trace = toy();
  const short = { ...trace, events: trace.events.slice(0, 2) } as Trace;
  assert.throws(() => previewOf(short, actorsOf(trace), false), /needs 3 messages/);
});
