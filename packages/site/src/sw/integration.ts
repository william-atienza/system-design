// Build step of the service worker (P0-33). After the build it lists the shell (every hashed file
// and the catalogue pages), derives a build id from their content, writes dist/sw.js from sw.ts
// and dist/version.json. It must run before the CSP integration, which hashes both files.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { listFiles } from '../security/manifest.ts';

export interface Shell {
  readonly build: string;
  readonly precache: readonly string[];
}

/**
 * Assets of the app screen pane and the predict card, and the provider icons of the cloud views
 * (ADR-018). Only lesson pages load them, and no lesson
 * page is precached, so the worker stores them on first use with the page (P0-84, #275).
 */
const ON_FIRST_USE = /^(_astro\/(app-pane|AppScript|predict)\.|cloud-icons\/)/i;

/**
 * The shell of a build: hashed files under _astro/ (but not the ON_FIRST_USE ones), the favicons
 * and the pages above lessons. The build id covers the ON_FIRST_USE files too.
 */
const SHELL_ICONS = new Set(['favicon.ico', 'favicon-32x32.png']);

export function shellOf(dist: string, base: string): Shell {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  const hash = createHash('sha256');
  const precache: string[] = [];
  for (const path of listFiles(dist)) {
    const page = /^([a-z]{2}(-[A-Z]{2})?\/)?index\.html$/.test(path);
    const later = ON_FIRST_USE.test(path);
    if (!path.startsWith('_astro/') && !SHELL_ICONS.has(path) && !page && !later) continue;
    if (!later) {
      precache.push(page ? `${prefix}${path.replace(/index\.html$/, '')}` : `${prefix}${path}`);
    }
    hash
      .update(`${path}\0`)
      .update(readFileSync(join(dist, path)))
      .update('\0');
  }
  return { build: hash.digest('hex').slice(0, 16), precache };
}

/** The text of sw.js: sw.ts without types, with CONFIG filled in. */
export function workerSource(source: string, base: string, shell: Shell): string {
  const config = JSON.stringify({ build: shell.build, base, precache: shell.precache });
  const filled = source.replace(/\/\*CONFIG\*\/[\s\S]*?\/\*END\*\//, config);
  if (filled === source) throw new Error('sw.ts has no CONFIG markers');
  return stripTypeScriptTypes(filled, { mode: 'strip' });
}

/** version.json. Its format is frozen: schema 1, build id, kill switch. */
export function versionFile(build: string, kill = false): string {
  return `${JSON.stringify({ schema: 1, build, kill })}\n`;
}

export default function serviceWorker(): AstroIntegration {
  let base = '/';
  return {
    name: 'sda-service-worker',
    hooks: {
      'astro:config:done': ({ config }) => {
        base = config.base.endsWith('/') ? config.base : `${config.base}/`;
      },
      'astro:build:done': ({ dir }) => {
        const dist = fileURLToPath(dir);
        const shell = shellOf(dist, base);
        const source = readFileSync(new URL('./sw.ts', import.meta.url), 'utf8');
        writeFileSync(join(dist, 'sw.js'), workerSource(source, base, shell));
        const kill = process.env.SDA_SW_KILL === '1';
        writeFileSync(join(dist, 'version.json'), versionFile(shell.build, kill));
      },
    },
  };
}
