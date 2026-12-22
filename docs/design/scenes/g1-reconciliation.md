# G1 Reconciliation: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice G1, single view and compare view.

This page fixes where each actor of the G1 lesson sits, and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/g1-reconciliation/`](../../../lessons/g1-reconciliation/), in the same pull request: 18 steps and five golden traces.
- The reconciliation model (P1-09, `crates/sim-models/src/reconciliation.rs` on `main`, `reconciliation::MARKERS`) and its note, [`docs/models/reconciliation.md`](../../models/reconciliation.md).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md).

The positions, the zone rules, the chip words, the packet labels, the accessible names, the order badges and the measured counts on this page are the renderer's. The renderer of `main` at 37fcc99 drew each step from the five golden traces. See [Verification](#verification) for what was captured and what was not.

## The scene at a glance

```text
x:   0     200       400       624        840              1200
                                                         SERVICES
y184            [ Payments service ]   [ Reconciler ]
                  |    |                     ^        rule y = 232
          .-------'    |                     :               DATA
y360 [ Ledger ]        |     [ Breaks ]      :
       Dr   Cr         |                     :        rule y = 488
                       '-------------------. :   EXTERNAL PARTIES
y552                                   [ Payment processor ]
```

Five nodes, three rails, three trust zones. The payments service and its ledger are on the left. The processor and the reconciler are in one column on the right, and the statement rail between them is straight. Breaks is beside that rail. The scene has no node for the auditor: see [Names](#names).

The lesson needs three pictures that a viewer understands without the card:

| Picture                         | Where                    | What the viewer sees                                                                                                             |
| ------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| A difference with no record     | `three-faults`, `hidden` | Ledger shows `119.50 EUR` beside postings of `120.00 EUR`. Breaks gets no row for `in-1`. The second row of the strip is a cross |
| A difference that is a row      | `mismatch`, `duplicate`  | Breaks gets the row `in-1` with `0.50 EUR`, then the row `in-3` with `120.00 EUR`. Ledger gets a `suspense` line                 |
| A late line that clears its row | `day-1-close`, `cleared` | The row `in-2` says `missing-in-statement`. A `LINE` arrives on day 2, and the row changes to `timing-difference`                |

## Names

| Actor id     | Name on the node  | What it shows                               | Why this name                                                              |
| ------------ | ----------------- | ------------------------------------------- | -------------------------------------------------------------------------- |
| `payments`   | Payments service  | The service that collects the payments      | The R1 name (RP-1)                                                         |
| `ledger`     | Ledger            | The journal entries of the payments service | It shows `Dr` and `Cr` (ST-12). The cards say "the ledger"                 |
| `processor`  | Payment processor | The external firm that takes and pays money | The cards say "payment processor", then "the processor". No product name   |
| `reconciler` | Reconciler        | The job that matches lines, and its state   | The cards say "the reconciler"                                             |
| `breaks`     | Breaks            | One row for each break                      | A table has the name of its rows (ST-13). The cards say "the breaks table" |

Actor ids are the model's (ST-14).

- **No node for the auditor.** The model has no auditor, and no event names one. So no step can light such a node: it is dimmed in each step, and it reads as a part that is off. No rule asks for it. The card `evidence` names the auditor, and its card kind, EVIDENCE, is the cue.
- **"Line" and "posting".** In the cards, a "line" is a `LINE` of the statement only, and a "posting" is one entry in Ledger. On this page, "a line of Ledger" is one row of the T-account (NEP-10). A "break" is a row of Breaks.
- **"Difference".** The cards say "difference". The table says DISCREPANCY, which is the model's field. See [Requests](#requests-to-other-tasks), item 1.

## Layout on the 1200 by 675 grid

### Two columns, and why

The reconciliation model has no app, no API gateway and no core banking. It has two rails that cross the Data zone: `collect` down to the processor, and the statement up to the reconciler. Each needs its own x, clear of both tables.

- The widths, left to right: Ledger (24 to 376), the collect rail (x 400), Breaks (448 to 800), the statement rail (x 840) and its tag rows (to x 1120). No other order of these five fits in 1200 px.
- Payments service is at x 400, not at its R1 place (648, 184). It keeps its row, y 184. The R1 page records this as RP-35 (RP-12).
- The row of Mobile app stays empty (RP-2). The Services rule is not drawn, because Services is the first zone with a box. Its label is at the top of the scene.
- The statement rail is 40 px right of Breaks. A `LINE` at rest starts 31 px left of its rail, so it stays 9 px clear of the table.
- The statement rail is at x 840, not farther right. At scale 0.72 the tag row of a `LINE` (an amount and a key) reaches x 1120, and the tag of a `COL` at rest reaches x 982. The label `EXTERNAL PARTIES` starts at x 1008.

### Zones

| Zone             | Actors                       | Band (ID-11)      | Zone rule at y | Label (ID-12)                     |
| ---------------- | ---------------------------- | ----------------- | -------------- | --------------------------------- |
| Services         | Payments service, Reconciler | first: no fill    | none           | `SERVICES`, right edge at x 1188  |
| Data             | Ledger, Breaks               | second: band fill | 232            | `DATA`, baseline 18 px under rule |
| External parties | Payment processor            | third: no fill    | 488            | `EXTERNAL PARTIES`, as above      |

- Vertical budget (ST-8): 32 + 64 + 192 + 96 + 48 × 2 = 480, under 651. The empty row of the app adds 120.
- The two rules are at the same y in each of the five runs. Ledger has four lines in each run, and the processor does not change.
- The Customer zone and the Edge zone are not drawn: the model has no actor for them.

### Actors

| Actor id     | Name              | Icon               | Zone     | Kind (from the trace)        | Centre x, y | Box: x range, y range           |
| ------------ | ----------------- | ------------------ | -------- | ---------------------------- | ----------- | ------------------------------- |
| `payments`   | Payments service  | `payments-service` | services | `service`: node              | 400, 184    | 264 to 536, 152 to 216          |
| `reconciler` | Reconciler        | `worker`           | services | `service`: node              | 840, 184    | 704 to 976, 152 to 216          |
| `ledger`     | Ledger            | `ledger`           | data     | `ledger`: T-account, 4 lines | 200, 360    | 24 to 376, 264 to 456           |
| `breaks`     | Breaks            | `database`         | data     | `store`: table, 0 to 3 rows  | 624, 360    | 448 to 800, 276 to 444 (3 rows) |
| `processor`  | Payment processor | `acquirer`         | external | `external`: node             | 840, 552    | 704 to 976, 520 to 584          |

Checks:

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4).
- Zone spacing (ID-10): 48 px between Payments service and Ledger, and 64 px between Ledger and Payment processor.
- Breaks has 0 rows in the good-day run and in the run with no reconciliation, 2 rows in the tolerance run and 3 rows in the fix. Its box is 120, 144 or 168 px high. The script needs 3 rows at most, under the limit of 4 (ST-7).
- Breaks is beside the statement rail and under no box (ST-17). The reconciler writes it and Ledger in place, so neither has an edge from the reconciler.
- `sdc check` accepts the block: SDC090 to SDC095 report nothing in any of the five runs.
- The icons are the nearest existing ones (ST-26). See [Requests](#requests-to-other-tasks), item 3.

### Edges

| Order | Edge id                   | Route (scene px)                                        | Length | Carries            | Latency | Travel time (MOT-2) |
| ----- | ------------------------- | ------------------------------------------------------- | ------ | ------------------ | ------- | ------------------- |
| 1     | `payments-to-processor`   | x 400 from y 216 to 504; y 504 to x 840; x 840 to y 520 | 744    | `collect`, `amend` | 20 ms   | 360 ms              |
| 2     | `payments-to-ledger`      | x 400 from y 216 to 248; y 248 to x 200; x 200 to y 264 | 248    | `book`             | 20 ms   | 360 ms              |
| 3     | `processor-to-reconciler` | x 840, y 520 to 216                                     | 304    | `line`, `fee-line` | 20 ms   | 360 ms              |

- Rails 1 and 2 are `sync`: a bed and a solid line. Rail 3 is `async`, a dashed line (NEP-16): a statement is a file that the processor sends later, and it has no reply.
- No two edges join the same two nodes, so no rail is shifted (ST-16). Rails 1 and 2 leave one port and share their first 32 px (NEP-18, rule 5).
- **The late payment.** The `COL` of payment 2 takes 1,220 ms. Its travel time is 900 ms, the most that MOT-2 gives. It goes to the midpoint of its rail, at 484, 504, and rests there until its `receive` (MOT-15). That `receive` is in `hidden` in the tolerance run, and in `day-1-close` in the fix.
- **The second copy.** The second `receive` of the `COL` of payment 3 has `duplicate`. The renderer draws that copy as a ghost: a dashed outline.
- **The fault message.** The `AME` of payment 1 has `injected`, so it carries the `INJECTED` tag (FLT-5).
- `collect`, `book` and `amend` carry an amount, so their packets have one tag. `line` and `fee-line` carry an amount and a key (`d1-1`), so they have two.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element         | Where in G1                                                                                                                       | Rule                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Packet labels   | `COL` (`collect`), `BOOK` (`book`), `LINE` (`line`), `AME` (`amend`), `FL` (`fee-line`). Five ops, five labels: no clash (SDC095) | NEP-24, NEP-25        |
| T-account       | ACCOUNT, Dr, Cr. Ledger: 2 lines for each posting, 4 lines shown, then `+2` to `+10` (`+18` in the gross run)                     | NEP-10, NEP-13        |
| Touched lines   | The lines of a new posting take the mark fill and the tick, for that step                                                         | NEP-15, NEP-15a       |
| Breaks table    | KEY, STATUS, DISCREPANCY. The key is the reference of the payment: `in-1`                                                         | NEP-10, K-7           |
| Reconciler chip | `PROCESSING` after the day-1 close, `DONE` after the day-2 close                                                                  | NEP-7a, K-10          |
| Invariant strip | Two rows. The first counts lines and has no gauge. The second is money                                                            | INV-3, INV-11, INV-12 |
| Amount tag      | `120.00 EUR` or `119.50 EUR` on each packet                                                                                       | MON-1                 |
| Key tag         | `k:d1-1` to `k:d2-1` on `LINE`, with one pattern for each key. No table shows these keys                                          | MON-5                 |

### State words and colour roles

| Word                      | On         | Role today | Cue                               |
| ------------------------- | ---------- | ---------- | --------------------------------- |
| `processing`              | Reconciler | In-flight  | The chevron, and the word         |
| `done`                    | Reconciler | Success    | The tick, and the word            |
| The six break class names | Breaks     | none: ink  | The word in STATUS, with no glyph |

- The reconciler is `waiting` until the day-1 close, and the model sends no event for that word. So Reconciler has no chip while it posts the day-1 lines. See [Known gaps](#known-gaps), item 5.
- A break class is a row status, not a state of a node, so it lights no state colour. A step lights at most In-flight and Success (PAL-8).

## Designs and runs

| Scenario                         | Played by                                                   | Variant and numbers                   | Events | Markers, in trace order                                                                                                                                                            |
| -------------------------------- | ----------------------------------------------------------- | ------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tolerance-good-day`             | stakes, naive                                               | tolerance of 1.00 EUR, no fault       | 36     | `start`, `booked`, `statement`, `matched`, `cut-off`, `next-statement`, `done`                                                                                                     |
| `tolerance-three-faults`         | break                                                       | tolerance of 1.00 EUR                 | 49     | `start`, `booked`, `statement`, `matched`, `tolerated`, `suspense`, `duplicate`, `cut-off`, `missing-in-statement`, `timing-difference`, `cleared`, `next-statement`, `done`       |
| `zero-tolerance-three-faults`    | fix, alternatives, trade-offs, when-not, compliance, decide | zero tolerance                        | 48     | `start`, `booked`, `statement`, `amount-mismatch`, `matched`, `suspense`, `duplicate`, `cut-off`, `missing-in-statement`, `timing-difference`, `cleared`, `next-statement`, `done` |
| `no-reconciliation-three-faults` | compare mode only (the first alternative)                   | no one reads the statement            | 41     | `start`, `booked`, `statement`, `unread`, `cut-off`, `next-statement`                                                                                                              |
| `gross-three-faults`             | compare mode only (the second alternative)                  | zero tolerance, fee lines of 1.00 EUR | 64     | As the fix                                                                                                                                                                         |

- Each run has three payments of 120.00 EUR, one each 100 ms. Day 1 closes at 1,000 ms and day 2 at 2,000 ms.
- The four runs with faults have the same three faults. An `amend` message changes payment 1 to 119.50 EUR at the processor. The `collect` of payment 2 arrives 1,200 ms late, after the day-1 close. The `collect` of payment 3 arrives twice.
- **What each run proves.** The cards give each design only what its run shows.

| Run                              | Payment 1: 0.50 EUR less        | Payment 2: late                                      | Payment 3: twice            | Second row of the strip at the end |
| -------------------------------- | ------------------------------- | ---------------------------------------------------- | --------------------------- | ---------------------------------- |
| `tolerance-three-faults`         | no row                          | row `missing-in-statement`, then `timing-difference` | row `duplicate`, 120.00 EUR | Violated: 0.50 EUR                 |
| `zero-tolerance-three-faults`    | row `amount-mismatch`, 0.50 EUR | as above                                             | as above                    | Holds                              |
| `no-reconciliation-three-faults` | no row                          | no row                                               | no row                      | Violated: 360.00 EUR               |
| `gross-three-faults`             | row `amount-mismatch`, 0.50 EUR | as above                                             | as above                    | Holds                              |

- In the fix, two open rows explain the money that stays: 0.50 EUR in `rail-clearing` and 120.00 EUR in `suspense`. So the second row of the strip holds.
- `net` and `gross` in this model say how the processor takes its fee. They do not name settlement between banks. The card `alt-gross-settlement` says so.
- The gross run has a fee of 1.00 EUR, and the fix has no fee. So that pair shows the form of a gross statement, and not a difference in what the reconciler finds.

## Complexity counts

| Budget                           | Limit | G1, single view                                                   | How measured                                                                            |
| -------------------------------- | ----- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Nodes                            | 9     | 5                                                                 | Count                                                                                   |
| Edges                            | 12    | 3                                                                 | Count                                                                                   |
| SVG elements, still frame        | 400   | 107 (`stakes`) to 195 (reduced motion, `three-faults`)            | The renderer of `main`: the end frame of each step, both motion modes, scale 1 and 0.72 |
| SVG elements, while a step plays | 400   | 208 at most (`three-faults`, `zero-tolerance`)                    | The renderer of `main`: `stageTree` of each step, as `tools/budget/scene.mjs` counts    |
| Elements animating at once       | 12    | 3 at most                                                         | The renderer of `main`: `motionSpecs` of each step, as `tools/budget/scene.mjs` counts  |
| Packets visible                  | 4     | 4 at rest in reduced motion                                       | The end frames                                                                          |
| Packets travelling               | 2     | 1 in each step of each of the five runs                           | The renderer of `main`: the `travel` intents of each step. See the note below           |
| State colours lit at once        | 3     | 2 at most: In-flight and Success                                  | The [per-step table](#per-step-table)                                                   |
| Distinct keys                    | 4     | 4 in the fix (`d1-1`, `d1-2`, `d1-3`, `d2-1`); 8 in the gross run | The traces. See [Known gaps](#known-gaps), item 7                                       |

- Compare mode draws two scenes. The largest scene is 198 elements, the gross run in reduced motion. The limit of 400 applies to each scene (CMP-10).
- The limit of MOT-13 applies to the page in compare mode: two scenes animate 6 elements at most.
- On a phone the counts are those of the single view. The camera adds one animated element: 4 at most.
- **One packet travels at a time.** The model sends three `line` at 1,000 ms, and six in the gross run. The scheduler gives each `travel` its own time: a `LINE` leaves after the one before it stops. The count is 1 for the single view and for each run on all 18 steps (MOT-4, NEP-32).
- The counts are those of the renderer of `main` at 37fcc99. The wiring task must measure them again on its own commit (ST-39).

## Per-step table

How to read it:

- **Events.** A step holds the events from its marker up to the next step's marker in the same run (the `partition` rule of `packages/player/src/scheduler/timeline.ts`). The first step of each run opens at the run's first event (ST-27). A step whose marker is already used holds no events: it is a still (ST-29).
- **Focal element.** The change that the card names. Everything that the step did not change is dimmed (PAL-11).
- **Invariant strip.** The state at the end of the step, for "Every statement line is matched or classified" (L) and "No unexplained money in clearing or suspense" (N).

| #   | Step                     | Part, scenario                     | Marker, events                | Shows, in order                                                                                                                                                                                                                                             | Focal element                            | Motion token                              | State colours      | Invariant strip                 |
| --- | ------------------------ | ---------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------- | ------------------ | ------------------------------- |
| 1   | `stakes`                 | stakes, `tolerance-good-day`       | `start`, 0 to 19              | Three times: `COL` to the processor and `BOOK` to Ledger, then two lines, Dr `rail clearing` and Cr `merchant wallet`                                                                                                                                       | The lines `rail clearing` in Ledger      | 360 ms travel, `--ls-ease-travel`         | In-flight          | Both hold                       |
| 2   | `good-day`               | naive, `tolerance-good-day`        | `statement`, 20 to 35         | Three `LINE` up to the reconciler. For each: two lines, Dr `settlement bank` and Cr `rail clearing`. Reconciler `PROCESSING`, then `DONE`. Breaks has no row                                                                                                | The `LINE` packets, then the chip `DONE` | 360 ms travel; chip `--ls-motion-instant` | In-flight, Success | (Both hold)                     |
| 3   | `three-faults`           | break, `tolerance-three-faults`    | `start`, 0 to 27              | The run starts again. `AME` with `INJECTED`. `COL` and `BOOK` of payment 1. The `COL` of payment 2 rests at its midpoint; its `BOOK` arrives. `COL` of payment 3 and its ghost copy; `BOOK`. Three `LINE` leave. The first arrives: two lines of 119.50 EUR | The lines of 119.50 EUR in Ledger        | As step 1; 900 ms for the late `COL`      | In-flight          | Both hold                       |
| 4   | `hidden`                 | break, `tolerance-three-faults`    | `tolerated`, 28 to 48         | Row N changes to a cross. `LINE` 2 and 3 arrive: two lines for each, the second with `suspense`. Row `in-3`. `PROCESSING`. Row `in-2`. The late `COL` arrives. The day-2 `LINE`: two lines, and row `in-2` changes. `DONE`                                  | Row N of the strip, then the rows        | Strip `--ls-motion-quick`; 360 ms travel  | In-flight, Success | N: violated, 0.50 EUR. L: holds |
| 5   | `zero-tolerance`         | fix, `zero-tolerance-three-faults` | `statement`, 0 to 27          | The run starts again. As step 3, event for event                                                                                                                                                                                                            | The lines of 119.50 EUR in Ledger        | As step 3                                 | In-flight          | Both hold                       |
| 6   | `mismatch`               | fix, `zero-tolerance-three-faults` | `amount-mismatch`, 28 to 32   | Row `in-1`: `amount-mismatch`, `0.50 EUR`. `LINE` 2 arrives: two lines of 120.00 EUR. `LINE` 3 arrives                                                                                                                                                      | The row `in-1`                           | Row `--ls-motion-quick`                   | In-flight          | (Both hold)                     |
| 7   | `duplicate`              | fix, `zero-tolerance-three-faults` | `suspense`, 33 to 35          | Two lines: Dr `settlement bank`, Cr `suspense`, 120.00 EUR. Row `in-3`: `duplicate`, `120.00 EUR`                                                                                                                                                           | The line `suspense`, then the row `in-3` | Row `--ls-motion-quick`                   | none               | (Both hold)                     |
| 8   | `day-1-close`            | fix, `zero-tolerance-three-faults` | `cut-off`, 36 to 43           | Reconciler `PROCESSING`. Row `in-2`: `missing-in-statement`, `120.00 EUR`. The late `COL` arrives at the processor. The day-2 `LINE` goes up: two lines of 120.00 EUR                                                                                       | The row `in-2`                           | Chip `--ls-motion-instant`; 360 ms travel | In-flight          | (Both hold)                     |
| 9   | `cleared`                | fix, `zero-tolerance-three-faults` | `timing-difference`, 44 to 47 | Row `in-2`: the status changes to `timing-difference`. Reconciler `DONE`                                                                                                                                                                                    | The row `in-2`                           | Row `--ls-motion-quick`; chip instant     | Success            | (Both hold)                     |
| 10  | `alt-no-reconciliation`  | alternatives, the fix run          | `cut-off`, none               | Still: the last frame of step 9                                                                                                                                                                                                                             | The card                                 | none                                      | Success            | Both hold                       |
| 11  | `alt-gross-settlement`   | alternatives, the fix run          | `cut-off`, none               | Still, as step 10                                                                                                                                                                                                                                           | The card                                 | none                                      | Success            | As step 10                      |
| 12  | `costs`                  | trade-offs, the fix run            | `cut-off`, none               | Still, as step 10                                                                                                                                                                                                                                           | The card                                 | none                                      | Success            | As step 10                      |
| 13  | `when-not`               | when-not, the fix run              | `cut-off`, none               | Still, as step 10                                                                                                                                                                                                                                           | The card                                 | none                                      | Success            | As step 10                      |
| 14  | `evidence`               | compliance, the fix run            | `cut-off`, none               | Still, as step 10. The card names Breaks                                                                                                                                                                                                                    | The card; Breaks on a phone              | none                                      | Success            | As step 10                      |
| 15  | `rules`                  | compliance, the fix run            | `cut-off`, none               | Still, as step 10                                                                                                                                                                                                                                           | The card                                 | none                                      | Success            | As step 10                      |
| 16  | `decide-small-tolerance` | decide, the fix run                | `cut-off`, none               | Still, as step 10                                                                                                                                                                                                                                           | The card                                 | none                                      | Success            | As step 10                      |
| 17  | `decide-no-line`         | decide, the fix run                | `cut-off`, none               | Still, as step 10                                                                                                                                                                                                                                           | The card                                 | none                                      | Success            | As step 10                      |
| 18  | `decide-no-reply`        | decide, the fix run                | `cut-off`, none               | Still, as step 10                                                                                                                                                                                                                                           | The card                                 | none                                      | Success            | As step 10                      |

Notes on the table:

- **Each step binds a marker of `reconciliation::MARKERS`.** The steps use `start`, `statement`, `tolerated`, `amount-mismatch`, `suspense`, `cut-off` and `timing-difference`. `duplicate`, `missing-in-statement` and `cleared` are inside the steps `duplicate`, `day-1-close` and `cleared`.
- **The three predict questions.** Steps 3 and 5 end with the two lines of 119.50 EUR, which each design posts. The record, or no record, comes in steps 4 and 6. Step 8 ends with the day-2 lines in Ledger and the row `in-2` not changed: step 9 clears it, and two rows stay open. In each, the frame shows nothing of the answer.
- **No question asks for what step 4 showed.** Step 4 shows the row `duplicate` and the late line that clears its row. So the two questions of the fix ask for what the break run cannot show: the row of 0.50 EUR, and the two rows that stay open at the end.
- **Steps 3 and 5 are the same 28 events.** Each design posts line 1 as the processor paid it. The designs differ from event 28.
- **Each playing step ends with no packet on its way**, but for the late `COL`, and for `LINE` 2 and 3 at the end of steps 3 and 5. Those rest at a midpoint by MOT-15.
- **Step 4 has 21 events and two days.** It is the rest of the break run. The script keeps it as one step. Its card gives the order: line 1 with no record, then the duplicate, then the late line. The fix shows the same events step by step.
- **Step 7 lights no state colour.** It has no message and no chip change: two marked lines and one marked row.
- **Row L holds in each step of the three designs that read the statement.** Compare mode shows the difference in row N, and in both rows for the run with no reconciliation.

### Rebinding requests

The script's bindings are kept. No step needs a new marker to be wired.

| Step                             | Marker today         | Asked for                                 | Why                                                                   |
| -------------------------------- | -------------------- | ----------------------------------------- | --------------------------------------------------------------------- |
| `three-faults`, `zero-tolerance` | `start`, `statement` | A marker on the first `line` that arrives | The step then divides: the three faults, then the statement           |
| `day-1-close`                    | `cut-off`            | A marker on the first day-2 `line`        | The step then divides: the row at the day-1 close, then the late line |

## Reduced motion

In reduced motion nothing changes position, and no animation is longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, with order badges, lit rails and the step's packets at rest. The camera does not move by itself at 864 px and wider (CAM-10).

| Step                             | Order badges (A11Y-3)                                                                       | Still frame                                                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `stakes`                         | 1 `COL`, 2 `BOOK`, 3 `COL`, 4 `BOOK`, 5 `COL`, 6 `BOOK`                                     | Both rails from the service lit. The four latest packets rest: two `COL` at the processor, two `BOOK` at Ledger. Four marked lines, `+2` |
| `good-day`                       | 1, 2, 3 `LINE`                                                                              | The statement rail lit. Three `LINE` at rest under Reconciler. `DONE`. Four marked lines, `+8`. Breaks: the header only                  |
| `three-faults`, `zero-tolerance` | 1 `AME`, 2 `COL`, 3 `BOOK`, 4 `COL`, 5 `BOOK`, 6 `COL`, 7 `BOOK`, 8 `COL`; 9, 10, 11 `LINE` | The late `COL` at its midpoint, the ghost `COL` at the processor, two `LINE` at one midpoint of their rail. Four marked lines, `+4`      |
| `hidden`                         | 1 `LINE`                                                                                    | Rows `in-3` and `in-2`, both marked. Three `LINE` at rest under Reconciler, the late `COL` at the processor. `DONE`                      |
| `mismatch`                       | none                                                                                        | Row `in-1`, marked. Two `LINE` at rest under Reconciler, the late `COL` at its midpoint. Two marked lines of 120.00 EUR                  |
| `duplicate`                      | none                                                                                        | Rows `in-1` and `in-3`; `in-3` marked. Two marked lines: `settlement bank` and `suspense`                                                |
| `day-1-close`                    | 1 `LINE`                                                                                    | Three rows; `in-2` marked. `PROCESSING`. The late `COL` at the processor, the `LINE` under Reconciler                                    |
| `cleared`                        | none                                                                                        | Three rows; `in-2` marked, with `timing-differ…`. `DONE`                                                                                 |
| The stills                       | none                                                                                        | The last frame of the fix run                                                                                                            |

- Nothing that the lesson teaches needs motion (A11Y-5): each result is a row, a line in Ledger or a chip word. The order is in the badges and in the card.
- **More than four messages.** `stakes` has six messages, and `three-faults` and `zero-tolerance` have eleven. The four latest packets stay at rest (NEP-32). Each message keeps its order badge.
- A late packet has no order badge in the step of its `receive`: its `send` is in an earlier step.

### Known gaps

1. **The class names are cut, and the lesson teaches the class names.** At scale 1, STATUS shows `amount-mismat…`, `missing-in-st…` and `timing-differ…`. At scale 0.72 it shows eight letters: `amount-m…`, `missing-…` and `timing-d…`. NEP-13 allows the cut: the full word is in the transcript and in the name of the row, and the cards name each class. The third picture of this page still fails its own test, so short status words are a condition of the wiring. See [Requests](#requests-to-other-tasks), item 1.
2. **`resolution` has no column.** A table shows the key, the status and the first money field (K-7). So `open` and `cleared` are in the name of the row and in the card only. In `cleared`, the scene shows the change of the status alone.
3. **The scene has no auditor.** `evidence` is a still, and nothing in the scene changes for it. The card carries that step, and the camera shows Breaks on a phone.
4. **Two `LINE` at one point.** At the end of `three-faults` and `zero-tolerance`, `LINE` 2 and 3 rest at one midpoint of the statement rail (x 840, y 368), so one shows. The rule of A11Y-33 applies to packets at rest at an end. The issue is #303.
5. **Reconciler has no chip on day 1.** The model sends no state before the day-1 close. `PROCESSING` then comes after the reconciler posted three lines.
6. **The clearing balance is not a number in the scene.** Ledger shows the four latest lines. "Returns to zero" is in the second row of the strip and in the card.
7. **Eight keys in the gross run.** Each `LINE` and `FL` has its own key, and the rule gives four patterns for keys. The run is in compare mode only. No table shows these keys, so no viewer must match a pattern.
8. **An empty Breaks is a header.** In the good-day run and in the run with no reconciliation, Breaks shows `KEY` and no row.
9. **The gross run posts a fee for the duplicate line, with no row.** The second `fee-line` of `in-3` posts Dr `fee expense` 1.00 EUR as a normal cost: four fees for three payments. A fee on a duplicate is disputed money. The run is in compare mode only. The issue is #326.
10. **The clear overwrites the class.** The row `in-2` changes from `missing-in-statement` to `timing-difference`, and the table does not keep the first class or the time of the change. An auditor wants both. That record is for F10.
11. **On a phone, three end frames do not show the row that the card names.** `hidden` and `cleared` end in window V, on the chip `DONE`, and V cuts Breaks at its left. `day-1-close` ends in window U, on the lines in Ledger, and its question is about the row `in-2`. See [Requests](#requests-to-other-tasks), item 2.

### Reading order and accessible names

The scene group holds the nodes in the order of the `[scene]` block (A11Y-11): Payments service; Reconciler; Ledger; Breaks; Payment processor.

| Element           | State taught | Accessible name, as the renderer builds it today                           |
| ----------------- | ------------ | -------------------------------------------------------------------------- |
| Payments service  | none         | Payments service, Services zone                                            |
| Reconciler        | `cleared`    | Reconciler, worker, Services zone, state: done                             |
| Ledger            | none         | Ledger, Data zone                                                          |
| A line of Ledger  | `duplicate`  | credit 120.00 EUR to suspense, entry e6                                    |
| Breaks            | none         | Breaks, database, Data zone                                                |
| A row of Breaks   | `mismatch`   | in-1, discrepancy 0.50 EUR, resolution open, status amount-mismatch        |
| A row of Breaks   | `cleared`    | in-2, discrepancy 120.00 EUR, resolution cleared, status timing-difference |
| Payment processor | none         | Payment processor, acquirer, External parties zone                         |

The names say "worker" and "acquirer", which are the icons' names. See [Requests](#requests-to-other-tasks), item 3.

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window of 520 by 442 scene px at 375 px (RSP-5). G1 needs three windows:

| Window | Top-left | Shows                                                                                                                  |
| ------ | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| U      | 24, 136  | Payments service, all of Ledger, and the first part of both rails from the service                                     |
| V      | 656, 136 | Reconciler, Payment processor, the statement rail with its tag rows, and Breaks from x 656                             |
| W      | 400, 136 | All of Breaks, the statement rail without its tag rows, the collect rail under Breaks, and Reconciler without its chip |

| Step                             | Focal region (RSP-5)                      | Window at the end | Move in the step (CAM-14)                                               | At 864 px and wider (CAM-5) |
| -------------------------------- | ----------------------------------------- | ----------------- | ----------------------------------------------------------------------- | --------------------------- |
| `stakes`                         | The service to Ledger                     | U                 | For each payment: U, a pan to V with the `COL` (RSP-6), then U          | The whole scene             |
| `good-day`                       | The statement rail, then Ledger           | V                 | V for the three `LINE`, U for the lines, V for the chip                 | The whole scene             |
| `three-faults`, `zero-tolerance` | The service to Ledger, then the statement | U                 | As `stakes`, then V for the `LINE`, then U for the lines of 119.50 EUR  | The whole scene             |
| `hidden`                         | Breaks                                    | V                 | U and W in turn for lines and rows, V for the day-2 `LINE` and the chip | The whole scene             |
| `mismatch`                       | Breaks                                    | V                 | W for the row, U for the lines, V for `LINE` 3                          | The whole scene             |
| `duplicate`                      | Ledger, then Breaks                       | W                 | U for the line `suspense`, then W for the row                           | The whole scene             |
| `day-1-close`                    | Breaks, then the statement rail           | U                 | V for the chip, W for the row, V for the `COL` and the `LINE`, then U   | The whole scene             |
| `cleared`                        | Breaks                                    | V                 | W for the row, then V for the chip                                      | The whole scene             |
| `evidence`                       | Breaks                                    | W                 | none                                                                    | The whole scene             |
| The other stills                 | none (RSP-7)                              | by RSP-7          | none                                                                    | The whole scene             |

- **The collect rail needs the pan of RSP-6.** It is 440 px wide and 304 px high between its ends, and the two nodes do not fit one window. The window starts on Payments service and pans to Payment processor with the `COL`. In reduced motion it shows the processor, with the label "from Payments service".
- **Ledger and Breaks are in two windows.** A posting and its row are cause and effect in `duplicate`. The camera cuts from the line to the row (CAM-14), and the card names both.
- **`evidence` asks for window W.** RSP-7 gives the top-left region to a step that changes nothing. That region shows Payments service and the top of Ledger, not Breaks. See [Requests](#requests-to-other-tasks), item 2.
- Window V cuts Breaks at its left: it shows the end of STATUS, and DISCREPANCY. At scale 0.72 the end of STATUS is a few letters of a class name. V is the window of a packet or a chip, not of a row.
- Window W cuts Reconciler at x 920: its name shows, and its chip does not. The chip is in window V.
- **With the two markers of [Rebinding requests](#rebinding-requests)**, `three-faults` and `zero-tolerance` divide into a step of 7 camera moves and a step of 2, and `day-1-close` into two steps of 2. `hidden` keeps its 9 moves: it stays one step.

### Phone counts

| Count                            | Value                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------- |
| Windows                          | 3 (U, V, W)                                                                        |
| Steps with no camera move        | The 9 stills                                                                       |
| Camera moves in one step         | 2 to 4; `stakes` has 6, `three-faults` and `zero-tolerance` have 9, `hidden` has 9 |
| SVG elements                     | As the single view: 208 at most                                                    |
| Elements animating at once       | 4 at most, the camera included                                                     |
| Steps that need the pan of RSP-6 | 3: `stakes`, `three-faults`, `zero-tolerance`                                      |
| Words on a card                  | 15 to 42 on a story card; 56 at most (the table of `costs`), which scrolls (LSN-3) |

### The app pane

No step has an `app` view. The model has no customer app, and the lesson is about the firm's own records.

## Compare mode

| Pair                       | Where                   | What the two sides show at the end of the run                                                                                                                      |
| -------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tolerance, zero tolerance  | The default pair        | Left: rows `in-3` and `in-2`, and a cross in row N for 0.50 EUR. Right: rows `in-1`, `in-3` and `in-2`, and two ticks                                              |
| The fix, no reconciliation | `alt-no-reconciliation` | Right: Breaks has no row, Reconciler has no chip, Ledger has `+2` and no line of `settlement bank`, and both rows of the strip are crosses: 4 lines and 360.00 EUR |
| The fix, gross settlement  | `alt-gross-settlement`  | Right: the same three rows. An `FL` follows each `LINE`, and Ledger has lines of `fee expense`: `+18`, not `+10`                                                   |

- **The strip of CMP-6 shows row N** in the default pair. Left: violated, 0.50 EUR. Right: holds. Row L holds on both sides.
- Each actor is at the same position on both sides, and the two rules are at y 232 and y 488 on both (CMP-4). Breaks is 144 px high on the left of the default pair and 168 px on the right.
- **What each side plays.** In compare mode each side plays its one run on all 18 steps, so a run is played by the first steps that bind its markers. `partition` gives these steps:

| Run                              | Steps that play it, with events                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `tolerance-three-faults`         | `stakes` 0 to 21, `good-day` 22 to 27, `hidden` 28 to 33, `duplicate` 34 to 36, `day-1-close` 37 to 44, `cleared` 45 to 48   |
| `zero-tolerance-three-faults`    | `stakes` 0 to 21, `good-day` 22 to 27, `mismatch` 28 to 32, `duplicate` 33 to 35, `day-1-close` 36 to 43, `cleared` 44 to 47 |
| `no-reconciliation-three-faults` | `stakes` 0 to 21, `good-day` 22 to 33, `day-1-close` 34 to 40                                                                |
| `gross-three-faults`             | `stakes` 0 to 21, `good-day` 22 to 30, `mismatch` 31 to 41, `duplicate` 42 to 47, `day-1-close` 48 to 56, `cleared` 57 to 63 |
| `tolerance-good-day`             | `stakes` 0 to 19, `good-day` 20 to 31, `day-1-close` 32 to 35                                                                |

- So the two sides of the default pair share the markers `start`, `statement`, `suspense`, `cut-off` and `timing-difference`. They run together in five steps. In `hidden` the left side plays the tolerance alone, and in `mismatch` the right side plays the new row alone. The same faults are on the same payments on both sides.
- In `stakes` and `good-day`, a side in compare mode plays the day with the three faults, and the cards of those steps describe the good day. The wiring task must check this reading. The expected result: in compare mode the cards of `stakes` and `good-day` must not describe a day without faults. See [Requests](#requests-to-other-tasks), item 4.
- On a phone the two scenes are one above the other, and both use the window of the step.

## Requests to other tasks

Item 1a, item 1b and the first part of item 2 are conditions of the wiring task: P1-18.G1 does not publish G1 before them. The others do not block the wiring. Each is an issue for its owner, and the scene invents nothing (ST-26).

1. **Model, P1-09.**
   - a. **Short status words (a condition of the wiring).** STATUS shows eight letters at scale 0.72, so each word is 8 characters or fewer: `amount` for `amount-mismatch`, `twice` for `duplicate`, `no-line` for `missing-in-statement` and `late` for `timing-difference` (verify with SME). The two classes that no run of G1 shows need words too: `missing-in-ledger` and `unmatched-reference`. The cards keep the full class names.
   - b. **`resolution` before `discrepancy` (a condition of the wiring)** in the row, so that the table shows `open` and `cleared` in the step `cleared` (K-7 shows the first fields).
   - c. Send each `line` when the reconciler reads it. One `LINE` travels at a time today, but `LINE` 2 and 3 then rest at one point, and the end frame of `three-faults` shows two lines where the trace has three (Known gaps, item 4).
   - d. A `waiting` state event at the start of a run, so that Reconciler has a chip on day 1.
   - e. The two markers of [Rebinding requests](#rebinding-requests).
   - f. The column name: the cards say "difference", and the field is `discrepancy`.
   - g. The fee line of a duplicate: issue #326.
2. **Camera windows** (player owner, with the wiring task P1-18.G1). The end window of a step is the window of its focal element: W for `hidden`, `day-1-close` and `cleared` (a condition of the wiring). `evidence` shows window W, and not the region of RSP-7.
3. **Icons** (design owner, ICO). The scene uses `worker` for the reconciler and `acquirer` for the processor. The accessible names say those words.
4. **Compare mode** (wiring, P1-18.G1, with the player owner). Check what each side shows at each step, as the Compare mode section describes. In compare mode the cards of `stakes` and `good-day` must not describe a day without faults: if they do, the check fails. Check that the strip gives row N.
5. **The renderer gaps** of [Known gaps](#known-gaps), items 1, 2 and 4. Item 4 is issue #303.
6. **The word list** of the authoring guide. This pull request adds "statement", "line", "break", "tolerance", "clearing account" and "suspense account", each with one meaning.

## Ready-to-paste scene block

The `[scene]` block of `lessons/g1-reconciliation/lesson.toml`. The script in this pull request already has it, so the wiring task pastes nothing.

```toml
[scene]
actors = [
  { id = "payments", name = "Payments service", icon = "payments-service", zone = "services", x = 400, y = 184 },
  { id = "reconciler", name = "Reconciler", icon = "worker", zone = "services", x = 840, y = 184 },
  { id = "ledger", name = "Ledger", icon = "ledger", zone = "data", x = 200, y = 360 },
  { id = "breaks", name = "Breaks", icon = "database", zone = "data", x = 624, y = 360 },
  { id = "processor", name = "Payment processor", icon = "acquirer", zone = "external", x = 840, y = 552 },
]
edges = [
  { id = "payments-to-processor", from = "payments", to = "processor", style = "sync" },
  { id = "payments-to-ledger", from = "payments", to = "ledger", style = "sync" },
  { id = "processor-to-reconciler", from = "processor", to = "reconciler", style = "async" },
]
```

## Verification

Done in this lane:

- `sdc check` and `sdc build` on the lesson with the block above: no problems (ST-41).
- The renderer of `main` at 37fcc99 (`buildTimeline`, `renderFrameSvg`, `stageTree` and `motionSpecs`) drew all 18 steps from the five golden traces, with the steps and scenarios that `sdc build` resolves. Runs: full and reduced motion, scale 1 and 0.72. The zone rules, the boxes, the chips, the packet labels, the order badges, the accessible names and the counts on this page come from those frames. They are not synthetic traces (ST-42).
- The count of packets that travel at one time is from the `travel` intents of each step, for the single view and for each of the five runs on all 18 steps.
- The same code gave the steps that each run plays in compare mode, with each run on all 18 steps.
- Chromium drew the end frame of each step with the token and player stylesheets and the icon sprite: full and reduced motion, in Sheet and in Vault, at 1200 px and scale 1, and at 864 px and scale 0.72. Ten captures were read at 765a924, with the auditor node: `stakes`, `three-faults`, `hidden`, `mismatch`, `duplicate`, `day-1-close` and `cleared`, in both themes and both sizes among them. No node name, chip or zone label is cut or covered in them, and no rail passes through a box or a label. At scale 0.72 the key tag of the first `LINE` at rest ends 8 scene px left of the label `DATA`. The overlaps are those of the known gaps.
- After the auditor node went out, Chromium drew five end frames again at 37fcc99, and each was read: `three-faults` (Sheet, 1200 px, full and reduced motion), `hidden` (Vault, 864 px, reduced motion) and `cleared` (Sheet at 1200 px, Vault at 864 px). The two rules stay at y 232 and y 488. Nothing is cut or covered but the STATUS words of known gap 1.

Not done in this lane, and left to the wiring task (P1-18.G1) with its captures (ST-40):

- Frames inside a step, and the invariant strip, which is not a part of the scene.
- The camera windows U to W, and the page at 375 px.
- Compare mode on the built page.
- The Live Rails counts on the commit of the wiring task.
