// `@sda/player/core`: the DOM-free player core. It imports cleanly in Node with no DOM globals,
// because the build-time prerender (P0-21) runs the same code, and it type-checks with no DOM
// library (`tsconfig.core.json`). The WAAPI driver needs the DOM, so it is exported from
// `@sda/player` only.
export { ERROR_TEXT, PlayerError, isPlayerError, type PlayerErrorCode } from './errors.ts';
export {
  CURRENCY_EXPONENT,
  compareMinorUnits,
  formatAmount,
  formatMoney,
  formatSignedAmount,
  parseMinorUnits,
  parseMoney,
  type CurrencyCode,
  type MinorUnits,
  type Money,
} from './money.ts';
export {
  EMPTY_T_ACCOUNT,
  postEntry,
  renderTAccount,
  tAccountName,
  tAccountTranscript,
  type PostEntryPayload,
  type TAccountState,
} from './glyphs/t-account.ts';
export {
  applyPostEntry,
  balanceMeterName,
  balanceMeterTranscript,
  newBalanceMeter,
  renderBalanceMeter,
  setBalance,
  type BalanceMeterState,
} from './glyphs/balance-meter.ts';
export { formatMs } from './format-ms.ts';
export * from './scheduler/motion.ts';
export * from './scheduler/budgets.ts';
export {
  TRACE_SCHEMA_MINOR,
  checkTrace,
  parseVersion,
  type CheckedTrace,
  type MessageIndex,
} from './scheduler/trace-check.ts';
export {
  applyStep,
  buildTimeline,
  maxOverlap,
  type Intent,
  type IntentKind,
  type Timeline,
  type TimelineInput,
  type TimelineStep,
} from './scheduler/timeline.ts';
export type * from './scene/types.ts';
export { STORE_ROWS_MAX, ZONES, buildSceneSpec } from './scene/spec.ts';
export {
  ROWS_KEPT,
  applyEvent,
  beginStep,
  beginStepWork,
  freeze,
  thaw,
  type WorkState,
  cellValue,
  initialScene,
  invariantUnchanged,
  reduceEvent,
  sceneIndex,
  type SceneIndex,
} from './scene/reducer.ts';
export {
  chipWord,
  isCompensatingOp,
  isVoidWord,
  packetLabel,
  roleOfWord,
} from './scene/vocabulary.ts';
export type * from './anim/driver.ts';
export { animatedPropertyError } from './anim/driver.ts';
export { nullDriver } from './anim/null-driver.ts';
export {
  nullRenderer,
  type Frame,
  type MotionSpec,
  type Renderer,
  type StepTransition,
} from './render/renderer.ts';
export { renderFrameSvg } from './render/svg/frame-svg.ts';
export { checkScale, sceneTree, type SceneOptions } from './render/svg/scene.ts';
export { serialize } from './render/svg/serialize.ts';
export { SVG_NS, type VNode } from './render/svg/vtree.ts';
export {
  NO_RUN_VALUES,
  RUN_VALUE_MAX,
  runValueTable,
  swapRunValues,
  swapText,
  type RunValueTable,
} from './run-values.ts';
export { Player, isSpeed, type PlayerOptions, type PlayerStatus } from './player/player.ts';
export type { PlayerEventMap, PlayerEventType, PlayerListener } from './player/events.ts';
export type * from './types/index.ts';
export { EVENT_KINDS, TRACE_SCHEMA_MAJOR } from './types/index.ts';
export * from './wasm/index.ts';
export * from './url-state/index.ts';
export * from './fault-deck/index.ts';
