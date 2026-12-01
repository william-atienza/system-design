// The theme switch (P0-30): a radio group shown only when script runs. Choosing "system" removes
// the override; "sheet" or "vault" sets data-theme on the root element and stores the choice.
import { parseThemeChoice, THEME_STORAGE_KEY, type ThemeChoice } from '../lib/theme.ts';

function stored(): ThemeChoice {
  try {
    return parseThemeChoice(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

function apply(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  try {
    if (choice === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-theme-switch]')) {
  const current = stored();
  for (const input of form.querySelectorAll<HTMLInputElement>('input[name="theme"]')) {
    input.checked = input.value === current;
    input.addEventListener('change', () => {
      if (input.checked) apply(parseThemeChoice(input.value));
    });
  }
  form.hidden = false;
}
