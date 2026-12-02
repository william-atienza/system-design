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
