// Files of the repository that the build reads, such as docs/disclaimer.md. astro.config.mjs sets
// SDA_REPO_ROOT, because a bundled page module cannot locate the source tree from its own URL.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Reads a file of the repository, by its path from the repository root. */
export function readRepoFile(path: string): string {
  const root = process.env.SDA_REPO_ROOT;
  if (root === undefined || root === '') throw new Error('SDA_REPO_ROOT is not set');
  return readFileSync(join(root, path), 'utf8');
}
