// A re-run of a lesson page (P1-23, batch 10 ruling 3). The seed belongs to the page, so a seed
// change re-runs every scenario the lesson's steps use, and the lesson keeps one story on one
// seed. A fault change belongs to one scenario: the fragment names it. Everything goes through the
// verified loader (`run`), never around it, and the result replaces the default trace and every
// extra trace the steps use. If any run fails, none of them replaces anything: the page plays its
// build-time traces, each part on its own scenario (#167), with the loader's notice.
import { ERROR_TEXT, PlayerError } from '../errors.ts';
import { stepScenarios } from '../scheduler/scenarios.ts';
import type { CompiledLesson, Trace } from '../types/index.ts';
import { NOTICES, reasonOf, type FallbackReason } from '../wasm/fallback.ts';
import type { RunRequest } from '../wasm/request.ts';
import type { UrlState } from './fragment.ts';

/** What the page played before the re-run: the default trace and the other traces its steps use. */
export interface Played {
  readonly trace: Trace;
  readonly scenarios: readonly Trace[];
}

/** What a lesson re-run gave. `text` is the default scenario's trace, as the module wrote it. */
export type LessonRerun =
  | {
      readonly source: 'wasm';
      readonly trace: Trace;
      readonly scenarios: readonly Trace[];
      readonly text: string;
    }
  | {
      readonly source: 'default';
      readonly trace: Trace;
      readonly scenarios: readonly Trace[];
      readonly reason: FallbackReason;
      readonly notice: string;
      readonly detail: string | undefined;
    };

/** The scenarios the steps play, the default first, each once. */
export function usedScenarios(lesson: CompiledLesson, defaultScenario: string): string[] {
  const ids = new Set([defaultScenario]);
  for (const id of stepScenarios(lesson)) if (id !== null) ids.add(id);
  return [...ids];
}

/** Why a state does not fit the lesson it was read for. */
export type FitProblem = 'unknown-scenario' | 'fault';

/**
 * Checks a parsed state against the lesson it was read for: the scenario is one the steps use
 * and every fault id is one that scenario declares. Unknown faults are refused, never ignored.
 */
export function fitProblem(
  lesson: CompiledLesson,
  defaultScenario: string,
  state: UrlState,
): FitProblem | undefined {
  if (state.scenario === undefined) return undefined;
  if (!usedScenarios(lesson, defaultScenario).includes(state.scenario)) return 'unknown-scenario';
  const declared = lesson.scenarios.find((s) => s.id === state.scenario)?.faults ?? [];
  const ids = new Set(declared.map((f) => f.id));
  for (const id of state.faults ?? []) if (!ids.has(id)) return 'fault';
  return undefined;
}

/**
 * The run request of the lesson's `scenario`: its authored model, parameters and faults, at its
 * own seed or at `seed`. With `faultsOn`, only the declared faults whose id is listed. A fault with
 * no parameters sends none.
 */
export function requestOf(
  lesson: CompiledLesson,
  scenario: string,
  seed?: string,
  faultsOn?: readonly string[],
): RunRequest {
  const s = lesson.scenarios.find((x) => x.id === scenario);
  if (s === undefined)
    throw new PlayerError('invalid-call', ERROR_TEXT ? `no scenario ${scenario}` : '');
  const faults = (s.faults ?? [])
    .filter((f) => faultsOn === undefined || faultsOn.includes(f.id))
    .map(({ params, ...fault }) =>
      params === undefined || Object.keys(params).length === 0 ? fault : { ...fault, params },
    );
  return {
    model: s.model,
    scenario: s.id,
    seed: seed ?? s.seed,
    ...(s.params === undefined ? {} : { params: s.params }),
    ...(faults.length === 0 ? {} : { faults }),
  };
}

/**
 * Runs every scenario the steps use, at `state.seed` (else each scenario's own), with the faults
 * of `state` on the scenario it names. Only the failures of the simulation module fall back; a
 * bad request is the caller's bug and is thrown, as rerunOrDefault does.
 */
export async function rerunLesson(options: {
  readonly run: (request: RunRequest) => Promise<{ trace: Trace; text: string }>;
  readonly lesson: CompiledLesson;
  /** The scenario of the page's default trace. */
  readonly scenario: string;
  readonly state: UrlState;
  readonly played: Played;
}): Promise<LessonRerun> {
  const { run, lesson, scenario, state, played } = options;
  const traces = new Map<string, { trace: Trace; text: string }>();
  try {
    for (const id of usedScenarios(lesson, scenario)) {
      const faultsOn = id === state.scenario ? state.faults : undefined;
      traces.set(id, await run(requestOf(lesson, id, state.seed, faultsOn)));
    }
  } catch (error) {
    const reason = reasonOf(error);
    if (reason === undefined) throw error;
    return {
      source: 'default',
      ...played,
      reason,
      notice: NOTICES[reason],
      detail: reason === 'refused' && error instanceof PlayerError ? error.message : undefined,
    };
  }
  const main = traces.get(scenario);
  if (main === undefined)
    throw new PlayerError('invalid-call', ERROR_TEXT ? 'no run of the default scenario' : '');
  return {
    source: 'wasm',
    trace: main.trace,
    scenarios: [...traces].filter(([id]) => id !== scenario).map(([, r]) => r.trace),
    text: main.text,
  };
}
