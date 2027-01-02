// The customer-app pane (P1-144): the model built at build time, the checks that refuse a bad
// `app` view, the fixture lesson that uses schema 1.2 (no published lesson does yet), and the
// structure that keeps the script out of every page without an app view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appPane } from '../src/lib/app-pane.ts';
import { checkLesson, loadLessons } from '../src/lib/lessons.ts';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const paneDir = join(fixtures, 'app-pane');
const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const [pane] = loadLessons(join(paneDir, 'lessons'));
const [toy] = loadLessons(join(fixtures, 'lessons'));
const raw = JSON.parse(readFileSync(join(paneDir, 'lessons/pane/lesson.json'), 'utf8')) as Record<
  string,
  unknown
>;

void test('a lesson with no app view has no pane', () => {
  assert.ok(toy);
  assert.equal(appPane(toy, 'en'), null);
});

void test('the fixture builds one view per distinct screen, in the closed set', () => {
  assert.ok(pane);
  const model = appPane(pane, 'en');
  assert.ok(model);
  assert.deepEqual(
    model.views.map((v) => v.screen),
    [
      'sending',
      'statement',
      'done',
      'unknown',
      'failed',
      'pending',
      'idle',
      'balance',
      'balance',
      'balance',
    ],
  );
  assert.deepEqual(
    model.views.map((v) => v.word),
    [
      'Sending',
      'Account activity',
      'Paid',
      'Checking your payment',
      'Payment failed',
      'Pending',
      'Ready to pay',
      'Balance',
      'Balance',
      'Balance',
    ],
  );
  // Every status screen has a glyph, "Ready to pay" too; the statement and the balance have none (PANE-3, PANE-4).
  assert.deepEqual(
    model.views.map((v) => v.glyph),
    [
      'hourglass',
      undefined,
      'tick',
      'unknown',
      'cross',
      'hourglass',
      'chevron',
      undefined,
      undefined,
      undefined,
    ],
  );
});

void test('an amount is the money of its run value as the player formats it, and the text forms follow PANE-14', () => {
  assert.ok(pane);
  const model = appPane(pane, 'en');
  assert.ok(model);
  const text = model.views.map((v) => v.text);
  assert.deepEqual(text, [
    'The customer’s app shows: Sending, 120.00 EUR.',
    'The customer’s app shows account activity: payment taken 120.00 EUR; pending 120.00 EUR.',
    'The customer’s app shows: Paid, 120.00 EUR.',
    'The customer’s app shows: Checking your payment.',
    'The customer’s app shows: Payment failed, 120.00 EUR.',
    'The customer’s app shows: Pending, 120.00 EUR.',
    'The customer’s app shows: Ready to pay.',
    'The customer’s app shows: Balance, 120.00 EUR, updated 200 ms ago.',
    'The customer’s app shows: Balance, 120.00 EUR, updated now.',
    'The customer’s app shows: Balance, 120.00 EUR.',
  ]);
  // The live sentence is the same sentence without "customer’s" (PANE-13).
  assert.deepEqual(
    model.views.map((v) => v.live),
    text.map((t) => t.replace('customer’s ', '')),
  );
  assert.deepEqual(model.views[1]?.amounts, [
    { text: '120.00 EUR', label: 'Payment taken' },
    { text: '120.00 EUR', label: 'Pending' },
  ]);
});

void test('a step with no view shows the nearest earlier view of the same scenario, else none (PANE-10)', () => {
  assert.ok(pane);
  const model = appPane(pane, 'en');
  assert.ok(model);
  // stakes: no view and nothing earlier; compare carries key-found's; the rest name their own.
  assert.deepEqual(model.own, [undefined, 0, 1, 2, undefined, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(model.shown, [undefined, 0, 1, 2, 2, 3, 4, 5, 6, 7, 8, 9]);
  // A view never crosses scenarios: the first fixed step after the naive ones starts with its own.
  const scenarios = pane.steps.map((s) => s.scenario);
  assert.equal(scenarios[3], 'fixed-reply-lost');
  assert.equal(scenarios[2], 'naive-reply-lost');
});

void test('two steps that show the same thing share one view, so it neither fades nor is said again', () => {
  assert.ok(pane);
  const twice = structuredClone(raw) as { steps: { id: string; app?: unknown }[] };
  const step = twice.steps.find((s) => s.id === 'compare');
  assert.ok(step);
  step.app = { screen: 'done', amounts: ['payment'] };
  const model = appPane(checkLesson(twice, 't'), 'en');
  assert.ok(model);
  assert.equal(model.own[3], model.own[4]);
  assert.equal(model.views.length, 10);
});

void test('done-both says that two payments are paid, with a tick and no amount', () => {
  const lesson = structuredClone(raw) as { steps: { id: string; app?: unknown }[] };
  const step = lesson.steps.find((s) => s.id === 'compare');
  assert.ok(step);
  step.app = { screen: 'done-both' };
  const model = appPane(checkLesson(lesson, 't'), 'en');
  const view = model?.views.find((v) => v.screen === 'done-both');
  assert.ok(view);
  assert.equal(view.word, 'Both paid');
  assert.equal(view.role, 'committed');
  assert.equal(view.glyph, 'tick');
  assert.equal(view.live, 'The app shows: Both paid.');
  assert.equal(view.text, 'The customer’s app shows: Both paid.');
  // One amount cannot name two payments.
  step.app = { screen: 'done-both', amounts: ['payment'] };
  assert.throws(() => checkLesson(lesson, 't'), /a done-both screen shows at most 0/);
});

void test('a balance shows its sign, and the age that the run gives, or no age (PANE-20)', () => {
  const lesson = structuredClone(raw) as {
    run_values: { name: string; money: unknown }[];
    steps: { id: string; app?: unknown }[];
  };
  const value = lesson.run_values.find((v) => v.name === 'balance');
  const step = lesson.steps.find((s) => s.id === 'old-balance');
  assert.ok(value && step);
  value.money = { minor: '-7000', currency: 'EUR' };
  step.app = { screen: 'balance', amounts: ['balance'], as_of: 'charged', age_ms: 1200 };
  const model = appPane(checkLesson(lesson, 't'), 'en');
  assert.ok(model);
  const views = model.views.filter((v) => v.screen === 'balance');
  assert.deepEqual(
    views.map((v) => v.age),
    ['Updated 1\u202f200\u00a0ms\u00a0ago', 'Updated now', undefined],
  );
  assert.deepEqual(
    views.map((v) => v.live),
    [
      'The app shows: Balance, \u221270.00 EUR, updated 1\u202f200 ms ago.',
      'The app shows: Balance, \u221270.00 EUR, updated now.',
      'The app shows: Balance, \u221270.00 EUR.',
    ],
  );
  // The sign counts as one of the 13 characters.
  value.money = { minor: '-999900', currency: 'EUR' };
  assert.doesNotThrow(() => checkLesson(lesson, 't'));
  value.money = { minor: '-9999900', currency: 'EUR' };
  assert.throws(() => checkLesson(lesson, 't'), /longer than 13 characters/);
  value.money = { minor: '-7000', currency: 'EUR' };
  for (const [app, says] of [
    [{ screen: 'balance' }, /a balance screen shows one amount/],
    [{ screen: 'balance', amounts: ['balance', 'balance'] }, /shows at most 1/],
    [{ screen: 'balance', amounts: ['balance'], as_of: 'charged' }, /come together/],
    [{ screen: 'balance', amounts: ['balance'], age_ms: 3 }, /come together/],
    [
      { screen: 'balance', amounts: ['balance'], as_of: 'charged', age_ms: -1 },
      /not a whole number of milliseconds/,
    ],
    [
      { screen: 'done', amounts: ['balance'], as_of: 'charged', age_ms: 3 },
      /only a balance screen has an age/,
    ],
  ] as const) {
    step.app = app;
    assert.throws(() => checkLesson(lesson, 't'), says);
  }
});

void test('a bad app view fails the build, never the page', () => {
  const edit = (change: (steps: { id: string; app?: unknown }[]) => void): unknown => {
    const lesson = structuredClone(raw) as { steps: { id: string; app?: unknown }[] };
    change(lesson.steps);
    return lesson;
  };
  const on = (
    id: string,
    steps: { id: string; app?: unknown }[],
  ): { id: string; app?: unknown } => {
    const step = steps.find((s) => s.id === id);
    assert.ok(step);
    return step;
  };
  assert.throws(
    () =>
      checkLesson(
        edit((s) => (on('decide', s).app = { screen: 'refunded' })),
        't',
      ),
    /app\.screen: must be one of idle, sending, pending, done, done-both, failed, unknown, statement, balance/,
  );
  assert.throws(
    () =>
      checkLesson(
        edit((s) => (on('decide', s).app = { screen: 'idle', amounts: ['nowhere'] })),
        't',
      ),
    /nowhere is not a run value/,
  );
  assert.throws(
    () =>
      checkLesson(
        edit((s) => (on('decide', s).app = { screen: 'done', amounts: ['payment', 'payment'] })),
        't',
      ),
    /a done screen shows at most 1/,
  );
  assert.throws(
    () =>
      checkLesson(
        edit(
          (s) =>
            (on('reply-lost', s).app = {
              screen: 'statement',
              amounts: Array<string>(4).fill('payment'),
            }),
        ),
        't',
      ),
    /a statement screen shows at most 3/,
  );
  // PANE-6: the phone holds 13 characters of the data role on a line, so 14 fail the build.
  const withMoney = (minor: string, currency: string): unknown => {
    const lesson = structuredClone(raw) as { run_values: { money: unknown }[] };
    const [value] = lesson.run_values;
    assert.ok(value);
    value.money = { minor, currency };
    return lesson;
  };
  assert.doesNotThrow(() => checkLesson(withMoney('9999900', 'EUR'), 't')); // 99 999.00 EUR
  assert.throws(
    () => checkLesson(withMoney('10000000', 'EUR'), 't'), // 100 000.00 EUR
    /longer than 13 characters/,
  );
  // An amount the player's formatter refuses: no such currency, or not integer minor units.
  assert.throws(() => checkLesson(withMoney('12000', 'ZZZ'), 't'), /not an amount the site can/);
  assert.throws(() => checkLesson(withMoney('120.00', 'EUR'), 't'), /not an amount the site can/);
  // PANE-5: only a statement line is pending, and pending is only ever true.
  for (const app of [
    { screen: 'done', amounts: [{ value: 'payment', pending: true }] },
    { screen: 'statement', amounts: [{ value: 'payment', pending: false }] },
  ])
    assert.throws(
      () =>
        checkLesson(
          edit((s) => (on('decide', s).app = app)),
          't',
        ),
      /only a statement line can be pending/,
    );
});

void test('a held line and a posted line of one amount are two views, and digits group (TYP-10)', () => {
  const lesson = structuredClone(raw) as {
    run_values: { money: unknown }[];
    steps: { id: string; app?: unknown }[];
  };
  const [value] = lesson.run_values;
  const step = lesson.steps.find((s) => s.id === 'decide');
  assert.ok(value && step);
  value.money = { minor: '2500000', currency: 'PHP' };
  step.app = { screen: 'statement', amounts: ['payment', 'payment'] };
  const model = appPane(checkLesson(lesson, 't'), 'en');
  assert.ok(model);
  assert.notEqual(model.own[2], model.own[8]);
  const amount = '25\u202f000.00 PHP';
  assert.equal(
    model.views[model.own[8] ?? -1]?.text,
    `The customer’s app shows account activity: payment taken ${amount}; payment taken ${amount}.`,
  );
});

void test('the script is emitted only on a lesson with an app view, and sets no HTML and no style', () => {
  const page = read('../src/pages/[lang]/lessons/[id].astro');
  assert.match(page, /\{pane && <AppScript \/>\}/);
  assert.match(page, /pane &&[\s\S]*<AppPane lang=\{lang\} model=\{pane\} waits=/);
  assert.match(
    read('../src/components/AppScript.astro'),
    /<script>\s+import '..\/player\/app-pane\.ts';\s+<\/script>/,
  );
  const script = read('../src/player/app-pane.ts').replace(/^\s*\/\/.*$/gm, '');
  for (const sink of [
    'innerHTML',
    'outerHTML',
    'insertAdjacentHTML',
    'document.write',
    '.style',
    "setAttribute('style'",
    'import(',
  ]) {
    assert.ok(!script.includes(sink), sink);
  }
  assert.ok(!/from '@sda\/player'/.test(script));
  // Type imports only: the script pulls no player code into its own file.
  assert.deepEqual(
    [...script.matchAll(/^import (.*)$/gm)].map((m) => m[1]),
    ["type { SdPlayerElement } from '@sda/player/element';"],
  );
  // The pane is hidden until the script runs, and nothing in it can take focus.
  const markup = read('../src/components/AppPane.astro');
  assert.match(markup, /data-app-pane[\s\S]*\bhidden\b\s*>/);
  assert.doesNotMatch(markup, /<(a|button|input|select|textarea)\b|tabindex|aria-label=/);
});

void test('the committed fixture holds what sdc build writes from its source', () => {
  const out = mkdtempSync(join(tmpdir(), 'sdc-pane-'));
  try {
    execFileSync(
      'cargo',
      [
        'run',
        '--quiet',
        '--locked',
        '-p',
        'sdc',
        '--',
        'build',
        '--root',
        join(paneDir, 'src'),
        '--out',
        out,
      ],
      { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    const same = (file: string): void => {
      assert.deepEqual(
        JSON.parse(readFileSync(join(out, file), 'utf8')),
        JSON.parse(readFileSync(join(paneDir, file), 'utf8')),
        `packages/site/fixtures/app-pane/${file} differs from sdc build: refresh it (fixtures/app-pane/README.md)`,
      );
    };
    same('lessons/pane/lesson.json');
    for (const scenario of ['happy-path', 'naive-reply-lost', 'fixed-reply-lost'])
      same(`traces/pane/${scenario}.json`);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
