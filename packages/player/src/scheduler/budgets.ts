// The player's own budgets on a trace. The trace contract allows up to 100,000 events, which
// the engine or a shared scenario can fill in ways no scene can show. Each budget below bounds
// the work and memory a load can cost, and exceeding one is a typed `scale-limit` error before
// or while the timeline is built, never a frozen tab.

/** Events in one trace: the contract's own ceiling. */
export const EVENTS_MAX = 100_000;
/** Steps in one timeline. Without a lesson every marker opens a step. */
export const STEPS_MAX = 1_000;
/** Animation intents in one step. The driver refuses more motion specs than twice this. */
export const INTENTS_PER_STEP_MAX = 2_000;
/** Messages live at once: sent, and either still in flight or referred to by a later event. */
export const LIVE_MESSAGES_MAX = 64;
/** Distinct invariant ids in one trace. */
export const INVARIANTS_MAX = 32;
/** Actors and edges in one trace: the contract's own ceilings, checked before they are read. */
export const ACTORS_MAX = 64;
export const EDGES_TRACE_MAX = 256;
/** Distinct fields of one store row across its insert and updates: the contract's row width. */
export const ROW_FIELDS_MAX = 32;
