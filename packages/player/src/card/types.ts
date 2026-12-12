// What the step card, the state diff and the checklist read (P0-26). The prose arrives as the
// compiler's typed safe structure (`Block`, never Markdown or HTML), so a card is built from
// DOM nodes and `textContent` only.
import type { Block } from '../generated/guide-v1.ts';
import type { CardType } from '../generated/lesson-v1.ts';

export type { Block, CardType };

/** The prose of one step: its card title and body (60 words or fewer, by the compiler). */
export interface StepProse {
  readonly title: string;
  readonly body: readonly Block[];
  /**
   * The stage tag (schema 1.2, STG-6): undefined in a lesson with no stages, so no step label
   * shows; null for a step with no stage in a lesson that has them; else the label text.
   */
  readonly stage?: string | null;
}

/** One "you will be able to" item, ticked when the step that teaches it completes. */
export interface Outcome {
  readonly id: string;
  readonly text: string;
  /** The lesson step id that teaches it. */
  readonly step: string;
}

/** The compiled prose of a lesson, keyed by lesson step id. */
export interface CardContent {
  readonly steps: Readonly<Record<string, StepProse>>;
  readonly outcomes?: readonly Outcome[];
}

export type { GlyphName } from '../render/svg/glyphs.ts';
import type { GlyphName } from '../render/svg/glyphs.ts';

/** CARD-1 to CARD-3: the label, the accent rule and the glyph of each card type. */
export interface CardStyle {
  readonly label: string;
  /** The rule across the top: a class, never colour alone (the label is always shown). */
  readonly rule: 'solid-muted' | 'broken-failed' | 'solid-ink' | 'double-ink' | 'dotted-ink';
  readonly glyph: GlyphName | null;
}

export const CARD_STYLES: Readonly<Record<CardType, CardStyle>> = {
  situation: { label: 'SITUATION', rule: 'solid-muted', glyph: null },
  failure: { label: 'FAILURE', rule: 'broken-failed', glyph: 'cross' },
  mechanism: { label: 'MECHANISM', rule: 'solid-ink', glyph: 'chevron' },
  'trade-off': { label: 'TRADE-OFF', rule: 'double-ink', glyph: null },
  decision: { label: 'DECISION', rule: 'dotted-ink', glyph: null },
  evidence: { label: 'EVIDENCE', rule: 'solid-ink', glyph: 'seal' },
};

/** CARD-6: at most six lines of the state diff are shown. */
export const DIFF_LINES_MAX = 6;
