// The customer-app pane as data (P1-144, design: docs/design/lesson-companions.md, PANE-1 to
// PANE-19). Everything here runs at build time, in Node: AppPane.astro renders the views this
// builds, and the lesson page prints each step's text form. The script (src/player/app-pane.ts)
// only shows one of them.
//
// A screen is a fixed word from i18n; its amounts are run values, shown as the strings lib/lessons.ts
// gives them, money as the player formats it (PANE-6, #267). Nothing is computed: the pane never does arithmetic and never
// totals, so it cannot correct what the app tells the customer (PANE-7).
import { strings, type Locale, type StringKey } from '../i18n/index.ts';
import type { SiteLesson } from './lessons.ts';

export type AppScreenId =
  'idle' | 'sending' | 'pending' | 'done' | 'done-both' | 'failed' | 'unknown' | 'statement';

const WORD: Readonly<Record<AppScreenId, StringKey>> = {
  idle: 'app.screen.idle',
  sending: 'app.screen.sending',
  pending: 'app.screen.pending',
  done: 'app.screen.done',
  'done-both': 'app.screen.done-both',
  failed: 'app.screen.failed',
  unknown: 'app.screen.unknown',
  statement: 'app.screen.statement',
};

/** The glyphs a screen uses (components/Glyph.astro draws them). */
export type PaneGlyph = 'chevron' | 'hourglass' | 'tick' | 'cross' | 'unknown';

/** The role of a screen, which picks its glyph and colour (PANE-4); the colour only repeats it. */
export type AppRole = 'waiting' | 'committed' | 'failed' | 'unknown' | 'none';

const ROLE: Readonly<Record<AppScreenId, { role: AppRole; glyph?: PaneGlyph }>> = {
  idle: { role: 'none', glyph: 'chevron' },
  sending: { role: 'waiting', glyph: 'hourglass' },
  pending: { role: 'waiting', glyph: 'hourglass' },
  done: { role: 'committed', glyph: 'tick' },
  'done-both': { role: 'committed', glyph: 'tick' },
  failed: { role: 'failed', glyph: 'cross' },
  unknown: { role: 'unknown', glyph: 'unknown' },
  statement: { role: 'none' },
};

/** One amount as shown, and the label of its line on a statement (PANE-5). */
export interface AppAmountModel {
  readonly text: string;
  readonly label: string;
}

/** One distinct view: a screen and its amounts. Steps that show the same thing share it. */
export interface AppViewModel {
  readonly screen: AppScreenId;
  readonly word: string;
  readonly role: AppRole;
  readonly glyph: PaneGlyph | undefined;
  /** The amounts in screen order. */
  readonly amounts: readonly AppAmountModel[];
  /** PANE-13: what the polite live region says when this view appears. */
  readonly live: string;
  /** PANE-14: the text form, which is also the view's accessible text. */
  readonly text: string;
}

export interface AppPaneModel {
  readonly views: readonly AppViewModel[];
  /** Per step: the view the step itself names, for its text form in the step list. */
  readonly own: readonly (number | undefined)[];
  /** Per step: the view the pane shows (PANE-10), carried from an earlier step of the same scenario. */
  readonly shown: readonly (number | undefined)[];
}

/** The pane of a lesson, or null when no step has an app view (PANE-19). */
export function appPane(lesson: SiteLesson, lang: Locale): AppPaneModel | null {
  const s = strings(lang);
  const views: AppViewModel[] = [];
  const index = new Map<string, number>();
  const own = lesson.steps.map((step): number | undefined => {
    const app = step.app;
    if (app === undefined) return undefined;
    const screen = app.screen;
    const lineTexts: string[] = [];
    const amounts = (app.amounts ?? []).map((a): AppAmountModel => {
      const held = typeof a === 'object';
      const amount = lesson.runValues[held ? a.value : a] ?? '';
      lineTexts.push(s(held ? 'app.text.line.pending' : 'app.text.line', { amount }));
      return { text: amount, label: s(held ? 'app.line.pending' : 'app.line.taken') };
    });
    const lines = lineTexts.join('; ');
    const key = `${screen}|${lines}`;
    const known = index.get(key);
    if (known !== undefined) return known;
    const word = s(WORD[screen]);
    const { role, glyph } = ROLE[screen];
    const first = amounts[0]?.text;
    const sentence = (plain: StringKey, withAmount: StringKey, statement: StringKey): string =>
      screen === 'statement'
        ? s(statement, { lines })
        : first === undefined
          ? s(plain, { word })
          : s(withAmount, { word, amount: first });
    const view: AppViewModel = {
      screen,
      word,
      role,
      glyph,
      amounts,
      live: sentence('app.live', 'app.live.amount', 'app.live.statement'),
      text: sentence('app.text', 'app.text.amount', 'app.text.statement'),
    };
    views.push(view);
    index.set(key, views.length - 1);
    return views.length - 1;
  });
  if (views.length === 0) return null;
  // PANE-10: a step with no view of its own shows the nearest earlier step's view that plays the
  // same scenario; where there is none, the pane says nothing has changed yet.
  const shown = lesson.steps.map((step, i): number | undefined => {
    for (let j = i; j >= 0; j--) {
      const view = own[j];
      if (view !== undefined && lesson.steps[j]?.scenario === step.scenario) return view;
    }
    return undefined;
  });
  return { views, own, shown };
}
