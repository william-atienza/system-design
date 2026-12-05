// The build manifest (P0-51): the SHA-384 of every file in dist/, written after the CSP and SRI
// were added to the pages. `pnpm csp:check` recomputes every hash, so a file changed after the
// build fails the check. The same digests are the SRI values on script and stylesheet tags.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** The manifest's file name in dist/. It lists every other file and not itself. */
export const MANIFEST_NAME = 'csp-manifest.json';

export interface Manifest {
  readonly version: 1;
  /** Site path (no leading slash, no base path) to SRI digest. */
  readonly files: Readonly<Record<string, string>>;
}

/** The SRI digest of some bytes. */
export function sri(bytes: Uint8Array): string {
  return `sha384-${createHash('sha384').update(bytes).digest('base64')}`;
}

/** Every file under a directory, as site paths with forward slashes, sorted. */
export function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return listFiles(path, root);
      return [relative(root, path).split(sep).join('/')];
    })
    .sort();
}

/** The manifest of dist/: every file but the manifest itself. */
export function buildManifest(dist: string): Manifest {
  const files: Record<string, string> = {};
  for (const path of listFiles(dist)) {
    if (path === MANIFEST_NAME) continue;
    files[path] = sri(readFileSync(join(dist, path)));
  }
  return { version: 1, files };
}

/** The dist/ path of a URL path on the site, or null when it is outside the base path. */
export function distPathOf(urlPath: string, base: string): string | null {
  const prefix = base.replace(/\/+$/, '');
  if (prefix !== '' && urlPath !== prefix && !urlPath.startsWith(`${prefix}/`)) return null;
  return urlPath.slice(prefix.length).replace(/^\/+/, '');
}

/**
 * Where the site build puts a module's WASM bundle (#145): under _astro/ with the other hashed
 * files, named by the module and the hash of its bytes, so a changed bundle gets a new name and
 * the service worker precaches it with the shell. The page carries this path and `sri(bytes)`;
 * the manifest lists the file like any other.
 */
export function bundlePath(module: string, bytes: Uint8Array): string {
  if (!/^[a-z][a-z0-9-]*$/.test(module)) throw new Error(`not a module name: ${module}`);
  const hash = createHash('sha384').update(bytes).digest('base64url').slice(0, 16);
  return `_astro/${module}.${hash}.wasm`;
}
