// The fault deck (P1-23 slice 2). The page renders the section (a disclosure button, a panel, a
// reason, a status line) and this module fills it: one native checkbox per fault the lesson
// declares for the scenario of the step in view, each in a label that is at least 44 px high.
// Every string reaches the page through `textContent`; ids and kinds come from the compiled
// lesson, never from the URL. A toggle asks the page to re-run that scenario at the same seed.
import type { CompiledLesson } from '../types/index.ts';
import type { UrlState } from '../url-state/fragment.ts';
import { afterToggle, declaredFaults, faultsOn } from './faults.ts';

/** The words of the deck, set by the page from its strings. */
export interface DeckLabels {
  /** A fault's label; `{id}`, `{kind}` and `{target}` are replaced. */
  readonly fault: string;
  /** Said in the panel when the scenario of the step in view declares no fault. */
  readonly none: string;
  /** Said while a re-run runs. */
  readonly busy: string;
  /** Said when a re-run could not replace the run. */
  readonly failed: string;
}

export interface DeckOptions {
  /** The section the page rendered: `[data-deck-toggle]`, `[data-deck-panel]`, `[data-deck-list]`, `[data-deck-status]`. */
  readonly root: HTMLElement;
  readonly lesson: CompiledLesson;
  readonly labels: DeckLabels;
  /** The scenario of the step in view, or null before the player has loaded. */
  readonly scenario: () => string | null;
  /** The state the page shows now. */
  readonly state: () => UrlState;
  /** Re-run `scenario` with these faults on, at the page's seed; true when the module's run now plays. */
  readonly apply: (scenario: string, faults: readonly string[]) => Promise<boolean>;
}

export interface FaultDeck {
  /** Rebuilds the list for the step in view and the state shown. */
  refresh(): void;
  /** `F`: opens the deck and moves focus into it, or closes it and returns focus to its button. */
  toggleOpen(): boolean;
  readonly isOpen: boolean;
}

const fill = (template: string, f: { id: string; kind: string; target: string }): string =>
  template
    .replace('{id}', f.id)
    .replace('{kind}', f.kind)
    .replace('{target}', f.target)
    .replace(/ on $/, '');

/** Wires the deck. Returns undefined when the page rendered no deck. */
export function mountFaultDeck(options: DeckOptions): FaultDeck | undefined {
  const { root, lesson, labels } = options;
  const doc = root.ownerDocument;
  const button = root.querySelector<HTMLButtonElement>('[data-deck-toggle]');
  const panel = root.querySelector<HTMLElement>('[data-deck-panel]');
  const list = root.querySelector<HTMLElement>('[data-deck-list]');
  const status = root.querySelector<HTMLElement>('[data-deck-status]');
  if (!button || !panel || !list || !status) return undefined;
  let open = false;
  let busy = false;

  const setOpen = (value: boolean): void => {
    open = value;
    button.setAttribute('aria-expanded', value ? 'true' : 'false');
    if (value) panel.removeAttribute('hidden');
    else panel.setAttribute('hidden', '');
  };

  const refresh = (): void => {
    const scenario = options.scenario();
    list.replaceChildren();
    const faults = scenario === null ? [] : declaredFaults(lesson, scenario);
    if (scenario === null || faults.length === 0) {
      const p = doc.createElement('p');
      p.textContent = labels.none;
      list.appendChild(p);
      return;
    }
    const on = new Set(faultsOn(lesson, scenario, options.state()));
    for (const fault of faults) {
      const label = doc.createElement('label');
      label.className = 'deck-fault';
      const box = doc.createElement('input');
      box.type = 'checkbox';
      box.checked = on.has(fault.id);
      box.disabled = busy;
      box.setAttribute('data-fault', fault.id);
      box.addEventListener('change', () => {
        const wanted = box.checked;
        busy = true;
        for (const b of list.querySelectorAll('input')) b.disabled = true;
        status.textContent = labels.busy;
        const faultsNow = afterToggle(lesson, scenario, options.state(), fault.id, wanted);
        void options.apply(scenario, faultsNow).then((ok) => {
          busy = false;
          status.textContent = ok ? '' : labels.failed;
          refresh();
          list.querySelector<HTMLInputElement>(`input[data-fault="${fault.id}"]`)?.focus();
        });
      });
      const text = doc.createElement('span');
      text.textContent = fill(labels.fault, fault);
      label.append(box, text);
      list.appendChild(label);
    }
  };

  button.addEventListener('click', () => {
    setOpen(!open);
    if (open) refresh();
  });
  return {
    refresh,
    get isOpen() {
      return open;
    },
    toggleOpen() {
      if (button.disabled) return false;
      setOpen(!open);
      if (open) {
        refresh();
        (list.querySelector<HTMLElement>('input') ?? button).focus();
      } else button.focus();
      return true;
    },
  };
}
