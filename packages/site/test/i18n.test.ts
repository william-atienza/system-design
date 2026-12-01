// The string table (P0-30): typed lookup, placeholders, and every key used and every used key defined.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LOCALE, isLocale, LOCALES, strings, t, tables } from '../src/i18n/index.ts';

const src = fileURLToPath(new URL('../src/', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.(astro|ts)$/.test(e.name) ? [readFileSync(path, 'utf8')] : [];
  });
}

void test('English is the only locale and the default', () => {
  assert.deepEqual(LOCALES, ['en']);
  assert.equal(DEFAULT_LOCALE, 'en');
  assert.ok(isLocale('en'));
  assert.ok(!isLocale('fr'));
  assert.ok(!isLocale(undefined));
});

void test('placeholders are filled, and a missing value throws', () => {
  assert.equal(t('en', 'catalogue.minutes', { minutes: '5' }), '5 min');
  assert.equal(strings('en')('lesson.step', { number: '2', count: '4' }), 'Step 2 of 4');
  assert.throws(() => t('en', 'catalogue.minutes'), /needs a value for \{minutes\}/);
});

void test('every locale has the same keys and no empty string', () => {
  const en = Object.keys(tables().en).sort();
  for (const lang of LOCALES) {
    const table = tables()[lang];
    assert.deepEqual(Object.keys(table).sort(), en, lang);
    for (const [key, value] of Object.entries(table))
      assert.notEqual(value.trim(), '', `${lang} ${key}`);
  }
});

void test('every key in the table is used by a component, page or module', () => {
  const code = sources(src).join('\n');
  const unused = Object.keys(tables().en).filter((key) => !code.includes(`'${key}'`));
  assert.deepEqual(unused, []);
});

void test('every key a component asks for exists in the table', () => {
  const code = sources(src).join('\n');
  const asked = [...code.matchAll(/\bs\('([a-z0-9.-]+)'/g)].map((m) => m[1] ?? '');
  assert.ok(asked.length > 20);
  for (const key of asked) assert.ok(key in tables().en, key);
});

void test('the trademark line is the one ADR-006 rule 4 and issue #62 require', () => {
  assert.equal(
    t('en', 'footer.trademark'),
    'Product names are trademarks of their owners. Inclusion is not endorsement.',
  );
});
