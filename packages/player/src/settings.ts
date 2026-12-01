// Player settings that live in memory only (P0-25). The player stores nothing: the shell reads
// and writes the learner's choice (a property on the element, or the attribute) and persists it
// itself. In embed mode the attribute gives the default and nothing is persisted (A11Y-21).

/** The attribute that sets the "single-key shortcuts" setting: `off` turns the shortcuts off. */
export const SINGLE_KEY_ATTRIBUTE = 'single-key-shortcuts';

/** Read the attribute: only `off` (or `false`) turns the shortcuts off. Absent means on. */
export function singleKeyFromAttribute(value: string | null): boolean {
  if (value === null) return true;
  const v = value.trim().toLowerCase();
  return !(v === 'off' || v === 'false');
}

export type SettingListener = () => void;

export class PlayerSettings {
  #singleKey: boolean;
  readonly #listeners = new Set<SettingListener>();

  constructor(options: { readonly singleKeyShortcuts?: boolean } = {}) {
    this.#singleKey = options.singleKeyShortcuts ?? true;
  }

  /** Single-key shortcuts (Left, Space, 1 to 9, T, ?, and the rest of the key map) act when true. */
  get singleKeyShortcuts(): boolean {
    return this.#singleKey;
  }
  set singleKeyShortcuts(value: boolean) {
    if (value === this.#singleKey) return;
    this.#singleKey = value;
    for (const l of [...this.#listeners]) l();
  }

  /** Be told when a setting changes. Returns the unsubscribe function. */
  subscribe(listener: SettingListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }
}
