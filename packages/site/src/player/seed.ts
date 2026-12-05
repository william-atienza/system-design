// The seed control and the URL fragment of a lesson page (P1-23, docs/url-state.md). The
// fragment is hostile input, so nothing here puts any of it into the page: a fragment is parsed
// by the player's strict parser into a state of validated values, the learner sees only fixed
// sentences and the seed digits re-checked as digits, and every string reaches the DOM through
// `textContent` or `.value`. No HTML sink, no fetch, no URL construction.
import {
  NOTICE_OF,
  fitProblem,
  formatFragment,
  isSeed,
  parseFragment,
  type CompiledLesson,
  type LessonRerun,
  type UrlState,
} from '@sda/player';

/** What the page does with its fragment at load or on a change. */
export type Startup =
  | { readonly kind: 'none' }
  | { readonly kind: 'run'; readonly state: UrlState }
  | { readonly kind: 'notice'; readonly text: string };

/**
 * Reads a fragment for this lesson. `none`: not a run fragment, leave the page alone (a step
 * anchor). `notice`: a fragment of ours that cannot be used, so the default run plays and the
 * fixed sentence shows. `run`: a state that fits the lesson and can be re-run.
 */
export function startupOf(
  hash: string,
  lesson: CompiledLesson,
  scenario: string,
  canRerun: boolean,
): Startup {
  const parsed = parseFragment(hash);
  if (parsed.kind === 'none') return { kind: 'none' };
  if (parsed.kind === 'invalid') return { kind: 'notice', text: NOTICE_OF[parsed.problem] };
  if (!canRerun) return { kind: 'notice', text: NOTICE_OF['no-rerun'] };
  const misfit = fitProblem(lesson, scenario, parsed.state);
  if (misfit !== undefined) return { kind: 'notice', text: NOTICE_OF[misfit] };
  return { kind: 'run', state: parsed.state };
}

/** The mount's re-run: a seed (a decimal string) and the rest of the state. */
export type RerunFn = (seed?: string, more?: Omit<UrlState, 'seed'>) => Promise<LessonRerun>;

/** The wires between the control and the page. */
export interface SeedHost {
  readonly rerun: RerunFn | undefined;
  /** The seed the lesson's default scenario is authored with. */
  readonly authoredSeed: string;
  /** Whether this browser can run WebAssembly. */
  readonly wasm: boolean;
}

/** The state the page shows now, so a later re-run keeps what the fragment named besides the seed. */
export interface SeedControl {
  state: UrlState;
  /** Shows the seed, writes the fragment and says it, after a re-run that came from the module. */
  shown(state: UrlState): void;
}

function disable(form: HTMLFormElement, reason: string): void {
  for (const el of form.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')) {
    el.disabled = true;
  }
  const note = form.querySelector('[data-seed-note]');
  if (note) note.textContent = reason;
}

/**
 * Wires the server-rendered form of LessonPlayer.astro. It leaves the control disabled, with its
 * reason, unless the lesson has a module reference and the browser has WebAssembly. Native
 * controls only: Tab, Enter and Space are the whole keyboard path.
 */
export function mountSeedControl(
  form: HTMLFormElement,
  host: SeedHost,
  write: (fragment: string) => void,
): SeedControl | undefined {
  const { dataset } = form;
  const note = form.querySelector('[data-seed-note]');
  const status = form.querySelector('[data-seed-status]');
  const input = form.querySelector<HTMLInputElement>('input');
  const copy = form.querySelector<HTMLButtonElement>('[data-seed-copy]');
  if (!input || !copy || !note || !status) return undefined;
  if (dataset['hasModule'] !== 'true' || host.rerun === undefined) return undefined;
  if (!host.wasm) {
    disable(form, dataset['msgBrowser'] ?? '');
    return undefined;
  }
  const rerun = host.rerun;
  const say = (text: string): void => {
    if (status.textContent !== text) status.textContent = text;
  };
  const control: SeedControl = {
    state: {},
    shown(state) {
      control.state = state;
      const seed = state.seed ?? host.authoredSeed;
      input.value = seed;
      input.removeAttribute('aria-invalid');
      write(formatFragment(state));
      say((dataset['msgDone'] ?? '').replace('{seed}', seed));
    },
  };
  for (const el of form.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')) {
    el.disabled = false;
  }
  input.value = host.authoredSeed;
  note.textContent = dataset['msgHelp'] ?? '';
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!isSeed(text)) {
      input.setAttribute('aria-invalid', 'true');
      say(dataset['msgInvalid'] ?? '');
      input.focus();
      return;
    }
    input.removeAttribute('aria-invalid');
    const { scenario, faults } = control.state;
    const more = {
      ...(scenario === undefined ? {} : { scenario }),
      ...(faults === undefined ? {} : { faults }),
    };
    void rerun(text, more).then((result) => {
      if (result.source === 'wasm') control.shown({ ...more, seed: text });
      else say('');
    });
  });
  copy.addEventListener('click', () => {
    // Absent where the page is not a secure context.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    const href = form.ownerDocument.location.href;
    if (clipboard === undefined) {
      say(dataset['msgCopyFailed'] ?? '');
      return;
    }
    clipboard.writeText(href).then(
      () => {
        say(dataset['msgCopied'] ?? '');
      },
      () => {
        say(dataset['msgCopyFailed'] ?? '');
      },
    );
  });
  return control;
}
