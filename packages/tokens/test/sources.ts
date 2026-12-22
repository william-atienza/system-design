// Test helpers: read the token CSS and the normative token tables in docs/design-language/tokens.md.
// The parser handles the plain structure the token files use (rules of custom properties, optionally
// inside one @media block). It is not a general CSS parser.
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);

/** One rule: its selector (whitespace collapsed), its @media condition if any, its declarations. */
export interface Rule {
  media: string | null;
  selector: string;
  decls: Map<string, string>;
}

/** Collapses runs of whitespace and normalises quotes, so a reformatted value compares equal. */
export function normalise(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/"/g, "'").trim();
}

function parseDecls(body: string): Map<string, string> {
  const decls = new Map<string, string>();
  for (const part of body.split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const name = part.slice(0, colon).trim();
    const value = normalise(part.slice(colon + 1));
    if (name === '') continue;
    if (decls.has(name)) throw new Error(`duplicate declaration ${name}`);
    decls.set(name, value);
  }
  return decls;
}

/** Parses a CSS source into its rules. Comments are removed first. */
export function parseCss(source: string): Rule[] {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  let i = 0;
  let media: string | null = null;
  let mediaDepth = -1;
  let depth = 0;
  let start = 0;
  let selector = '';
  while (i < css.length) {
    const ch = css[i];
    if (ch === '{') {
      const prelude = normalise(css.slice(start, i));
      if (prelude.startsWith('@media')) {
        media = normalise(prelude.slice('@media'.length));
        mediaDepth = depth;
      } else {
        selector = prelude.replace(/,\s*/g, ',');
      }
      depth += 1;
      start = i + 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === mediaDepth) {
        media = null;
        mediaDepth = -1;
      } else {
        rules.push({ media, selector, decls: parseDecls(css.slice(start, i)) });
      }
      start = i + 1;
    }
    i += 1;
  }
  if (depth !== 0) throw new Error('unbalanced braces');
  return rules;
}

/** Reads a file of the tokens package. */
export function readPackageFile(path: string): string {
  return readFileSync(new URL(path, root), 'utf8');
}

/** The parsed rules of `src/tokens.css`, or of the source given (for mutation tests). */
export function tokensCss(source = readPackageFile('src/tokens.css')): Rule[] {
  return parseCss(source);
}

/** Finds exactly one rule by selector and media condition. */
export function rule(rules: Rule[], selector: string, media: string | null = null): Rule {
  const found = rules.filter((r) => r.selector === selector && r.media === media);
  if (found.length !== 1 || found[0] === undefined) {
    throw new Error(
      `expected one rule "${selector}" in ${media ?? 'no media'}; found ${String(found.length)}`,
    );
  }
  return found[0];
}

export const SHEET = ":root,[data-theme='sheet']";
export const VAULT_SYSTEM = ":root:not([data-theme='sheet'])";
export const VAULT_SYSTEM_MEDIA = '(prefers-color-scheme: dark)';
export const VAULT_OVERRIDE = "[data-theme='vault']";

/** The colour declarations of each theme, from the CSS source. */
export function themes(rules: Rule[]): { sheet: Rule; vaultSystem: Rule; vaultOverride: Rule } {
  return {
    sheet: rule(rules, SHEET),
    vaultSystem: rule(rules, VAULT_SYSTEM, VAULT_SYSTEM_MEDIA),
    vaultOverride: rule(rules, VAULT_OVERRIDE),
  };
}

/** A row of a token table in tokens.md: the token name and its cells after the name. */
export interface SpecRow {
  section: string;
  name: string;
  cells: string[];
}

/** Every token row of tokens.md, keyed by its `## ` section. */
export function specTokens(): SpecRow[] {
  const md = readFileSync(new URL('../../docs/design-language/tokens.md', root), 'utf8');
  const rows: SpecRow[] = [];
  let section = '';
  for (const line of md.split('\n')) {
    if (line.startsWith('## ')) section = line.slice(3).trim();
    const m = /^\| `(--ls-[a-z0-9-]+)`\s*\|(.*)\|\s*$/.exec(line);
    if (m?.[1] === undefined || m[2] === undefined) continue;
    const cells = m[2].split('|').map((c) => normalise(c.replace(/`/g, '')));
    rows.push({ section, name: m[1], cells });
  }
  return rows;
}

/** A row of a "Measured contrast" table: the theme, the pair, its ratio, requirement and values. */
export interface SpecRatio {
  theme: 'Sheet' | 'Vault';
  fg: string;
  bg: string;
  ratio: string;
  /** The requirement cell: '4.5', '3' or 'none', or a sentence in the surface tables. */
  requirement: string;
  fgValue: string;
  /** Undefined in the surface tables, which name the surface in the column head only. */
  bgValue: string | undefined;
}

/** Every documented contrast ratio in tokens.md, so the test can recompute each one. */
export function specRatios(): SpecRatio[] {
  const md = readFileSync(new URL('../../docs/design-language/tokens.md', root), 'utf8');
  const out: SpecRatio[] = [];
  const value = (cell: string | undefined): string =>
    /`(#[0-9A-F]{6})`/.exec(cell ?? '')?.[1] ?? '';
  let heading = '';
  for (const line of md.split('\n')) {
    if (line.startsWith('#')) heading = line.replace(/^#+\s*/, '').trim();
    const theme = heading.startsWith('Sheet')
      ? 'Sheet'
      : heading.startsWith('Vault')
        ? 'Vault'
        : null;
    if (theme === null || !line.startsWith('| `')) continue;
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    const role = (cell: string | undefined): string => /`([a-z-]+)`/.exec(cell ?? '')?.[1] ?? '';
    if (heading.endsWith('foreground on surface')) {
      const fg = role(cells[0]);
      ['paper', 'canvas', 'card', 'band'].forEach((bg, k) => {
        const ratio = cells[2 + k] ?? '';
        const requirement = cells[6] ?? '';
        out.push({
          theme,
          fg,
          bg,
          ratio,
          requirement,
          fgValue: value(cells[1]),
          bgValue: undefined,
        });
      });
    } else if (heading.endsWith('other pairs')) {
      out.push({
        theme,
        fg: role(cells[0]),
        bg: role(cells[1]),
        ratio: cells[2] ?? '',
        requirement: cells[3] ?? '',
        fgValue: value(cells[0]),
        bgValue: value(cells[1]),
      });
    }
  }
  return out;
}
