// Theme choice (P0-30, ID-19). With no stored choice the site follows prefers-color-scheme through
// the CSS of @sda/tokens. A stored "sheet" or "vault" is applied as data-theme on the root
// element before first paint by scripts/theme-init.js, so the override never flashes.

/** The localStorage key of the reader's theme choice. scripts/theme-init.js repeats it. */
export const THEME_STORAGE_KEY = 'sda-theme';

/** A choice in the theme switch. "system" stores nothing and sets no data-theme. */
export type ThemeChoice = 'system' | 'sheet' | 'vault';

/** The choices, in the order the switch shows them. */
export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'sheet', 'vault'];

/** Reads a stored value: anything but "sheet" or "vault" means "system". */
export function parseThemeChoice(stored: string | null | undefined): ThemeChoice {
  return stored === 'sheet' || stored === 'vault' ? stored : 'system';
}
