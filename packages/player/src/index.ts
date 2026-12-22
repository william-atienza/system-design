/**
 * `@sda/player`: the `<sd-player>` custom element and the player core. Importing this module
 * registers the element when the host has custom elements; in Node it registers nothing and
 * the core is still usable. For a DOM-free import, use `@sda/player/core`.
 */
export const packageName = '@sda/player';
export * from './core.ts';
export {
  createWaapiDriver,
  documentClock,
  type ClockFactory,
  type WaapiDriverOptions,
} from './anim/waapi-driver.ts';
export {
  createSvgRenderer,
  type SvgHost,
  type SvgRenderer,
  type SvgRendererOptions,
} from './render/svg/renderer.ts';
export { patch, build, type PatchDocument } from './render/svg/patch.ts';
export { ELEMENT_EVENTS, ELEMENT_NAME, defineSdPlayer, type SdPlayerElement } from './element.ts';

export { PlayerSettings, SINGLE_KEY_ATTRIBUTE, singleKeyFromAttribute } from './settings.ts';
export { KEY_LIST, actionForKey, type KeyAction, type KeyRow } from './transport/keymap.ts';
export { mountTransport, type Transport, type TransportOptions } from './transport/transport.ts';
export {
  mountCardPanel,
  type CardPanel,
  type CardPanelOptions,
  type OutcomeDetail,
} from './card/panel.ts';
export { stateDiff, type DiffLine } from './card/state-diff.ts';
export { DEFAULT_CARD_LANGUAGE, cardContent } from './card/content.ts';
export { MISSING_STEP_SENTENCE, proseOf, stepMissing } from './card/missing.ts';
export {
  CARD_STYLES,
  DIFF_LINES_MAX,
  type CardContent,
  type Outcome,
  type StepProse,
} from './card/types.ts';
export { mountTimeline, positionAtX, type Timeline as TimelineTrack } from './timeline/track.ts';
export { attachTimeline } from './timeline/attach.ts';
export { computeTimeline, type TimelineModel } from './timeline/layout.ts';

import { defineSdPlayer } from './element.ts';

defineSdPlayer();
export { mountFaultDeck } from './fault-deck/deck.ts';
export type { DeckLabels, DeckOptions, FaultDeck } from './fault-deck/deck.ts';
export {
  compareDesigns,
  defaultPair,
  linkClock,
  mountCompare,
  stripRows,
  tally,
  type Compare,
  type CompareDesign,
  type StripRow,
  type Tally,
} from './compare/index.ts';
