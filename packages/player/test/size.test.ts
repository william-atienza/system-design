// An upper bound on the player's JavaScript size until the real size check lands (P0-41): every
// runtime source file, with types stripped but not minified or tree-shaken, gzipped together,
// with the indentation taken out (the least a minifier does), must stay within the 60 KB budget
// ("Performance budget", Player JavaScript).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const BUDGET = 60 * 1024;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((d) => {
      const path = join(dir, d.name);
      if (d.isDirectory()) return d.name === 'generated' ? [] : files(path);
      return d.name.endsWith('.ts') && !d.name.endsWith('.test.ts') ? [path] : [];
    })
    .sort();
}

void test('player JavaScript stays within 60 KB gzipped', (t) => {
  const js = files(src)
    .map(
      (path) =>
        ts.transpileModule(readFileSync(path, 'utf8'), {
          compilerOptions: {
            target: ts.ScriptTarget.ES2023,
            module: ts.ModuleKind.ESNext,
            removeComments: true,
          },
        }).outputText,
    )
    .join('\n')
    .replace(/^\s+/gm, '');
  const gz = gzipSync(js, { level: 9 }).length;
  t.diagnostic(
    `player core: ${String(js.length)} bytes, ${String(gz)} bytes gzipped (unminified, indentation stripped)`,
  );
  assert.ok(gz <= BUDGET, `${String(gz)} bytes gzipped`);
});
