// A2 Timeouts, retries and the unknown outcome (P1-18.A2, #224): the row of Payment records is
// UPDATED to `unknown` by the held-unknown step, and from then on shows the Muted question mark in
// its gutter in place of the tick (NEP-15, K-25, amended by batch 10 ruling 4), until the status
// becomes `captured`. The run is the committed golden of the fix, on the A2 scene, with the steps
// its parts play (lesson.toml). The break's `retrying` row keeps its tick: the same event, read
// two ways. `unknown-state.spec.ts` and `unknown.test.ts` cover a row that enters as `unknown`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sceneTree } from '../../src/render/svg/scene.ts';
import { attr, walk, type VNode } from '../../src/render/svg/vtree.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import type { Lesson, Trace } from '../../src/types/index.ts';
import { lesson } from '../helpers.ts';
import { frameAt } from './cases.ts';

const golden = new URL(
  '../../../../lessons/a2-timeouts-retries-unknown-outcome/golden/',
  import.meta.url,
);

const SCENE = {
  actors: [
    { id: 'app', name: 'Mobile app', icon: 'mobile-app', zone: 'customer', x: 168, y: 64 },
    { id: 'gateway', name: 'API gateway', icon: 'api-gateway', zone: 'services', x: 168, y: 184 },
    {
      id: 'payments',
      name: 'Payments service',
      icon: 'payments-service',
      zone: 'services',
      x: 648,
      y: 184,
    },
    { id: 'ledger', name: 'Payment records', icon: 'database', zone: 'data', x: 200, y: 336 },
    {
      id: 'core-banking',
      name: 'Core banking ledger',
      icon: 'core-banking',
      zone: 'external',
      x: 648,
      y: 552,
    },
  ],
  edges: [
    ['app-to-gateway', 'app', 'gateway'],
    ['gateway-to-app', 'gateway', 'app'],
    ['gateway-to-payments', 'gateway', 'payments'],
    ['payments-to-gateway', 'payments', 'gateway'],
    ['payments-to-core', 'payments', 'core-banking'],
    ['core-to-payments', 'core-banking', 'payments'],
  ].map(([id, from, to]) => ({ id, from, to, style: 'sync' })),
};

/** The steps each run plays, as `[id, marker]` (lesson.toml). */
const RUNS: Record<string, [string, string][]> = {
  'unknown-aware-answer-lost': [
    ['held-unknown', 'held-unknown'],
    ['inquire', 'inquiry'],
    ['found', 'found'],
    ['paid-once', 'done'],
  ],
  'blind-answer-lost': [
    ['answer-lost', 'timeout'],
    ['charged-twice', 'retry'],
  ],
};

function a2(scenario: string): Timeline {
  const trace = JSON.parse(readFileSync(new URL(`${scenario}.snap.json`, golden), 'utf8')) as Trace;
  const l = {
    ...lesson('b1-lesson.json'),
    scene: SCENE,
    invariants: [{ id: 'charged-once', label: 'Customer charged exactly once' }],
    steps: (RUNS[scenario] ?? []).map(([id, marker]) => ({
      id,
      part: 'fix',
      card: 'mechanism',
      marker,
    })),
  } as unknown as Lesson;
  return buildTimeline({ trace, lesson: l, motion: 'reduce' });
}

/** The gutter glyph hrefs of row `p-1` after each step, and its accessible name. */
function row(timeline: Timeline, position: number): { glyphs: string[]; label: string } {
  let found: VNode | undefined;
  walk(sceneTree(frameAt(timeline, position)), (n) => {
    if ((attr(n, 'data-id') ?? '').endsWith('/payments/p-1') && attr(n, 'role') === 'group')
      found = n;
  });
  assert.ok(found, `row p-1 is drawn after step ${String(position)}`);
  return {
    label: attr(found, 'aria-label') ?? '',
    glyphs: found.children
      .filter((c) => (attr(c, 'class') ?? '').includes('ls-table__glyph'))
      .map((c) => attr(c, 'href') ?? ''),
  };
}

void test('a row updated to unknown shows the question mark until it is captured', () => {
  const t = a2('unknown-aware-answer-lost');
  assert.equal(t.steps.length, 4);
  // After `held-unknown`: status unknown, one gutter glyph, the question mark, never a tick.
  for (const position of [1, 2]) {
    const r = row(t, position);
    assert.match(r.label, /status unknown/, `step ${String(position)} says unknown`);
    assert.equal(r.glyphs.length, 1);
    assert.match(r.glyphs[0] ?? '', /glyph-unknown$/);
    assert.ok(!r.glyphs.some((g) => /glyph-tick$/.test(g)));
  }
  // After `found` the row is captured: the question mark is gone, and the tick marks the step
  // that changed it. The next step changes nothing in the row, so its gutter is empty.
  const found = row(t, 3);
  assert.match(found.label, /status captured/);
  assert.deepEqual(
    found.glyphs.map((g) => g.replace(/^#ls-glyph-/, '')),
    ['tick'],
  );
  const last = row(t, 4);
  assert.match(last.label, /status captured/);
  assert.deepEqual(last.glyphs, []);
});

void test('the break reads the same silence as retrying, with no question mark', () => {
  const t = a2('blind-answer-lost');
  for (let p = 1; p <= t.steps.length; p++) {
    const r = row(t, p);
    assert.doesNotMatch(r.label, /status unknown/);
    assert.ok(!r.glyphs.some((g) => /glyph-unknown$/.test(g)));
  }
  assert.match(row(t, 1).label, /status retrying/);
});
