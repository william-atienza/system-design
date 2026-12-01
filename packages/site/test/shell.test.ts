// The shell's other parts (P0-30): disclaimer source, theme choice, security.txt, the built-page
// checks, and no Markdown parser in the site or the player (issue #51).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractDisclaimer } from '../src/lib/disclaimer.ts';
import {
  cataloguePath,
  lessonPath,
  PRIVATE_REPORTING_URL,
  SECURITY_POLICY_URL,
  withBase,
} from '../src/lib/paths.ts';
import { parseThemeChoice, THEME_CHOICES, THEME_STORAGE_KEY } from '../src/lib/theme.ts';

const site = fileURLToPath(new URL('../', import.meta.url));
const read = (path: string): string => readFileSync(join(site, path), 'utf8');

void test('the disclaimer is the exact text of docs/disclaimer.md', () => {
  const text = extractDisclaimer(read('../../docs/disclaimer.md'));
  assert.match(text, /^This material teaches software design\. It is not legal/);
  assert.throws(() => extractDisclaimer('no markers'), /markers not found/);
  assert.throws(
    () => extractDisclaimer('<!-- disclaimer:start -->\n**bold**\n<!-- disclaimer:end -->'),
    /plain text/,
  );
});

void test('the theme choice falls back to the system preference', () => {
  assert.deepEqual(THEME_CHOICES, ['system', 'sheet', 'vault']);
  assert.equal(parseThemeChoice('vault'), 'vault');
  assert.equal(parseThemeChoice('sheet'), 'sheet');
  for (const v of [null, undefined, '', 'dark', 'system'])
    assert.equal(parseThemeChoice(v), 'system');
});

void test('the blocking theme script uses the same key and values, and is a plain classic script', () => {
  const init = read('src/scripts/theme-init.js');
  assert.ok(init.includes(`'${THEME_STORAGE_KEY}'`));
  assert.ok(init.includes("choice === 'sheet' || choice === 'vault'"));
  assert.doesNotMatch(init, /^\s*(import|export)\b/m);
});

void test('security.txt points at private vulnerability reporting (decision 10)', () => {
  const txt = read('public/.well-known/security.txt');
  assert.match(txt, new RegExp(`^Contact: ${PRIVATE_REPORTING_URL}$`, 'm'));
  assert.match(txt, new RegExp(`^Policy: ${SECURITY_POLICY_URL}$`, 'm'));
  const expires = /^Expires: (\S+)$/m.exec(txt)?.[1];
  assert.ok(expires !== undefined && !Number.isNaN(Date.parse(expires)), 'Expires is an ISO date');
  assert.doesNotMatch(txt, /mailto:|@/, 'no email channel until someone monitors it');
});

void test('paths respect the base path', () => {
  assert.equal(withBase('/', '/en/'), '/en/');
  assert.equal(withBase('/system-design', 'en/'), '/system-design/en/');
  assert.equal(cataloguePath('/sd/', 'en'), '/sd/en/');
  assert.equal(lessonPath('/', 'en', 'toy-request-response'), '/en/lessons/toy-request-response/');
});

void test('neither the site nor the player takes a Markdown parser (issue #51)', () => {
  const parsers = /^(remark|remark-.*|micromark|micromark-.*|markdown-it|marked|mdast-.*|unified)$/;
  for (const pkg of ['package.json', '../player/package.json']) {
    const json = JSON.parse(read(pkg)) as Record<string, Record<string, string> | undefined>;
    const deps = Object.keys({
      ...json.dependencies,
      ...json.devDependencies,
      ...json.peerDependencies,
    });
    assert.deepEqual(
      deps.filter((d) => parsers.test(d)),
      [],
      pkg,
    );
  }
  const imports = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? imports(join(dir, e.name))
        : [...readFileSync(join(dir, e.name), 'utf8').matchAll(/from '([^']+)'/g)].map(
            (m) => m[1] ?? '',
          ),
    );
  const all = [...imports(join(site, 'src')), ...imports(join(site, '../player/src'))];
  assert.deepEqual(
    all.filter((i) => parsers.test(i)),
    [],
  );
});

void test('sharp, and its LGPL libvips binaries, stays out of the lockfile', () => {
  const lock = read('../../pnpm-lock.yaml');
  assert.doesNotMatch(lock, /^\s+'?(@img\/)?sharp[@-]/m);
  assert.match(read('../../pnpm-workspace.yaml'), /ignoredOptionalDependencies:\s*\n\s*- sharp/);
});
