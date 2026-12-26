// The live regions (A11Y-15 to A11Y-19): exactly one polite and one assertive region for a
// player. The polite one announces the step that begins: "Step 4 of 12. Failure. The reply is
// lost." and nothing else about it. The assertive one announces an invariant that became violated,
// once per occurrence: it is armed again when the learner goes back before the violation. While
// the scrubber is being moved, announcements wait until it rests (A11Y-19). When the step that is
// announced plays on another design than the last one announced (#146, part scenarios), the
// sentence starts with "Now showing the fixed design.": once per change, however it was crossed.
// In compare mode (P1-24, `data-compare` on the host) a violation begins with its side's design.
import { specNames } from '../card/state-diff.ts';
import { make } from '../icon.ts';
import { violationSentence } from '../invariant-bar/state.ts';
import type { CardContent } from '../card/types.ts';
import type { Player } from '../player/player.ts';
import type { Timeline } from '../scheduler/timeline.ts';
import { designName, sideName } from '../scheduler/scenarios.ts';
import { stepSentence } from './sentences.ts';

export interface LiveRegions {
  readonly polite: HTMLElement;
  readonly assertive: HTMLElement;
  destroy(): void;
}

export interface LiveOptions {
  readonly document: Document;
  readonly host: HTMLElement;
  readonly player: Player;
  readonly content: () => CardContent | undefined;
}

/** A no-break space (U+00A0), written as an escape so no irregular space is in the source. */
const NBSP = String.fromCharCode(0xa0);

/** The sentence of step `index`, as the transcript heads it. */
export function stepAnnouncement(
  timeline: Timeline,
  index: number,
  content: CardContent | undefined,
): string {
  const step = timeline.steps[index];
  return step ? stepSentence(timeline, step, content) : '';
}

/** True when the invariant `id` was already violated at its last check before `seq`. */
function wasViolated(timeline: Timeline, seq: number, id: string): boolean {
  const events = timeline.checked.trace.events;
  for (let i = seq - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.kind !== 'invariant' || e.payload.id !== id) continue;
    if (timeline.checked.unknown[i] === true) continue;
    return e.payload.status === 'violated';
  }
  return false;
}

/**
 * The violations that begin in step `index`, as one sentence each, with amount then currency. An
 * invariant that is already violated and is checked again, still violated, is one violation, not
 * a new one (INV-8): it is said once, when it first turns from holding to violated. An invariant
 * that is not on the bar is not announced.
 */
export function violationsIn(timeline: Timeline, index: number): { seq: number; text: string }[] {
  const step = timeline.steps[index];
  if (!step) return [];
  const out: { seq: number; text: string }[] = [];
  for (let seq = step.first; seq < step.end; seq++) {
    const e = timeline.checked.trace.events[seq];
    if (e?.kind !== 'invariant' || e.payload.status !== 'violated') continue;
    if (timeline.checked.unknown[seq] === true) continue;
    if (wasViolated(timeline, seq, e.payload.id)) continue;
    const label = specNames(timeline.spec).label(e.payload.id);
    if (label !== undefined) out.push({ seq, text: violationSentence(label, e.payload) });
  }
  return out;
}

export function mountLive(options: LiveOptions): LiveRegions {
  const { document: doc, host, player } = options;
  const region = (role: string, live: string): HTMLElement =>
    make(doc, 'div', {
      class: 'ls-live ls-sr-only',
      role,
      'aria-live': live,
      'aria-atomic': 'true',
    });
  const polite = region('status', 'polite');
  const assertive = region('alert', 'assertive');
  host.appendChild(polite);
  host.appendChild(assertive);

  let scrubbing = false;
  let pending = false;
  /** Violations already announced, by scenario and seq, until the learner goes back before them. */
  const spoken = new Set<string>();
  /** The scenario the learner last heard about. */
  let heard = player.scenario;
  /** "Now showing ..." when the design changed since the last announcement, else nothing. */
  const designNote = (): string => {
    const was = heard;
    heard = player.scenario;
    return heard === was || heard === null
      ? ''
      : `Now showing ${designName(player.lesson, heard)}. `;
  };
  const toggled = new Map<Element, boolean>();

  const say = (region: HTMLElement, text: string): void => {
    if (text === '') return;
    // The same sentence twice must still be announced: alternate a trailing no-break space.
    const flip = !(toggled.get(region) ?? false);
    toggled.set(region, flip);
    region.textContent = flip ? text : `${text}${NBSP}`;
  };

  const clearAlert = (): void => {
    assertive.textContent = '';
  };

  const announceStep = (index: number): void => {
    const timeline = player.timeline;
    if (timeline) say(polite, designNote() + stepAnnouncement(timeline, index, options.content()));
  };

  /** On arriving at `position`: re-arm what lies ahead, announce what lies behind and is new. */
  const announceViolations = (position: number): void => {
    const timeline = player.timeline;
    if (!timeline) return;
    // Nothing is said while the scrubber moves: it is said once, when it rests (A11Y-19).
    if (scrubbing) {
      pending = true;
      return;
    }
    // Keyed by the scenario of the timeline the violation is on: each step is re-armed on its own
    // timeline (#146), so going back before a violation of another design re-arms it too.
    const key = (t: Timeline, seq: number): string => `${t.checked.trace.scenario} ${String(seq)}`;
    let rearmed = false;
    for (let i = position; i < timeline.steps.length; i++) {
      const t = player.timelineAt(i) ?? timeline;
      for (const v of violationsIn(t, i)) rearmed = spoken.delete(key(t, v.seq)) || rearmed;
    }
    const fresh: string[] = [];
    for (let i = 0; i < position; i++) {
      for (const v of violationsIn(timeline, i)) {
        if (spoken.has(key(timeline, v.seq))) continue;
        spoken.add(key(timeline, v.seq));
        fresh.push(v.text);
      }
    }
    // In compare mode a violation concerns one side: the sentence begins with its design (CMP-9).
    const side =
      host.hasAttribute('data-compare') && player.scenario !== null
        ? `${sideName(player.lesson, player.scenario)}: `
        : '';
    if (fresh.length > 0) say(assertive, side + fresh.join(' '));
    // A seek back before a violation that was said takes its alert away (#187): it is not stale text.
    else if (rearmed) clearAlert();
  };

  const arrive = (): void => {
    if (scrubbing) {
      pending = true;
      return;
    }
    const p = player.position;
    const timeline = player.timeline;
    if (timeline) {
      if (p === 0) say(polite, `${designNote()}Start. ${String(timeline.steps.length)} steps.`);
      else announceStep(p - 1);
    }
    announceViolations(p);
  };

  const rest = (): void => {
    scrubbing = false;
    if (pending) {
      pending = false;
      arrive();
    }
  };
  // The scrubber's `input` runs before its `seek`; listening in the capture phase on the player
  // element sets the flag first. `change` and the end of a pointer gesture mean it came to rest.
  const onInput = (): void => {
    scrubbing = true;
  };
  // A range input fires `change` on every key press: while a key is held the scrubber has not
  // come to rest, so it rests on the key's release instead.
  let keyHeld = false;
  const onKeyDown = (event: Event): void => {
    keyHeld = true;
    // Page Up, Page Down, Home and End on the scrubber move the playhead by a `seek` of their own,
    // with no `input` event ahead of it: the key itself marks the scrubbing (A11Y-19).
    const e = event as KeyboardEvent;
    const target = e.target as Element | null;
    if (
      ['PageUp', 'PageDown', 'Home', 'End'].includes(e.key) &&
      target?.getAttribute('type') === 'range'
    )
      scrubbing = true;
  };
  const onKeyUp = (): void => {
    keyHeld = false;
    rest();
  };
  const onChange = (): void => {
    if (!keyHeld) rest();
  };
  const heardOnHost = [
    ['input', onInput, true],
    ['keydown', onKeyDown, true],
    ['change', onChange, false],
    ['pointerup', rest, false],
    ['pointercancel', rest, false],
    ['keyup', onKeyUp, false],
  ] as const;
  for (const [type, fn, capture] of heardOnHost) host.addEventListener(type, fn, capture);

  const unsubscribe = [
    player.on('load', () => {
      spoken.clear();
      pending = false;
      heard = player.scenario;
    }),
    player.on('step-start', ({ index }) => {
      announceStep(index);
    }),
    player.on('step-complete', () => {
      announceViolations(player.position);
    }),
    player.on('seek', arrive),
  ];

  return {
    polite,
    assertive,
    destroy() {
      for (const [type, fn, capture] of heardOnHost) host.removeEventListener(type, fn, capture);
      for (const u of unsubscribe) u();
      polite.remove();
      assertive.remove();
    },
  };
}
