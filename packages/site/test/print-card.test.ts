// The printed decision card (P1-254, LSN-16): which steps go on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Block, SiteLesson } from '../src/lib/lessons.ts';
import { printedSteps } from '../src/lib/print-card.ts';

type Part = SiteLesson['steps'][number]['part'];
const text = (value: string) => [{ kind: 'text' as const, text: value }];
const prose: Block = { kind: 'paragraph', children: text('Indicative.') };
const table: Block = {
  kind: 'table',
  head: [text('a'), text('b')],
  rows: [[text('c'), text('d')]],
};
const list: Block = { kind: 'list', ordered: false, items: [[prose]] };

/** The printed ids of a lesson of these steps: its id, its part and its text. */
const printed = (...steps: [string, Part, ...Block[]][]): string[] => [
  ...printedSteps(
    {
      steps: steps.map(([id, part]) => ({ id, part })) as unknown as SiteLesson['steps'],
      prose: {
        summary: '',
        steps: Object.fromEntries(steps.map(([id, , ...body]) => [id, { body }])),
      },
    },
    'Indicative',
  ),
];

void test('the card has the stakes, the fix, the table, the list and the questions', () => {
  assert.deepEqual(
    printed(
      ['why', 'stakes', prose],
      ['old', 'naive', prose],
      ['bad', 'break', prose],
      ['new-1', 'fix', prose],
      ['new-2', 'fix', prose],
      ['other', 'alternatives', prose],
      ['story', 'trade-offs', prose],
      ['costs', 'trade-offs', prose, table],
      ['limits', 'when-not', prose],
      ['when-not', 'when-not', list],
      ['audit', 'compliance', prose],
      ['ask', 'decide', prose],
    ),
    ['why', 'new-1', 'new-2', 'costs', 'when-not', 'ask'],
  );
});

void test('a lesson with no fix prints its naive design', () => {
  assert.deepEqual(printed(['why', 'stakes', prose], ['path', 'naive', prose]), ['why', 'path']);
});
