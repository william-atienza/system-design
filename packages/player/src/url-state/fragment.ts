// The URL fragment of a shared run (P1-23, docs/url-state.md). The fragment is hostile input: any
// visitor may hand a learner a link. This parser therefore takes nothing on trust.
//
// - Strict grammar. `v=1`, then `&`-separated `key=value` pairs in any order, each key once:
//   `seed` (an unsigned 64-bit decimal), `s` (a scenario slug), `f` (a comma-separated list of
//   fault ids, possibly empty). Any other key, any repeated key, any character outside
//   `a-z 0-9 - , = &` (so no `%`, no space, no capital) and any text over 512 characters is
//   refused whole. There is no partial acceptance and no decoding step.
// - Never throws on any string. A value that is not a string is refused the same way.
// - Never echoes input. A problem is one of a fixed list of words; the notice the learner reads
//   is fixed text (`NOTICE_OF`), so nothing from the fragment reaches the page, not even as text.
// - A fragment that does not start with `v=` is not ours (a step anchor such as `#step-reply`) and
//   is left alone.
// - Never the query string: the format has no `?` and the page reads `location.hash` only.
import { ERROR_TEXT, PlayerError } from '../errors.ts';

/** The one version this reader accepts. A change of grammar is a new version, never a quiet one. */
export const FRAGMENT_VERSION = '1';
/** Most characters after the `#`. A full state is under 200. */
export const FRAGMENT_MAX = 512;
/** Most fault ids in one fragment. */
export const FRAGMENT_FAULTS_MAX = 16;

/** What a fragment carries. Absent fields mean "as the lesson authored it". */
export interface UrlState {
  /** An unsigned 64-bit integer as a decimal string, no leading zeros. */
  readonly seed?: string;
  /** The scenario the faults apply to. */
  readonly scenario?: string;
  /** The ids of the scenario's faults that are on. Present but empty: every fault is off. */
  readonly faults?: readonly string[];
}

/** Why a fragment of ours was refused. A fixed list: the input is never repeated. */
export type FragmentProblem =
  | 'too-long'
  | 'characters'
  | 'version'
  | 'syntax'
  | 'unknown-key'
  | 'duplicate-key'
  | 'seed'
  | 'scenario'
  | 'fault'
  | 'too-many-faults'
  | 'faults-need-scenario';

export type ParsedFragment =
  | { readonly kind: 'none' }
  | { readonly kind: 'ok'; readonly state: UrlState }
  | { readonly kind: 'invalid'; readonly problem: FragmentProblem };

const SLUG = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const ALLOWED = /^[a-z0-9=&,-]*$/;
const SEED = /^(0|[1-9][0-9]{0,19})$/;
const U64_MAX = 18446744073709551615n;

/** The fixed sentence for each problem. One more for a lesson that cannot re-run. */
export const NOTICE_OF: Readonly<
  Record<FragmentProblem | 'unknown-scenario' | 'no-rerun', string>
> = {
  'too-long': 'This link’s run could not be used. The default run is shown.',
  characters: 'This link’s run could not be used. The default run is shown.',
  version: 'This link was made for another version of the player. The default run is shown.',
  syntax: 'This link’s run could not be used. The default run is shown.',
  'unknown-key': 'This link’s run could not be used. The default run is shown.',
  'duplicate-key': 'This link’s run could not be used. The default run is shown.',
  seed: 'This link’s seed could not be used. The default run is shown.',
  scenario: 'This link’s run could not be used. The default run is shown.',
  fault: 'This link names a fault this lesson does not have. The default run is shown.',
  'too-many-faults': 'This link’s run could not be used. The default run is shown.',
  'faults-need-scenario': 'This link’s run could not be used. The default run is shown.',
  'unknown-scenario': 'This link names a run this lesson does not have. The default run is shown.',
  'no-rerun':
    'This lesson cannot be re-run, so the link’s run is not shown. The default run is shown.',
};

/** An unsigned 64-bit decimal string without leading zeros. */
export function isSeed(value: unknown): value is string {
  return typeof value === 'string' && SEED.test(value) && BigInt(value) <= U64_MAX;
}

/** A slug: lower-case words joined by single hyphens, at most 64 characters. */
export function isSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && SLUG.test(value);
}

/**
 * Reads `location.hash` (with or without its `#`). `none`: not our fragment, leave the page as it
 * is. `invalid`: ours but refused, so the default run plays with a notice.
 */
export function parseFragment(hash: unknown): ParsedFragment {
  if (typeof hash !== 'string') return { kind: 'invalid', problem: 'syntax' };
  const text = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!text.startsWith('v=')) return { kind: 'none' };
  const bad = (problem: FragmentProblem): ParsedFragment => ({ kind: 'invalid', problem });
  if (text.length > FRAGMENT_MAX) return bad('too-long');
  if (!ALLOWED.test(text)) return bad('characters');
  const pairs = text.split('&');
  const [head, ...rest] = pairs;
  if (head !== `v=${FRAGMENT_VERSION}`) {
    // `v=` then digits is a version we do not read; anything else is not a version at all.
    return bad(/^v=[0-9]{1,6}$/.test(head ?? '') ? 'version' : 'syntax');
  }
  const seen = new Set<string>();
  let seed: string | undefined;
  let scenario: string | undefined;
  let faults: string[] | undefined;
  for (const pair of rest) {
    const at = pair.indexOf('=');
    if (at <= 0) return bad('syntax');
    const key = pair.slice(0, at);
    const value = pair.slice(at + 1);
    if (key !== 'seed' && key !== 's' && key !== 'f') return bad('unknown-key');
    if (seen.has(key)) return bad('duplicate-key');
    seen.add(key);
    if (key === 'seed') {
      if (!isSeed(value)) return bad('seed');
      seed = value;
    } else if (key === 's') {
      if (!isSlug(value)) return bad('scenario');
      scenario = value;
    } else {
      const ids = value === '' ? [] : value.split(',');
      if (ids.length > FRAGMENT_FAULTS_MAX) return bad('too-many-faults');
      if (!ids.every(isSlug) || new Set(ids).size !== ids.length) return bad('fault');
      faults = ids;
    }
  }
  if (faults !== undefined && scenario === undefined) return bad('faults-need-scenario');
  return {
    kind: 'ok',
    state: {
      ...(seed === undefined ? {} : { seed }),
      ...(scenario === undefined ? {} : { scenario }),
      ...(faults === undefined ? {} : { faults }),
    },
  };
}

/**
 * The fragment text for `state`, without its `#`: `v=1&seed=43&s=naive-reply-lost&f=lose-reply`.
 * One state has one spelling. A state that parseFragment would refuse is a caller's bug and
 * throws.
 */
export function formatFragment(state: UrlState): string {
  const out = [`v=${FRAGMENT_VERSION}`];
  if (state.seed !== undefined) out.push(`seed=${state.seed}`);
  if (state.scenario !== undefined) out.push(`s=${state.scenario}`);
  if (state.faults !== undefined) out.push(`f=${state.faults.join(',')}`);
  const text = out.join('&');
  const back = parseFragment(text);
  if (back.kind !== 'ok') {
    throw new PlayerError(
      'invalid-call',
      ERROR_TEXT
        ? `not a shareable state: ${back.kind === 'invalid' ? back.problem : back.kind}`
        : '',
    );
  }
  return text;
}
