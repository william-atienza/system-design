// The living previews of the lesson cards (HOME-9, P1-139): each shows real messages of its trace,
// and the generated CSS holds only numbers and names that the build made.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkStylesheet } from '../src/lib/dist-check.ts';
import {
  labelOf,
  moveSpans,
  narrowFits,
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
/** The name of an actor id. Without a lesson, a test has the ids as names. */
type NameOf = (id: string) => string;
const actorsOf = (trace: Trace, nameOf: NameOf = (id) => id): SceneActor[] =>
  [...new Set(trace.edges.flatMap((e) => [e.from, e.to]))].map((id) => ({
    id,
    name: nameOf(id),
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

void test('a preview shows messages of the trace, with the lost one', () => {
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

const golden = (lesson: string, scenario: string): Trace => {
  const file = new URL(`../../../lessons/${lesson}/golden/${scenario}.snap.json`, import.meta.url);
  return JSON.parse(readFileSync(fileURLToPath(file), 'utf8')) as Trace;
};

/** What is true of every preview: real movements in the order of the trace, and safe CSS. */
function checkPreview(trace: Trace, wide: boolean, nameOf: NameOf = (id) => id): void {
  const preview = previewOf(trace, actorsOf(trace, nameOf), wide);
  const { moves } = preview;
  assert.ok(moves.length >= PREVIEW_MOVES_MIN && moves.length <= PREVIEW_MOVES_MAX);
  const sends = trace.events.filter((e) => e.kind === 'send').length;
  assert.ok(
    moves.length >= Math.min(sends, wide ? 3 : 2),
    'enough movements where the run has them',
  );
  if (!wide) assert.ok(narrowFits(preview.stops.map((stop) => stop.name)), 'names have room');
  // Each movement joins two actors that an edge of the trace joins, in the same direction.
  for (const move of moves) {
    const [from, to] = [preview.stops[move.from]?.name, preview.stops[move.to]?.name];
    assert.ok(trace.edges.some((e) => nameOf(e.from) === from && nameOf(e.to) === to));
  }
  assert.equal(
    moves.some((m) => m.lost),
    trace.events.some((e) => e.kind === 'drop'),
  );
  const css = previewCss(preview, 1);
  assert.match(css, RULES);
  assert.deepEqual(checkStylesheet(css), []);
}

/**
 * The names that the page of a lesson shows: they decide what fits in a narrow card. B3 has
 * the ids: its words "Withdrawal" and "Mobile app" leave room for one of the two movements.
 */
function namesOf(lesson: string): NameOf {
  if (lesson.startsWith('b3-')) return (id) => id;
  const file = new URL(`../../../lessons/${lesson}/lesson.toml`, import.meta.url);
  const toml = readFileSync(fileURLToPath(file), 'utf8');
  const names = new Map(
    [...toml.matchAll(/\{ id = "([^"]+)", name = "([^"]+)", icon = /g)].map((m) => [m[1], m[2]]),
  );
  return (id) => {
    const name = names.get(id);
    assert.ok(name, `${lesson} names ${id}`);
    return name;
  };
}

// The scenario each lesson opens with: the one its card shows.
for (const [lesson, scenario, moves, amount] of [
  ['a1-anatomy-of-a-payment-request', 'happy-path', 5, '120.00 EUR'],
  ['a2-timeouts-retries-unknown-outcome', 'unknown-aware-answer-lost', 4, '120.00 EUR'],
  ['b1-idempotency-keys', 'keyed-reply-lost', 4, '120.00 EUR'],
  ['b2-money-types-double-entry-ledger', 'double-entry-crash', 1, '120.00 EUR'],
  ['b2-money-types-double-entry-ledger', 'single-entry-happy', 2, '120.00 EUR'],
  ['b3-isolation-levels-and-balances', 'snapshot-pair', 2, '120.00 EUR'],
  ['b5-holds-and-available-balance', 'hold-two-channels', 2, '120.00 EUR'],
  ['b7-decimals-and-rounding-in-ledgers', 'fee-lines-fixed', 4, '12.70 EUR'],
  ['c1-replication-and-rpo', 'sync-crash', 5, '120.00 EUR'],
  ['c2-consistency-for-balances', 'own-write-late', 4, '120.00 EUR'],
  ['c4-caching-what-must-never-be-cached', 'cache-quiet', 5, '500.00 EUR'],
  ['d1-dual-writes-outbox-cdc', 'outbox-crash', 3, '120.00 EUR'],
  ['d2-queues-and-logs', 'log-late', 5, '120.00 EUR'],
  ['d3-saga-for-transfers', 'saga-crash', 2, '120.00 EUR'],
  ['d4-inbox-idempotent-consumer', 'inbox-ack-lost', 4, '100.00 EUR'],
  // No message of the event format lesson carries an amount, so its card shows none.
  ['d7-data-formats', 'avro-rename-checked', 4, ''],
  ['e1-circuit-breaker-bulkhead', 'breaker-bulkhead-slow', 5, '120.00 EUR'],
  ['e5-stand-in-processing', 'stand-in-core-down', 4, '120.00 EUR'],
  ['g1-reconciliation', 'zero-tolerance-three-faults', 4, '119.50 EUR'],
  // "Forwarder" is too long for a column of three: the two cards show the forwarder and region A.
  ['g3-active-passive-disaster-recovery', 'slow-fenced', 2, '120.00 EUR'],
  ['g4-active-active-regions', 'home-region', 2, '300.00 EUR'],
  // No message of the rate limiting lesson carries an amount, so its card shows none.
  ['e2-rate-limiting-open-banking', 'token-bucket-burst', 5, ''],
] as const) {
  void test(`the preview of ${lesson} is built from its own trace, ${scenario}`, () => {
    // The first lesson has the wide card.
    const wide = lesson.startsWith('a1-');
    const trace = golden(lesson, scenario);
    const preview = previewOf(trace, actorsOf(trace, namesOf(lesson)), wide);
    assert.equal(preview.moves.length, moves);
    assert.equal(preview.amount, amount);
  });
}

void test('the chip shows the stakes amount, and no amount where the trace has none', () => {
  const stakes = { minor: '12000', currency: 'EUR' };
  const chip = (lesson: string, scenario: string): string => {
    const trace = golden(lesson, scenario);
    return previewOf(trace, actorsOf(trace), false, stakes).amount;
  };
  // A fault changes the first payment of this run to 119.50 EUR.
  assert.equal(chip('g1-reconciliation', 'zero-tolerance-three-faults'), '120.00 EUR');
  assert.equal(chip('e2-rate-limiting-open-banking', 'token-bucket-burst'), '');
});

void test('the names under the stops of a narrow card fit their columns', () => {
  assert.ok(narrowFits(['Mobile app', 'Payments service', 'Core banking ledger']));
  assert.ok(narrowFits(['Message broker', 'Notifications']));
  assert.ok(!narrowFits(['Relay', 'Message broker', 'Notifications']), 'a long word');
  assert.ok(!narrowFits(['A', 'B', 'C', 'D']), 'too many stops');
});

void test('a label keeps an id on one line', () => {
  assert.equal(labelOf('Withdrawal w-1'), 'Withdrawal w-\u20601');
  assert.equal(labelOf('Third-party app'), 'Third-party app');
});

void test('every recorded run of every lesson has a preview', () => {
  const root = fileURLToPath(new URL('../../../lessons/', import.meta.url));
  const files = globSync('*/golden/*.snap.json', { cwd: root });
  for (const id of [
    'a1',
    'a2',
    'b1',
    'b2',
    'b3',
    'b5',
    'b7',
    'c1',
    'c2',
    'c4',
    'd1',
    'd2',
    'd3',
    'd4',
    'd7',
    'e1',
    'e2',
    'e5',
    'g1',
    'g3',
    'g4',
  ])
    assert.ok(
      files.some((f) => f.startsWith(`${id}-`)),
      id,
    );
  for (const file of files) {
    const trace = JSON.parse(readFileSync(root + file, 'utf8')) as Trace;
    for (const wide of [true, false]) checkPreview(trace, wide, namesOf(file.split('/')[0] ?? ''));
  }
});

/** The toy run cut after its first `count` messages have ended. */
function short(count: number): Trace {
  const trace = toy();
  const kept = trace.events.flatMap((e) => (e.kind === 'send' ? [e.payload.msg] : []));
  const last = trace.events.findIndex(
    (e) => (e.kind === 'receive' || e.kind === 'drop') && e.payload.msg === kept[count - 1],
  );
  return { ...trace, events: trace.events.slice(0, last + 1) };
}

for (const count of [1, 2, 3]) {
  void test(`a run of ${String(count)} has a preview with as many movements`, () => {
    const trace = short(count);
    const preview = previewOf(trace, actorsOf(trace), false);
    assert.equal(preview.moves.length, count);
    assert.ok(preview.stops.length >= 2);
    checkPreview(trace, true);
    // No movement is slower than in a run of three, and the last frame has time to rest.
    const spans = moveSpans(preview.moves);
    for (const s of spans) assert.ok(s.end - s.start <= 24.01);
    assert.ok((spans.at(-1)?.end ?? 100) <= 84.01);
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

void test('a trace with no message fails the build', () => {
  const trace = toy();
  const none = { ...trace, events: trace.events.filter((e) => e.kind !== 'send') } as Trace;
  assert.throws(() => previewOf(none, actorsOf(trace), false), /needs a message/);
});
