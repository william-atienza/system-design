// The UI string table and its typed lookup (P0-30; owner decision 7: English at launch, ready for
// more). Every user-visible string in a component comes from here. A new locale adds one JSON file
// with the same keys and one entry in LOCALES and TABLES; test/i18n.test.ts checks the keys match.
import en from './en.json' with { type: 'json' };

/** The locales the site builds, in route order. English is the only one at launch. */
export const LOCALES = ['en'] as const;

/** A locale the site builds. */
export type Locale = (typeof LOCALES)[number];

/** The default locale: the root page redirects to it. */
export const DEFAULT_LOCALE: Locale = 'en';

/** A key of the string table. A misspelt key is a type error. */
export type StringKey = keyof typeof en;

const TABLES: Readonly<Record<Locale, Readonly<Record<StringKey, string>>>> = { en };

/** Whether a route parameter names a locale the site builds. */
export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * The string for `key` in `locale`, with each `{name}` placeholder replaced by `vars[name]`.
 * Throws on a placeholder that has no value, so a missing value fails the build, never the page.
 */
export function t(
  locale: Locale,
  key: StringKey,
  vars: Readonly<Record<string, string>> = {},
): string {
  const text = TABLES[locale][key];
  return text.replace(/\{([a-z][a-z0-9-]*)\}/g, (_, name: string) => {
    const value = vars[name];
    if (value === undefined) throw new Error(`string "${key}" needs a value for {${name}}`);
    return value;
  });
}

/** A lookup bound to one locale, for components: `const s = strings(lang); s('nav.lessons')`. */
export function strings(
  locale: Locale,
): (key: StringKey, vars?: Readonly<Record<string, string>>) => string {
  return (key, vars) => t(locale, key, vars);
}

/** Every string table, for tests. */
export function tables(): Readonly<Record<Locale, Readonly<Record<StringKey, string>>>> {
  return TABLES;
}
