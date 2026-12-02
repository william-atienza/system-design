// The home page (P1-140): the planned rows against the plan, the grid, and the reduced-motion
// parity between the animated flow and the static sequence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Trace } from '../../player/src/generated/trace-v1.ts';
import { flowFacts, flowSteps, gridRows, PLANNED_LESSONS } from '../src/lib/home.ts';
import { loadLessons, type Block, type SiteLesson } from '../src/lib/lessons.ts';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const toy = loadLessons(here('../fixtures/lessons/'))[0] as SiteLesson;
const trace = JSON.parse(
  readFileSync(here('../fixtures/traces/toy/fixed-reply-lost.json'), 'utf8'),
) as Trace;

/** The R1 lesson ids named in the R1 task titles: the template script (P1-11) and the other scripts (P1-13 to P1-16). */
function r1Ids(): string[] {
  const tasks = JSON.parse(readFileSync(here('../../../docs/plan/tasks/tasks.json'), 'utf8')) as {
    ID: string;
    Title: string;
  }[];
  const ids = new Set<string>();
  for (const task of tasks) {
    const n = Number(/^P1-(\d+)$/.exec(task.ID)?.[1]);
    if (n < 11 || n > 16) continue;
    if (!/^(B1 template lesson script|Scripts for )/.test(task.Title)) continue;
    for (const m of task.Title.matchAll(/\b[A-Z]\d\b/g)) ids.add(m[0]);
  }
  return [...ids].sort();
}

function plain(blocks: readonly Block[]): string {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return;
    const n = node as { text?: unknown; children?: unknown };
    if (typeof n.text === 'string') out.push(n.text);
    if (Array.isArray(n.children)) n.children.forEach(walk);
  };
  blocks.forEach(walk);
  return out.join(' ');
}

void test('the planned rows are exactly the ten R1 lessons of the plan', () => {
  assert.deepEqual(r1Ids(), ['A1', 'A2', 'B1', 'B2', 'B3', 'D1', 'D3', 'E1', 'E2', 'G1']);
  assert.deepEqual(PLANNED_LESSONS.map((p) => p.code).sort(), r1Ids());
  for (const p of PLANNED_LESSONS) {
    assert.equal(p.id, p.code.toLowerCase());
    assert.notEqual(p.title.trim(), '');
  }
});

void test('a planned row has no lesson; a built lesson takes its row over', () => {
  const none = gridRows([toy]);
  assert.equal(none.length, 10, 'the sample lesson is not in the grid');
  assert.ok(none.every((r) => r.kind === 'planned'));
  const b1 = { ...toy, id: 'b1', slug: 'idempotency-keys' } as SiteLesson;
  const rows = gridRows([toy, b1]);
  assert.equal(rows.length, 10);
  const row = rows[PLANNED_LESSONS.findIndex((p) => p.id === 'b1')];
  assert.equal(row?.kind, 'built');
  assert.equal(rows.filter((r) => r.kind === 'planned').length, 9);
  const extra = { ...toy, id: 'z9', slug: 'extra' } as SiteLesson;
  assert.equal(gridRows([extra]).at(-1)?.kind, 'built');
});

void test('reduced-motion parity: every fact the animation shows is in the static sequence', () => {
  const facts = flowFacts(trace);
  assert.deepEqual(facts, { amount: '120.00 EUR', lostReplies: 1, retries: 1, charges: 1 });
  const text = flowSteps(toy)
    .map((s) => `${s.title}. ${plain(s.body)}`)
    .join(' ');
  assert.ok(text.includes(facts.amount), 'the amount');
  assert.match(text, /reply is lost/i, 'the lost reply');
  assert.match(text, /The app retries/, 'the retry');
  assert.match(text, /without a second charge/, 'the single charge');
  assert.equal(text.match(/retries/g)?.length, facts.retries, 'one retry, said once');
});

void test('the static sequence keeps the order of the animation', () => {
  assert.deepEqual(
    flowSteps(toy).map((s) => s.id),
    ['stakes', 'first-attempt', 'reply-lost', 'key-found'],
  );
});
