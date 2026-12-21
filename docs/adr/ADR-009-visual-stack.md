# ADR-009: Visual stack: scene camera, motion accents and paper tokens

- **Status:** Accepted
- **Date:** 2026-12-12
- **Deciders:** Solution Architect (author), Product and Team Lead (decided the owner question under the [ADR-007](ADR-007-adopted-owner-defaults.md) delegation and countersigns this ADR), Motion and Visual Designer (design rules), Application Security Engineer (second key on `docs/adr/`)
- **Task:** none; batch 13 lane A2. Builds are P1-147, P1-148 and P1-149 in batch 14.
- **Review date:** 2027-06-12
- **Supersedes / Superseded by:** none. Amends the reading of [ADR-001](ADR-001-stack.md) point 3; reverses nothing in it.
- **Amendments:**
  - 2026-12-21 (P1-150): fills the open point "Whether Follow is on by default above 864 px". The design gate decided from the captures of the Live Rails prototype: Follow is on by default at every width, and its setting is stored ([`docs/design-language.md`](../design-language.md#scene-camera), CAM-6). The body allowed this without a new ADR.
  - 2026-12-21 (P1-150): fills the open point "Exact token values". The designer set them in [`docs/design-language/tokens.md`](../design-language/tokens.md#live-rails-values) with both contrast tables re-run. They are wider than the body foresaw: both themes are retuned, Vault included; the page takes the Paper surface; an accent, a mark and a plate colour are added under the existing contrast rules; and the "one elevation token" of point 4 is a solid offset plate with no blur, in place of a soft shadow. Themes stay Sheet and Vault, a theme still changes colour only (ID-21), and there is still no texture image.
  - 2026-12-21 (P1-150): records where the rules of points 3 and 4 now live, after the owner asked in batch 14 for a more appealing and more animated product and the Product and Team Lead adopted the Live Rails direction under the ADR-007 delegation. Point 3 said an accent never loops. MOT-7a keeps "no motion without a cause in the trace" and "a paused or finished scene is perfectly still", and allows a loop in three bounded places: flow dashes on a rail only while a packet travels on it and the transport plays, the home hero's trace loop, and the home page's lesson previews, the last two with a visible Pause control. The travelling chevrons of the body are replaced by a rail fill. Point 4 kept depth out of the scene. ID-1 and ID-24 keep every part of that (no filter, blur, gradient, glow, skew or projection; PERF-7 holds) and allow one thing: a second flat `rect` behind a node, the same plate the chrome uses. The automatic camera zoom stops at 1.3 inside the body's range of fit to 1.5 times fit (CAM-2), and P1-147 builds the camera without drag, pinch and the shared compare camera, which stay specified (CAM-15).
  - 2026-12-21 (P1-150): the Gantt timeline leaves the default lesson view and the player core, as its own script (TL-15), and its bytes pay for the new motion. This fills in how point 7 is kept: every budget in `tools/budget/budgets.json` is unchanged, the size plan is PERF-8 to PERF-10 of the design language, and no dependency of any kind is added (points 1 and 8 stand as written).
  - 2026-12-21 (P1-150): a note for the architecture gate. The README lets an amendment fill an open point or record where a rule now lives, and says a reversal needs a new ADR. The first, second and fourth lines above are of the first kind. The third narrows "never loops" and "no shadow in the scene" while keeping the limits those words protected (the trace as the only cause, stillness when paused, zero idle work, no filter). If the Solution Architect reads that as a reversal, the same text moves to a new ADR that supersedes points 3 and 4, and nothing else in this pull request changes.

## Context

The owner said JavaScript and other technologies may be used if Rust and WebAssembly alone would not give a beautiful design (owner, 2026-12-12). The question is whether the stack limits the design.

It does not. ADR-001 already puts all drawing in TypeScript, SVG and the Web Animations API (WAAPI); Rust computes the trace and draws nothing. A review of five reference sites found that the effects the owner values are a camera, motion on the active edge, arrival and failure accents, and a calm paper surface. None needs a new runtime. Four are blocked by rules in `docs/design-language.md` (ID-5, NEP-22, MOT-6, MOT-7) and one by a missing component: the player has no camera, so step focus, pan, zoom and fit are impossible today.

The binding constraint is the frame budget, not the size budget. The 60 KB player limit has room (the toy page is at 42.3 KB; the work below needs about 4 KB). The 1x frame row B1 is already over 8 ms on two of six runs (#201, #234). The idle budget of zero is the product's promise to locked-down bank laptops. Batch 13 ruling 6 deferred fit-to-view until the step camera had its own decision; this is that decision.

Source and verdicts: `plan/visual-stack-recommendation.md` of 2026-12-12, adopted by the Product and Team Lead.

## Decision

1. **The ADR-001 stack stays.** Scenes are SVG in the DOM, animated by WAAPI through the player's own driver. No animation library, canvas, WebGL, Lottie or audio enters the player or the site.
2. **A scene camera is added to the player** (rules below). It is view state, never lesson state.
3. **Motion may accent a cause** (limits below). The chevrons of a lit edge travel with the packet; an arrival and a drop each get one ring.
4. **Depth stays out of the scene.** ID-1 and PERF-7 hold in the scene: no shadow, gradient, filter, glow, skew or isometric projection. HTML chrome (step card, app pane, dialogs) may use one elevation token.
5. **Colour tokens may be retuned** toward a warmer Sheet canvas and a prose "Paper" surface, inside the existing contrast rules (PAL, ID-18 to ID-21). Themes stay Sheet and Vault and a theme changes colour only (ID-21). No texture image.
6. **Site pages may use CSS view transitions** as a progressive enhancement: no script, off under reduced motion, ignored where unsupported.
7. **Every budget in `tools/budget/budgets.json` is unchanged.** Each new effect has a reduced-motion form that loses no information (A11Y-5), runs outside the scene's commit frame and leaves the idle check clean.
8. **Dependencies.** A production dependency of the player or the site must carry a licence on the `deny.toml` allow-list, whatever its ecosystem.

### Camera rules

- **View state, never lesson state.** Zoom and pan are not in the trace, the URL fragment or the progress store. The automatic target is a pure function of the step: the focal region RSP-5 already defines. Same step, same camera, on every machine.
- **Mechanism.** One WAAPI transform on the scene's `<svg>` box inside a clipped viewport, driven by the existing driver, so it runs on the compositor. No `viewBox` tween: that needs a frame callback and repaints the whole scene each frame. If Chromium does not composite a transform on the `<svg>` box at our scene size, P1-147 falls back to a wrapper element.
- **Range.** Fit (the whole scene) to 1.5 times fit. It never zooms out past fit, so no text falls below 12 px (TYP-4).
- **Follow.** Below 864 px, where the scene is cropped, the camera follows the focal region, as RSP-6 and RSP-7 already require. At wider sizes a "Follow" control does the same; it is off by default and remembered in settings. The design gate may flip that default from captures, without a new ADR.
- **Inputs.** Drag pans. Pinch and Ctrl or Command plus wheel zoom; a plain wheel scrolls the page and never zooms. Double-click and `0` fit. `+` and `-` zoom and Shift plus arrows pan, so nothing needs a pointer (WCAG 2.1.1, 2.5.7). `F` stays the fault deck.
- **Reduced motion.** No automatic camera move above 864 px; below it, a cut (the table of A11Y-1). A manual zoom is a cut.
- **Frame rule.** The camera animation starts in the card's frame, never the scene's commit frame (batch 13 finding 7). The idle check stays clean with the camera at rest.

### Motion-accent limits

- Transform and opacity only. No filter, no stroke-dash animation (MOT-8 holds).
- Finite: each accent starts from a trace event, ends with its step and never loops. When the packet rests, the chevrons rest.
- At most 12 elements animating at once, counted with packets and rings. The worked case is two travelling packets, six chevrons and two rings, which is ten.
- Chevrons: the three chevrons of NEP-22 move along the route for the packet's travel time, then rest centred as today.
- Arrival ring: one ring at the receiving node, scale and opacity, `--ls-motion-quick`, `--ls-ease-arrive`, once.
- Drop mark: the failed twin of a dropped packet gets one ring in the failure role, once. No shake, no flash, no overshoot; MOT-6 keeps that sentence.
- Reduced motion: the still forms of today stay, and nothing that the motion said is lost.
- Idle loops, parallax, particles and glow stay forbidden.

### Token refresh and view transitions

- The Sheet canvas moves a few points warmer and the card stays white. The designer sets exact values; contrast tables are re-run in both themes. Vault is unchanged.
- A prose surface token for lesson text, so reading pages feel like paper and scenes like a ledger sheet.
- One elevation token (a soft shadow) for HTML chrome only, never inside the scene.
- Golden frames and captures are re-recorded after the change.
- View transitions use the CSS `@view-transition` rule between site pages and add no script.

### Design-language rules this relaxes

| Rule                 | Today                           | After this ADR                                                                                                                                                     |
| -------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| NEP-22               | Chevrons must not move          | They travel with the packet and then rest, as above                                                                                                                |
| MOT-6                | A failure never flashes         | Narrowly: one drop mark, a single ring in the failure role. Never a flash, shake or overshoot                                                                      |
| MOT-7                | No pulse                        | Reworded: no motion without a cause in the trace, and none that outlasts its step. One arrival ring is allowed. Loops, particles, parallax and glow stay forbidden |
| ID-5                 | Scale fixed at 0.72 to 1        | Superseded in effect by the camera range (fit to 1.5 times fit); the rule text is amended with the camera                                                          |
| ID-7, RSP-5 to RSP-7 | Crop and pan specified, unbuilt | Built by the camera with the same behaviour                                                                                                                        |

ID-1 (strict 2D, no shadow, no gradient) and PERF-7 (no filters) hold in the scene. The design-language edits themselves land in batch 13 lane B (P1-141), which also adds the key map (`0`, `+`, `-`, Shift plus arrows), the camera rules and the new tokens. This ADR changes no design-language text.

## Options considered

| Option                                             | For                                                                                           | Against                                                                                                                                                          | Verdict         |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Camera, accents, tokens, view transitions (chosen) | Gives step focus, a working narrow layout and a warmer page for about 4 KB and no new runtime | Camera state beside scene state; more captures                                                                                                                   | Adopt, batch 14 |
| Motion One or another WAAPI wrapper                | Familiar API                                                                                  | Wraps the API the driver already uses; 3 to 18 KB; a second timing model                                                                                         | Reject          |
| GSAP                                               | Rich timelines                                                                                | About 25 KB; its own ticker breaks the idle check; free of charge but not open source, so it cannot enter the `deny.toml` allow-list of an MIT repository        | Reject          |
| `viewBox` tween for the camera                     | Simple                                                                                        | Needs a frame callback and repaints the whole scene every frame                                                                                                  | Reject          |
| Isometric or 2.5D scene                            | Depth                                                                                         | Ledger tables and T-accounts read worse at an angle; every icon, glyph, routing rule (NEP-18) and golden frame is redrawn; text is skewed or counter-transformed | Reject          |
| Canvas or WebGL ambience layer                     | Atmosphere                                                                                    | A render loop, so idle is no longer zero; a second accessibility story; breaks ID-4 and PERF-7                                                                   | Reject          |
| Lottie or video                                    | Polished clips                                                                                | 60 KB or more of runtime; not driven by the trace or tokens; no fault injection or compare; ADR-001 already rejects it                                           | Reject          |
| Sound                                              | Feedback                                                                                      | Learners are in open offices and on calls; needs a gesture, a mute control, captions and bytes                                                                   | Reject          |
| Shadow, gradient or glow inside the scene          | Depth cue                                                                                     | Filters cost paint time on every step; state would start to lean on decoration                                                                                   | Reject          |
| Raise the 60 KB or 8 ms limits                     | Room                                                                                          | Not needed; the limits are the product's promise                                                                                                                 | Reject          |

## Consequences

- Easier: step focus, readable store tables on a laptop, a working narrow layout, a livelier active edge, a warmer page. All at about 4 KB (about 3 KB camera, about 1 KB accents) and no new runtime.
- Harder: camera state beside scene state; pointer and key handling in the player; more captures (zoomed, followed, fitted) in both themes and in reduced motion; golden frames and contrast tables re-recorded after the token change.
- Risk: the 1x frame row. P1-147 and P1-148 start only while the 1x frame rows are no worse than their baselines, and each must leave them no worse.
- Follow-up: batch 13 lane B amends the design language. Batch 14 builds P1-147 (scene camera), P1-148 (motion accents) and P1-149 (paper tokens and view transitions), after P0-43 slice 2. Gauges, the metric strip, latency badges and touched rows need no decision and are scheduled as ordinary tasks.

## Compatibility

Nothing in the trace contract, the WASM ABI or the lesson formats changes. Existing lessons render the same until the batch 14 builds land. The token refresh re-records golden frames and captures; that happens in P1-149, not here.

## Open points

- Whether "Follow" is on by default above 864 px: the design gate decides from captures.
- Whether Chromium composites a transform on the `<svg>` box at our scene size: P1-147 measures first.
- Exact token values: the designer, in P1-149, under the existing contrast rules.

## Gates

- Status is Accepted under the ADR-007 delegation: the owner question was decided by the Product and Team Lead.
- `docs/adr/` is a sensitive path (ASP-35): two keys, Maintainer and Application Security Engineer.
- This ADR is filed by the Solution Architect persona as author. The README then requires the Product and Team Lead to review, so the Product and Team Lead countersign applies, and the Principal Software Engineer gives peer review.
