// The message inspector on the golden traces of A1, A2 and B1 (P1-287): properties that hold for
// each message, with each base. The panel in a browser is packages/site/e2e/a11y/inspect-live.spec.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import {
  baseOf,
  contentView,
  exchangeOf,
  PARTS,
  type FieldRow,
} from '../../src/inspect/content.ts';
import { stepMessages } from '../../src/inspect/view.ts';
import { buildTimeline, type Timeline } from '../../src/scheduler/timeline.ts';
import type { Trace } from '../../src/types/index.ts';

const LESSONS = new URL('../../../../lessons/', import.meta.url);
const goldens = readdirSync(LESSONS)
  .filter((d) => /^(a1|a2|b1)-/.test(d))
  .flatMap((d) => {
    const dir = new URL(`${d}/golden/`, LESSONS);
    return readdirSync(dir)
      .filter((f) => f.endsWith('.snap.json'))
      .map((f): readonly [string, Trace] => [
        `${d.slice(0, 2)} ${f.replace('.snap.json', '')}`,
        JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as Trace,
      ]);
  });
const golden = (name: string): Timeline => {
  const trace = goldens.find(([n]) => n === name)?.[1];
  assert.ok(trace, name);
  return buildTimeline({ trace });
};
const sends = (t: Timeline): Extract<Trace['events'][number], { kind: 'send' }>[] =>
  t.checked.trace.events.flatMap((e) => (e.kind === 'send' ? [e] : []));
const keys = (rows: readonly FieldRow[] | undefined): string[] => (rows ?? []).map((r) => r.key);

void test('the fields added, changed, removed and the same are the fields of the two messages', () => {
  let pairs = 0;
  const seen = new Set<string>();
  for (const [name, trace] of goldens) {
    const t = buildTimeline({ trace });
    for (const { seq } of sends(t))
      for (const kind of ['hop', 'attempt'] as const) {
        const base = baseOf(t, seq, kind);
        if (base === undefined) continue;
        assert.ok(base < seq, name);
        const now = keys(contentView(t, seq)?.rows);
        const then = keys(contentView(t, base)?.rows);
        const rows = contentView(t, seq, base)?.rows ?? [];
        const at = `${name}, event ${String(seq)}, ${kind}`;
        assert.deepEqual(keys(rows).sort(), [...new Set([...now, ...then])].sort(), at);
        for (const r of rows) {
          const mark = !now.includes(r.key) ? 'removed' : !then.includes(r.key) ? 'added' : null;
          if (mark) assert.equal(r.mark, mark, `${at}, ${r.key}`);
          else assert.equal(r.mark === 'changed', r.before !== undefined, `${at}, ${r.key}`);
          if (r.mark === 'changed') assert.notEqual(r.before, r.field.text, `${at}, ${r.key}`);
          if (r.mark) seen.add(r.mark);
        }
        pairs++;
      }
  }
  assert.ok(pairs > 40, String(pairs));
  assert.deepEqual([...seen].sort(), ['added', 'changed', 'removed']);
});

void test('the key and the amount of the content are those of the event', () => {
  let compared = 0;
  for (const [name, trace] of goldens) {
    const t = buildTimeline({ trace });
    for (const m of t.steps.flatMap((_, i) => stepMessages(t, i))) {
      const rows = contentView(t, m.seq)?.rows ?? [];
      assert.ok(rows.length > 0, name);
      for (const [key, field] of [
        ['headers-idempotency-key', m.fields.key],
        ['body-amount', m.fields.amount],
      ] as const) {
        const row = rows.find((r) => r.key === key);
        if (!row || !field) continue;
        assert.deepEqual(row.field, field, `${name}, event ${String(m.seq)}`);
        compared++;
      }
    }
  }
  assert.ok(compared > 40, String(compared));
});

void test('a reply and its request show the same exchange', () => {
  for (const [name, trace] of goldens) {
    const t = buildTimeline({ trace });
    for (const { seq, payload } of sends(t)) {
      if (payload.reply_to === undefined) continue;
      const both = exchangeOf(t, seq);
      assert.equal(both?.reply, seq, name);
      assert.equal(both.request, t.checked.messages.get(payload.reply_to)?.sendSeq, name);
    }
  }
});

void test('A2: the blind retry has the first debit as its attempt before, with a new reference', () => {
  const t = golden('a2 blind-answer-lost');
  const retry = sends(t).find((e) => e.payload.op === 'debit' && e.payload.attempt === 2);
  assert.ok(retry);
  const base = baseOf(t, retry.seq, 'attempt');
  assert.ok(base !== undefined);
  assert.deepEqual(
    contentView(t, retry.seq, base)?.rows.flatMap((r) =>
      r.mark ? [[r.name, r.mark, r.before, r.field.text]] : [],
    ),
    [['reference', 'changed', 'p-1', 'p-1-r2']],
  );
});

void test('a name of the prototype of an object is a field like each other field', () => {
  const t0 = golden('a1 happy-path');
  const trace = structuredClone<Trace>(t0.checked.trace);
  const [first, second] = trace.events.filter((e) => e.kind === 'send');
  const names = ['a.__proto__', 'constructor', 'hasOwnProperty', 'toString', 'valueOf'];
  assert.ok(first && second);
  const body = (second.payload.content as { body: Record<string, unknown> }).body;
  for (const name of names) body[name] = 'x';
  const t = buildTimeline({ trace });
  const view = contentView(t, second.seq, first.seq);
  assert.deepEqual(
    view?.rows.filter((r) => r.part === 'body' && r.mark === 'added').map((r) => r.name),
    names,
  );
  // With no base such a name has no value from the prototype, in each part.
  const plain = contentView(t, first.seq)?.rows ?? [];
  for (const part of PARTS)
    for (const name of names) assert.ok(!plain.some((r) => r.part === part && r.name === name));
});
