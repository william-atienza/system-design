// The lines and the verdict of the Lighthouse check (P0-97). No browser here, so node:test can
// run it (lighthouse.test.mjs).

/** The lowest score that passes, 0 to 100. A line changes only by a reviewed edit of this file. */
export const LINES = { performance: 90, accessibility: 100, 'best-practices': 95 };

export const PAGES = [
  { name: 'home', path: '/en/' },
  { name: 'B1', path: '/en/lessons/b1-idempotency-keys/' },
];

export const RUNS = 3;

/** The requests of a result that do not go to `origin`. Data and blob URLs stay in the browser. */
export function externalRequests(lhr, origin) {
  const items = lhr.audits['network-requests']?.details?.items;
  // Without the list the check cannot run, and that is a failure.
  if (!items) return ['(no network-requests audit)'];
  return items
    .map((item) => item.url)
    .filter((url) => !/^(data|blob):/.test(url) && new URL(url).origin !== origin);
}

/** One row for each category: the scores of the runs, the median and the verdict. */
export function judge(page, runs) {
  return Object.entries(LINES).map(([category, line]) => {
    // A missing score counts as 0, so it can never pass.
    const scores = runs.map((lhr) => Math.round((lhr.categories[category]?.score ?? 0) * 100));
    const median = [...scores].sort((a, b) => a - b)[Math.floor(scores.length / 2)] ?? 0;
    const below = new Set();
    for (const lhr of runs) {
      for (const ref of lhr.categories[category]?.auditRefs ?? []) {
        const audit = lhr.audits[ref.id];
        if (ref.weight > 0 && audit && audit.score !== null && audit.score < 1) {
          below.add(`${ref.id}: ${audit.displayValue ?? audit.title}`);
        }
      }
    }
    return { page, category, scores, median, line, pass: median >= line, below: [...below] };
  });
}
