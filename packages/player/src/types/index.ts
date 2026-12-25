// The wire types the player reads. They are generated from the contracts and never copied by
// hand: the trace types from docs/contracts/trace-v1.schema.json (P0-10, `pnpm contracts:types`)
// and the lesson types from crates/lesson-schema (P0-18, `pnpm lesson:types`). Schema 1.2 (P0-83)
// adds the step companions: `Stage`, `Predict` with its `PredictText`, `AppView` with its
// `AppScreen`, and `LensNote` with its `LensKind`.
export {
  EVENT_KINDS,
  TRACE_SCHEMA_MAJOR,
  type Actor as TraceActor,
  type Edge as TraceEdge,
  type EventDrop,
  type EventInvariant,
  type EventMarker,
  type EventPostEntry,
  type EventReceive,
  type EventRowInsert,
  type EventRowUpdate,
  type EventSend,
  type EventState,
  type EventTimeout,
  type Fault as TraceFault,
  type Fields,
  type Quantity,
  type Rate,
  type Trace,
  type TraceEvent,
  type Value,
  type WireMoney,
} from '../generated/trace-v1.ts';
export type {
  Actor as LessonActor,
  ActorJson as CompiledActor,
  AppScreen,
  AppView,
  LensKind,
  LensNote,
  Predict,
  PredictText,
  Stage,
  Edge as LessonEdge,
  EdgeStyle,
  Icon,
  Invariant as LessonInvariant,
  Lesson,
  LessonJson as CompiledLesson,
  Outcome as LessonOutcome,
  Step as LessonStep,
  Zone,
} from '../generated/lesson-v1.ts';

import type { TraceEvent } from '../generated/trace-v1.ts';

/** An event kind of trace contract 1.0. */
export type EventKind = TraceEvent['kind'];
