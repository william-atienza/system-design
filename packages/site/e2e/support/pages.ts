// Every HTML page in the build output, as a URL path. The a11y suite runs on all of them, so a
// new route is covered the day it is built, with no list to update.
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** URL paths of every `*.html` file under `dist` (`/en/` for `en/index.html`), sorted. */
export function builtPages(dist: string): string[] {
  const urls = walk(dist)
    .filter((f) => f.endsWith('.html'))
    .map((f) => {
      const rel = relative(dist, f).split(sep).join('/');
      return rel === 'index.html'
        ? '/'
        : rel.endsWith('/index.html')
          ? `/${rel.slice(0, -10)}`
          : `/${rel}`;
    });
  return urls.sort();
}

/** The General page of a lesson: `/<lang>/lessons/<id>-<slug>/`. */
export const LESSON_PAGE = /^\/[a-z]+\/lessons\/[^/]+\/$/;
/** A page of the cloud view (ADR-017): a cloud home page, or a cloud page of a lesson. */
export const CLOUD_PAGE = /^\/[a-z]+\/(cloud|lessons\/[^/]+)\/(aws|azure|gcp)\/$/;
/** The pilot lessons, whose cloud pages show service names (P1-307). */
export const NAMED_LESSONS = /\/lessons\/(a1|b3|e2)-/;

/**
 * The pages that a suite must open one by one. A cloud page with no service names has the General scene
 * and one more sentence, so one lesson, A2, stands for all of them: 39 such pages would make each
 * suite two times as long and find nothing more.
 */
export function distinctPages(dist: string): string[] {
  return builtPages(dist).filter(
    (p) =>
      !CLOUD_PAGE.test(p) ||
      p.includes('/cloud/') ||
      NAMED_LESSONS.test(p) ||
      p.includes('/lessons/a2-'),
  );
}
