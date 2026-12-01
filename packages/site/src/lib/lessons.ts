// Compiled lesson data for the catalogue and lesson routes (P0-30).
//
// P0-20 (`sdc build`) writes `target/sdc/lessons/<id>/lesson.json`. Its prose format is not fixed
// yet, so this module is the one place that reads it: a lesson record of the lesson schema
// (P0-18) plus a `prose` object whose steps hold the typed prose structure of the guide schema
// (P0-70), never Markdown text (issue #51). Until P0-20 lands, the build reads the toy lesson in
// fixtures/lessons. Everything read here is checked, so malformed data fails the build.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Block, Inline } from '../../../player/src/generated/guide-v1.ts';
import type { Lesson, ReviewState, Step } from '../../../player/src/generated/lesson-v1.ts';

export type { Block, Inline, ReviewState, Step };

/** The prose of one step: its title and body. */
export interface StepProse {
  readonly title: string;
  readonly body: readonly Block[];
}

/** The prose the site renders: a one-line summary and each step's text, keyed by step id. */
export interface LessonProse {
  readonly summary: string;
  readonly steps: Readonly<Record<string, StepProse>>;
}

/** The fields of a compiled lesson the site reads. */
export type SiteLesson = Pick<
  Lesson,
  'id' | 'slug' | 'title' | 'kind' | 'status' | 'difficulty' | 'duration_minutes' | 'steps'
> & { readonly prose: LessonProse };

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

/** Checks a parsed lesson.json and returns the fields the site reads. */
export function checkLesson(value: unknown, where: string): SiteLesson {
  const raw = object(value, where);
  const id = text(raw.id, `${where}.id`);
  const slug = text(raw.slug, `${where}.slug`);
  if (!SLUG.test(id)) fail(`${where}.id`, 'not a lesson id');
  if (!SLUG.test(slug)) fail(`${where}.slug`, 'not a slug');
  const minutes = raw.duration_minutes;
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1) {
    fail(`${where}.duration_minutes`, 'not a positive whole number');
  }
  const steps = array(raw.steps, `${where}.steps`).map((s, i): Step => {
    const step = object(s, `${where}.steps[${String(i)}]`);
    text(step.id, `${where}.steps[${String(i)}].id`);
    oneOf(step.part, PARTS, `${where}.steps[${String(i)}].part`);
    return step as unknown as Step;
  });
  const prose = object(raw.prose, `${where}.prose`);
  const stepProse = object(prose.steps, `${where}.prose.steps`);
  const proseSteps: Record<string, StepProse> = {};
  for (const step of steps) {
    const w = `${where}.prose.steps.${step.id}`;
    const p = object(stepProse[step.id], w);
    proseSteps[step.id] = {
      title: text(p.title, `${w}.title`),
      body: array(p.body, `${w}.body`).map((b, i) => checkBlock(b, `${w}.body[${String(i)}]`)),
    };
  }
  for (const key of Object.keys(stepProse)) {
    if (!steps.some((s) => s.id === key))
      fail(`${where}.prose.steps.${key}`, 'no step has this id');
  }
  return {
    id,
    slug,
    title: text(raw.title, `${where}.title`),
    kind: oneOf(raw.kind, KINDS, `${where}.kind`),
    status: oneOf(raw.status, STATES, `${where}.status`),
    difficulty: oneOf(raw.difficulty, DIFFICULTIES, `${where}.difficulty`),
    duration_minutes: minutes,
    steps,
    prose: { summary: text(prose.summary, `${where}.prose.summary`), steps: proseSteps },
  };
}

/**
 * Reads every `<dir>/<folder>/lesson.json`, in folder order. Draft lessons are not published
 * (plan, "Content status"), so they are left out.
 */
export function loadLessons(dir: string): SiteLesson[] {
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory())
    .sort()
    .map((name) => {
      const file = join(dir, name, 'lesson.json');
      return checkLesson(JSON.parse(readFileSync(file, 'utf8')) as unknown, file);
    })
    .filter((lesson) => lesson.status !== 'draft');
}

/** The lessons of the build, from SDA_LESSONS_DIR (set by astro.config.mjs). */
export function buildLessons(): SiteLesson[] {
  const dir = process.env.SDA_LESSONS_DIR;
  if (dir === undefined || dir === '') throw new Error('SDA_LESSONS_DIR is not set');
  return loadLessons(dir);
}

/** The route segment of a lesson: `<id>-<slug>` (P0-30 open question, default URL shape). */
export function lessonSegment(lesson: Pick<SiteLesson, 'id' | 'slug'>): string {
  return `${lesson.id}-${lesson.slug}`;
}

/** Whether a lesson belongs to the curriculum, so the catalogue lists it. */
export function isCurriculum(lesson: Pick<SiteLesson, 'id'>): boolean {
  return !NON_CURRICULUM_IDS.includes(lesson.id);
}
