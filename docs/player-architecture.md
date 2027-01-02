# Player architecture

Owner: P0-23 (Senior Front-End Developer). Package: [`packages/player`](../packages/player/). Decisions: [ADR-001](adr/ADR-001-stack.md) (framework-free TypeScript player, Web Animations API, no idle work) and [ADR-002](adr/ADR-002-trace-contract-and-wasm-abi.md) (the trace is the product contract). Visual and motion rules: the [Ledger Sheet design language](design-language.md) and [kind-to-visual](design-language/kind-to-visual.md).

The player turns a precomputed trace into an animated scene. Each part depends only on the parts above it:

| Part        | Folder                                     | Job                                                                                                   | DOM?               |
| ----------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------ |
| Wire types  | `src/types/`                               | Re-exports the generated trace (P0-10) and lesson (P0-18) types. Nothing is hand-typed                | No                 |
| Scene graph | `src/scene/`                               | The static scene (zones, nodes, edges) and a pure reducer per trace event                             | No                 |
| Scheduler   | `src/scheduler/`                           | Trace to timeline: steps, marker index, animation intents with times, step frames                     | No                 |
| Driver      | `src/anim/`                                | Plays one step's animations: the Web Animations API driver, or the null driver                        | Only when it plays |
| Renderer    | `src/render/`                              | The renderer interface, and the SVG renderer in `src/render/svg/` (P0-24)                             | Only when it draws |
| Player core | `src/player/`                              | Load, seek, play, pause, speed, events out                                                            | No                 |
| Transport   | `src/transport/`, `src/settings.ts`        | The deck: route, controls, "More", key map and key list (P0-25); styled by `src/styles/transport.css` | Yes                |
| Card        | `src/card/`, `src/styles/card.css`         | The step card, state diff and checklist panel (P0-26)                                                 | Yes                |
| Timeline    | `src/timeline/`, `src/styles/timeline.css` | The timeline track: lanes, marks, band, playhead, counters, strip (P0-27)                             | Yes                |
| A11y        | `src/a11y/`, `src/styles/a11y.css`         | Live regions, the transcript, sentences, the reduced-motion driver (P0-28)                            | Yes                |
| Inspector   | `src/inspect/`                             | The message inspector (P1-280); the page loads it when the reader opens it                            | Yes                |
| Element     | `src/element.ts`                           | `<sd-player>`: a thin custom element around the core                                                  | Yes                |

The table lists the main direction. Two parts reach sideways, on purpose: `card/` uses the SVG renderer's internals (`render/svg`) for its glyph sprite and the shared formatters, and `a11y/` uses `render/svg` for node names and sentences, `card/` for the card labels and prose, and `invariant-bar/` for the sentences of an invariant. Nothing below the renderer depends on any of them.

## Data flow

```text
lesson JSON ─┐
             ├─> checkTrace ─> buildSceneSpec ─> partition into steps ─> schedule intents
trace JSON ──┘                                        │                       │
                                                      v                       v
                                            frames[0..N] (reducer)    steps[i].intents
                                                      │                       │
         seek(p) ── renderer.render(frames[p]) <──────┘                       │
         step()  ── renderer.stage(step) ─> MotionSpec[] ─> driver.play ──────┘
                    await batch.finished ─> renderer.render(frames[p + 1])
```

1. **Load.** `checkTrace` refuses what the scheduler cannot play, with a typed `PlayerError`. It indexes each message's send and its first receive or drop.
2. **Scene spec.** The static scene comes from the lesson's `[scene]`: positions, names, icons, zones and edge styles. A trace without a lesson gets a plain layout: each actor goes to its kind's default zone. The spec also fixes each store node's row count for the whole run (NEP-11).
3. **Steps.** A step holds the events from the marker that a lesson step binds to, up to the next one (K-18). The first step always starts at seq 0. When several lesson steps bind to one marker, the first holds the events and the others hold none. Without a lesson, every marker opens a step.
4. **Intents.** Each event becomes zero or more intents, each with a start time, a duration and an easing token from the motion tokens. Events play in seq order with the 80 ms gap between a cause and its effect. A `concurrent` group starts together, except journal legs, which keep the gap (MON-15). Travel time is `min(900, 320 + 2 × latency)` (MOT-2). A packet whose end is in a later step travels to the midpoint and rests there (MOT-15). Reduced motion uses the reduced token values: nothing travels and nothing lasts longer than 120 ms (A11Y-2).
5. **Frames.** `frames[p]` is the scene after the first `p` steps, computed once by the reducer. Seeking reads a frame, so scrubbing never re-simulates.

## Scene state is a pure function of the trace prefix

`reduceEvent(state, event)` and `beginStep(state, index)` are the only functions that change a scene, and they never mutate their input. Seek, continuous play, the build-time prerender (P0-21) and the transcript (P0-28) all use them, so they cannot drift (K-2). Continuous play and seek read the same precomputed frame. `applyStep` applies one step, event by event. A test checks that it gives the scene of the frame at every step of every example trace.

`beginStep` clears what lasts one step only: lit elements (PAL-11), dropped packets, edge badges and gutter glyphs. It also drops each message that no later event refers to and that shows no packet.

Inside a step, the scheduler and `applyStep` do not call `reduceEvent` once per event. They copy the scene once with `thaw`, apply the events in place with `applyEvent`, and close the step with `freeze`. A step therefore costs time linear in its events. A scene keeps only what it can show, so its size does not grow with the trace:

- the last `ROWS_KEPT` (32) rows of each store and legs of each ledger, with the rest counted in `trimmed`;
- live messages only;
- a count of skipped events, not their list.

## Budgets

The trace contract allows 100,000 events. Some contract-valid traces would cost minutes of CPU or gigabytes of memory to animate, so the player sets its own budgets (`src/scheduler/budgets.ts`). Exceeding one is a typed `scale-limit` error with a JSON Pointer, raised before or while the timeline is built:

| Budget                          | Value   | Checked                                                               |
| ------------------------------- | ------- | --------------------------------------------------------------------- |
| `EVENTS_MAX`                    | 100,000 | `checkTrace`, before any other work                                   |
| `LIVE_MESSAGES_MAX`             | 64      | `checkTrace`: sent, and in flight or referred to later                |
| `INVARIANTS_MAX`                | 32      | `checkTrace`: distinct invariant ids                                  |
| `STEPS_MAX`                     | 1,000   | Partition: lesson steps, or markers without a lesson                  |
| `INTENTS_PER_STEP_MAX`          | 2,000   | Scheduling; the WAAPI driver refuses twice as many specs              |
| `ROW_FIELDS_MAX`                | 32      | `checkTrace`: distinct fields of one row, over its insert and updates |
| `ACTORS_MAX`, `EDGES_TRACE_MAX` | 64, 256 | `checkTrace`, before the lists are read                               |

The scene limits (9 nodes, 12 edges, 400 SVG elements, 12 elements animating at once) also give `scale-limit`. Their path is `/actors` or `/edges` in the trace, or `/scene/actors` or `/scene/edges` in the lesson. A 100,000-event trace builds in well under a second (`test/budgets.test.ts`).

## No timers

The core uses no `setTimeout`, `setInterval` or `requestAnimationFrame` (MOT-7).

- Inside a step, the driver starts every animation at once, each with a `delay` that places it on the step's time line.
- A target-less "clock" animation spans the whole step, so a step lasts its scheduled duration even when no element moves. The time of the step is in the `delay` of this animation, and its `duration` is 0. An active animation asks for a main-thread frame at every refresh. An animation in its delay does not (#250).
- Between steps, the core awaits the batch's `finished` promise.
- Pause calls `pause()` on every animation of the running step. A paused or finished player has nothing running and nothing pending.
- Continuous play in reduced motion holds each step for at least 2 seconds of active playback time, which excludes pauses (A11Y-6), with another clock animation, not a timer. The hold tops the step up to 2 s of the active playback time the step really took and plays at rate 1, so a speed change does not shorten it. The player sums each rate segment of the step: on every speed change during a step it reads the step clock's `currentTime` and adds that segment's step ms divided by its rate.
- Speed is the playback rate of every step animation, so it scales every duration and the gap together (MOT-11). It does not scale the A11Y-6 hold, which is a minimum.

`test/idle.test.ts` replaces the timer globals with counting fakes and runs the real driver on a fake animation clock. It asserts zero pending timers, zero frame callbacks and zero running animations while paused, after a seek, after a restart and after the last step.

## Drivers

| Driver                | Used by                                             | Behaviour                                                                                   |
| --------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `createWaapiDriver()` | `<sd-player>` when the browser has the WAAPI        | `element.animate()` per motion spec, plus the clock; transform and opacity only (MOT-8)     |
| `nullDriver`          | Node, tests, the prerender, hosts without the WAAPI | Every batch has already finished: the scene cuts from frame to frame, so nothing ever moves |

A driver's batch must provide `currentTime` (how far the step has played, in step ms at 1x), which the player reads at each speed change to account for the A11Y-6 hold. It can have `at(ms, run)`, which calls `run` when the step has played for `ms`: a clock with no element, which pauses, changes speed and is cancelled with the batch. The WAAPI driver refuses a keyframe that animates any other property (`animated-property`), and more than 12 elements animating at once (`scale-limit`, MOT-13). P0-28 adds a dedicated reduced-motion driver; until then reduced motion is the reduced timeline played by the same driver, which moves nothing and fades for 120 ms at most.

## Renderer interface

```ts
interface Renderer {
  render(frame: Frame): void; // a still frame: load, seek, the end of each step
  stage(transition: StepTransition): readonly MotionSpec[]; // prepare one step's motion
  destroy(): void;
}
```

`render` draws a `Frame`: the scene spec, the scene state, the motion mode and the step. `stage` receives the scene before and after a step and its intents. It draws what the step needs at its start, including a packet that appears and is absorbed within the step. It then returns one `MotionSpec` for each animated element: the intent it draws, the element, transform and opacity keyframes, and the timing in milliseconds at 1x. Geometry, routes and colours are the renderer's. The scene graph carries no pixel, colour or duration (K-1).

Scene ids that intents target: `step`, `node:<id>`, `edge:<id>`, `packet:<id>` (a redelivery is `packet:<msg>#<n>`), `row:<node>/<table>/<key>`, `leg:<node>/<seq>` and `invariant:<id>`.

## SVG renderer

The SVG renderer (P0-24) implements the renderer interface. It builds a small virtual tree of SVG elements for each frame and has two outputs for that one tree, so a prerendered frame and a live frame cannot drift:

- In Node, `renderFrameSvg(frame, options)` serialises the tree to a string (the P0-21 prerender).
- In the browser, `createSvgRenderer({ document, host })` patches the tree into one live `<svg>` in `host`, with `createElementNS`, `setAttribute` and `textContent` only. Elements are matched by tag and `data-id`, so an element that stays in the scene keeps its identity and can be animated. `render/svg/reuse.ts` keeps the last two results for each scene part. A part with the same inputs is the same virtual node, and the patch passes over it (#250).

**Staging ahead (P0-41 slice 4, #201, and #234).** While step `p` plays, the player asks the renderer to `prepare` step `p + 1`, and `PrefetchQueue` (`src/player/prefetch.ts`) runs the preparation one unit per frame, from `PREFETCH_DELAY` frames after the step change, on the document timeline (no timer, MOT-7). The units are the stage tree, the keyframes by element id, then, where the Web Animations API exists, each animation's `KeyframeEffect` with no target (`EffectBuilder`, `documentEffects`), and last the elements that the step adds to the scene (`buildAhead`). These stay off the page until the commit puts them in place. The commit frame then patches the tree, gives each effect its element and plays it: what `el.animate` does with the same keyframes and options, so the frames drawn do not change. A step staged on demand (after a seek, or with no frame source) uses `el.animate`. An effect is played only when the driver passes the same keyframes object that it was built from; otherwise the commit calls `el.animate` with what the driver asks for. So a driver that changes the keyframes or the timing of a spec must make new keyframes. The reduced-motion driver does this for every animation (opacity only, at most 120 ms, linear), so in reduced motion no prepared effect is played (A11Y-1, A11Y-2; PR #248 review).

```ts
import { Player, createSvgRenderer, createWaapiDriver } from '@sda/player/core';

const renderer = createSvgRenderer({ document, host: container, label: 'Payment scene' });
const player = new Player({ renderer, driver: createWaapiDriver() });
player.load({ lesson, trace });
```

`<sd-player>` does this itself when it is connected, unless the host has called `setRenderer`. It then observes its own width with a `ResizeObserver` and calls `setScale(sceneScale(width))`, clamped to 0.72 to 1; below 0.72 the element scrolls instead (ID-5, ID-7). In a step `setScale` draws nothing: the next frame has the new scale. The page loads `@sda/tokens` (`tokens.css`, `motion.css`) and `packages/player/src/styles/player.css`. The renderer writes classes and token variables only: no `style` attribute and no `<style>` element (S8). Options:

| Option   | Default | Does                                                                                         |
| -------- | ------- | -------------------------------------------------------------------------------------------- |
| `prefix` | `ls-`   | Prefix of `id` attributes (key patterns) and of the sprite references, unique per player     |
| `scale`  | 1       | Scene scale, 0.72 to 1 (ID-5). Text, icons, chips, packets and tags are drawn at device size |
| `theme`  | none    | Writes `data-theme` on the root `<svg>`; `player.css` scopes the theme's colour tokens to it |
| `label`  | `Scene` | The scene's accessible name                                                                  |

Layers, in order (ID-4): key pattern definitions, zones, edges with their badges, nodes and their tables, packets with their tags, and the reduced-motion order badges. Icons and glyphs are `<use>` references to `#<prefix>actor-<icon>` and `#<prefix>glyph-<name>`, which the P0-07 sprite provides.

Frames (boxes, edge lines, zone rules) scale with the scene and keep their stroke width (`vector-effect: non-scaling-stroke`). Sprites (text, icons, chips, packets, tags, arrowheads, chevrons, the spine) are drawn at 1 / scale, so they keep their device size; below scale 0.86 the node name drops to 12 / 16 and the chip moves up, so the content stays in the box (ID-8). State is never colour alone: node and chip outlines are broken, dotted or double by role, a lit edge has chevrons in reduced motion (in full motion the rail fill shows the direction), and a compensating message carries a back-arrow tag and edge badge. Dimming redefines the colour tokens for the dimmed subtree; nothing uses opacity.

Text from a lesson or trace is shown through `textContent` and escaped attributes only. Before it is drawn, C0 and C1 controls, format characters (bidi embeddings, overrides, isolates and marks, zero-width characters, U+FEFF, tag characters), U+2028, U+2029, lone surrogates and noncharacters (U+FFFE, U+FFFF and the rest, which XML forbids) become U+FFFD. By ruling, ZWNJ (U+200C) and ZWJ (U+200D) are kept: emoji sequences and Persian and Indic scripts need them, and they cannot reorder text. Cuts (cell text, key hashes, the row label of at most 160 code points) count code points, so no surrogate pair is split. An icon outside the schema's list draws as the generic worker.

Every table header, cell, tag text and chip reference is cut to its column or node by code point, with an ellipsis, and carries `textLength` with `lengthAdjust`, so neither a fallback font nor user text spacing (WCAG 1.4.12) pushes it into its neighbour. Headers may take an ellipsis (NEP-13 applies to headers).

Amounts are never cut (TYP-10). A store table's column widths never add up to more than the table. Each amount column gets its widest amount first, a hold with its brackets. Each other column then gets up to its even share, and the key column takes what is left, with no floor: a key tag that no longer fits falls back to the plain key, cut, or to nothing. If the amounts alone do not fit, the last amount column is left out whole and the header shows `+n`, a group named "1 more column". The row's accessible name keeps a dropped amount outside its ROW_LABEL_MAX cap, and the transcript keeps every field. A store's hidden-row count `+n` is likewise a group named "12 more rows". Widths are sums of 7.2 px advances, so a width divided back into characters takes a small tolerance (`charsIn`), and a column sized to its amount never cuts it. A stage sizes the columns over the old rows its crossfade twins show, too. A T-account gives each side at least its widest amount. When the account column then cannot hold the longest account name, or when an amount needs more than half the table (over 15 code points at 0.72, or 22 at 1), the T switches to journal form (MON-7): one line per leg, with a `Dr` or `Cr` label, the account and one right-aligned amount column. Journal form holds 28 code points at 0.72 and 42 at 1 (`journalCapacity`). A longer amount is still cut, and a lint for it is requested from P0-19.

A node name is never cut by width (NEP-4: it fits one line at 0.72, about 20 characters). `sdc check` reports a name of more than 20 characters (SDC093) although the lesson schema allows 32, and a trace played without a lesson names a node by its slug. A name of more than 20 code points is cut to 20 as a safety net, and the node then carries the full name, up to 256 code points, as its accessible name. A name that text spacing could push past the node edge, or into the hidden-row count, gets a `textLength` with `lengthAdjust="spacing"`.

In reduced motion, each order badge takes the first free slot on a grid beside its route. The search runs along the straight part of the first segment, then into lanes on alternate sides (along the port side), then into rows beyond the segment. A slot is free when it lies inside the scene, keeps `ORDER_BADGE_OFFSET` from every node, covers no packet, tag or retry stamp, and keeps `TAG_GAP` from every other badge (A11Y-3, A11Y-5, NEP-30). A first segment of zero length takes the port side's outward normal as its direction. The search is bounded: 12 lanes on each side, then 8 rows beyond the segment. If no slot is free, the badge takes the first slot, the one nearest its port. Edges that fan out of one port share its slots (NEP-18 rule 5). A scene drawn with a `theme` paints its own canvas.

`stage` draws the step's start: packets that appear in the step, the failed twin of a dropped packet, and the old chip or row under the new one for a crossfade. A twin's id is the original's with an `old:` or `failed:` prefix, which no primary id has. The old rows of a store are in one group with `aria-hidden`, so a screen reader finds each row once. What fades out leaves the scene when its fade ends: an old row, an old chip, or a packet that has arrived. No element comes back in the same step, because a message is sent once. The removal runs in the `finish` event of the fade, in a frame that the browser makes for that end. It does nothing after the driver cancelled the fade, because the next step can use the element again. `stage` returns one opacity and one transform animation at most per element. A node whose state changes starts the step with the class and the name that it had. An animation with no keyframes ends at its event, and its `finish` event then gives the node the class and the name of the new state (NEP-3, P1-144). Its chips have `aria-hidden` during the step, because the name says the state of each moment. In reduced motion the node has the last state at once. A packet's travel is sampled along its route with the step's easing, so it turns at the corners and never rotates (NEP-27). Reduced motion places packets at their end and fades only.

**Motion accents (P1-148).** The rail fill, the flow dashes, the rings, the rise of a new row and the latency badges are in `src/accents/`. A page adds them with `AccentCameraScript.astro`, which is one script for the accents and the camera: a page has both or neither, and one file is about 300 B smaller than two (P0-84). The toy lesson's page does not: with its re-run script it has no room for them, in bytes or in its frame rows. The core has one hook, the object `accents` in `src/anim/accents.ts`:

- `labels(ctx)` gives the latency and "lost" badges of a frame (NEP-34). The core finds a free place for each and draws it as part of the scene. A seek and reduced motion show them too.
- `play(transition, batch, renderer)` runs once for each step in play. The commit frame only hides the lit lines and the latency badges that come later in the step, so it has less to lay out and paint. After the frames of the card, the timeline and the bar, one clock with no element starts for each event (`batch.at`). An animation that waits out a delay holds a paint layer, and a clock does not. Each clip, strip, dash line and ring is made when its event begins, and each badge is shown then. The clock and the animation both join the step's batch with `batch.add`. They take the step's clock and rate, pause with it and end with it. A ring is removed when it ends. When the step ends, every other element that the script made is removed. In compare mode `play` only fades in the latency badges: two scenes with accents could pass the 12 elements of MOT-13, and their paint work caused a garbage collection of 11 to 16 ms in one frame. The badges stay on both sides. The node bump (MOT-19) is not built: it is the first accent to go when a frame row gets worse, and the toy row did.

If no script fills the object, the scene is the core's own.

**Scene camera (P1-147).** The camera is `src/camera/` and `packages/site/src/player/camera.ts`. It is in the script of the accents and runs after them. It goes where the accents go: the lesson pages and the home page, but not the toy page. Rules: CAM-1 to CAM-15 of the [design language](design-language.md#scene-camera).

- **The plan** (`plan.ts`) is a pure function of the lesson and of the viewport's size. `planner` makes the plan of a step when the step is first asked for, so a new size costs one step's plan. For each step it gives the moves of the camera and the view on which the step ends. So a seek, a play and a replay end on the same view. A viewport of 864 px or more gets one view for each step. A narrower one is a window that moves with the packets.
- **The hook.** The camera wraps `accents.play`. A clock of one frame joins the step's batch, so the camera starts in the card's frame, after the commit frame. Then all moves of the step are one animation of `transform` on the scene's `<svg>`. The animation joins the batch, so it pauses with the step and has its rate. When the step ends early, the animation goes to its end.
- **Focus.** Each view goes through one function that keeps the node with the keyboard focus whole (A11Y-26, CAM-9). When a node gets the focus in the middle of a step, the camera gives the running animation new keyframes. So the step keeps its clock, and it still tracks.
- **At rest** the ended animation holds the view (`fill: 'forwards'`). No timer and no frame runs, and the script writes no `style` attribute.
- **The pan by hand** (CAM-15). `pan` in `plan.ts` moves a view and keeps it on the scene. A drag keeps the view on which it started, so each `pointermove` gives one cut and no frame callback runs. `data-pan` on the viewport says that the scene has more to show. While a drag is on its way, a step does not move the camera.
- **Sizes** come from one `ResizeObserver`. Nothing reads the layout in a step. `data-camera` on the viewport turns the clip on, so without the script the scene scrolls sideways as before.
- **Interface.** `mountCamera(host, options)` gives `zoom`, `follow`, `run('fit' | 'in' | 'out' | 'ArrowLeft' | …)`, `pans(key)` and `replan()`, and it sets `host.onCameraKey`. The site script calls `replan` when `data-motion` changes, because the steps then have other times. A button of "More" with `data-stay` does not close the menu; the two zoom buttons have it. The site script draws the names and states of the buttons. It keeps the Follow setting in `localStorage` (`sda-follow`), and only a stored `false` turns Follow off.
- **The step on show** is `Player.shownStep`. The camera reads it after a seek and for "Fit view".
- **Compare mode** has one camera for its two scenes (CAM-12, P1-257). The camera finds the scenes in the element at each change, and plays one animation on each with the same keyframes. `planner(player, frame, side)` gives one move for each step, to the window that holds what the two runs light. The move starts in the fourth frame after side A's commit (`COMPARE_WAIT`), because the card, the bar and side B's commit are in the three frames before it. A step can give a bar one more line, which makes the two scenes lower. Then the camera takes the new height at the end of its move, so the move is not cut. A pair of designs starts with Follow off; `options.follow()` gives the stored setting back when compare mode ends. Below 768 px one scene shows, and the plan is that of its run. The drag and the focus are heard on the element, so they act for the two viewports.

After an intended change to the drawing, rewrite the golden frames with `UPDATE_GOLDEN=1 pnpm --filter player test` and review their diff.

The renderer refuses a scene over the limits with `scale-limit`: more than 9 nodes, 12 edges or 400 SVG elements. The driver refuses more than 12 elements animating at once; an element's opacity and transform animations count once.

## Public API

Import the DOM-free core from `@sda/player/core`. It loads in Node with no DOM, and it type-checks with no DOM library (`tsconfig.core.json`, run by `pnpm --filter player typecheck`). `@sda/player` adds the WAAPI driver (`createWaapiDriver`, `documentClock`) and the `<sd-player>` element, which it registers when the host has custom elements.

| Call                                                                      | Does                                                                                                                                            |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `new Player({ renderer, driver, motion, speed })`                         | A player with no trace. Defaults: null renderer, null driver, full motion, 1x                                                                   |
| `load({ lesson?, trace, scenarios? })`                                    | Build the timelines and show the first frame, paused (MOT-12). Throws `PlayerError`; the old state stays. See "Part scenarios"                  |
| `loadLesson(lesson)`                                                      | Set the lesson; rebuild if a trace is loaded                                                                                                    |
| `loadTrace(trace)`                                                        | Play a new trace with the current lesson (a re-run after a fault or seed change)                                                                |
| `seek(position)`                                                          | Show the frame after `position` steps, from 0 to `stepCount`, paused                                                                            |
| `seekMarker(marker)`                                                      | Seek to the step that holds a marker                                                                                                            |
| `step()`                                                                  | Play one step, then pause. Resolves when it stops                                                                                               |
| `play()`                                                                  | Play to the end. Resolves when playback stops: finished, paused or seeked                                                                       |
| `pause()`                                                                 | Pause the running animations where they are                                                                                                     |
| `setSpeed(0.5 \| 1 \| 2)`                                                 | Change the playback rate, also of the running step                                                                                              |
| `setMotion('full' \| 'reduce')`                                           | Rebuild the timeline for normal or reduced motion; keeps the position                                                                           |
| `setRenderer(renderer)`                                                   | Attach a renderer and draw the current frame                                                                                                    |
| `timelineAt(index)`                                                       | The timeline step `index` plays on                                                                                                              |
| `at(ms, run)`                                                             | In a step that plays, call `run` at `ms` of it (1x). In reduced motion, at once. A step that is left before does not call it                    |
| `on(type, listener)`                                                      | Listen to `load`, `step-start`, `step-complete`, `seek`, `design`, `play`, `pause`, `finish`, `speed`, `error`; returns an unsubscribe function |
| `status`, `position`, `stepCount`, `speed`, `motion`, `timeline`, `scene` | Read-only state. `timeline` is the current one                                                                                                  |
| `scenario`, `lesson`                                                      | The current timeline's scenario, and the lesson                                                                                                 |
| `continuous`                                                              | Whether play is continuous (a `step()` is not); the page reads it in `step-complete`                                                            |
| `hold`                                                                    | The predict hold hook (P1-143): `((request: boolean) => boolean) \| null`. See "Predict hold"                                                   |

The element forwards the same calls and dispatches each event as a bubbling `CustomEvent` named `sd-<type>` on itself. It sets reduced motion from `prefers-reduced-motion` or from the attribute `motion="reduce"`, which the shell sets from the learner's setting. It binds nothing on the host page: no listener on `document` or `window`, no storage. State to share goes in the URL fragment, which the shell owns.

### Errors

Every failure the player foresees is a `PlayerError` with a stable `code` and, for a trace problem, a JSON Pointer `path`:

`unsupported-version`, `invalid-version`, `invalid-trace`, `unknown-event-kind`, `unknown-reference`, `event-order`, `invalid-money`, `scene-mismatch`, `scale-limit`, `animated-property`, `invalid-call`, `invalid-lesson`; and from the simulation loader `wasm-unavailable`, `wasm-bad-module`, `wasm-bad-output` and `run-refused` (see "Simulation loader").

`checkTrace` is a subset of the contract checks; P0-29 runs all of them. A trace shape that the subset does not cover still ends as `invalid-trace`, never as a bare `TypeError`, with the path of the event being read. Examples are an event that is not an object, a kind that is not a string, or a missing payload. Ids, tables and field names must be slugs of at most 64 characters, a row key text of at most 256 code points, a row an object, and a row-update must change 1 to 32 fields; anything else is `invalid-trace` (or `scale-limit` for more than 32 changes). Paths escape `~` and `/` in field names as `~0` and `~1` (RFC 6901). A row's identity is the JSON array of actor, table and key. Error messages quote trace ids cut to 64 characters; show them with `textContent` only.

An unknown event kind is `unknown-event-kind` in a trace of a minor version this player knows (1.0). In a newer minor version of a known major (1.1 and later), the event is skipped. It changes nothing in the scene, though its `marker` still opens a step and its `concurrent` group still counts. Its seq is listed in `timeline.skipped`, and `scene.skipped` counts the skipped events so far. A kind that is not a string is `invalid-trace` at every version (K-4, trace contract "Versioning and migration").

### Money

Amounts stay a minor-unit string plus a currency code from the trace to the screen. `checkTrace` parses each amount with `parseMoney`, and the scene holds `Money`. `CURRENCY_EXPONENT` mirrors the engine's pinned ISO 4217 table (`crates/sim-core/src/money/iso4217.rs`), and `test/iso4217.test.ts` fails when they differ. So the player formats every currency the engine can write. `formatAmount` writes `12 000.00 EUR` with narrow no-break spaces, a full stop and U+2212 for minus (TYP-10 to TYP-13), from the string and the ISO 4217 exponent. No amount passes through a JavaScript number.

## Transport and keys

`<sd-player>` adds the deck (P0-25; LSN-4 to LSN-6) unless `controls="off"` is set. The deck is the last part of the stage card (`host.stage`, `.ls-stage`), under the invariant bar and the scene. Its first row is the route: one stop for each step, grouped by part, under one `<input type="range">`. The stops are pointer targets only (28 by 24 px); the slider takes the keys and says "Step 4 of 19: " and the step's title. Its second row holds Restart, Back, Play or Pause, Next, the speeds 0.5×, 1× and 2×, Transcript and "More". Every control is a native `<button>`, 44 px at least, with a 2 px focus ring. An icon-only button shows its name as a tooltip on hover and focus, and Escape hides it (A11Y-14). A disabled control stays focusable and says `aria-disabled`, so focus never falls out of the deck.

- "More" (`src/transport/menu.ts`) shows a labelled group of controls: Replay step, the key list, and below 640 px the transcript. A page adds its own entries to `host.menu`, and its own deck controls to `host.controls`. Escape closes the group and gives focus back to "More"; focus that leaves the group closes it.

- The scrubber ranges over steps (design-language refinement R24: the arrows move one step until event positions exist; Page Up and Page Down are handled by the player, one step each, because a native range skips a tenth of its range) (0 is the first frame, the step count is the end) and calls `seek`; it starts no timer. Moving the playhead by one event, which the key map lists for the scrubber, arrives with the timeline (P0-27). Until then the arrows and Page keys move it by one step.
- Keys are heard on the element itself (`keydown` on the host), never on `document` or `window`, and never take focus on load. A text field, a button's own Space and Enter, and the scrubber's own arrows, Home and End win over the map (A11Y-21, A11Y-23). While the key list is open the other keys are quiet.
- The setting "single-key shortcuts" (`PlayerSettings.singleKeyShortcuts`, element property `singleKeyShortcuts`, attribute `single-key-shortcuts="off"`) turns the whole map off. It lives in memory; the shell persists it. Controls keep working.
- `1` to `9` show the scene after that many steps, clamped to the step count. Space on a finished run replays from the first step.
- `F` calls the element's `onFaultsKey` (the page's fault deck, P1-23) and `C` its `onCompareKey` (compare mode, P1-24). `0`, `+`, `-` and Shift with an arrow call its `onCameraKey` (the scene camera, P1-147). `I` calls its `onInspectKey` (the message inspector, P1-280). `/` has no handler, since search belongs to the shell. `T` calls the handler the accessibility layer supplies (P0-28).

### Key map

| Key                | Action                                               | Scope                       |
| ------------------ | ---------------------------------------------------- | --------------------------- |
| Right arrow        | Next step                                            | Player focused              |
| Left arrow         | Previous step                                        | Player focused              |
| Space              | Play or pause                                        | Player focused              |
| Home               | Go to the first step and pause                       | Player focused              |
| End                | Go to the last step and pause                        | Player focused              |
| 1 to 9             | Go to that step                                      | Player focused              |
| R                  | Replay the current step                              | Player focused              |
| P                  | Play or pause                                        | Player focused              |
| F                  | Open or close the fault deck                         | Player focused              |
| C                  | Turn compare mode on or off                          | Player focused              |
| T                  | Open or close the transcript                         | Player focused              |
| I                  | Open or close the message inspector                  | Player focused              |
| W                  | Open or leave full screen                            | Player focused              |
| 0                  | Fit view                                             | Player focused              |
| + or =             | Zoom in one level                                    | Player focused              |
| -                  | Zoom out one level                                   | Player focused              |
| Shift + arrow keys | Move the view                                        | Player focused              |
| /                  | Open search                                          | Player focused              |
| ?                  | Show the keyboard shortcuts                          | Player focused              |
| Escape             | Close the open panel or dialog, or leave full screen | Anywhere in the player      |
| Tab, Shift+Tab     | Next or previous control or node                     | Anywhere                    |
| Enter              | Use the focused control                              | A control                   |
| Left, Right arrow  | Move by one step                                     | Position slider focused     |
| Page Up, Page Down | Move by one step                                     | Position slider focused     |
| Up, Down arrow     | Move between options                                 | A selector, tabs or a group |

## Step card, state diff and checklist

`<sd-player>` adds a step panel (P0-26) unless `card="off"` is set. It holds the card of the step the scene shows, and the state diff of that step in a closed "What changed" disclosure. It reads the player's events and timeline and stores nothing.

- **Content.** The lesson JSON carries each step's card type, but not its title, its prose or its checklist items: those are in `steps.<lang>.md`, which the compiler (P0-19, P0-20) turns into the typed `Block` structure of the guide schema. The element takes them through `loadContent({ steps, outcomes })`: `steps` maps a lesson step id to `{ title, body }`, and each `outcomes` item names the step that teaches it. With no content the card shows "Step n". An amount or a key in the prose is a marked fact (TYP-16, `src/card/prose.ts`). Prose is built from DOM nodes with `textContent`; a link keeps its destination only for `http`, `https`, `mailto`, `#` and relative addresses (the P0-26 duty of issue 51).
- **Which step.** While a step plays, the card of that step shows; at rest after `p` steps it is step `p - 1`, and step 0 before anything has played. A paused step keeps its card.
- **State diff.** One sentence and one glyph per change in the step, from the step's trace events (the same events the reducer applies, so the card and the scene cannot disagree): messages sent, dropped or timed out, rows added, values changed, entries posted, state changes and invariant results. Values go through `cellValue` and `formatAmount`; no amount is a JavaScript number. At most six lines show; the rest are counted, and the count opens the transcript when the accessibility layer supplies one. The diff reads trace events, as the transcript (P0-28) does.
- **Checklist.** An item is ticked when its step index is below the player's position, so playing, seeking and restarting give the same ticks. A change dispatches `sd-outcome` with `{ id, step, done }` on the element; the lesson page draws the list at the end of its script and ticks it (CARD-7, `packages/site/src/player/reading-list.ts`).
- **Layout.** The scene sits in its own `ls-scene-scroll` wrapper, a named group (`Scene area`) that scrolls sideways, or that the scene camera clips (P1-147); `sd-player` itself is not a scroll container. The player is one block: the stage card, then the step card. The lesson page makes the section, the mount and the player `display: contents` and places their parts, the question and the pane on one grid (`packages/site/src/styles/lesson.css`, LSN-2). No height is fixed and nothing clips, so longer text grows the card.

## Timeline track

The timeline track (P0-27) is not in the player core (TL-15, P1-152). `attachTimeline(host)` (`src/timeline/attach.ts`) mounts it on a loaded `<sd-player>`, and a host loads `timeline.css` with it. No page does so today. `computeTimeline` lays the whole track out once per trace load, from the same `Timeline` the scene uses; afterwards the track changes only attributes: the current-step band and the playhead by `transform`, a mark's `data-phase`, and the counters by text replacement, once per step.

- **Lanes and axis.** One lane per scene node, in the scene's order, 24 units high, on one linear axis of simulated milliseconds. The track is laid out at the width of its container (`computeTimeline(timeline, width)`, at least 480; a `ResizeObserver` lays it out again on a change), so one unit is one pixel and nothing is scaled below its size. A narrower container scrolls the track sideways. The last tick label ends at its tick and the `concurrent` labels sit in the axis band, so no label leaves the track.
- **Marks.** A bar per message (`send` to its `receive`, `drop` or `timeout`; a redelivery adds a ghost bar from the original send), a diamond per money event on the lane of the store that changed, a flag per invariant violation, and a bracket per `concurrent` group on two lanes or more. Each mark is a `role="button"` group with an accessible name such as `PAY, Mobile app to Payments API, 30 ms, committed`. Outcome is the bar's outline style and 12 px glyph as well as colour.
- **Element budget.** At most 24 marks, 4 brackets and 5 ticks are drawn. Violation flags are kept first; the other marks are chosen round-robin across the steps (bars before diamonds within a step), so every step keeps a mark before any keeps a second. The rest are counted in `truncated`; the track says so ("n more marks not on the track, listed in the transcript" as a button when the element passes `onTranscript`, "n more marks not on the track" as plain text otherwise). The worst case is 180 elements and relies on a scene having at most 9 nodes (NEP-31): 9 lanes of 3 elements, 24 flags of 5, 5 ticks of 2, 4 brackets of 2 and a few fixed ones. `test/timeline/timeline.test.ts` pins every limit and the sum.
- **Targets.** Each mark has a pointer target a lane high and at least 24 wide (WCAG 2.5.8), shifted along its lane so that none overlaps another; a long bar's target gives way to the next mark's. The playhead handle (44 by 44, TL-9) sits in the axis band, over no lane. The outcome glyph of a bar or flag is hidden until its phase is `done` (TL-4), and a tick label that would meet its neighbour or the end label is dropped (RSP-10). After a resize rebuild, focus that was on a mark returns to the same mark. A mark not yet reached is drawn in `--ls-color-dim`, never faded.
- **Keys.** The marks are one tab stop (roving tabindex on a `role="toolbar"`): Left and Up, Right and Down, Home and End move focus along them in trace order, and Enter and Space select; these keys do not reach the transport.
- **Phase.** A bar is outline-only (`active`) between its send step and its end step, then shows its outcome (`done`); before its send it is `future`. Positions are step boundaries, so "the playhead is inside a bar" means the send step is complete and the end step is not.
- **Selection.** Click, Enter or Space on a mark (or its button in the strip) seeks to the end of the step that holds the event and moves focus to the related node (the sender of a bar, the store of a diamond). A flag names an invariant, not a node, so it seeks only. A click on the track seeks to the step under it. The element dispatches `sd-select` with `{ seq, id }`.
- **Counters.** Elapsed time, attempts (sends that carry an `attempt`), messages and money moved: the sum of `Dr` legs per currency, by `addMinorUnits` (BigInt over minor-unit strings), one total per currency, never mixed.
- **Widths.** From 1200 px the track is open; from 768 to 1199 px a button collapses it (the state lives in memory); below 768 px it becomes a strip of buttons for the current step's marks, the bars that end in the step included, or the line "No marks in this step". Crossing 768 px with focus in the track, its collapse toggle or the strip moves it to the same mark on the other side (the strip button of the roved mark, or that mark in the track, made the roving stop); without one it goes to the first strip button, the toggle of a collapsed track, or the timeline region, so focus never drops to `<body>` (2.4.3, 2.4.7). A redraw of the strip (a step change, or a resize rebuild after the breakpoint) puts focus back on the new button of the same mark, else the first button, else the region. The playhead line takes no pointer events.

## Invariant bar

`<sd-player>` adds an invariant bar above the scene (P1-22) unless `invariants="off"` is set. `mountInvariantBar` (`src/invariant-bar/`) reads `timeline.frames[position].invariants` and the trace, so the same position always gives the same bar and scrubbing cannot leave it stale. In play, `player.at` redraws it at the event of each check (INV-7). It also redraws on `load`, `seek`, `step-complete` and `design` (a change of run), and only when an item changed, so a still bar does no work.

- **Items.** One row for each lesson invariant, at most four (the rest are counted in a line of text). A row has an icon, the label, a value line and a gauge. The icon is a tick on a disc, a cross in a broken ring, or a dash in a ring before the first `invariant` event. The rows stay in the page and change in place. The icons are drawn inside the bar, so it does not need the scene's sprite.
- **Gauge.** 240 px wide, with a mark at its half for the expected amount, or for the limit of an at-most bound (INV-12). The page gives the two words as `data-gauge-exact` and `data-gauge-at-most`. The SVG `transform` attribute holds the value and `Element.animate` plays only the change (MOT-20), so there is no style write, and it is hidden from assistive technology.
- **Violation text.** The value line reads `Violated · 240.00 EUR, expected 120.00 EUR (+120.00 EUR)`; the label is on the line above and is said once. The live region says the whole sentence of INV-5. Amounts go through `formatAmount` from the minor-unit strings; no amount is a JavaScript number.
- **One announcement.** The bar has no live region. The assertive region of the accessibility layer already says each violation once and arms it again when the learner goes back before it, so the bar adds nothing to repeat.
- **Compare mode.** The bar is a factory with its own `aria-label` option and ids, so P1-24 mounts one for each design.

## Compare mode

P1-24. Code: `packages/player/src/compare/` (`designs.ts`, `strip.ts`, `clock.ts`, `mode.ts`), exported from `@sda/player`. Compare mode shows two designs of the lesson side by side on one clock, one transport bar and one card (CMP-1 to CMP-13).

- **Load** (P0-84, [ADR-014](adr/ADR-014-two-row-script-budget.md)). `packages/site/src/player/compare.ts` is the hook, a script of the first load. It puts the button in the deck and in "More", and it sets `onCompareKey`. The first press loads `mode.ts` with `import()` and turns compare mode on. `element.compare` is `null` before that. A second press during the load is the same press. If the script does not load, the notice below the player says so, and the next press tries again. The service worker stores the script with the page shell, so the first press works offline. The live region of the mode is in the page from the start, so a screen reader hears the first text.
- **Designs.** `compareDesigns(lesson)`: the break part's scenario (the naive design), the fix part's and each of `parts.alternatives.designs`, named as the live text names them, with no "the " at the start and with a capital ("Naive design", "Fixed design", "Unique reference design", or a name of the lesson such as "JSON with a schema"). By "one story, one seed" they share inputs, faults and seed. A design is offered only when its run is loaded: `sdc build` output is embedded by the site, which adds the alternatives' runs that no step plays (`data.ts`). `defaultPair(lesson, designs, index)`: naive against fixed, except at the k-th step of part 5, which pairs the fix with the k-th alternative; when part 5 has more steps than alternatives, the extra steps belong to the first one, whose run the part plays.
- **Steps.** Each side plays its design's run over the lesson's own steps (`load({ lesson, trace })`, no part scenarios), so both timelines have the same steps and each step opens at the same marker on both. A side whose run lacks the marker holds no events in that step: it holds still while the other plays. The card, the transport and the timeline follow side A.
- **One clock** (`linkClock(a, b)`). Side A is the element's player; side B a second `Player` core. A seek, a pause and a speed change on A reach B at once. In play, `Player.gate` holds both step clocks: B's step i begins `LAG` (3) frames after A's commit of step i (`FrameQueue.later(LAG)` keyed to A's `step-start`, the per-step hold of #234; with one frame, a commit that ran mid-frame and the next frame's task could start in one 1/60 s window, the frame the budget counts; the second frame draws A's bar and the timeline), and A's step i + 1 waits until B has finished step i, plus one frame. So the two scenes never commit in one frame, the lag stays three frames, and no step is cut short. A single step ends with both sides at the next boundary. No timer and no animation frame: frames come from the frame queue's document-timeline source.
- **Strip** (`stripRows(a, b, position)`): latency (simulated ms of the last event played), messages (`send` events), storage writes (`row-insert`, `row-update`, `post-entry`) and invariant status (the violated rows of each side's bar, from `barState`: money and quantities), after the same number of steps on both sides. Each row has the label, A, B and the difference of B against A with its sign and unit ("+2 messages", "-60 ms" with a minus sign) or "Same". No colour says better or worse (CMP-7). The test computes the same counts from the B1 goldens. `hasEnded(timeline, position)` says whether a run has ended: no later step holds an event of it. The head of the strip shows it under each name, as a sign and the word "Ended" or "Not ended" (CMP-13). The mark is in the script of the mode, so the first load does not grow.
- **Layout** (`data-compare` on the element, `styles/compare.css`). `wide` from 768 px: two columns (selector, bar and scene each), the deck, then the strip; `tabs` below 768 px: two buttons (`aria-pressed`), one scene at a time, the deck, then a summary with the strip and both bars. The mode brings the stage card to the top of the window (`scrollIntoView`). From 1240 px a side shows the whole scene, and the style sheet draws names, chips and slips larger, by a container query on the drawn size of the scene (CMP-12). The parts are moved in the document, never by styling alone (CMP-11), and focus stays where it was. Side B's scene uses side A's scale. Each scene viewport clips its scene, and the scene camera gives the two one window (CMP-5, CAM-12): no scene scrolls sideways. On a page with no camera the whole scene shows from 1240 px too; below that each scene scrolls in its box. Entering fades side B in over `--ls-motion-scene` (120 ms in reduced motion).
- **Accessibility.** Each side is a region named after its design; its bar is named `Invariants: <design>` (#164) and its scene area `Scene area: <design>`. A polite status says `Compare mode on. Compare: Naive design and Fixed design.` or `Compare mode off.`. The step is said once, by side A; a violation on either side is said once, beginning with the side's design (`Naive design: Customer charged exactly once: violated. ...`, CMP-9): the live layer prefixes it while `data-compare` is set, and side B has its own assertive region (none with `a11y="off"`). Each selector is a labelled `select` (`Design A`, `Design B`), where `C` is a typed key and does nothing.
- **Motion.** Side B gets the driver of the element's motion (`driverFor`), so reduced motion plays the reduced driver on both sides and the prepared-animation guard of the renderer holds for both. A change of the `motion` attribute reaches side B through the element.

**Public API.**

```ts
// @sda/player
mountCompare(element: SdPlayerElement, region?: HTMLElement | null): Compare; // `region`: the live region of the page
interface Compare {
  readonly on: boolean;
  readonly side: Player | null;            // side B while on
  toggle(on?: boolean): boolean;           // true when it changed
  choose(k: 0 | 1, scenario: string): void; // the other side's design swaps in (CMP-1)
}
compareDesigns(lesson); defaultPair(lesson, designs, index); stripRows(a, b, p); tally(t, p); hasEnded(t, p); linkClock(a, b)

// <sd-player>
onCompareKey: (() => boolean) | null; // what C does; mountCompare sets it
compare: Compare | null;              // set by mountCompare
// event `sd-compare` (bubbles) after each change; attribute `data-compare` = wide | tabs while on

// Player
gate: ((index: number) => Promise<void> | undefined) | null; // in play, a step waits for it
get traces(): readonly Trace[];                              // the default trace, then the scenarios
```

`mountCompare` takes the lesson and the runs from the player as loaded, so both sides always share the seed of the last load. A load it did not make (a re-run at another seed) ends compare mode and leaves the new runs on side A. Leaving restores the page's runs at the same position, and removes all that compare mode made. So the layout is the same each time it opens.

**Size.** The page loads compare mode with the player (one chunk): a separate chunk would cost the shared-chunk split on every page, more than compare itself. Compare adds about 2.5 KB gzipped to every page's player JavaScript (`pnpm budget:size`).

## Message inspector

Owner: P1-280 (Senior Front-End Developer). Design: rules INS-1 to INS-36. A lesson step with `inspect = true` (schema 1.3) lets the reader see the fields of each message that the step sends.

- **`src/inspect/view.ts`** is a pure function. `stepMessages(timeline, index)` gives the messages of a step from the `send` events of the trace. It uses the names and the formatters of the transcript, and the scene decides if a message is a request or a reply. So the panel, the scene and the transcript agree.
- **`src/inspect/panel.ts`** makes the panel. `mountInspector(host, words, onClose)` returns the element, its title and `destroy()`. The panel follows the step events. Its keys go to the player, so the arrows step while the focus is in the panel. Each value goes in as text.
- **`packages/site/src/player/inspect.ts`** is the hook, a script of the first load. It puts the button in the step card, shows it on marked steps that have a message and sets `onInspectKey`. At the first press it loads `inspect-panel.ts` with `import()`. A closed panel adds no node and no listener. If the script does not load, the step card says so.
- **`packages/site/src/player/inspect-panel.ts`** puts the panel in the page, scrolls and moves the focus. From 1000 px the panel is a pane beside the scene. Below 1000 px it is a sheet at the bottom of the window.
- **`packages/site/src/lib/plain-import.ts`** is a build plugin. Vite puts a preload helper around each `import()`. The helper adds about 800 B to the first load, and `pnpm csp:check` refuses it. The plugin replaces it with a plain call. `test/split.test.ts` has the list of files that can use `import()`.

In compare mode the panel shows one design at a time. Each design plays its one run from the first step, so a step after the end of that run sends no message. If neither design has a message, the button does not show. An open panel stays and says "This step has no message to inspect."

In the transcript, each message row of a marked step has an "Inspect" button. It closes the transcript, goes to the step and opens the panel on that message. The text of the button is in the player, as the other texts of the transcript are.

**`src/inspect/content.ts`** (P1-284) reads the message content of trace contract 1.3. It has pure functions, and no list of changes is authored.

- `baseOf(timeline, seq, base)` gives the message to compare with. `hop` is the message in `made_from`. `attempt` is the same message of the attempt before: the last earlier message with the same operation on the same edge, for the same payment. The trace has no link for it, so the function follows `made_from` and `reply_to` back to the first request. Two requests are of one payment when they have the same `ref` or the same `key`.
- `contentView(timeline, seq, base)` gives the rows of the line, the headers and the body, each with its mark, and the system and step that set the value. Header names compare without case.
- `exchangeOf(timeline, seq)` gives the request and the reply for the two tabs.

A message with no content shows the five fields of its `send` event, with no marks. The value detail shows the note of the field from `field_notes` of the lesson, in the language of the page. The panel looks up own keys only. The fields in the transcript, the route strip, the history, the search and the raw view are not built.

## Predict hold

Owner: P1-143 (Senior Front-End Developer). Code: `Player.hold` and `Player.continuous` in `src/player/player.ts`; the card and its script are site code (`packages/site/src/components/Predict.astro`, `src/player/predict.ts`, `src/styles/predict.css`). Design: [lesson-companions.md](design/lesson-companions.md), PRD-1 to PRD-27.

A predict question holds the player at the end of its step until the learner answers, skips or asks for more play. The player knows nothing of the question: it has one property, `hold: ((request: boolean) => boolean) | null`, and the page decides. The hook is asked in two places and means the same in both, "the page is holding the player here":

- **After a step completes** (`hold({ request: false })`), after `step-complete` has been sent and the step is not the last. A `true` answer turns the play loop's next iteration into the pause a single step ends with: the status becomes `paused`, `pause` is sent, the end frame is drawn and the A11Y-6 reduced-motion hold is skipped. A step that stopped this way sent exactly the events a stopped step sends, in the same order, and its trace events are those of the step as before: the hold changes no trace event and builds no frame.
- **When a call would advance** (`hold({ request: true })`), first thing in `step()` and `play()`, and so for every control that calls them (Next, Play, the keys). A `true` answer refuses the call: it resolves at once and nothing moves, no event is sent. A `false` answer lets the call run. The predict script always answers `false` here: a request to advance skips the question (PRD-11).

Because `step-complete` goes out before `hold({ request: false })` is asked, the page sets its state in that event's listener and then answers the hook from it. It reads `continuous` there, to know whether play was continuous before the hold (PRD-13): the player has already decided to pause by the time the page answers, so the page resumes with `play()` after "Check" or "Skip" if it was, and with `step()` after "Check" if it was not. A seek, a re-run or compare mode ends the hold on the page's side; the player has no state of its own for it. With `hold` null, which is every page without a predict step, the player behaves as before.

Size: 34 bytes gzipped on the toy page (a property, a getter and two calls). The card's script, 1.4 KB gzipped, and its style sheet are linked from `Predict.astro`, so only a lesson with a predict step loads them.

## Accessibility layer

P0-28 makes the player usable without sight, pointer or motion (WCAG 2.2 AA). The manual keyboard and screen-reader list the gate uses is [accessibility-checklist.md](accessibility-checklist.md).

- **Names and focus order.** The scene is a group named `Scene: <lesson title>` (`setLabel`). Every node is a focusable group (`role="group"`, `tabindex="0"`) named `<actor>, <icon>, <Zone> zone, state: <state>` (the icon word is left out when it only repeats the name, as in `Ledger, Services zone`; design-language refinement R25); a name cut at 20 code points keeps its full text there. Nodes are drawn in reading order (zone, then left to right), and the element adds its parts in the order invariant bar, scene, deck, card, dialogs, so the DOM order is the focus order. Edges and packets are never focusable. Rows and legs are named groups.
- **Live regions.** One polite region says `Step n of N. <Card type>. <Title>.` when a step begins or the player lands on one. One assertive region announces a violation: once on arrival, armed again when the learner goes back before it. While the scrubber moves (`input` seen in the capture phase on the element), nothing is announced, a violation included. They wait for the end of the pointer gesture, or for `change`; while a key is held they wait for its `keyup`, and Page Up, Page Down, Home and End on the scrubber count as scrubbing from their `keydown` (the player seeks for them without an `input` event), because a range input fires `change` on every key press (A11Y-19).
- **Transcript.** `T` or the button opens a dialog: an ordered list of steps, each with its card text and a table of its events (number, time, actor, event, detail, invariant), from the same timeline and trace as the scene. The sentences follow `kind-to-visual.md`, amounts come from `formatAmount`, `Dr` and `Cr` carry `debit` and `credit`, and an event of an unknown kind reads "Unknown event skipped". Like the card's diff, it walks trace events (part of #90). The header counts what is listed and says that step markers have no row. Escape closes it and focus returns to the opener, or to the Transcript button (else the first node) if the opener has left the player. A row's Show seeks, as selecting a timeline mark does (or a plain seek where no page mounted the timeline), and moves focus to the node of the event, else the first node (2.4.3). Its id carries the player's prefix and a counter.
- **Reduced motion.** `motion="reduce"` or `"full"` (the learner's setting) wins over `prefers-reduced-motion`, which the element follows through a listener on the media query, not on the page. Reduced motion swaps the driver for `createReducedDriver`: it plays opacity only, drops transforms, and caps each animation at 120 ms of real time (the cap is 120 ms times the playback rate, as durations are in ms at 1x); the timeline for reduced motion already has no travel, so the still frame holds the lit route and the order badges.
- **Full screen.** The Full screen button and the key `W` call `requestFullscreen` of the nearest parent with `data-fullscreen`, and of the element where there is no such parent. On a lesson page that is the bench, so the question, the inspector and the customer's app are in the view (FSV-1 to FSV-8). The player sets `data-full` on the root element while the view is open, and the page hides what is behind it. Where `document.fullscreenEnabled` is not true, there is no button. No key is captured, so Escape leaves the view natively. The focus then goes to the button.
- **Attributes.** `a11y="off"` leaves the live regions and the transcript out, for a host that supplies its own. The element passes `onTranscript` to the transport (the button and `T`), and the card (its "+n more changes" link) only when the transcript is mounted, so with `a11y="off"` neither offers it: the link is plain text, and `T` does nothing. The element reflects the motion in force as `data-motion` on itself, which the token style sheet answers (`[data-motion='reduce']`), so the learner's `motion="reduce"` shortens the CSS fades like the media query does.

## Simulation loader

Owner: P0-29. Code: `packages/player/src/wasm/` (`abi.ts`, `request.ts`, `output.ts`, `loader.ts`, `fallback.ts`), exported from `@sda/player/core`. The module's side of the contract is [`docs/wasm-abi.md`](wasm-abi.md).

The default playback never waits for WebAssembly: the compiled default trace plays first, and the loader starts only when something asks for it.

- **When it starts.** `WasmLoader.run(module, request)` loads the module on its first call. `preloadWhenIdle(module)` starts the load when the shell's `whenIdle` function says the browser is idle; the player itself starts no timer and no idle callback (`test/source-rules.test.ts`), so the shell passes its own scheduler, and without one the first re-run loads the module. A load is attempted once per module; a failure is remembered (`state(module)` says why) and `reset()` allows another try.
- **Where it comes from.** The caller gives the hashed bundle address and its SRI digest (`sha384-` and base64), both build output (P0-51, #145). The address must resolve to the page's own origin, over HTTP or HTTPS; anything else is `cross-origin` and is never fetched. A digest that is not a SHA-384 SRI value is `bad-module`, and without `crypto.subtle` (an insecure origin) the load is `unsupported`; neither fetches anything. The fetch sends no credentials, refuses redirects and reads at most 2 MiB. Before `compile`, the loader hashes the bytes with SHA-384; a digest that differs is `bad-module`, so a changed bundle is never compiled.
- **How it is instantiated.** The bytes are compiled, then checked: no import, and exactly the five exports of ADR-002 rule 5 (`memory`, `alloc`, `dealloc`, `run`, `version`), each of the right kind: `memory` a memory, the others functions with 1, 2, 2 and 0 parameters. A module that declares an import is refused before it is instantiated, which uses an empty import object. `version()` must be a 1.x schema version.
- **One crossing per run.** `encodeRequest` builds the request in the contract's key order and checks it first: slugs, an unsigned 64-bit seed (a string or a `bigint`, never a number), text with no hidden characters, and money as a canonical minor-unit string with a supported currency. A JavaScript number is refused as an amount (`invalid-money`) or as any other value, before anything is loaded. `Engine.call` then allocates, writes, calls `run`, splits the packed `BigInt` result, checks the address and length against the memory, copies the result out and frees it, on every path. The packed result is read as an unsigned 64-bit value. Anything other than a `PlayerError` raised during the crossing (a trap, a `RangeError`, a `TypeError` from a mistyped export) becomes `wasm-bad-module`, and the engine is marked dead: the loader replaces it with a remembered failure, so a possibly corrupt heap is never reused.
- **The result is untrusted.** `checkOutput` refuses a result over 16 MiB, invalid UTF-8 or JSON, nesting deeper than 10, a number that is not a plain integer (checked on the text, since `JSON.parse` turns `1e2` into 100), an own `__proto__` key and any string with a forbidden character (issue #89). An error object becomes a `run-refused` error with the engine's fixed message and pointer. Then `checkTrace` applies the scheduler's checks (any error from it becomes `wasm-bad-output`, with its message and path kept, so a hostile result falls back and never throws), and the result must echo the model and seed that were asked for. A duplicate key cannot be seen after `JSON.parse` (the last value wins); the module's writer never writes one, and `tools/wasm/parity.mjs` runs the contract checker on its output in CI. Where the player reads maps from parsed JSON it uses `Object.hasOwn`, never `in`.
- **When it falls back.** `rerunOrDefault(run, request, defaultTrace)` returns either `{ source: 'wasm', trace, text }` or `{ source: 'default', trace, reason, notice, detail }`. The reasons are `unsupported` (no `WebAssembly`), `fetch-failed` (network, 404, redirect, wrong size), `instantiate-failed`, `blocked` (the page's Content Security Policy refuses compilation, which needs `'wasm-unsafe-eval'`), `bad-module`, `cross-origin`, `bad-output` and `refused` (the engine rejected the request, for example an unsupported fault). Each has a short notice in `NOTICES`; the shell shows it without blocking and keeps the default run on screen. A request the loader will not send (a numeric amount, a bad slug) is the caller's bug and is thrown, not hidden by a fallback.
- **Checks.** `test/wasm/` runs the real toy bundle (built by `tools/wasm/build.sh` when it is missing) against the committed golden traces in `crates/sim-wasm/tests/fixtures/`: the bytes match the engine's native output. It also covers each fallback path with the WebAssembly API or `fetch` replaced, and hostile results. The 50 ms re-run budget is measured in Node here; the browser benchmark arrives with the end-to-end suite (P0-43).

## Site mount

Owner: P0-30 (follow-up). Code: `packages/site/src/components/LessonPlayer.astro`, `src/player/data.ts` and `src/player/mount.ts`. The site depends on `@sda/player` as a workspace package and loads its five style sheets through the `@sda/player/styles/*` export. Since P0-84 the player's JavaScript is split by page and feature: `mount.ts` is the core (the mount, the sprite and the card text). It is in the shared chunk `player`, because each page with a player loads the two (`astro.config.mjs`). The first imports of `accents.ts` set the order of the modules in that chunk; the order changes only the size after gzip. `mount.ts` imports the package only through deep subpaths (`@sda/player/element`, `/card`, `/core`), because the package declares `sideEffects` for `src/index.ts` (which registers the element) and the style sheets only. Each feature is a plain script of its own, rendered by a script-only component after the core one and only where the page uses it. The message inspector and compare mode load code with `import()` (see [Message inspector](#message-inspector) and [Compare mode](#compare-mode)): `rerun.ts` (re-run, seed, fragment and fault deck; `RerunScript.astro`, when the lesson names a module), and `compare.ts` (the hook of compare mode; `CompareScript.astro`, for `data-compare`). `lesson-page.ts` (`LessonScript.astro`, every lesson page) is one script for three small features, because one file is smaller after gzip than three (P1-305). It has `reading-list.ts` (the first-frame Play button, the step titles that seek and the outcomes), `no-rerun.ts` (the one notice of a lesson page that cannot re-run) and the cloud links ([URL state](url-state.md#the-step-to-open-and-the-stored-cloud)). The reading list, the predict card and the customer’s app each draw a step in play in the card's frame, one frame after the scene's commit (#188). They ask the element for that frame with `cardFrame()`, so the code is in the page once (P0-95). They run after the core, once the mount says `ready`, so the first frame never waits on them. The core moves every node with `data-menu` into the "More" menu. In the site's production build `PlayerError` messages are their codes and a computed `path` is empty (`ERROR_TEXT` in `errors.ts`, the `__SDA_ERROR_CODES_ONLY__` define of `astro.config.mjs`); no page reads a message or a path.

- **Data.** At build time the component reads the compiled `lesson.json` and the trace that `lesson.traces.<scenario id>` names, and writes both as compact JSON into data attributes of the mount (`data-lesson`, `data-trace`). With `parts` (the lesson page), it also writes the trace of every other scenario a step plays as one JSON array (`data-scenarios`). The browser script parses them and checks their shape, builds the card text with `cardContent(lesson)`, calls `load({ lesson, trace, scenarios })` and `loadContent`, and removes the fallback. It makes no request, so the first frame never waits on the network and `pnpm csp:check` finds no load with a variable target.
- **Scenario.** The default trace is the scenario of the `fix` part, else of the `break` part, else the first trace. On the lesson page each step plays its own part's scenario (see "Part scenarios"). The home page does not use `LessonPlayer.astro`: `pages/[lang]/index.astro` writes the same mount with the hero's own scene and four steps (`heroLesson` in `src/lib/home.ts`) and one trace, B1 `keyed-reply-lost`. `src/player/hero.ts` runs it as a loop (P1-139).
- **Icons.** The scene's actor icons and the card's state glyphs are `<use>` references to the P0-07 sprite with the `ls-` prefix (#153). `astro.config.mjs` builds the sprite with `buildSprite` and passes it as JSON (`SDA_ICON_SPRITE`); the component writes it into `data-sprite`, and the mount script draws it once per page with `createElementNS` and `setAttribute`, keeping only the sprite builder's shapes and attributes. The page carries no inline SVG markup for it, so `check-dist` and the CSP stay as they are.
- **Ready and failed.** The mount says `data-state="ready"` and dispatches `sda-player-ready` only once the card text is built and the player has loaded. On any failure it says `data-state="failed"`: `site.css` hides the player with its controls, card and timeline, and the line "The animated walkthrough could not load" shows above the static steps (#143).
- **Re-run.** On a lesson page (`rerun` on `LessonPlayer.astro`) the mount carries its module bundle's address and SHA-384 digest (`data-wasm-src`, `data-wasm-integrity`, build output, #145). The re-run script dispatches `sda-player-rerun-ready` on the mount with a detail that has `rerun(seed?, more?)` (the ready event itself carries only the player, since it comes first): it runs **every scenario the steps use** through `WasmLoader` (`rerunLesson`), sending a fault's `params` only when it has some, so the request is the one the golden traces were made from. A WASM result replaces the default trace and the other scenarios' traces together, in one `load`; if any run fails, none replaces anything and the prebuilt traces play again, each part on its own design (#167). A failure's notice goes into the mount's polite live region (`data-player-notice`), and the same notice is not written again (#121). Each re-run also dispatches `sda-player-rerun` with the module's bytes for the default scenario. The seed control and the URL fragment call `rerun`: see [url-state.md](url-state.md). The home hero has no `rerun`. See `docs/security/csp.md`, "WASM module references".
- **Without data.** When `target/sdc` does not exist, the site reads `packages/site/fixtures/`, which `test/sdc-build.test.ts` keeps equal to the build.

## Run values

Owner: P0-82 (#173), Product Engineer; design note for the Solution Architect gate. Code: `src/run-values.ts`, `Player.runValues` in `src/player/player.ts`, and the `load` handler of `src/element.ts`.

Some words on a card come from the run: the key of B1 is drawn from the seed, so after a re-run at another seed (P1-23) the scene, the state diff and the transcript rows carry a new key while the authored card still says the default one. The lesson declares each such value in `[[run_values]]` (name, literal, and where the trace carries it), and `sdc build` writes the table into `lesson.json`. The cards stay plain text with the literal in them; there is no template syntax.

**One function reads the traces.** `runValueTable(lesson.run_values, traces)` returns a map from each literal to the value the traces carry: the text field `field` of the payload of the first event with `marker` in the trace of `scenario`. Only a value that differs from its literal is in the map, so at the default seed it is empty. A value the traces do not carry (no such scenario among them, no event with the marker, a field that is not text, a value over 64 characters) is left out, and the card keeps its literal. `Player` computes the map in `load` from the default trace and `scenarios` (the default trace wins over an extra of the same scenario, as for steps), and exposes it as `player.runValues`. The re-run path needs nothing but `load`: whatever traces it passes decide the values.

**One function swaps the text.** `swapRunValues(content, table)` returns the card content with each literal replaced in step titles, step bodies (every text and code node, list item and table cell) and outcome texts. A literal is replaced only as a whole word: a word is a maximal run of ASCII letters, digits, hyphens and underscores (the rule of `sdc check`, `lesson_schema::is_word_char`), so `k-1578` is replaced in "such as k-1578." and not in `k-15789`. The value is inserted as text, never as a replacement pattern. With an empty map it returns the content itself, so at the default seed the card, the transcript and the live text are the same objects as before.

**The element applies it.** `<sd-player>` keeps the content as `loadContent` received it and shows `swapRunValues(content, player.runValues)` after every `load` and every `loadContent`, to the card, the transcript and the live text (they read `content()` when they draw or announce). The state diff, the timeline and the scene read the trace and need nothing. Everything reaches the DOM through `textContent`, so Trusted Types and the no-HTML-sink rule are unchanged.

**Tests.** B1 has no WASM re-run (only the toy lesson is in `RERUN_LESSONS`), so `test/run-values.test.ts` plays the compiled B1 lesson with the seed-7 trace of its keyed scenario from fixtures, and `crates/sdc/tests/run_values.rs` fails when the fixtures differ from what `sdc build` writes.

## Part scenarios

Owner: P0-30 follow-up (#146), Senior Front-End Developer; design note for the Solution Architect gate. Code: `src/scheduler/scenarios.ts`, `src/player/player.ts`, the `plays` input of `buildTimeline`, and the site mount above.

A design lesson tells its story on more than one design: the naive and break parts run the naive scenario, the fix part the fixed one (lesson schema, `parts.<part>.scenario`). Until #146 the lesson page played the fix scenario on every step, so the toy lesson never showed the naive design charging twice.

**Which trace a step plays.** `stepScenarios(lesson)` reads `steps[].scenario` of the compiled `lesson.json`: the scenario `sdc build` resolved for each step (P0-82, #161, #166). The rule is the build's and lives only in `played_scenario` in `crates/sdc/src/build/bind.rs`: the step's part names a scenario of its own (`parts.<part>.scenario`, any part), else the fix scenario, else the break scenario, else the lesson's first scenario by id. It is the scenario the step's marker was checked against (SDC071), so a step plays the trace it was checked against. The player and the site apply no fallback. A step with no `scenario` (a hand-made lesson, or one built before the field) plays the default trace, as does a step whose scenario has no trace loaded, so the home hero, which loads one trace, is unchanged. The site's default trace is `default_scenario`, also written by the build.

**One timeline per trace, one position for all.** `load({ lesson, trace, scenarios })` builds one timeline for each trace that a step plays, each with every lesson step, so position `p` means the same step on all of them and the transport, scrubber, card and key `1` to `9` need no change. On a timeline only the steps that play its trace bind their markers (`plays`); the others hold no events. The first step that plays a trace opens at seq 0, as step 1 always did, so no event of that run is lost. The toy lesson then gives:

| Step   | Part     | Scenario           | Events on its own timeline                                                      |
| ------ | -------- | ------------------ | ------------------------------------------------------------------------------- |
| 1      | stakes   | `fixed-reply-lost` | the fixed run from its first event up to the marker `done`, where step 4 starts |
| 2      | naive    | `naive-reply-lost` | the naive run from its first event up to the first charge                       |
| 3      | break    | `naive-reply-lost` | first charge, lost reply, timeout, retry, second charge, violation, end         |
| 4      | fix      | `fixed-reply-lost` | the last event of the fixed run; the scene already shows its one charge         |
| 5 to 9 | the rest | `fixed-reply-lost` | none: the scene keeps the fixed run's end                                       |

The toy's markers were written for one trace. With the stakes step on the fix scenario, it holds the fixed run up to `done`, where the fix step binds, so the learner sees the fixed run before the naive one and the fix step only cuts to its end. Binding the fix step to an earlier marker of the fixed run (`charged`, for example) would let it play the retry and the key's replay. That is a lesson-data change, outside this follow-up.

Without `plays`, a step would end where the next step's marker falls in its own trace, and that marker may belong to another part's story: the break step would stop before the second charge as soon as the fix step bound a marker the naive run also has. With `plays`, an author binds each part's steps to markers of that part's own scenario, and they do not cut each other.

**The current timeline.** The scene shows the end of step `p - 1` at position `p` (step 1 before any step played), so the current timeline is that step's. A seek that lands on another scenario's step, or a step that starts on one, first installs that timeline and draws its frame (a cut, never an animation between two runs), then sends `design` (`{ scenario, position }`) before its own `seek` or `step-start`. A step that starts on another scenario keeps that frame undrawn, because its staging draws the step's start over it in the same task, before anything paints; a staging that fails draws it (#234). Every part that reads `player.timeline` therefore sees the new one when it hears the usual event. The timeline track redraws its lanes and marks for the new run on `design` and keeps focus on the matching stop. The transcript lists each step from its own timeline, and the heading of the step where the design changes starts with "Now showing the fixed design."; a row's Show first moves to that step's scenario.

**Said once.** The polite live region starts the step's sentence with "Now showing the fixed design." (or the name that `designName` gives) when the scenario differs from the last one it announced. `designName` compares the first step that plays the scenario with the first fix step. A run that first plays before the fix is the naive design, also when an alternative keeps it. An alternative that first plays later, or that no step plays, has its own name. Any other run after the fix is a second run of the fixed design. A name that the lesson gives to the scenario replaces this rule (`design_names` of `lesson.json`, from the `## Designs` section of the steps file, P1-105). It is said once per change, however the boundary was crossed: Next, Back, the scrubber (which waits until it rests, A11Y-19), the timeline, or a shortcut key; a scrub across and back says nothing about the design. Announced violations are keyed by scenario and seq, so a violation of the naive run is announced once and again only after the learner goes back before it.

**Costs.** Each trace adds its timeline and frames in memory, built once at load: three toy traces build in a few milliseconds. The page carries each trace once. The default trace and the extra traces are compact JSON in data attributes, so no request is added and `check.ts` reads nothing new. `stepScenarios` is DOM-free and the site build imports it to choose which traces to embed, so the page and the player cannot disagree.

**Authoring rule for real lessons.** Bind each step to a marker of the scenario its part plays, in order within that scenario. The first step that plays a scenario opens its run at seq 0. In a design lesson that is the stakes step for the fix scenario, so the fix part's first marker decides how much of the fixed run the stakes step shows: put it early (for B1, where the keyed design first sees the request), and let the fix part play the key at work.

## Compatibility

- The public API above is version 0 of `@sda/player`, which is private to this repository until the first release. Until then a change may break callers, and must update every caller in the same pull request.
- From the first release: removing or renaming a call, an event, an error code or a field of `Frame`, `StepTransition`, `MotionSpec` or the scene types is a breaking change. Adding one is not. P0-24 to P0-29 and P0-21 build on this API.
- The player reads trace contract 1.x. It refuses another major version (`unsupported-version`), so P0-29 can fall back to the lesson's default trace (ADR-002 rule 7). It tolerates a newer minor version as described under Errors. The API adds nothing to the trace contract, so neither ADR changes.

## Checks

| Check                                                             | Where                                                                         |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Same trace gives an identical timeline                            | `test/scheduler.test.ts`                                                      |
| seek(N) equals play-to-N                                          | `test/scene.test.ts`                                                          |
| Unknown event kind is a typed error                               | `test/scheduler.test.ts`                                                      |
| Idle: no timer, frame callback or animation                       | `test/idle.test.ts`                                                           |
| Imports in Node with no DOM                                       | `test/node-import.test.ts`                                                    |
| No timer, `innerHTML`, inline style, storage                      | `test/source-rules.test.ts`, ESLint                                           |
| Motion constants equal the tokens                                 | `test/motion-tokens.test.ts` (tokens.md and `packages/tokens/src/motion.css`) |
| Currency table equals the engine's ISO 4217                       | `test/iso4217.test.ts`                                                        |
| Budgets, 100k-event load, malformed shapes                        | `test/budgets.test.ts`                                                        |
| `/core` type-checks without the DOM library                       | `tsconfig.core.json`                                                          |
| Script within 60 KB (first load) and 75 KB (all)                  | `pnpm budget:size` on the built page (P0-41, `docs/budgets.md`)               |
| Keys, setting, listeners, idle after pause, scrub, restart        | `test/transport/transport.test.ts`                                            |
| Key list equals the design language and this page                 | `test/transport/transport.test.ts`                                            |
| Card types, diff, checklist, prose as nodes                       | `test/card/card.test.ts`                                                      |
| Inspector rows equal the trace and the transcript                 | `test/inspect/view.test.ts`                                                   |
| Timeline lanes, bars, flags, counters, selection, element budget  | `test/timeline/timeline.test.ts`                                              |
| Node names, focus order, live regions, transcript, reduced driver | `test/a11y/a11y.test.ts`                                                      |
| Golden frames: toy, B1 and a faulted run                          | `test/render/golden.test.ts`                                                  |
| Part scenarios: step traces, design events, said once             | `test/scenarios.test.ts`                                                      |
| Each design review item                                           | `test/render/design.test.ts`                                                  |
| Theme blocks and constants match their source                     | `test/render/theme.test.ts`                                                   |
| Node string equals the patched DOM, any pair                      | `test/render/dom.test.ts`                                                     |
| Markup escaped, unsafe code points replaced                       | `test/render/dom.test.ts`                                                     |
| No `style=` or `<style` in any output                             | `test/render/rules.test.ts`                                                   |
| 10 nodes or 13 edges is `scale-limit`                             | `test/render/rules.test.ts`                                                   |

All of them run under `pnpm --filter player test`, which `make web` and CI run.
