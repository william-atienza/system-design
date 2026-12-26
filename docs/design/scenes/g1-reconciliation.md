# G1 Reconciliation: scene and motion specification

Owner: P1-17 (Motion and Visual Designer). Status: slice G1, single view and compare view. P1-18.G1 wired and published the lesson, and moved the scene for the phone.

This page fixes where each actor of the G1 lesson sits, and what each step lights and moves. It also says how the scene reads in reduced motion and on a phone. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/g1-reconciliation/`](../../../lessons/g1-reconciliation/), with 19 steps and five golden traces.
- The reconciliation model (P1-09, `crates/sim-models/src/reconciliation.rs` on `main`, `reconciliation::MARKERS`) and its note, [`docs/models/reconciliation.md`](../../models/reconciliation.md).
- The design language: [`design-language.md`](../../design-language.md), [`kind-to-visual.md`](../../design-language/kind-to-visual.md) and [`tokens.md`](../../design-language/tokens.md).

The positions, the zone rules, the chip words, the packet labels, the accessible names, the order badges and the measured counts on this page are the renderer's. P1-18.G1 measured them on the built page. See [Verification](#verification) for what was captured and what was not.

## The scene at a glance

```text
x:   0     200       520            832                    1200
                                                         SERVICES
y 64            [ Payments service ]   [ Reconciler ]
                  |    |                     ^        rule y = 112
          .-------'    |                     :               DATA
y240 [ Ledger ]        |                     :
       Dr   Cr         |                     :
y440 [ Breaks ]        |                     :        rule y = 552
                       '-------------------. :   EXTERNAL PARTIES
y616                                   [ Payment processor ]
```

Five nodes, three rails, three trust zones. Ledger and Breaks are one above the other on the left. The processor and the reconciler are in one column on the right, and the statement rail between them is straight. The scene has no node for the auditor: see [Names](#names).

The lesson needs three pictures that a viewer understands without the card:

| Picture                         | Where                      | What the viewer sees                                                                                                             |
| ------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| A difference with no record     | `three-faults`, `hidden`   | Ledger shows `119.50 EUR` beside postings of `120.00 EUR`. Breaks gets no row for `in-1`. The second row of the strip is a cross |
| A difference that is a row      | `mismatch`, `duplicate`    | Breaks gets the row `in-1` with `0.50 EUR`, then the row `in-3` with `120.00 EUR`. Ledger gets a `suspense` line                 |
| A late line that clears its row | `day-1-close` to `cleared` | The row `in-2` says `no-line`. A `LINE` arrives on day 2, and the row changes to `late`                                          |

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

- **Ledger and Breaks are one above the other, at x 200.** A phone window is 474 px wide, and each table is 352 px wide. So a posting and its row can show in one window. Until P1-18 they were side by side, and no phone window held both.
- The collect rail is at x 520, and the statement rail is at x 832. A `LINE` at rest and its tag row are right of the statement rail, clear of the label at the right edge.
- Payments service is at 520, 64, and not at its R1 place (648, 184). The R1 page records this as RP-35 (RP-12).
- The row of Mobile app stays empty (RP-2). The Services zone is the first zone with a box, so it starts at the top of the scene.

### Zones

| Zone             | Actors                       | Band (ID-11)      | Zone rule at y | Label (ID-12)                     |
| ---------------- | ---------------------------- | ----------------- | -------------- | --------------------------------- |
| Services         | Payments service, Reconciler | first: no fill    | none           | `SERVICES`, right edge at x 1188  |
| Data             | Ledger, Breaks               | second: band fill | 112            | `DATA`, baseline 18 px under rule |
| External parties | Payment processor            | third: no fill    | 552            | `EXTERNAL PARTIES`, as above      |

- Vertical budget (ST-8): the lowest box ends at y 648, under 651.
- The two rules are at the same y in each of the five runs. Ledger has four lines in each run, and Breaks ends at y 536 at the most.
- The Customer zone and the Edge zone are not drawn: the model has no actor for them.

### Actors

| Actor id     | Name              | Icon               | Zone     | Kind (from the trace)        | Centre x, y | Box: x range, y range          |
| ------------ | ----------------- | ------------------ | -------- | ---------------------------- | ----------- | ------------------------------ |
| `payments`   | Payments service  | `payments-service` | services | `service`: node              | 520, 64     | 384 to 656, 32 to 96           |
| `reconciler` | Reconciler        | `worker`           | services | `service`: node              | 832, 64     | 696 to 968, 32 to 96           |
| `ledger`     | Ledger            | `ledger`           | data     | `ledger`: T-account, 4 lines | 200, 240    | 24 to 376, 144 to 336          |
| `breaks`     | Breaks            | `database`         | data     | `store`: table, 0 to 4 rows  | 200, 440    | 24 to 376, 356 to 524 (3 rows) |
| `processor`  | Payment processor | `acquirer`         | external | `external`: node             | 832, 616    | 696 to 968, 584 to 648         |

Checks:

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4).
- Zone spacing (ID-10): 48 px between Payments service and Ledger, and 48 px or more between Breaks and Payment processor.
- Breaks has 0 rows in the good-day run and in the run with no reconciliation, 2 rows in the tolerance run and 3 rows in the fix. It has 4 rows in the gross run. Its box is 120, 144, 168 or 192 px high. The limit is 4 rows (ST-7).
- Breaks is under Ledger: 8 px in the gross run and 20 px in the fix. The reconciler writes both in place, so neither has an edge from the reconciler.
- `sdc check` accepts the block: SDC090 to SDC095 report nothing in any of the five runs.
- The icons are the nearest existing ones (ST-26). See [Requests](#requests-to-other-tasks), item 3.

### Edges

| Order | Edge id                   | Route (scene px)                                       | Length | Carries            | Latency | Travel time (MOT-2) |
| ----- | ------------------------- | ------------------------------------------------------ | ------ | ------------------ | ------- | ------------------- |
| 1     | `payments-to-processor`   | x 520 from y 96 to 568; y 568 to x 832; x 832 to y 584 | 793    | `collect`, `amend` | 20 ms   | 360 ms              |
| 2     | `payments-to-ledger`      | x 520 from y 96 to 128; y 128 to x 200; x 200 to y 144 | 361    | `book`             | 20 ms   | 360 ms              |
| 3     | `processor-to-reconciler` | x 832, y 584 to 96                                     | 488    | `line`, `fee-line` | 20 ms   | 360 ms              |

- Rails 1 and 2 are `sync`: a bed and a solid line. Rail 3 is `async`, a dashed line (NEP-16): a statement is a file that the processor sends later, and it has no reply.
- No two edges join the same two nodes, so no rail is shifted (ST-16). Rails 1 and 2 leave one port and share their first 32 px (NEP-18, rule 5).
- **The late payment.** The `COLLECT` of payment 2 takes 1,220 ms. Its travel time is 900 ms, the most that MOT-2 gives. It goes to the midpoint of its rail and rests there until its `receive` (MOT-15). That `receive` is in `hidden` in the tolerance run, and in `late-line` in the fix.
- **The second copy.** The second `receive` of the `COLLECT` of payment 3 has `duplicate`. The renderer draws that copy as a ghost: a dashed outline.
- **The fault message.** The `AMEND` of payment 1 has `injected`, so it carries the `INJECTED` tag (FLT-5).
- `collect`, `book` and `amend` carry an amount, so their packets have one tag. `line` and `fee-line` carry an amount and a key (`d1-1`), so they have two.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element         | Where in G1                                                                                                                                                                   | Rule                  |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Packet labels   | `COLLECT` (`collect`), `BOOK` (`book`), `LINE` (`line`), `AMEND` (`amend`), `FEE LINE` (`fee-line`). Five ops, five labels: no clash (SDC095)                                 | NEP-24, NEP-25        |
| T-account       | ACCOUNT, Dr, Cr. Ledger: 2 lines for each posting, 4 lines shown, then `+2` to `+10` (`+18` in the gross run)                                                                 | NEP-10, NEP-13        |
| Touched lines   | The lines of a new posting take the mark fill and the tick, for that step                                                                                                     | NEP-15, NEP-15a       |
| Breaks table    | KEY, STATUS, DISCREPANCY, named in the scene (`columns`). The key is the reference of the payment: `in-1`. An hourglass marks an open break, and a tick marks a cleared break | NEP-10, K-7, K-29     |
| Reconciler chip | `PROCESSING` after the day-1 close, `DONE` after the day-2 close                                                                                                              | NEP-7a, K-10          |
| Invariant strip | Two rows. The first counts lines and has no gauge. The second is money                                                                                                        | INV-3, INV-11, INV-12 |
| Amount tag      | `120.00 EUR` or `119.50 EUR` on each packet                                                                                                                                   | MON-1                 |
| Key tag         | `k:d1-1` to `k:d2-1` on `LINE`, with one pattern for each key. No table shows these keys                                                                                      | MON-5                 |

### State words and colour roles

| Word                       | On         | Role today | Cue                               |
| -------------------------- | ---------- | ---------- | --------------------------------- |
| `processing`               | Reconciler | In-flight  | The chevron, and the word         |
| `done`                     | Reconciler | Success    | The tick, and the word            |
| The six break status words | Breaks     | none: ink  | The word in STATUS, with no glyph |

- The reconciler is `waiting` until the day-1 close, and the model sends no event for that word. So Reconciler has no chip while it posts the day-1 lines. See [Known gaps](#known-gaps), item 5.
- A break class is a row status, not a state of a node, so it lights no state colour. A step lights at most In-flight and Success (PAL-8).

## Designs and runs

| Scenario                         | Played by                                                   | Variant and numbers                   | Events | Markers, in trace order                                                                                                                                                                            |
| -------------------------------- | ----------------------------------------------------------- | ------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tolerance-good-day`             | stakes, naive                                               | tolerance of 1.00 EUR, no fault       | 37     | `start`, `booked`, `statement`, `matched`, `cut-off`, `day-1-closed`, `next-statement`, `done`                                                                                                     |
| `tolerance-three-faults`         | break                                                       | tolerance of 1.00 EUR                 | 50     | `start`, `booked`, `statement`, `matched`, `tolerated`, `suspense`, `duplicate`, `cut-off`, `missing-in-statement`, `day-1-closed`, `timing-difference`, `cleared`, `next-statement`, `done`       |
| `zero-tolerance-three-faults`    | fix, alternatives, trade-offs, when-not, compliance, decide | zero tolerance                        | 49     | `start`, `booked`, `statement`, `amount-mismatch`, `matched`, `suspense`, `duplicate`, `cut-off`, `missing-in-statement`, `day-1-closed`, `timing-difference`, `cleared`, `next-statement`, `done` |
| `no-reconciliation-three-faults` | compare mode only (the first alternative)                   | no one reads the statement            | 41     | `start`, `booked`, `statement`, `unread`, `cut-off`, `next-statement`                                                                                                                              |
| `gross-three-faults`             | compare mode only (the second alternative)                  | zero tolerance, fee lines of 1.00 EUR | 66     | As the fix                                                                                                                                                                                         |

- Each run has three payments of 120.00 EUR, one each 100 ms. Day 1 closes at 1,000 ms and day 2 at 2,000 ms.
- The four runs with faults have the same three faults. An `amend` message changes payment 1 to 119.50 EUR at the processor. The `collect` of payment 2 arrives 1,200 ms late, after the day-1 close. The `collect` of payment 3 arrives twice.
- **What each run proves.** The cards give each design only what its run shows.

| Run                              | Payment 1: 0.50 EUR less | Payment 2: late            | Payment 3: twice                    | Second row of the strip at the end |
| -------------------------------- | ------------------------ | -------------------------- | ----------------------------------- | ---------------------------------- |
| `tolerance-three-faults`         | no row                   | row `no-line`, then `late` | row `twice`, 120.00 EUR             | Violated: 0.50 EUR                 |
| `zero-tolerance-three-faults`    | row `amount`, 0.50 EUR   | as above                   | as above                            | Holds                              |
| `no-reconciliation-three-faults` | no row                   | no row                     | no row                              | Violated: 360.00 EUR               |
| `gross-three-faults`             | row `amount`, 0.50 EUR   | as above                   | as above, and row `twice`, 1.00 EUR | Holds                              |

- In the fix, two open rows explain the money that stays: 0.50 EUR in `clearing` and 120.00 EUR in `suspense`. So the second row of the strip holds.
- `net` and `gross` in this model say how the processor takes its fee. They do not name settlement between banks. The card `alt-gross-settlement` says so.
- The gross run has a fee of 1.00 EUR, and the fix has no fee. So that pair shows the form of a gross statement. The gross run has one more row: the fee of the duplicate line, `in-3-fee`, 1.00 EUR.

## Complexity counts

| Budget                           | Limit | G1, single view                                                   | How measured                                                                           |
| -------------------------------- | ----- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Nodes                            | 9     | 5                                                                 | Count                                                                                  |
| Edges                            | 12    | 3                                                                 | Count                                                                                  |
| SVG elements, still frame        | 400   | 124 (the stills) to 204 (reduced motion, `three-faults`)          | The built page at 1280 px, the end frame of each step                                  |
| SVG elements, while a step plays | 400   | 208 at most (`three-faults`, `zero-tolerance`)                    | The renderer of `main`: `stageTree` of each step, as `tools/budget/scene.mjs` counts   |
| Elements animating at once       | 12    | 3 at most                                                         | The renderer of `main`: `motionSpecs` of each step, as `tools/budget/scene.mjs` counts |
| Packets visible                  | 4     | 4 at rest in reduced motion                                       | The end frames                                                                         |
| Packets travelling               | 2     | 1 in each step of each of the five runs                           | The renderer of `main`: the `travel` intents of each step. See the note below          |
| State colours lit at once        | 3     | 2 at most: In-flight and Success                                  | The [per-step table](#per-step-table)                                                  |
| Distinct keys                    | 4     | 4 in the fix (`d1-1`, `d1-2`, `d1-3`, `d2-1`); 8 in the gross run | The traces. See [Known gaps](#known-gaps), item 7                                      |

- Compare mode draws two scenes. The largest scene is 198 elements, the gross run in reduced motion. The limit of 400 applies to each scene (CMP-10).
- The limit of MOT-13 applies to the page in compare mode: two scenes animate 6 elements at most.
- On a phone the counts are those of the single view. The camera adds one animated element: 4 at most.
- **One packet travels at a time.** The model sends three `line` at 1,000 ms, and six in the gross run. The scheduler gives each `travel` its own time: a `LINE` leaves after the one before it stops. The count is 1 for the single view and for each run on all 19 steps (MOT-4, NEP-32).
- The counts of a step that plays are those of P1-17. The specs `every-step.spec.ts` and `tools/budget/scene.mjs` check the limits on the built page (ST-39).

## Per-step table

How to read it:

- **Events.** A step holds the events from its marker up to the next step's marker in the same run (the `partition` rule of `packages/player/src/scheduler/timeline.ts`). The first step of each run opens at the run's first event (ST-27). A step whose marker is already used holds no events: it is a still (ST-29).
- **Focal element.** The change that the card names. Everything that the step did not change is dimmed (PAL-11).
- **Invariant strip.** The state at the end of the step, for "Every statement line is matched or classified" (L) and "No unexplained money in clearing or suspense" (N).

| #   | Step                     | Part, scenario                     | Marker, events                | Shows, in order                                                                                                                                                                                                                                                           | Focal element                            | Motion token                              | State colours      | Invariant strip                 |
| --- | ------------------------ | ---------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------- | ------------------ | ------------------------------- |
| 1   | `stakes`                 | stakes, `tolerance-good-day`       | `start`, 0 to 19              | Three times: `COLLECT` to the processor and `BOOK` to Ledger, then two lines, Dr `clearing` and Cr `merchant`                                                                                                                                                             | The lines `clearing` in Ledger           | 360 ms travel, `--ls-ease-travel`         | In-flight          | Both hold                       |
| 2   | `good-day`               | naive, `tolerance-good-day`        | `statement`, 20 to 36         | Three `LINE` up to the reconciler. For each: two lines, Dr `bank` and Cr `clearing`. Reconciler `PROCESSING`, then `DONE`. Breaks has no row                                                                                                                              | The `LINE` packets, then the chip `DONE` | 360 ms travel; chip `--ls-motion-instant` | In-flight, Success | (Both hold)                     |
| 3   | `three-faults`           | break, `tolerance-three-faults`    | `start`, 0 to 27              | The run starts again. `AMEND` with `INJECTED`. `COLLECT` and `BOOK` of payment 1. The `COLLECT` of payment 2 rests at its midpoint; its `BOOK` arrives. `COLLECT` of payment 3 and its ghost copy; `BOOK`. Three `LINE` leave. The first arrives: two lines of 119.50 EUR | The lines of 119.50 EUR in Ledger        | As step 1; 900 ms for the late `COLLECT`  | In-flight          | Both hold                       |
| 4   | `hidden`                 | break, `tolerance-three-faults`    | `tolerated`, 28 to 49         | Row N changes to a cross. `LINE` 2 and 3 arrive: two lines for each, the second with `suspense`. Row `in-3`. `PROCESSING`. Row `in-2`. The late `COLLECT` arrives. The day-2 `LINE`: two lines, and row `in-2` changes. `DONE`                                            | Row N of the strip, then the rows        | Strip `--ls-motion-quick`; 360 ms travel  | In-flight, Success | N: violated, 0.50 EUR. L: holds |
| 5   | `zero-tolerance`         | fix, `zero-tolerance-three-faults` | `statement`, 0 to 27          | The run starts again. As step 3, event for event                                                                                                                                                                                                                          | The lines of 119.50 EUR in Ledger        | As step 3                                 | In-flight          | Both hold                       |
| 6   | `mismatch`               | fix, `zero-tolerance-three-faults` | `amount-mismatch`, 28 to 32   | Row `in-1`: `amount`, `0.50 EUR`. `LINE` 2 arrives: two lines of 120.00 EUR. `LINE` 3 arrives                                                                                                                                                                             | The row `in-1`                           | Row `--ls-motion-quick`                   | In-flight          | (Both hold)                     |
| 7   | `duplicate`              | fix, `zero-tolerance-three-faults` | `suspense`, 33 to 35          | Two lines: Dr `bank`, Cr `suspense`, 120.00 EUR. Row `in-3`: `twice`, `120.00 EUR`                                                                                                                                                                                        | The line `suspense`, then the row `in-3` | Row `--ls-motion-quick`                   | none               | (Both hold)                     |
| 8   | `day-1-close`            | fix, `zero-tolerance-three-faults` | `cut-off`, 36 to 38           | Row `in-2`: `no-line`, `120.00 EUR`. Reconciler `PROCESSING`                                                                                                                                                                                                              | The row `in-2`                           | Row `--ls-motion-quick`; chip instant     | In-flight          | (Both hold)                     |
| 9   | `late-line`              | fix, `zero-tolerance-three-faults` | `day-1-closed`, 39 to 44      | The late `COLLECT` arrives at the processor. The day-2 `LINE` goes up: two lines of 120.00 EUR                                                                                                                                                                            | The `LINE`, then the lines in Ledger     | 360 ms travel                             | In-flight          | (Both hold)                     |
| 10  | `cleared`                | fix, `zero-tolerance-three-faults` | `timing-difference`, 45 to 48 | Row `in-2`: the status changes to `late`, and the glyph to a tick. Reconciler `DONE`                                                                                                                                                                                      | The row `in-2`                           | Row `--ls-motion-quick`; chip instant     | Success            | (Both hold)                     |
| 11  | `alt-no-reconciliation`  | alternatives, the fix run          | `cut-off`, none               | Still: the last frame of step 10                                                                                                                                                                                                                                          | The card                                 | none                                      | Success            | Both hold                       |
| 12  | `alt-gross-settlement`   | alternatives, the fix run          | `cut-off`, none               | Still, as step 11                                                                                                                                                                                                                                                         | The card                                 | none                                      | Success            | As step 11                      |
| 13  | `costs`                  | trade-offs, the fix run            | `cut-off`, none               | Still, as step 11                                                                                                                                                                                                                                                         | The card                                 | none                                      | Success            | As step 11                      |
| 14  | `when-not`               | when-not, the fix run              | `cut-off`, none               | Still, as step 11                                                                                                                                                                                                                                                         | The card                                 | none                                      | Success            | As step 11                      |
| 15  | `evidence`               | compliance, the fix run            | `cut-off`, none               | Still, as step 11. The card names Breaks                                                                                                                                                                                                                                  | The card; Breaks on a phone              | none                                      | Success            | As step 11                      |
| 16  | `rules`                  | compliance, the fix run            | `cut-off`, none               | Still, as step 11                                                                                                                                                                                                                                                         | The card                                 | none                                      | Success            | As step 11                      |
| 17  | `decide-small-tolerance` | decide, the fix run                | `cut-off`, none               | Still, as step 11                                                                                                                                                                                                                                                         | The card                                 | none                                      | Success            | As step 11                      |
| 18  | `decide-no-line`         | decide, the fix run                | `cut-off`, none               | Still, as step 11                                                                                                                                                                                                                                                         | The card                                 | none                                      | Success            | As step 11                      |
| 19  | `decide-no-reply`        | decide, the fix run                | `cut-off`, none               | Still, as step 11                                                                                                                                                                                                                                                         | The card                                 | none                                      | Success            | As step 11                      |

Notes on the table:

- **Each step binds a marker of `reconciliation::MARKERS`.** The steps use `start`, `statement`, `tolerated`, `amount-mismatch`, `suspense`, `cut-off`, `day-1-closed` and `timing-difference`. `duplicate`, `missing-in-statement` and `cleared` are inside the steps `duplicate`, `day-1-close` and `cleared`.
- **The three predict questions.** Steps 3 and 5 end with the two lines of 119.50 EUR, which each design posts. The record, or no record, comes in steps 4 and 6. Step 9 ends with the day-2 lines in Ledger and the row `in-2` not changed: step 10 clears it, and two rows stay open. In each, the frame shows nothing of the answer.
- **No question asks for what step 4 showed.** Step 4 shows the row `twice` and the late line that clears its row. So the two questions of the fix ask for what the break run cannot show: the row of 0.50 EUR, and the two rows that stay open at the end.
- **Steps 3 and 5 are the same 28 events.** Each design posts line 1 as the processor paid it. The designs differ from event 28.
- **Each playing step ends with no packet on its way**, but for the late `COLLECT`, and for `LINE` 2 and 3 at the end of steps 3 and 5. Those rest at a midpoint by MOT-15.
- **Step 4 has 22 events and two days.** It is the rest of the break run. The script keeps it as one step. Its card gives the order: line 1 with no record, then the duplicate, then the late line. The fix shows the same events step by step.
- **Step 7 lights no state colour.** It has no message and no chip change: two marked lines and one marked row.
- **Row L holds in each step of the three designs that read the statement.** Compare mode shows the difference in row N, and in both rows for the run with no reconciliation.

### Rebinding requests

One request is open. The other is done: P1-18.G1 added the marker `day-1-closed`, and the step `late-line` binds to it.

| Step                             | Marker today         | Asked for                                 | Why                                                         |
| -------------------------------- | -------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| `three-faults`, `zero-tolerance` | `start`, `statement` | A marker on the first `line` that arrives | The step then divides: the three faults, then the statement |

## Reduced motion

In reduced motion nothing changes position, and no animation is longer than 120 ms (A11Y-2). Each step ends on the same frame as in full motion, with order badges, lit rails and the step's packets at rest. The camera does not move by itself at 864 px and wider (CAM-10).

| Step                             | Order badges (A11Y-3)                                                                                         | Still frame                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stakes`                         | 1 `COLLECT`, 2 `BOOK`, 3 `COLLECT`, 4 `BOOK`, 5 `COLLECT`, 6 `BOOK`                                           | Both rails from the service lit. The four latest packets rest: two `COLLECT` at the processor, two `BOOK` at Ledger. Four marked lines, `+2`      |
| `good-day`                       | 1, 2, 3 `LINE`                                                                                                | The statement rail lit. Three `LINE` at rest under Reconciler. `DONE`. Four marked lines, `+8`. Breaks: the header only                           |
| `three-faults`, `zero-tolerance` | 1 `AMEND`, 2 `COLLECT`, 3 `BOOK`, 4 `COLLECT`, 5 `BOOK`, 6 `COLLECT`, 7 `BOOK`, 8 `COLLECT`; 9, 10, 11 `LINE` | The late `COLLECT` at its midpoint, the ghost `COLLECT` at the processor, two `LINE` on their rail, one behind the other. Four marked lines, `+4` |
| `hidden`                         | 1 `LINE`                                                                                                      | Rows `in-3` and `in-2`, both marked. Three `LINE` at rest under Reconciler, the late `COLLECT` at the processor. `DONE`                           |
| `mismatch`                       | none                                                                                                          | Row `in-1`, marked. Two `LINE` at rest under Reconciler, the late `COLLECT` at its midpoint. Two marked lines of 120.00 EUR                       |
| `duplicate`                      | none                                                                                                          | Rows `in-1` and `in-3`; `in-3` marked. Two marked lines: `bank` and `suspense`                                                                    |
| `day-1-close`                    | none                                                                                                          | Three rows; `in-2` marked, with `no-line`. `PROCESSING`                                                                                           |
| `late-line`                      | 1 `LINE`                                                                                                      | Three rows. The late `COLLECT` at the processor, the `LINE` under Reconciler. Two marked lines of 120.00 EUR                                      |
| `cleared`                        | none                                                                                                          | Three rows; `in-2` marked, with `late` and a tick. `DONE`                                                                                         |
| The stills                       | none                                                                                                          | The last frame of the fix run                                                                                                                     |

- Nothing that the lesson teaches needs motion (A11Y-5): each result is a row, a line in Ledger or a chip word. The order is in the badges and in the card.
- **More than four messages.** `stakes` has six messages, and `three-faults` and `zero-tolerance` have eleven. The four latest packets stay at rest (NEP-32). Each message keeps its order badge.
- A late packet has no order badge in the step of its `receive`: its `send` is in an earlier step.

### Known gaps

1. **Closed: the class names were cut.** STATUS now shows a short word for each class, and no word is cut at scale 0.72: `amount`, `twice`, `no-line` and `late`. The cards give the class name and the short word.
2. **Closed: `resolution` has no column.** The gutter of the row shows it: an hourglass for an open break, a tick for a cleared break (K-29). The accessible name has the word. The card `evidence` tells the two glyphs.
3. **The scene has no auditor.** `evidence` is a still, and nothing in the scene changes for it. The card carries that step, and the camera shows Breaks on a phone.
4. **Closed: two `LINE` at one point.** At the end of `three-faults` and `zero-tolerance`, `LINE` 3 now rests behind `LINE` 2 on the statement rail, 4 px clear of it (MOT-15, #303).
5. **Reconciler has no chip on day 1.** The model sends no state before the day-1 close. `PROCESSING` then comes after the reconciler records the row `in-2`.
6. **The clearing balance is not a number in the scene.** Ledger shows the four latest lines. "Returns to zero" is in the second row of the strip and in the card.
7. **Eight keys in the gross run.** Each `LINE` and `FEE LINE` has its own key, and the rule gives four patterns for keys. The run is in compare mode only. No table shows these keys, so no viewer must match a pattern.
8. **An empty Breaks is a header.** In the good-day run and in the run with no reconciliation, Breaks shows KEY, STATUS and DISCREPANCY, and no row. The scene names the columns (P1-255), so the header does not change when the first row comes in.
9. **Closed: the fee of the duplicate line** (#326). The second `fee-line` of `in-3` now posts Dr `suspense` 1.00 EUR, and Breaks gets the row `in-3-fee`: `twice`, 1.00 EUR. The run has three fees for three payments. The rule is a check for the Fintech SME.
10. **The clear overwrites the class.** The row `in-2` changes from `no-line` to `late`, and the table does not keep the first class or the time of the change. An auditor wants both. That record is for F10.
11. **Closed: on a phone, three end frames did not show the row that the card names.** `hidden`, `day-1-close` and `cleared` now end on Breaks.
12. **On a phone, `mismatch` ends on Reconciler.** The row `in-1` shows first, and then the window goes to the `LINE` of payment 3. The stills show Ledger whole and only the top of Breaks, also `evidence`. The learner can turn Follow off and move the scene.
13. **On a phone, the badge `1 220 ms` is cut at the window edge in `hidden`.** The hop list has the value.

### Reading order and accessible names

The scene group holds the nodes in the order of the `[scene]` block (A11Y-11): Payments service; Reconciler; Ledger; Breaks; Payment processor.

| Element           | State taught | Accessible name, as the renderer builds it today              |
| ----------------- | ------------ | ------------------------------------------------------------- |
| Payments service  | none         | Payments service, Services zone                               |
| Reconciler        | `cleared`    | Reconciler, worker, Services zone, state: done                |
| Ledger            | none         | Ledger, Data zone                                             |
| A line of Ledger  | `duplicate`  | credit 120.00 EUR to suspense, entry e6                       |
| Breaks            | none         | Breaks, database, Data zone                                   |
| A row of Breaks   | `mismatch`   | in-1, discrepancy 0.50 EUR, resolution open, status amount    |
| A row of Breaks   | `cleared`    | in-2, discrepancy 120.00 EUR, resolution cleared, status late |
| Payment processor | none         | Payment processor, acquirer, External parties zone            |

The names say "worker" and "acquirer", which are the icons' names. See [Requests](#requests-to-other-tasks), item 3.

## Phone and narrow screens

### Camera focus for each step

Narrower than 864 px the camera shows a window (RSP-5). At 375 px it is 474 by 403 scene px. P1-18 measured the end of each step on the built page, in full and in reduced motion. The two agree. G1 has these end windows:

| Window | Top-left | Shows whole                    | Steps that end on it                                 |
| ------ | -------- | ------------------------------ | ---------------------------------------------------- |
| U      | 0, 39    | Ledger                         | `stakes`, `zero-tolerance`, `duplicate`, `late-line` |
| V      | 672, 0   | Reconciler                     | `mismatch`                                           |
| W      | 0, 239   | Breaks with 3 rows             | `day-1-close`, `cleared`                             |
| X      | 0, 114   | Ledger, and Breaks with no row | `good-day`                                           |
| Y      | 0, 125   | Ledger, and Breaks with 2 rows | `three-faults`, `hidden`                             |
| Home   | 0, 0     | Ledger, with the top of Breaks | The stills (RSP-7)                                   |

- **Each rail needs the pan of RSP-6.** Its two nodes do not fit one window. The window starts on the sender and goes to the receiver with the packet. In reduced motion it shows the end place at once.
- **Ledger and Breaks with 3 rows do not fit one window**: together they are 380 px high, and the window keeps space around them. So the camera goes from the line to the row in `duplicate`.
- **Many moves.** `three-faults` and `zero-tolerance` have the most camera moves, 19 each: 11 messages on two long rails. A marker on the first `line` would divide them ([Rebinding requests](#rebinding-requests)).
- At 864 px and wider (CAM-5), full motion shows `duplicate` at zoom 1.3. Each other step, and reduced motion, shows the whole scene.

### Phone counts

| Count                            | Value                           |
| -------------------------------- | ------------------------------- |
| SVG elements                     | As the single view: 208 at most |
| Steps that need the pan of RSP-6 | 7: each step that has a message |
| Words on a card                  | 60 at most (LSN-3)              |

### The app pane

No step has an `app` view. The model has no customer app, and the lesson is about the firm's own records.

## Compare mode

| Pair                       | Where                   | What the two sides show at the end of the run                                                                                                           |
| -------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tolerance, zero tolerance  | The default pair        | Left: rows `in-3` and `in-2`, and a cross in row N for 0.50 EUR. Right: rows `in-1`, `in-3` and `in-2`, and two ticks                                   |
| The fix, no reconciliation | `alt-no-reconciliation` | Right: Breaks has no row, Reconciler has no chip, Ledger has `+2` and no line of `bank`, and both rows of the strip are crosses: 4 lines and 360.00 EUR |
| The fix, gross settlement  | `alt-gross-settlement`  | Right: the same three rows, and the row `in-3-fee` for 1.00 EUR. An `FEE LINE` follows each `LINE`, and Ledger has lines of `fees`: `+18`, not `+10`    |

- **The strip of CMP-6 shows row N** in the default pair. Left: violated, 0.50 EUR. Right: holds. Row L holds on both sides.
- Each actor is at the same position on both sides, and the two rules are at y 112 and y 552 on both (CMP-4). Breaks is 144 px high on the left of the default pair and 168 px on the right.
- **What each side plays.** In compare mode each side plays its one run on all 19 steps, so a run is played by the first steps that bind its markers. `partition` gives these steps:

| Run                              | Steps that play it, with events                                                                                                                    |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tolerance-three-faults`         | `stakes` 0 to 21, `good-day` 22 to 27, `hidden` 28 to 33, `duplicate` 34 to 36, `day-1-close` 37 to 39, `late-line` 40 to 45, `cleared` 46 to 49   |
| `zero-tolerance-three-faults`    | `stakes` 0 to 21, `good-day` 22 to 27, `mismatch` 28 to 32, `duplicate` 33 to 35, `day-1-close` 36 to 38, `late-line` 39 to 44, `cleared` 45 to 48 |
| `no-reconciliation-three-faults` | `stakes` 0 to 21, `good-day` 22 to 33, `day-1-close` 34 to 40                                                                                      |
| `gross-three-faults`             | `stakes` 0 to 21, `good-day` 22 to 30, `mismatch` 31 to 41, `duplicate` 42 to 48, `day-1-close` 49 to 51, `late-line` 52 to 58, `cleared` 59 to 65 |
| `tolerance-good-day`             | `stakes` 0 to 19, `good-day` 20 to 31, `day-1-close` 32 to 33, `late-line` 34 to 36                                                                |

- So the two sides of the default pair share the markers `start`, `statement`, `suspense`, `cut-off`, `day-1-closed` and `timing-difference`. They run together in six steps. In `hidden` the left side plays the tolerance alone, and in `mismatch` the right side plays the new row alone. The same faults are on the same payments on both sides.
- In `stakes` and `good-day`, a side in compare mode plays the day with the three faults, and the cards of those steps describe the good day. The card tells of the day in general terms, and the strip tells the state of each side.
- On a phone the two scenes are one above the other, and both use the window of the step.

## Requests to other tasks

The two conditions of the wiring task, items 1b and 2, are done in P1-18.G1. The others do not block the lesson. Each is an issue for its owner, and the scene invents nothing (ST-26).

1. **Model, P1-09.**
   - a. **Done: short status words.** STATUS shows eight letters at scale 0.72, so each word is 8 characters or fewer: `amount`, `twice`, `no-line`, `late`, `no-entry` and `no-match` (verify with SME). The [model note](../../models/reconciliation.md#break-classes-and-their-faults) gives the class of each word. The cards keep the full class names.
   - b. **Done: `resolution` in the table.** The gutter glyph shows `open` and `cleared` (K-29).
   - c. Send each `line` when the reconciler reads it. One `LINE` travels at a time today, and `LINE` 2 and 3 then wait on the rail.
   - d. A `waiting` state event at the start of a run, so that Reconciler has a chip on day 1.
   - e. The marker of [Rebinding requests](#rebinding-requests).
   - f. The column name: the cards say "difference", and the field is `discrepancy`.
   - g. **Done: the fee line of a duplicate** (#326). It has its own row, and its money is in `suspense` (verify with SME).
2. **Done: camera windows.** `hidden`, `day-1-close` and `cleared` end on Breaks. `evidence` still shows the region of RSP-7.
3. **Icons** (design owner, ICO). The scene uses `worker` for the reconciler and `acquirer` for the processor. The accessible names say those words.
4. **Done: compare mode.** `g1-page.spec.ts` checks the three pairs and the invariant rows in both motions.
5. **Done: the renderer gap** of [Known gaps](#known-gaps), item 2.
6. **The word list** of the authoring guide. This pull request adds "statement", "line", "break", "tolerance", "clearing account" and "suspense account", each with one meaning.

## Ready-to-paste scene block

The `[scene]` block of `lessons/g1-reconciliation/lesson.toml`. The lesson has this block.

```toml
[scene]
actors = [
  { id = "payments", name = "Payments service", icon = "payments-service", zone = "services", x = 520, y = 64 },
  { id = "reconciler", name = "Reconciler", icon = "worker", zone = "services", x = 832, y = 64 },
  { id = "ledger", name = "Ledger", icon = "ledger", zone = "data", x = 200, y = 240 },
  { id = "breaks", name = "Breaks", icon = "database", zone = "data", x = 200, y = 440 },
  { id = "processor", name = "Payment processor", icon = "acquirer", zone = "external", x = 832, y = 616 },
]
edges = [
  { id = "payments-to-processor", from = "payments", to = "processor", style = "sync" },
  { id = "payments-to-ledger", from = "payments", to = "ledger", style = "sync" },
  { id = "processor-to-reconciler", from = "processor", to = "reconciler", style = "async" },
]
```

## Verification

P1-18.G1 checked these on the built page:

- `sdc check` and `sdc build` on the lesson with the block above: no problems (ST-41).
- Each step at 1280, 768, 375 and 320 px with Follow on, in full and in reduced motion. No text has an ellipsis.
- The end window of each step at 375 px and 320 px (`camera.spec.ts`), and the three compare pairs, the predict questions and the invariant rows (`g1-page.spec.ts`).
- The first step, `hidden` and the last step at 1280 px and 375 px, and the gross pair in compare mode: the captures were read.

P1-17 measured the element counts of a step that plays, on the earlier positions. The positions do not change a count.
