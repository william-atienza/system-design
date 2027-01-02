// The simulation module of a lesson page, as build output (#145). Nothing here runs in the
// browser.
//
// - `moduleRef` gives LessonPlayer.astro the bundle's address and its SHA-384 digest. The address
//   is the base path plus `bundlePath` (manifest.ts): the browser computes no part of it.
// - The `wasmBundles` integration copies each bundle that a built page names into dist/, before
//   the service worker step (which precaches it with the shell) and the CSP step (which lists it
//   in the manifest). A page that names a bundle the build does not have fails the build.
// - `pnpm csp:check` then verifies every reference against the manifest (security/check.ts), and
//   the loader compiles only bytes with that digest (packages/player/src/wasm/loader.ts).
import { copyFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { AstroIntegration } from 'astro';
import { bundlePath, distPathOf, listFiles, sri } from '../security/manifest.ts';

type Node = DefaultTreeAdapterTypes.Node;

/** The data attributes of a mount that may re-run: the bundle's address and its digest. */
export interface ModuleRef {
  /** Root-relative, with the base path: `/<base>/_astro/<module>.<hash>.wasm`. */
  readonly src: string;
  /** `sha384-` and the base64 SHA-384 of the bundle, as in csp-manifest.json. */
  readonly integrity: string;
}

/**
 * The curriculum module of a lesson, which names its bundle (`tools/wasm/build.sh`): `toy` for
 * the toy lesson, `module-<letter>` for a lesson such as `b1`. Four lessons have a bundle for
 * themselves (ADR-001): B3 has `module-b3`, the isolation model (P1-04), B5 has `module-b5`, the
 * holds model (P1-39), D4 has `module-d4`, the inbox model (P1-100), and G5 has `module-g5`, the
 * schema migration model (P1-40).
 */
export function moduleOf(lessonId: string): string {
  if (lessonId === 'toy') return 'toy';
  if (lessonId === 'b3') return 'module-b3';
  if (lessonId === 'b5') return 'module-b5';
  if (lessonId === 'd4') return 'module-d4';
  if (lessonId === 'g5') return 'module-g5';
  const letter = /^([a-k])[1-9][0-9]*$/.exec(lessonId)?.[1];
  if (letter === undefined) throw new Error(`lesson ${lessonId} belongs to no simulation module`);
  return `module-${letter}`;
}

/**
 * The lessons whose page may re-run their default scenario in WASM. Only the toy lesson does for
 * now: B1 ships on its build-time traces with no module reference and no re-run control (batch 9
 * ruling 4), and a lesson joins this set only by a reviewed change.
 */
export const RERUN_LESSONS: ReadonlySet<string> = new Set(['toy']);

/** Whether a lesson's page carries a module reference (`rerun` on LessonPlayer). */
export function mayRerun(lessonId: string): boolean {
  return RERUN_LESSONS.has(lessonId);
}

/** The folder of `pnpm wasm:build` output (SDA_WASM_DIR, set by astro.config.mjs). */
export function wasmDir(): string {
  const dir = process.env.SDA_WASM_DIR;
  if (dir === undefined || dir === '') throw new Error('SDA_WASM_DIR is not set');
  return dir;
}

/** The module reference of a lesson's mount. Throws when the bundle was not built. */
export function moduleRef(lessonId: string, base: string, dir = wasmDir()): ModuleRef {
  const module = moduleOf(lessonId);
  let bytes: Uint8Array;
  try {
    bytes = readFileSync(join(dir, `${module}.wasm`));
  } catch {
    throw new Error(`no ${module}.wasm in ${dir}; run \`pnpm wasm:build\` first`);
  }
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return { src: `${prefix}${bundlePath(module, bytes)}`, integrity: sri(bytes) };
}

/** Every `data-wasm-src` value in an HTML page. */
export function wasmSources(html: string): string[] {
  const out: string[] = [];
  const walk = (node: Node): void => {
    if ('attrs' in node) {
      for (const a of node.attrs) if (a.name === 'data-wasm-src') out.push(a.value);
    }
    if ('childNodes' in node) node.childNodes.forEach(walk);
    if ('content' in node) walk(node.content);
  };
  walk(parse(html));
  return out;
}

/**
 * Copies into `dist` every bundle of `dir` that a page names. Returns the dist/ paths written.
 * Throws when a page names a path that no bundle of `dir` has.
 */
export function copyBundles(dist: string, dir: string, base: string): string[] {
  const built = new Map<string, string>();
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.wasm'))) {
    const file = join(dir, name);
    built.set(bundlePath(name.slice(0, -'.wasm'.length), readFileSync(file)), file);
  }
  const wanted = new Set<string>();
  for (const page of listFiles(dist).filter((p) => p.endsWith('.html'))) {
    for (const src of wasmSources(readFileSync(join(dist, page), 'utf8'))) {
      const target = distPathOf(src, base);
      if (target === null || !built.has(target)) {
        throw new Error(`${page}: names ${src}, which is no bundle in ${dir}`);
      }
      wanted.add(target);
    }
  }
  for (const target of wanted) copyFileSync(built.get(target) ?? '', join(dist, target));
  return [...wanted].sort();
}

/** The build step. It must run before the service worker and CSP steps. */
export default function wasmBundles(): AstroIntegration {
  let base = '/';
  return {
    name: 'sda-wasm-bundles',
    hooks: {
      'astro:config:done': ({ config }) => {
        base = config.base;
      },
      'astro:build:done': ({ dir, logger }) => {
        const copied = copyBundles(fileURLToPath(dir), wasmDir(), base);
        logger.info(`copied ${String(copied.length)} WASM bundle(s): ${copied.join(', ')}`);
      },
    },
  };
}
