// WCAG 2.2 contrast of the colour tokens, computed from the CSS source (P0-06, PAL-5 to PAL-7, ID-20).
// Requirements come from docs/design-language/tokens.md, "Measured contrast":
//   4.5:1  text roles on paper, canvas, card and band; on-state on each state colour; canvas on ink;
//          text on the mark; accent-ink on the accent; Vault text on the hero band
//   3:1    dim on band (lines only, PAL-18); ghost, zone-rule and focus ring on all four surfaces;
//          rail lines on their bed
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPackageFile, specRatios, themes, tokensCss, type Rule } from './sources.ts';

const TEXT_ROLES = [
  'ink',
  'muted',
  'in-flight',
  'committed',
  'failed',
  'compensating',
  'waiting',
  'dim',
] as const;
const STATE_COLOURS = ['in-flight', 'committed', 'failed', 'compensating', 'waiting'] as const;
const OUTLINE_ROLES = ['ghost', 'zone-rule', 'focus-ring'] as const;
const SURFACES = ['paper', 'canvas', 'card', 'band'] as const;

type Rgb = [number, number, number];

/** Reads an opaque #RRGGBB colour token, or throws. */
function hex(theme: Rule, role: string): Rgb {
  return parseHex(theme.decls.get(`--ls-color-${role}`), `--ls-color-${role}`);
}

/** Reads an opaque #RRGGBB value, or throws. */
function parseHex(value: string | undefined, name = 'tokens.md value'): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value ?? '');
  if (m?.[1] === undefined || m[2] === undefined || m[3] === undefined) {
    throw new Error(`${name} is not an opaque #RRGGBB colour: ${String(value)}`);
  }
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

/** WCAG 2.2 relative luminance of an sRGB colour. */
function luminance([r, g, b]: Rgb): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2.2 contrast ratio of two colour tokens of one theme. */
function ratio(theme: Rule, fg: string, bg: string): number {
  return contrast(hex(theme, fg), hex(theme, bg));
}

/** WCAG 2.2 contrast ratio of two colours. */
function contrast(fg: Rgb, bg: Rgb): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The ratio rounded down to two decimals, as tokens.md writes it. */
function floor2(r: number): string {
  return (Math.floor(r * 100) / 100).toFixed(2);
}

/** Every pair below its required ratio, as readable lines. Empty when the theme passes. */
function contrastFailures(theme: Rule): string[] {
  const failures: string[] = [];
  const need = (fg: string, bg: string, min: number): void => {
    const r = ratio(theme, fg, bg);
    if (r < min) failures.push(`${fg} on ${bg}: ${floor2(r)}:1, needs ${String(min)}:1`);
  };
  for (const fg of TEXT_ROLES) {
    for (const bg of SURFACES) need(fg, bg, fg === 'dim' && bg === 'band' ? 3 : 4.5);
    need(fg, 'rule', fg === 'ink' ? 4.5 : 3);
    if (fg !== 'dim') need(fg, 'mark', 4.5);
  }
  for (const fg of OUTLINE_ROLES) for (const bg of SURFACES) need(fg, bg, 3);
  for (const bg of STATE_COLOURS) need('on-state', bg, 4.5);
  need('canvas', 'ink', 4.5);
  need('card', 'ink', 3);
  need('card', 'dim', 3);
  need('accent-ink', 'accent', 4.5);
  return failures;
}

const { sheet, vaultSystem, vaultOverride } = themes(tokensCss());

for (const [name, theme] of [
  ['Sheet', sheet],
  ['Vault (system preference)', vaultSystem],
  ['Vault (data-theme override)', vaultOverride],
] as const) {
  void test(`${name}: every required pair meets its contrast ratio`, () => {
    assert.deepEqual(contrastFailures(theme), []);
  });
}

void test('every ratio documented in tokens.md matches the ratio computed from the CSS', () => {
  const rows = specRatios();
  // 13 foregrounds x 4 surfaces + 35 other pairs, per theme.
  assert.equal(rows.length, 2 * (13 * 4 + 35));
  for (const row of rows) {
    const theme = row.theme === 'Sheet' ? sheet : vaultOverride;
    // What sits on the hero band has its Vault value in both themes (ID-26).
    const fgTheme = row.bg === 'vault-band' ? vaultOverride : theme;
    const pair = `${row.theme}: ${row.fg} on ${row.bg}`;
    const [fg, bg] = [hex(fgTheme, row.fg), hex(theme, row.bg)];
    const r = contrast(fg, bg);
    assert.equal(floor2(r), row.ratio, pair);
    assert.deepEqual(fg, parseHex(row.fgValue), `${pair}: foreground value`);
    if (row.bgValue !== undefined)
      assert.deepEqual(bg, parseHex(row.bgValue), `${pair}: background`);
    const min = /^(4\.5|3)$/.exec(row.requirement)?.[1];
    if (min !== undefined) assert.ok(r >= Number(min), `${pair} needs ${min}:1`);
  }
});

void test('the lit line of a ghost message is 3:1 or better on the bed of its rail (NEP-28)', () => {
  const player = readPackageFile('../player/src/styles/player.css');
  const rule = /\.ls-edge--ghost \{\s*--ls-role: var\(--ls-color-([a-z-]+)\);/.exec(player);
  const role = rule?.[1] ?? '';
  for (const [name, theme] of [
    ['Sheet', sheet],
    ['Vault', vaultOverride],
  ] as const) {
    const r = ratio(theme, role, 'rule');
    assert.ok(r >= 3, `${name}: ${role} on rule is ${floor2(r)}:1, needs 3:1`);
  }
});

void test('a failing Muted value makes the contrast check fail', () => {
  const source = readPackageFile('src/tokens.css').replace(
    /--ls-color-muted: #4E5F59;/i,
    '--ls-color-muted: #9AA7B5;',
  );
  const failures = contrastFailures(themes(tokensCss(source)).sheet);
  assert.ok(
    failures.some((f) => f.startsWith('muted on canvas')),
    `expected a Muted failure, got ${JSON.stringify(failures)}`,
  );
});

void test('a failing Ghost value makes the outline check fail', () => {
  const source = readPackageFile('src/tokens.css').replace(
    /(\n\[data-theme='vault'\] \{[\s\S]*?)--ls-color-ghost: #6A8279;/i,
    '$1--ls-color-ghost: #2A3545;',
  );
  const failures = contrastFailures(themes(tokensCss(source)).vaultOverride);
  assert.ok(
    failures.some((f) => f.startsWith('ghost on canvas')),
    `expected a Ghost failure, got ${JSON.stringify(failures)}`,
  );
});
