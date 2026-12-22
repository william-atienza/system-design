# ADR-010: Live Rails visual rules: bounded loops, the plate and retuned themes

- **Status:** Accepted
- **Date:** 2026-12-21
- **Deciders:** Motion and Visual Designer (author), Product and Team Lead (adopted the Live Rails direction under the [ADR-007](ADR-007-adopted-owner-defaults.md) delegation), Solution Architect (architecture gate), Application Security Engineer (second key on `docs/adr/`)
- **Task:** P1-150
- **Review date:** 2027-06-21
- **Supersedes / Superseded by:** Supersedes [ADR-009](ADR-009-visual-stack.md) in part: point 3 and its motion-accent limits on loops and travelling chevrons, point 4, and in point 5 and "Token refresh" the limits on Vault and on the elevation token. The rest of ADR-009 stands.
- **Amendments:** none (dated lines only; see README)

## Context

In batch 14 the owner asked for a more appealing and more animated product. The flat sheet of ADR-009 read as a wireframe. The Product and Team Lead adopted the Live Rails direction under the ADR-007 delegation. The redesign specification is `batch14/design/redesign-spec.md` in the project files, rules LR-1 to LR-92.

Live Rails changes four decisions of ADR-009:

| ADR-009 as accepted                                                                  | Live Rails                                       |
| ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Motion limits: each accent "never loops"; idle loops stay forbidden                  | Flow dashes, the home hero and the previews loop |
| Point 4: no shadow in the scene; the options table rejects a shadow inside the scene | A solid offset plate behind a node               |
| "One elevation token (a soft shadow) for HTML chrome only, never inside the scene"   | A hard plate, in chrome and in the scene         |
| "Vault is unchanged"                                                                 | Vault is retuned                                 |

The ADR README says that an amendment never reverses a decision. These are reversals, so they need this ADR.

The constraints of ADR-009 stay: the 1x frame budget, the idle budget of zero and the 60 KB page limit.

## Decision

1. **A loop is allowed in exactly three places.** (a) Flow dashes on a rail, only while a packet travels on it and the transport plays. (b) The trace loop of the home hero. (c) The lesson previews of the home page. The hero and the previews have a visible Pause control. Inside a lesson scene the trace stays the only cause of motion, and a paused or finished scene is perfectly still. The rail fill replaces the travelling chevrons.
2. **The one depth cue is a solid offset plate with no blur**, in a scene and in chrome. In a scene it is a second flat `rect`. Filters, blur, gradients, glow, skew and projection stay forbidden, and PERF-7 holds.
3. **Both themes may be retuned**, and an accent, a mark and a plate colour are added, under the existing contrast rules. A theme still changes colour only (ID-21), and there is no texture image.
4. **The Gantt timeline leaves the default lesson view and the player core.** Every budget in `tools/budget/budgets.json` is unchanged and no dependency is added.

The rules are in [`docs/design-language.md`](../design-language.md#amendments-of-2026-12-21-live-rails): MOT-7a for the loops, ID-1 and ID-24 for the plate, ID-22 to ID-27 and PAL-17 to PAL-19 for the themes and the new colours, TL-15 for the timeline, and PERF-8 to PERF-10 for the size plan. The values are in [`docs/design-language/tokens.md`](../design-language/tokens.md#live-rails-values).

## Options considered

| Option                                        | For                                                                                 | Against                                                                                       | Verdict |
| --------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------- |
| The four rules above (chosen)                 | The product looks alive; the trace stays the only cause of motion in a lesson scene | Golden frames and captures are recorded again; three loops to keep inside their bounds        | Adopt   |
| Keep ADR-009 as it is                         | No new rule; no frames recorded again                                               | Does not answer the owner's request: the flat sheet read as a wireframe                       | Reject  |
| Loops or blurred shadows without these bounds | More freedom for the designer                                                       | An idle loop breaks the idle budget of zero; a filter costs paint time on every step (PERF-7) | Reject  |

## Consequences

- Easier: a message is seen on its rail; a node stands off the sheet; the home page shows real lessons in motion.
- Harder: each loop needs a test that it stops (paused, at rest, off-screen, in a hidden tab). Golden frames and captures are recorded again after P1-149 and P1-151.
- Risk: the 1x frame rows. P1-148 removes the node bump first and the flow dashes second if a row gets worse (MOT-19).
- Follow-up: P1-139, P1-148, P1-149, P1-151 and P1-152 build these rules.

## Compatibility

Nothing in the trace contract, the WASM ABI or the lesson formats changes. Each design-language rule names the task that builds it, and the earlier form holds until that task merges. The parts of ADR-009 that this ADR does not name stay in force: the stack, the camera, the limits to transform and opacity, the cap of 12 animating elements, view transitions, the budgets and the dependency rule.

## Open points

- Whether the node bump and the flow dashes hold the 1x frame rows: P1-148 measures.
- Whether the timeline split frees 3,500 B: P1-152 measures first.

## Gates

- Status is Accepted under the ADR-007 delegation: the Product and Team Lead adopted the direction, and the Solution Architect accepted the design in the review of pull request 286.
- `docs/adr/` is a sensitive path (ASP-35): two keys, Maintainer and Application Security Engineer.
- The author is the Motion and Visual Designer, so the Solution Architect passes the architecture gate.
