// Token names and values match docs/design-language/tokens.md exactly (P0-06: "do not invent or
// rename"), both themes define every colour (ID-18), the two Vault blocks agree, a theme changes
// colour tokens only (ID-21), and the reduced-motion values are the specified ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import {
  normalise,
  parseCss,
  readPackageFile,
  rule,
  specTokens,
  themes,
  tokensCss,
  type Rule,
} from './sources.ts';

const rules = tokensCss();
const { sheet, vaultSystem, vaultOverride } = themes(rules);
const base = rule(rules, ':root');
const motionRules = parseCss(readPackageFile('src/motion.css'));
const motion = rule(motionRules, ':root');
const motionReducedMedia = rule(motionRules, ':root', '(prefers-reduced-motion: reduce)');
const motionReducedAttr = rule(motionRules, "[data-motion='reduce']");
const motionFullAttr = rule(motionRules, "[data-motion='full']");
const spec = specTokens();

/** Token names declared in a rule (custom properties only). */
function names(r: Rule): string[] {
  return [...r.decls.keys()].filter((n) => n.startsWith('--ls-'));
}

/** Compares two values the way CSS reads them: hex case and quote style do not matter. */
function same(a: string | undefined, b: string | undefined): boolean {
  return (
    a !== undefined && b !== undefined && normalise(a).toLowerCase() === normalise(b).toLowerCase()
  );
}

void test('tokens.md lists every section this package implements', () => {
  const sections = new Set(spec.map((r) => r.section));
  assert.deepEqual([...sections].sort(), [
    'Colour',
    'Motion',
    'Radius, stroke and dash',
    'Space and size',
    'Type',
  ]);
});

void test('the CSS defines exactly the token names of tokens.md, no more and no fewer', () => {
  const css = [...names(base), ...names(sheet), ...names(motion)].sort();
  const md = spec.map((r) => r.name).sort();
  assert.deepEqual(css, md);
  assert.equal(new Set(css).size, css.length, 'a token is declared twice');
});

void test('tokens.ts names exactly the tokens of tokens.md', () => {
  const ts = [...readPackageFile('src/tokens.ts').matchAll(/'(--ls-[a-z0-9-]+)'/g)]
    .map((m) => m[1] ?? '')
    .sort();
  assert.deepEqual(ts, spec.map((r) => r.name).sort());
});

void test('every colour token has its Sheet and Vault value from tokens.md (ID-18)', () => {
  const colours = spec.filter((r) => r.section === 'Colour');
  assert.equal(colours.length, 25);
  for (const { name, cells } of colours) {
    assert.ok(same(sheet.decls.get(name), cells[0]), `Sheet ${name}`);
    assert.ok(same(vaultSystem.decls.get(name), cells[1]), `Vault (system) ${name}`);
    assert.ok(same(vaultOverride.decls.get(name), cells[1]), `Vault (override) ${name}`);
  }
});

void test('both Vault blocks and the Sheet block declare the same names, and Vault blocks agree', () => {
  assert.deepEqual([...vaultSystem.decls.entries()], [...vaultOverride.decls.entries()]);
  assert.deepEqual([...sheet.decls.keys()], [...vaultOverride.decls.keys()]);
  assert.equal(sheet.decls.get('color-scheme'), 'light');
  assert.equal(vaultOverride.decls.get('color-scheme'), 'dark');
});

void test('a theme changes colour tokens only (ID-21)', () => {
  for (const r of [sheet, vaultSystem, vaultOverride]) {
    for (const name of names(r)) assert.match(name, /^--ls-color-/);
  }
  for (const name of names(base)) assert.doesNotMatch(name, /^--ls-color-/);
  const themed = rules.filter(
    (r) => r !== base && r !== sheet && r !== vaultSystem && r !== vaultOverride,
  );
  assert.deepEqual(themed, [], 'tokens.css has a rule this test does not know');
});

void test('every type, space, radius, stroke and dash token has its tokens.md value', () => {
  const rows = spec.filter((r) => r.section !== 'Colour' && r.section !== 'Motion');
  for (const { name, cells } of rows) assert.ok(same(base.decls.get(name), cells[0]), name);
});

void test('every motion token has its normal and reduced-motion value from tokens.md', () => {
  const rows = spec.filter((r) => r.section === 'Motion');
  assert.equal(rows.length, 12);
  for (const { name, cells } of rows) {
    assert.ok(same(motion.decls.get(name), cells[0]), `${name} normal`);
    const reduced = cells[1];
    for (const r of [motionReducedMedia, motionReducedAttr]) {
      if (reduced === 'n/a') {
        assert.equal(r.decls.get(name), undefined, `${name} must keep its normal value`);
      } else {
        assert.ok(same(r.decls.get(name), reduced), `${name} reduced`);
      }
    }
  }
  assert.deepEqual([...motionReducedMedia.decls.entries()], [...motionReducedAttr.decls.entries()]);
  // The learner's "full motion" is the normal value of every token, so it wins over the media query.
  assert.deepEqual(
    [...motionFullAttr.decls.entries()],
    [...motion.decls.entries()].filter(([k]) => motionFullAttr.decls.has(k)),
  );
  for (const { name, cells } of rows)
    assert.ok(same(motionFullAttr.decls.get(name), cells[0]), `${name} full`);
  assert.equal(motionRules.length, 6, 'motion.css has a rule this test does not know');
});

void test('the page transition is a root fade, only when motion is welcome (HOME-13)', () => {
  const media = '(prefers-reduced-motion: no-preference)';
  assert.deepEqual(
    [...rule(motionRules, '@view-transition', media).decls],
    [['navigation', 'auto']],
  );
  const fade = '::view-transition-old(root),::view-transition-new(root)';
  assert.deepEqual(
    [...rule(motionRules, fade, media).decls],
    [
      ['animation-duration', 'var(--ls-motion-quick)'],
      ['animation-timing-function', 'var(--ls-ease-fade)'],
    ],
  );
  assert.equal(motionRules.filter((r) => /view-transition/.test(r.selector)).length, 2);
  assert.doesNotMatch(readPackageFile('src/tokens.css'), /view-transition/);
});

void test('under reduced motion travel collapses and state changes use the 120 ms fade', () => {
  for (const r of [motionReducedMedia, motionReducedAttr]) {
    assert.equal(r.decls.get('--ls-motion-travel-min'), '0ms');
    assert.equal(r.decls.get('--ls-motion-travel-max'), '0ms');
    assert.equal(r.decls.get('--ls-motion-loop'), '0ms');
    for (const name of ['--ls-motion-quick', '--ls-motion-settle', '--ls-motion-scene']) {
      assert.equal(r.decls.get(name), '120ms', name);
    }
    assert.equal(r.decls.get('--ls-ease-fade'), 'linear');
  }
});

void test('the package ships CSS and type names only: no runtime value, no style attribute', () => {
  const ts = readPackageFile('src/tokens.ts');
  assert.doesNotMatch(ts, /^export (const|let|var|function|class|enum|default)\b/m);
  for (const file of readdirSync(new URL('../src/', import.meta.url))) {
    assert.match(file, /\.(css|ts)$/, `unexpected file src/${file}`);
    assert.doesNotMatch(readPackageFile(`src/${file}`), /style=/, `src/${file}`);
  }
});
