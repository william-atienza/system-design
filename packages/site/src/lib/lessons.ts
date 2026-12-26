// Compiled lesson data for the catalogue and lesson routes (P0-30).
//
// `sdc build` (P0-20) writes `target/sdc/lessons/<id>/lesson.json`, whose shape is
// `$defs/lessonJson` of the lesson schema (P0-82, ruling on #103): the lesson.toml fields;
// `steps[].scenario`, the scenario each step plays, and `default_scenario`, which `sdc build`
// resolves once (#161, #166), so the site never re-derives the part fallback;
// `prose.<lang>.<step id>`, each step's body as the typed prose structure (never Markdown text,
// issue #51); and for a lesson of schema 1.1, `titles.<lang>.<step id>` and
// `outcome_texts.<lang>.<outcome id>` as plain strings, with `outcomes` binding each outcome to
// a step. This module is the one place that reads it. Without a build, the site reads the copy
// in fixtures/lessons, which test/sdc-build.test.ts keeps equal to the build. Everything read
// here is checked, so malformed data fails the build.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Block, Inline } from '../../../player/src/generated/guide-v1.ts';
import { STAGES } from '../../../player/src/generated/lesson-v1.ts';
import { checkCloud, hasClouds, type Cloud, type CloudView } from './cloud.ts';
import { formatAmount, parseMoney } from '../../../player/src/money.ts';
import type {
  LessonJson,
  ReviewState,
  StepJson as Step,
} from '../../../player/src/generated/lesson-v1.ts';

export type { Block, Inline, ReviewState, Step };

/** The language of the compiled text the site reads; the only locale today. */
export const LESSON_LANGUAGE = 'en';

/** The prose of one step: its card title (absent before schema 1.1) and body. */
export interface StepProse {
  readonly title?: string;
  readonly body: readonly Block[];
}

/** One "you will be able to" item, with its text in LESSON_LANGUAGE. */
export interface SiteOutcome {
  readonly id: string;
  readonly text: string;
  /** The step that teaches it. */
  readonly step: string;
}

/**
 * The prose the site renders: a summary (the text of the first paragraph of the first step,
 * the stakes; empty when there is none) and each step's text, keyed by step id.
 */
export interface LessonProse {
  readonly summary: string;
  readonly steps: Readonly<Record<string, StepProse>>;
}

/** One predict question, as the site reads it (schema 1.2; P1-143): texts and step positions. */
export interface SitePredict {
  /** The 0-based index of the predict step, and of its reveal step (a later one). */
  readonly step: number;
  readonly reveal: number;
  readonly question: string;
  /** The options in the order the lesson lists them. */
  readonly options: readonly { readonly id: string; readonly text: string }[];
  readonly answer: string;
  readonly reason: string;
}

/** The fields of a compiled lesson the site reads. */
export type SiteLesson = Pick<
  LessonJson,
  | 'id'
  | 'slug'
  | 'title'
  | 'kind'
  | 'status'
  | 'difficulty'
  | 'duration_minutes'
  | 'steps'
  | 'traces'
> & {
  readonly prose: LessonProse;
  readonly outcomes: readonly SiteOutcome[];
  /** The lesson's run values: name to the text the cards or the app screens show: a literal, or
   *  money as the player formats it, such as "120.00 EUR" (P1-144, #267). */
  readonly runValues: Readonly<Record<string, string>>;
  /** The predict questions in step order (schema 1.2, at most three; P1-143). */
  readonly predicts: readonly SitePredict[];
  /**
   * The scenario whose trace the lesson page loads as its default: the build's
   * `default_scenario` (the fix part's, else the break part's, else the first by id). Always a
   * key of `traces`.
   */
  readonly scenario: string;
  /** The cloud of the page (ADR-017), on a lesson that comes from a cloud file. */
  readonly cloud?: CloudView;
};

/** Lesson ids that are not part of the curriculum (P0-20: the toy lesson). */
export const NON_CURRICULUM_IDS: readonly string[] = ['toy'];

const KINDS = ['design', 'concept', 'application'] as const;
const STATES = ['draft', 'unreviewed', 'sme-reviewed', 'verified'] as const;
const DIFFICULTIES = ['introductory', 'intermediate', 'advanced'] as const;
const PARTS = [
  'stakes',
  'naive',
  'break',
  'fix',
  'alternatives',
  'trade-offs',
  'when-not',
  'compliance',
  'decide',
] as const;
/** The screens of the customer-app pane (schema 1.2; ruling 4): a closed set. */
export const APP_SCREENS = [
  'idle',
  'sending',
  'pending',
  'done',
  'done-both',
  'failed',
  'unknown',
  'statement',
  'balance',
] as const;
const CARDS = ['situation', 'failure', 'mechanism', 'trade-off', 'decision', 'evidence'] as const;
const SLUG = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// Link destinations sdc check allows (docs/sdc-errors.md): https, http, mailto, relative paths.
const LINK_PROTOCOLS = ['https:', 'http:', 'mailto:'];
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
// ASCII controls, space, DEL and backslash. The URL parser drops tab and newline anywhere and
// trims spaces and controls, and browsers read a backslash as a slash, so "java\tscript:" or
// "/\\evil.example" would hide a scheme or a host. None of them belongs in an authored link.
function hasUnsafeChar(href: string): boolean {
  for (const ch of href) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x20 || code === 0x7f || ch === '\\') return true;
  }
  return false;
}
const PROBE_BASE = 'https://base.invalid/en/lessons/x/';

/**
 * Whether a link destination may be rendered. It is parsed the way a browser parses it: an
 * absolute URL must be https, http or mailto; anything without a scheme must stay on this site.
 */
export function isSafeHref(href: string): boolean {
  if (href === '' || hasUnsafeChar(href)) return false;
  let url: URL;
  try {
    url = new URL(href, PROBE_BASE);
  } catch {
    return false;
  }
  if (!LINK_PROTOCOLS.includes(url.protocol)) return false;
  // A mailto link is a bare address: no query, so no bcc, cc, subject or body.
  if (url.protocol === 'mailto:' && (url.search !== '' || url.hash !== '')) return false;
  if (SCHEME.test(href)) return true;
  return url.origin === new URL(PROBE_BASE).origin;
}

type Json = Readonly<Record<string, unknown>>;

function fail(where: string, what: string): never {
  throw new Error(`${where}: ${what}`);
}

function object(value: unknown, where: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    fail(where, 'not an object');
  return value as Json;
}

function array(value: unknown, where: string): readonly unknown[] {
  if (!Array.isArray(value)) fail(where, 'not an array');
  return value as readonly unknown[];
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string' || value.trim() === '') fail(where, 'not a non-empty string');
  return value;
}

// Control, bidirectional and other invisible format characters (#113), except the joiners
// U+200C and U+200D. sdc check refuses them already; the site refuses them again.
const HIDDEN = /[\p{Cc}\u2028\u2029]|(?![\u200c\u200d])\p{Cf}/u;

/** A non-empty plain string of at most `max` characters with no hidden character. */
function plain(value: unknown, max: number, where: string): string {
  const t = text(value, where);
  // Characters, as sdc counts them: a surrogate pair is one.
  if (t.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '_').length > max)
    fail(where, `longer than ${String(max)} characters`);
  if (HIDDEN.test(t)) fail(where, 'holds a control, bidirectional or invisible character');
  return t;
}

/** The plain text of inline nodes. */
function inlineText(nodes: readonly Inline[]): string {
  return nodes
    .map((n) => ('text' in n ? n.text : 'children' in n ? inlineText(n.children) : ''))
    .join('');
}

function oneOf<const A extends readonly string[]>(
  value: unknown,
  allowed: A,
  where: string,
): A[number] {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    fail(where, `must be one of ${allowed.join(', ')}`);
  }
  return value;
}

/** Checks one inline node and its children. */
export function checkInline(value: unknown, where: string): Inline {
  const node = object(value, where);
  switch (node.kind) {
    case 'text':
    case 'code':
      text(node.text, `${where}.text`);
      break;
    case 'emphasis':
    case 'strong':
      array(node.children, `${where}.children`).forEach((c, i) =>
        checkInline(c, `${where}.children[${String(i)}]`),
      );
      break;
    case 'link': {
      const href = text(node.href, `${where}.href`);
      if (!isSafeHref(href)) {
        fail(`${where}.href`, `link destination not allowed: ${href}`);
      }
      array(node.children, `${where}.children`).forEach((c, i) =>
        checkInline(c, `${where}.children[${String(i)}]`),
      );
      break;
    }
    default:
      fail(`${where}.kind`, `unknown inline kind ${JSON.stringify(node.kind)}`);
  }
  return node as Inline;
}

/** Checks one block and its children. */
export function checkBlock(value: unknown, where: string): Block {
  const node = object(value, where);
  const inlines = (v: unknown, w: string): void => {
    array(v, w).forEach((c, i) => checkInline(c, `${w}[${String(i)}]`));
  };
  switch (node.kind) {
    case 'paragraph':
      inlines(node.children, `${where}.children`);
      break;
    case 'heading':
      inlines(node.children, `${where}.children`);
      if (node.level !== 3 && node.level !== 4)
        fail(`${where}.level`, 'a step heading is level 3 or 4');
      break;
    case 'list':
      if (typeof node.ordered !== 'boolean') fail(`${where}.ordered`, 'not a boolean');
      array(node.items, `${where}.items`).forEach((item, i) => {
        array(item, `${where}.items[${String(i)}]`).forEach((b, j) =>
          checkBlock(b, `${where}.items[${String(i)}][${String(j)}]`),
        );
      });
      break;
    case 'code-block':
      text(node.text, `${where}.text`);
      break;
    case 'table':
      array(node.head, `${where}.head`).forEach((cell, i) => {
        inlines(cell, `${where}.head[${String(i)}]`);
      });
      array(node.rows, `${where}.rows`).forEach((row, i) => {
        array(row, `${where}.rows[${String(i)}]`).forEach((cell, j) => {
          inlines(cell, `${where}.rows[${String(i)}][${String(j)}]`);
        });
      });
      break;
    default:
      fail(`${where}.kind`, `unknown block kind ${JSON.stringify(node.kind)}`);
  }
  return node as Block;
}

/** The most characters an amount may have on a screen: what the phone holds on a line (PANE-6). */
export const APP_AMOUNT_MAX = 13;

/**
 * The text of a run value (#267): its literal, or its money by the player's own formatter
 * (TYP-10 to TYP-13). `sdc check` has proved either against the default golden.
 */
function runValueText(item: Json, where: string): string {
  if (item.money === undefined) return text(item.literal, `${where}.literal`);
  if (item.literal !== undefined) fail(where, 'has both a literal and money');
  const w = `${where}.money`;
  const money = object(item.money, w);
  const minor = text(money.minor, `${w}.minor`);
  const currency = text(money.currency, `${w}.currency`);
  try {
    return formatAmount(parseMoney(minor, currency));
  } catch {
    return fail(w, `${minor} ${currency} is not an amount the site can show`);
  }
}

/**
 * Checks the `app` view of a step (schema 1.2): a screen of the closed set, and amounts that each
 * name a run value, so the pane shows only what the build proved (PANE-3, PANE-6). An amount is a
 * name, or `{ value, pending: true }` on a statement (PANE-5). A balance has one amount, and its
 * `as_of` and `age_ms` come together: `sdc build` read the age from the run (PANE-20).
 */
function checkApp(
  value: unknown,
  where: string,
  runValues: Readonly<Record<string, string>>,
): void {
  const app = object(value, where);
  const screen = oneOf(app.screen, APP_SCREENS, `${where}.screen`);
  const amounts = app.amounts === undefined ? [] : array(app.amounts, `${where}.amounts`);
  const most = screen === 'statement' ? 3 : screen === 'done-both' ? 0 : 1;
  if (amounts.length > most) {
    fail(`${where}.amounts`, `a ${screen} screen shows at most ${String(most)}`);
  }
  if (screen === 'balance' && amounts.length === 0) {
    fail(`${where}.amounts`, 'a balance screen shows one amount');
  }
  const age = app.age_ms;
  if ((app.as_of !== undefined || age !== undefined) && screen !== 'balance')
    fail(where, 'only a balance screen has an age');
  if ((app.as_of === undefined) !== (age === undefined))
    fail(where, 'as_of and age_ms come together');
  if (age !== undefined && !(Number.isSafeInteger(age) && (age as number) >= 0))
    fail(`${where}.age_ms`, 'not a whole number of milliseconds');
  amounts.forEach((a, i) => {
    const w = `${where}.amounts[${String(i)}]`;
    const held = typeof a === 'object' && a !== null;
    if (held && (object(a, w).pending !== true || screen !== 'statement'))
      fail(w, 'only a statement line can be pending');
    const name = held ? text(object(a, w).value, `${w}.value`) : text(a, w);
    const literal = Object.hasOwn(runValues, name) ? runValues[name] : undefined;
    if (literal === undefined) fail(w, `${name} is not a run value`);
    if (literal.length > APP_AMOUNT_MAX) {
      fail(w, `${name} is longer than ${String(APP_AMOUNT_MAX)} characters`);
    }
  });
}

/** The most predict steps a lesson has, and the longest texts (design PRD-1, PRD-2). */
const MAX_PREDICTS = 3;
const QUESTION_MAX = 140;
const OPTION_MAX = 80;
// The authoring limit is 40 words; characters bound the compiled text, as in sdc.
const REASON_WORDS = 40;
const REASON_MAX = 320;
/** Words as sdc counts them: tokens between spaces with at least one letter or digit. */
const words = (s: string): number =>
  s.split(/\s+/).filter((w) => /[\p{Alphabetic}\p{N}]/u.test(w)).length;

/**
 * Reads the predict questions of a lesson (schema 1.2): the structure on each step and the plain
 * texts in `predict_texts`. A question whose texts are missing, or whose answer is not one of its
 * options, or whose reveal is not a later step, fails the build (PRD-1 to PRD-3).
 */
function checkPredicts(steps: readonly Step[], texts: Json, where: string): readonly SitePredict[] {
  const out: SitePredict[] = [];
  steps.forEach((step, i) => {
    const w = `${where}.steps[${String(i)}].predict`;
    const p = (step as unknown as Json).predict;
    if (p === undefined) return;
    const predict = object(p, w);
    const ids = array(predict.options, `${w}.options`).map((o, j) =>
      text(o, `${w}.options[${String(j)}]`),
    );
    if (ids.length < 2 || ids.length > 5)
      fail(`${w}.options`, 'a question has two to five options');
    const answer = text(predict.answer, `${w}.answer`);
    if (!ids.includes(answer)) fail(`${w}.answer`, 'not one of the options');
    const reveal = steps.findIndex((st) => st.id === text(predict.reveal, `${w}.reveal`));
    if (reveal <= i) fail(`${w}.reveal`, 'not a later step of the lesson');
    const t = Object.hasOwn(texts, step.id)
      ? object(texts[step.id], `${where}.predict_texts.${step.id}`)
      : undefined;
    if (t === undefined) fail(`${where}.predict_texts.${LESSON_LANGUAGE}.${step.id}`, 'missing');
    const why = `${where}.predict_texts.${step.id}.reason`;
    const reason = plain(t.reason, REASON_MAX, why);
    if (words(reason) > REASON_WORDS) fail(why, `longer than ${String(REASON_WORDS)} words`);
    const named = object(t.options, `${where}.predict_texts.${step.id}.options`);
    out.push({
      step: i,
      reveal,
      question: plain(t.question, QUESTION_MAX, `${where}.predict_texts.${step.id}.question`),
      options: ids.map((id) => ({
        id,
        text: plain(named[id], OPTION_MAX, `${where}.predict_texts.${step.id}.options.${id}`),
      })),
      answer,
      reason,
    });
  });
  if (out.length > MAX_PREDICTS)
    fail(`${where}.steps`, `more than ${String(MAX_PREDICTS)} predict steps`);
  // PRD-25: one question is in view at a time, so the span of one holds no other predict step.
  out.forEach((q, n) => {
    const next = out[n + 1];
    if (next !== undefined && next.step <= q.reveal)
      fail(
        `${where}.steps[${String(next.step)}].predict`,
        'sits between another question and its reveal step',
      );
  });
  return out;
}

/** Checks a parsed lesson.json and returns the fields the site reads. */
export function checkLesson(value: unknown, where: string, cloud?: Cloud): SiteLesson {
  const raw = object(value, where);
  const id = text(raw.id, `${where}.id`);
  const slug = text(raw.slug, `${where}.slug`);
  if (!SLUG.test(id)) fail(`${where}.id`, 'not a lesson id');
  if (!SLUG.test(slug)) fail(`${where}.slug`, 'not a slug');
  const minutes = raw.duration_minutes;
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1) {
    fail(`${where}.duration_minutes`, 'not a positive whole number');
  }
  const runValues: Record<string, string> = {};
  (raw.run_values === undefined ? [] : array(raw.run_values, `${where}.run_values`)).forEach(
    (v, i) => {
      const w = `${where}.run_values[${String(i)}]`;
      const item = object(v, w);
      runValues[text(item.name, `${w}.name`)] = runValueText(item, w);
    },
  );
  const steps = array(raw.steps, `${where}.steps`).map((s, i): Step => {
    const step = object(s, `${where}.steps[${String(i)}]`);
    text(step.id, `${where}.steps[${String(i)}].id`);
    oneOf(step.part, PARTS, `${where}.steps[${String(i)}].part`);
    oneOf(step.card, CARDS, `${where}.steps[${String(i)}].card`);
    if (step.app !== undefined) checkApp(step.app, `${where}.steps[${String(i)}].app`, runValues);
    // STG-9: a stage is on the closed list.
    if (step.stage !== undefined) oneOf(step.stage, STAGES, `${where}.steps[${String(i)}].stage`);
    return step as unknown as Step;
  });
  const traces = object(raw.traces, `${where}.traces`);
  for (const [scenario, file] of Object.entries(traces)) {
    if (typeof file !== 'string' || !/^traces\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(file))
      fail(`${where}.traces.${scenario}`, 'not a trace path');
  }
  // The scenarios are written by `sdc build`, which resolves each part's fallback once. A file
  // without them was built before that, so say so, rather than guess a scenario here.
  const traced = (value: unknown, w: string): string => {
    if (value === undefined) fail(w, 'missing: rebuild with `cargo run -p sdc -- build`');
    const id = text(value, w);
    if (!Object.hasOwn(traces, id)) fail(w, `scenario ${JSON.stringify(id)} has no trace`);
    return id;
  };
  steps.forEach((st, i) => {
    traced((st as unknown as Json).scenario, `${where}.steps[${String(i)}].scenario`);
  });
  const scenario = traced(raw.default_scenario, `${where}.default_scenario`);
  const ids = new Set(steps.map((st) => st.id));
  const byLang = (value: unknown, w: string): Json =>
    value === undefined
      ? {}
      : object(object(value, w)[LESSON_LANGUAGE] ?? {}, `${w}.${LESSON_LANGUAGE}`);
  const proseWhere = `${where}.prose.${LESSON_LANGUAGE}`;
  const stepProse = object(object(raw.prose, `${where}.prose`)[LESSON_LANGUAGE], proseWhere);
  const titles = byLang(raw.titles, `${where}.titles`);
  const proseSteps: Record<string, StepProse> = {};
  for (const step of steps) {
    const w = `${proseWhere}.${step.id}`;
    const body = array(stepProse[step.id], w).map((b, i) => checkBlock(b, `${w}[${String(i)}]`));
    const title = titles[step.id];
    proseSteps[step.id] =
      title === undefined
        ? { body }
        : { title: plain(title, 80, `${where}.titles.${LESSON_LANGUAGE}.${step.id}`), body };
  }
  for (const [what, map] of [
    ['prose', stepProse],
    ['titles', titles],
  ] as const) {
    for (const key of Object.keys(map)) {
      if (!ids.has(key)) fail(`${where}.${what}.${LESSON_LANGUAGE}.${key}`, 'no step has this id');
    }
  }
  const texts = byLang(raw.outcome_texts, `${where}.outcome_texts`);
  const outcomes = (
    raw.outcomes === undefined ? [] : array(raw.outcomes, `${where}.outcomes`)
  ).flatMap((o, i): SiteOutcome[] => {
    const w = `${where}.outcomes[${String(i)}]`;
    const item = object(o, w);
    const id = text(item.id, `${w}.id`);
    const step = text(item.step, `${w}.step`);
    if (!ids.has(step)) fail(`${w}.step`, 'no step has this id');
    const t = texts[id];
    return t === undefined
      ? []
      : [{ id, step, text: plain(t, 160, `${where}.outcome_texts.${LESSON_LANGUAGE}.${id}`) }];
  });
  const predicts = checkPredicts(steps, byLang(raw.predict_texts, `${where}.predict_texts`), where);
  const first = steps[0] === undefined ? undefined : proseSteps[steps[0].id]?.body[0];
  const summary = first?.kind === 'paragraph' ? inlineText(first.children).trim() : '';
  return {
    id,
    slug,
    title: text(raw.title, `${where}.title`),
    kind: oneOf(raw.kind, KINDS, `${where}.kind`),
    status: oneOf(raw.status, STATES, `${where}.status`),
    difficulty: oneOf(raw.difficulty, DIFFICULTIES, `${where}.difficulty`),
    duration_minutes: minutes,
    steps,
    traces: traces as Readonly<Record<string, string>>,
    prose: { summary, steps: proseSteps },
    outcomes,
    runValues,
    predicts,
    scenario,
    ...(cloud === undefined ? {} : { cloud: checkCloud(raw.cloud, cloud, `${where}.cloud`) }),
  };
}

/**
 * Reads every `<dir>/<folder>/lesson.json`, in folder order. Draft lessons are not published
 * (plan, "Content status"), so they are left out. With `cloud`, it reads the `<cloud>.json` of each.
 */
export function loadLessons(dir: string, cloud?: Cloud): SiteLesson[] {
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory())
    .sort()
    .map((name) => {
      const file = join(dir, name, lessonFile(cloud));
      return checkLesson(JSON.parse(readFileSync(file, 'utf8')) as unknown, file, cloud);
    })
    .filter((lesson) => lesson.status !== 'draft');
}

/** The compiled file of a lesson: the General one, or the one of a cloud. */
export function lessonFile(cloud: Cloud | undefined): string {
  return `${cloud ?? 'lesson'}.json`;
}

/** The lessons of the build, from SDA_LESSONS_DIR (set by astro.config.mjs). */
export function buildLessons(cloud?: Cloud): SiteLesson[] {
  return loadLessons(buildDir(), cloud);
}

/** Whether this build has the cloud views: `sdc build` found lessons/clouds.toml (ADR-017). */
export function buildClouds(): boolean {
  const dir = buildDir();
  return hasClouds(dir, readdirSync(dir));
}

function buildDir(): string {
  const dir = process.env.SDA_LESSONS_DIR;
  if (dir === undefined || dir === '') throw new Error('SDA_LESSONS_DIR is not set');
  return dir;
}

/** The route segment of a lesson: `<id>-<slug>` (P0-30 open question, default URL shape). */
export function lessonSegment(lesson: Pick<SiteLesson, 'id' | 'slug'>): string {
  return `${lesson.id}-${lesson.slug}`;
}

/** Whether a lesson belongs to the curriculum, so the catalogue lists it. */
export function isCurriculum(lesson: Pick<SiteLesson, 'id'>): boolean {
  return !NON_CURRICULUM_IDS.includes(lesson.id);
}
