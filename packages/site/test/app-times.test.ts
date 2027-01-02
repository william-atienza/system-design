// When the phone changes in a step (P1-144, PANE-11): the time of the event that gives a screen, and
// what the phone keeps until then. The times come from the trace; a lesson names only the screens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { appPane } from '../src/lib/app-pane.ts';
import { appWaits, screenTime } from '../src/lib/app-times.ts';
import { loadLessons } from '../src/lib/lessons.ts';
import type { Timeline } from '../../player/src/scheduler/timeline.ts';

const lessons = fileURLToPath(new URL('../fixtures/app-pane/lessons', import.meta.url));

/** One change of a step: the time, the kind of its intent, where it is, and the event's payload. */
type Turn = readonly [at: number, kind: string, where: string, payload?: unknown];

/** A run of one step between a phone (`app`), a service (`api`) and a table. */
function run(...turns: readonly Turn[]): Timeline {
  const kinds: Record<string, string> = { chip: 'state', appear: 'send', absorb: 'receive' };
  return {
    spec: {
      nodes: [
        { id: 'api', icon: 'payments-service' },
        { id: 'app', icon: 'mobile-app' },
      ],
      edges: [
        { id: 'up', from: 'app', to: 'api' },
        { id: 'down', from: 'api', to: 'app' },
      ],
    },
    checked: {
      trace: {
        events: turns.map(([, kind, where, payload = {}], seq) => ({
          seq,
          kind: kinds[kind] ?? kind,
          ...(where === 'up' || where === 'down' ? { edge: where } : {}),
          payload,
        })),
      },
    },
    steps: [
      {
        intents: turns.map(([start, kind, where], seq) => ({
          seq,
          kind,
          start,
          target: `node:${where}`,
        })),
      },
    ],
  } as unknown as Timeline;
}
const state = (to: string) => ({ from: 'x', to });
const eur = (minor: string) => ({ minor, currency: 'EUR' });

void test('"Sending" shows at the first event of the app', () => {
  const line = run(
    [500, 'chip', 'api', state('processing')],
    [700, 'appear', 'up'],
    [1200, 'absorb', 'up'],
  );
  assert.equal(screenTime(line, 0, 'sending'), 700);
  assert.equal(screenTime(run([500, 'chip', 'api', state('processing')]), 0, 'sending'), 0);
});

void test('an answer shows with the message that gives it, not with a later one', () => {
  const line = run(
    [700, 'absorb', 'down'],
    [900, 'chip', 'app', state('done')],
    [1500, 'absorb', 'down'],
    [1600, 'absorb', 'up'],
  );
  assert.equal(screenTime(line, 0, 'done'), 700);
  // No change of the app to that state: the last message that it gets.
  assert.equal(screenTime(line, 0, 'pending'), 1500);
  assert.equal(screenTime(line, 0, 'failed'), 1500);
});

void test('an unknown result shows at the timeout of the app', () => {
  const line = run(
    [700, 'absorb', 'down'],
    [2000, 'timeout', 'app', { msg: 'm1', after: 500 }],
    [2400, 'absorb', 'down'],
  );
  assert.equal(screenTime(line, 0, 'unknown'), 2000);
  assert.equal(screenTime(line, 0, 'done'), 2400);
});

void test('with no message to the app, a balance shows when the run gives its amount', () => {
  const line = run(
    [300, 'row-insert', 'accounts', { row: { available: eur('7000') } }],
    [900, 'row-update', 'accounts', { changes: [{ field: 'available', to: eur('5000') }] }],
    [1400, 'post-entry', 'ledger', { amount: eur('2000') }],
    [1800, 'chip', 'api', state('processing')],
  );
  assert.equal(screenTime(line, 0, 'balance', eur('7000')), 300);
  assert.equal(screenTime(line, 0, 'balance', eur('5000')), 900);
  // The run does not give this amount: the last message, row or posting.
  assert.equal(screenTime(line, 0, 'balance', eur('1')), 1400);
  assert.equal(screenTime(line, 0, 'statement'), 1400);
  assert.equal(screenTime(run(), 0, 'statement'), 0);
});

void test('the page names a time for a step whose screen comes late, and what the phone has before', () => {
  const [pane] = loadLessons(lessons);
  assert.ok(pane);
  const model = appPane(pane, 'en');
  assert.ok(model);
  const waits = appWaits(pane, model, lessons);
  assert.equal(waits.length, pane.steps.length);
  // Step 3 follows "Sending" in its run. Step 4 starts the other run, so the phone has nothing yet.
  // Each other step has no event, or changes with its card.
  assert.deepEqual(
    waits.flatMap((w, i) => (w ? [[i + 1, w.was]] : [])),
    [
      [3, 0],
      [4, undefined],
    ],
  );
  for (const w of waits) if (w) assert.ok(w.at > 480, 'after the start of the step');
});
