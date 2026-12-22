// The fault deck (P1-23 slice 2, design language FLT-2 to FLT-8). The page renders the section (a
// panel with a fieldset and its legend, a reason, a status line) and this
// module fills the fieldset's item container: one toggle button for each fault the lesson declares
// for the scenario of the step in view, at least 44 px high, pressed state in `aria-pressed`.
// Items are updated in place while the scenario stays the same, so focus never leaves a toggle
// when the step changes; the list is rebuilt only when the scenario changes and the deck is open,
// and focus is then restored. Every string reaches the page through `textContent`; ids and kinds
// come from the compiled lesson, never from the URL.
import type { CompiledLesson } from '../types/index.ts';
import type { UrlState } from '../url-state/fragment.ts';
import { afterToggle, declaredFaults, faultsOn, type DeckFault } from './faults.ts';

/** The words of the deck, set by the page from its strings. */
export interface DeckLabels {
  /** A fault's label when two faults of a scenario share a kind; `{kind}` and `{target}` are replaced. */
  readonly fault: string;
  /** The label of each fault kind (FLT-4), keyed by the kind; an unknown kind shows as written. */
  readonly kinds: Readonly<Record<string, string>>;
  /** Said in the panel when the scenario of the step in view declares no fault. */
  readonly none: string;
  /** Said while a re-run runs. */
  readonly busy: string;
  /** Said when a re-run could not replace the run. */
  readonly failed: string;
  /** Said once when a re-run replaced the run (FLT-8); `{faults}`, `{events}` and `{check}` are replaced. */
  readonly done: string;
  /** `{faults}` when no fault is on. */
  readonly noFaults: string;
  /** The invariant part of `done`; `{id}` and `{status}` are replaced. */
  readonly check: string;
}

/** What the run in view says for the announcement. */
export interface DeckSummary {
  readonly events: number;
  readonly invariant: { readonly id: string; readonly status: string } | null;
}

export interface DeckOptions {
  /** The section the page rendered: `[data-deck-panel]`, `[data-deck-list]`, `[data-deck-status]`, `[data-deck-close]`. */
  readonly root: HTMLElement;
  /** The disclosure button. The page may keep it outside `root`: it is an entry of "More". */
  readonly button: HTMLButtonElement;
  /** Takes the focus when the deck closes, since the entry is hidden with its menu. */
  readonly back: HTMLElement;
  readonly lesson: CompiledLesson;
  readonly labels: DeckLabels;
  /** The scenario of the step in view, or null before the player has loaded. */
  readonly scenario: () => string | null;
  /** The state the page shows now. */
  readonly state: () => UrlState;
  /** Re-run `scenario` with these faults on, at the page's seed; true when the module's run now plays. */
  readonly apply: (scenario: string, faults: readonly string[]) => Promise<boolean>;
  /** The run of `scenario` as it plays now, for the announcement. */
  readonly summary: (scenario: string) => DeckSummary | null;
}

export interface FaultDeck {
  /** Updates the toggles for the step in view and the state shown, in place where it can. */
  refresh(): void;
  /** Ends a wait for a re-run that a newer request replaced. */
  release(): void;
  /** `F`: opens the deck and moves focus into it, or closes it and returns focus to `back`. */
  toggleOpen(): boolean;
  readonly isOpen: boolean;
}

const words = (slug: string): string => slug.replaceAll('-', ' ');

/** Wires the deck. Returns undefined when the page rendered no deck. */
export function mountFaultDeck(options: DeckOptions): FaultDeck | undefined {
  const { root, lesson, labels, button, back } = options;
  const doc = root.ownerDocument;
  const panel = root.querySelector<HTMLElement>('[data-deck-panel]');
  const fieldset = root.querySelector<HTMLElement>('[data-deck-list]');
  const status = root.querySelector<HTMLElement>('[data-deck-status]');
  if (!panel || !fieldset || !status) return undefined;
  // The fieldset keeps its <legend>: only this container is ever rebuilt.
  const list = doc.createElement('div');
  list.setAttribute('data-deck-items', '');
  fieldset.appendChild(list);
  let open = false;
  let busy = false;
  let rendered: string | null | undefined;
  let built: string | null | undefined;
  const items = new Map<string, HTMLButtonElement>();

  const setOpen = (value: boolean): void => {
    open = value;
    button.setAttribute('aria-expanded', value ? 'true' : 'false');
    if (value) panel.removeAttribute('hidden');
    else panel.setAttribute('hidden', '');
  };

  const nameOf = (fault: DeckFault, all: readonly DeckFault[]): string => {
    const kind = labels.kinds[fault.kind] ?? fault.kind;
    return all.filter((f) => f.kind === fault.kind).length > 1
      ? labels.fault.replace('{kind}', kind).replace('{target}', words(fault.target))
      : kind;
  };

  const toggle = (scenario: string, fault: DeckFault, all: readonly DeckFault[]): void => {
    const wanted = items.get(fault.id)?.getAttribute('aria-pressed') !== 'true';
    busy = true;
    sync(scenario);
    status.textContent = labels.busy;
    const now = afterToggle(lesson, scenario, options.state(), fault.id, wanted);
    void options.apply(scenario, now).then((ok) => {
      if (!busy) return;
      busy = false;
      if (!ok) {
        status.textContent = labels.failed;
      } else {
        const run = options.summary(scenario);
        const named = all
          .filter((f) => now.includes(f.id))
          .map((f) => `${nameOf(f, all)} on ${words(f.target)}`);
        const check =
          run?.invariant == null
            ? ''
            : labels.check
                .replace('{id}', words(run.invariant.id))
                .replace('{status}', run.invariant.status);
        status.textContent = labels.done
          .replace('{faults}', named.length === 0 ? labels.noFaults : named.join(', '))
          .replace('{events}', String(run?.events ?? 0))
          .replace('{check}', check)
          .trim();
      }
      refresh();
    });
  };

  // Sets pressed and disabled on the buttons already there; never touches their position.
  const sync = (scenario: string): void => {
    const on = new Set(faultsOn(lesson, scenario, options.state()));
    for (const [id, item] of items) {
      item.setAttribute('aria-pressed', on.has(id) ? 'true' : 'false');
      item.setAttribute('aria-disabled', busy ? 'true' : 'false');
    }
  };

  const build = (scenario: string | null): void => {
    const hadFocus = list.contains(doc.activeElement);
    const focused = doc.activeElement?.getAttribute('data-fault') ?? null;
    items.clear();
    list.replaceChildren();
    const faults = scenario === null ? [] : declaredFaults(lesson, scenario);
    if (scenario === null || faults.length === 0) {
      const p = doc.createElement('p');
      p.textContent = labels.none;
      list.appendChild(p);
    } else {
      for (const fault of faults) {
        const item = doc.createElement('button');
        item.type = 'button';
        item.className = 'deck-fault';
        item.setAttribute('data-fault', fault.id);
        item.textContent = nameOf(fault, faults);
        item.addEventListener('click', () => {
          if (busy) return;
          toggle(scenario, fault, faults);
        });
        items.set(fault.id, item);
        list.appendChild(item);
      }
      sync(scenario);
    }
    // Focus went with the old items: put it back on the same fault while the scenario is the same,
    // else on Close, which stays in view: focus on `back` would close the sheet below 640 px
    // (FLT-11). A fault id can recur in another scenario with another pressed
    // state (after a re-run the player returns to the first step, FLT-7), so focus never lands on a
    // toggle the learner did not just press.
    const same = scenario === built;
    built = scenario;
    const target = focused === null || !same ? undefined : items.get(focused);
    if (hadFocus) (target ?? shut ?? back).focus();
  };

  const refresh = (): void => {
    // A closed deck draws nothing; opening it draws what is in view then.
    if (!open) {
      rendered = undefined;
      return;
    }
    const scenario = options.scenario();
    if (scenario !== rendered) {
      rendered = scenario;
      build(scenario);
    } else if (scenario !== null) sync(scenario);
  };

  const close = (): void => {
    setOpen(false);
    back.focus();
  };
  const toggleOpen = (): boolean => {
    if (button.disabled) return false;
    if (open) close();
    else {
      setOpen(true);
      refresh();
      (list.querySelector<HTMLElement>('button') ?? shut)?.focus();
    }
    return true;
  };
  button.addEventListener('click', toggleOpen);
  const shut = root.querySelector<HTMLElement>('[data-deck-close]');
  shut?.addEventListener('click', close);
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    close();
  });
  // Below 640 px the panel is a sheet over the page (FLT-11). It closes when focus goes on to the
  // page behind it, so it never hides the focused element (A11Y-26). Focus stays where it went.
  panel.addEventListener('focusout', (event) => {
    const to = event.relatedTarget as Node | null;
    if (to && !panel.contains(to) && doc.defaultView?.matchMedia('(max-width: 639px)').matches)
      setOpen(false);
  });
  return {
    refresh,
    release() {
      if (!busy) return;
      busy = false;
      refresh();
    },
    get isOpen() {
      return open;
    },
    toggleOpen,
  };
}
