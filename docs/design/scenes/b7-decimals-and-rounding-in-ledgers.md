# B7 Decimals and rounding in ledgers: scene and motion specification

Owner: P1-115 (Motion and Visual Designer). Wired by P1-110.B7. Status: built, `unreviewed`.

This page fixes where each actor of the B7 lesson sits, and what each step lights and moves. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/b7-decimals-and-rounding-in-ledgers/`](../../../lessons/b7-decimals-and-rounding-in-ledgers/), with 22 steps and eight runs.
- The decimals model (P1-73, `crates/sim-models/src/decimals.rs`, `decimals::MARKERS`), and its [model note](../../models/decimals.md).

**What is measured.** Each of the 22 steps was measured on the built page at 1280, 768 and 375 px, with motion and in reduced motion ([Verification](#verification)).

## The scene at a glance

```text
x:   0   112 152       424 464 520              872     1200
y64                            [ Fee ledger ]           DATA
y88        [ Payments service ]  ACCOUNT  Dr  Cr
                 |                     ^ |     y 256
                 v    +----------------+ |     y 320 or 332
y336       [ Fee service ]               |
            KEY    POSTED    EXACT       v
y480        fee-1  0.25 EUR  25.4  [ Reconciler ]
```

Four nodes, three rails, one zone. The money goes down at the left, then up to the ledger at the right. The total goes down from the ledger to the reconciler.

| Picture                    | Where                      | What the viewer sees                                                                                        |
| -------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A fraction that is lost    | `fee-rounds`               | Row `fee-1`: EXACT `25.4` beside POSTED `0.25 EUR`                                                          |
| The missing cent           | `two-more`, `cent-missing` | The invariant strip: "Violated · 0.75 EUR, expected 0.76 EUR (−0.01 EUR)". The Reconciler takes `FAILED`    |
| One rounding, then a split | `round-once`, `last-cent`  | The three POSTED cells come in at one time: `0.26 EUR`, `0.25 EUR`, `0.25 EUR`. One `POST` carries 0.76 EUR |
| 2 000 000 postings         | `stakes`                   | Row `rest` is the counter: one row and one posting of 499 999.25 EUR. No number counts up                   |

## Names

| Actor id     | Name on the node | What it shows                               | Why this name                                                         |
| ------------ | ---------------- | ------------------------------------------- | --------------------------------------------------------------------- |
| `payments`   | Payments service | Sends one line for each payment             | The R1 name of the sender of payments. 16 characters (NEP-4)          |
| `calculator` | Fee service      | The table `lines`: one row for each fee     | The cards say "the fee service" for the actor that rounds             |
| `ledger`     | Fee ledger       | The journal: `Dr` merchant, `Cr` fee income | It shows `Dr` and `Cr` (ST-12)                                        |
| `control`    | Reconciler       | Compares the total: `DONE` or `FAILED`      | The word of G1: "break" is the difference that the reconciler records |

The cards name a fee by its row key: `fee-1`. The model's word "line" is not in the cards: in the word list a line is an entry of a statement.

## Layout on the 1200 by 675 grid

### One window holds the scene at 768 px

A window at 768 px is 997 by 561 scene px. The four boxes are 760 by 480 scene px. So the window at 768 px does not move, and it cuts nothing. A phone window (375 px) is 474 by 403 scene px, and a table is 352 wide. So:

- The rail to Fee service comes straight down from Payments service. The messages rest on it one above the other, with their tags at the right (MON-2).
- The rail to Fee ledger comes from below. Its last part holds the `POST` messages of a step.
- The rail to the Reconciler goes straight down from Fee ledger. The node, a `TOT` and its tag fit in one phone window.
- Two tables are never in one phone window as the target of a step.

### Zones

| Zone | Actors   | Zone rule | Label (ID-12)                |
| ---- | -------- | --------- | ---------------------------- |
| Data | All four | none      | `DATA`, right edge at x 1188 |

- **Decision (ST-10).** The rail to the ledger must go up, so the ledger is above its sender. With two zones, a box of Services is then below a box of Data, and ID-10 refuses that. The lesson does not teach a zone boundary. The ledger holds the money, so it keeps its zone, and the three services are drawn in it. The Design gate must accept this, or name a different zone.
- The lowest box is the Reconciler. It ends at y 544, under 651 (ST-8). The first box starts at y 64 (ST-9).
- Fee ledger ends at x 872, so it keeps off the label `DATA` (NEP-19).

### Actors

| Actor id     | Name             | Icon               | Kind (from the trace)             | Centre x, y | Box at its tallest     |
| ------------ | ---------------- | ------------------ | --------------------------------- | ----------- | ---------------------- |
| `control`    | Reconciler       | `payments-service` | `service`: node                   | 696, 512    | 560 to 832, 480 to 544 |
| `ledger`     | Fee ledger       | `ledger`           | `ledger`: T-account, 4 lines      | 696, 160    | 520 to 872, 64 to 256  |
| `payments`   | Payments service | `payments-service` | `service`: node                   | 288, 120    | 152 to 424, 88 to 152  |
| `calculator` | Fee service      | `database`         | `service` with rows: 3 rows, or 4 | 288, 432    | 112 to 464, 336 to 528 |

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4).
- Fee service has 4 rows in `fee-batch-naive` and `statement-half-even`, 2 rows in `refund-sign-naive` and `payment-float-naive`, and 3 rows in each other run. Its place is for 4 rows (ST-5).
- A run posts 2 to 4 entries. The T-account shows 4 lines and a count (K-9).
- Each of the four places has a measured reason:

| Place                        | Reason                                                                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payments service, y 120      | 184 px above Fee service. So at 1280 px a step that lights both shows the whole of Fee ledger and its name (steps 7, 8 and 12). In a lower place, the camera zooms to 1.3 and cuts them             |
| Reconciler, below Fee ledger | At 375 px, the window on the Reconciler does not show the table header of Fee service (steps 1 and 13)                                                                                              |
| Reconciler, y 512            | Fee ledger and the Reconciler are 480 px high together. So at 1280 px the camera does not zoom on them, and cuts no other box. Higher, the `20 ms` badge of the rail touches the rail to Fee ledger |
| Fee ledger, y 160            | 8 px lower, the window of step 9 at 1280 px cuts its table header                                                                                                                                   |
| 408 px between the columns   | With 8 px more, the window of step 1 at 375 px cuts a `20 ms` badge                                                                                                                                 |

### Edges

| Order | Edge id                  | Route (scene px)                                        | Length | Carries          | Latency |
| ----- | ------------------------ | ------------------------------------------------------- | ------ | ---------------- | ------- |
| 1     | `payments-to-calculator` | x 288 from y 152 to 336                                 | 184    | `line`, `refund` | 20 ms   |
| 2     | `calculator-to-ledger`   | x 288 from y 336 to 320; y 320 to x 696; x 696 to y 256 | 488    | `post`           | 20 ms   |
| 3     | `ledger-to-control`      | x 696 from y 256 to 480                                 | 224    | `total`          | 20 ms   |

- Edges 1 and 2 share the top port of Fee service and the 16 px above it (NEP-18 rule 5). Edges 2 and 3 share the bottom port of Fee ledger and the 64 px below it. At each port, one comes in and one goes out.
- No rail goes through a box, a chip or the zone label (NEP-19). No rail is one of a pair, so ST-15 and ST-16 do not apply.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element       | Where in B7                                                                                          | Rule           |
| ------------- | ---------------------------------------------------------------------------------------------------- | -------------- |
| Packet labels | `LINE` (`line`), `POST` (`post`), `TOT` (`total`), `REF` (`refund`). Four ops, four labels: no clash | NEP-24, NEP-25 |
| Amount tag    | Each message carries its amount                                                                      | MON-1          |
| Chips         | The Reconciler: `DONE` (Committed) or `FAILED` (Failed). Both are in the vocabulary                  | K-10           |
| Table         | KEY, POSTED and EXACT (measured). In the fixed fee run the POSTED cells are empty until the rounding | K-7            |
| T-account     | One line for each leg, with `Dr` and `Cr`. Never red and green                                       | K-9, MON-7     |

- An amount changes by text replacement with the crossfade of MON-11. No number counts up or down.
- EXACT is text in minor units: `25.4` is 0.254 EUR. The card `exact-fees` says so. It has at most four decimals. In `payment-float-naive` it is `1998.9999`, the first four decimals of the float. The card gives the whole number.
- In `stakes` the T-account shows no account names: the two amounts of 499 999.25 EUR need the width (MON-7). The row's accessible name has them.

## Designs and runs

| Scenario                | Played by               | Parameters that differ                      | Markers, in trace order                                                                                 |
| ----------------------- | ----------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `fee-batch-naive`       | stakes                  | `naive`, `fee`, 12.70 EUR, 2 000 000 lines  | `start`, `rounded-alone`, `first-posted`, `rest-posted`, `total-sent`, `break-found`                    |
| `fee-whole-cents-naive` | naive                   | `naive`, `fee`, 100.00 EUR, 3 lines         | `start`, `rounded-alone`, `first-posted`, `total-sent`, `totals-match`                                  |
| `fee-lines-naive`       | break                   | `naive`, `fee`, 12.70 EUR, 3 lines          | `start`, `rounded-alone`, `first-posted`, `total-sent`, `break-found`                                   |
| `fee-lines-fixed`       | fix, compliance, decide | `fixed`, `fee`, 12.70 EUR, 3 lines          | `start`, `accrued`, `rounded-once`, `remainder-allocated`, `first-posted`, `total-sent`, `totals-match` |
| `statement-half-even`   | alternatives            | `naive`, `statement`, 0.25 EUR, `half-even` | `start`, `rounded-alone`, `rounded-to-zero`, `first-posted`, `total-sent`, `totals-match`               |
| `statement-half-up`     | compare mode only       | `naive`, `statement`, 0.25 EUR, `half-up`   | `start`, `rounded-alone`, `mode-mismatch`, `first-posted`, `total-sent`, `break-found`                  |
| `payment-float-naive`   | trade-offs              | `naive`, `payment`, 19.99 EUR, 2 lines      | `start`, `float-read`, `float-truncated`, `first-posted`, `total-sent`, `break-found`                   |
| `refund-sign-naive`     | when-not                | `naive`, `refund`, 1.25 EUR                 | `start`, `rounded-alone`, `first-posted`, `refund-sent`, `refund-posted`, `total-sent`, `break-found`   |

The rate is 2% in each fee run, and the seed is 73, as in the model's fixtures. Each actor is in each run, at the same place (CMP-4). The model draws no random number. In the two `statement` runs the Reconciler rounds half-even: the half-up run ends `FAILED`, and the half-even run ends `DONE`. Neither mode is the correct one; the cards say so.

## Complexity counts

| Budget                     | Limit | B7                                      | How measured                         |
| -------------------------- | ----- | --------------------------------------- | ------------------------------------ |
| Nodes                      | 9     | 4                                       | Count                                |
| Edges                      | 12    | 3                                       | Count                                |
| SVG elements, Live Rails   | 400   | Under the limit                         | `every-step.spec.ts`                 |
| Elements animating at once | 12    | Under the limit                         | `every-step.spec.ts`                 |
| Packets visible            | 4     | 4 at most at rest: the renderer's limit | NEP-32; `stakes` sends 9 messages    |
| State colours lit at once  | 3     | 3 at most: In-flight, Committed, Failed | The state events of each step, below |
| Distinct keys              | 4     | 0                                       | Count                                |

## Per-step table

A step holds the events from its marker up to the next step's marker in the same run. The first step of each run opens at the run's first event (ST-27). A step whose marker is already used is a still (ST-29). Column A is "The sum of the parts equals the whole". In steps 16 to 18 it is "A charge plus its refund equals zero".

| #        | Step                               | Scenario                | Marker, events                  | Shows                                                                                                                                     | Focal element              | A                                              |
| -------- | ---------------------------------- | ----------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------- |
| 1        | `stakes`                           | `fee-batch-naive`       | `start`, 0 to 36                | Rows `fee-1` to `fee-3` with `0.25 EUR`, then row `rest` with 499 999.25 EUR. Four postings. The total goes to the Reconciler: `FAILED`   | Row `rest`, then the strip | Violated: 500 000.00, expected 508 000.00 EUR  |
| 2        | `round-each`                       | `fee-whole-cents-naive` | `rounded-alone`, 0 to 6         | A `LINE` of 100.00 EUR. Row `fee-1`: `2.00 EUR`, `200`. A `POST` goes to the ledger                                                       | Row `fee-1`                | Holds                                          |
| 3        | `good-day`                         | `fee-whole-cents-naive` | `first-posted`, 7 to 28         | Three entries of 2.00 EUR. The total, 6.00 EUR, goes to the Reconciler: `DONE`                                                            | The chip `DONE`            | Holds                                          |
| 4        | `fee-rounds`                       | `fee-lines-naive`       | `rounded-alone`, 0 to 6         | A `LINE` of 12.70 EUR. Row `fee-1`: `0.25 EUR`, `25.4`. The predict question opens                                                        | Row `fee-1`                | Holds                                          |
| 5        | `two-more`                         | `fee-lines-naive`       | `first-posted`, 7 to 24         | Three entries of 0.25 EUR. Rows `fee-2` and `fee-3` come in                                                                               | The ledger, then the strip | Violated: 0.50, expected 0.51 EUR, at event 17 |
| 6        | `cent-missing`                     | `fee-lines-naive`       | `total-sent`, 25 to 28          | A `TOT` of 0.75 EUR goes to the Reconciler: `FAILED`                                                                                      | The chip `FAILED`          | Violated: 0.75, expected 0.76 EUR              |
| 7        | `money-type`                       | `fee-lines-fixed`       | `start`, 0 to 3                 | The run starts again. A `LINE` of 12.70 EUR goes to Fee service                                                                           | The `LINE`                 | Holds                                          |
| 8        | `exact-fees`                       | `fee-lines-fixed`       | `accrued`, 4 to 10              | Rows `fee-1` to `fee-3` come in with `25.4` and no POSTED amount. No `POST`. The predict question opens                                   | The column EXACT           | Holds                                          |
| 9        | `round-once`                       | `fee-lines-fixed`       | `rounded-once`, 11 to 14        | The three POSTED cells come in: `0.26 EUR`, `0.25 EUR`, `0.25 EUR`                                                                        | The column POSTED          | Holds                                          |
| 10       | `last-cent`                        | `fee-lines-fixed`       | `remainder-allocated`, 15 to 16 | One `POST` of 0.76 EUR, with the reference `batch`, goes to the ledger                                                                    | The `POST`                 | Holds                                          |
| 11       | `parts-sum`                        | `fee-lines-fixed`       | `first-posted`, 17 to 26        | Three entries: 0.26, 0.25 and 0.25 EUR. A `TOT` of 0.76 EUR goes to the Reconciler: `DONE`                                                | The ledger, then `DONE`    | Holds: 0.76, expected 0.76 EUR                 |
| 12       | `alt-half-even`                    | `statement-half-even`   | `start`, 0 to 3                 | A `LINE` of 0.25 EUR goes to Fee service. The predict question opens                                                                      | The `LINE`                 | Holds                                          |
| 13       | `alt-one-cent`                     | `statement-half-even`   | `rounded-alone`, 4 to 33        | Rows `fee-1` to `fee-4`: `0.00`, `0.02`, `0.02`, `0.04 EUR` beside `0.5`, `1.5`, `2.5`, `3.5`. Three entries. A `TOT` of 0.08 EUR: `DONE` | The column POSTED          | Holds: 0.08, expected 0.08 EUR                 |
| 14       | `float-boundary`                   | `payment-float-naive`   | `float-read`, 0 to 20           | Rows `payment-1` and `payment-2`: `19.98 EUR`. Two entries. A `TOT` of 39.96 EUR: `FAILED`                                                | Row `payment-1`            | Violated: 39.96, expected 39.98 EUR            |
| 15       | `costs`                            | `payment-float-naive`   | still                           | The last frame of step 14                                                                                                                 | None                       |                                                |
| 16       | `refund`                           | `refund-sign-naive`     | `rounded-alone`, 0 to 19        | Row `fee-1`: `0.03 EUR`, `2.5`. A `REF`. Row `refund`: `−0.02 EUR`, `-2.5`. The second entry has its accounts exchanged. `FAILED`         | Row `refund`               | Violated: 0.01, expected 0.00 EUR              |
| 17 to 18 | `when-not`, `currency-digits`      | `refund-sign-naive`     | still                           | The last frame of step 16                                                                                                                 | None                       |                                                |
| 19 to 22 | `audit`, the three `decide-` steps | `fee-lines-fixed`       | still                           | The last frame of step 11                                                                                                                 | None                       |                                                |

- Steps 1, 13, 14 and 16 each play a whole run, or nearly. They play for 12.0, 10.0, 6.6 and 6.4 seconds. The longest step of a published lesson plays for 13.6 seconds (E1). So the model gets no marker between two lines.
- Steps 9 and 10: the table shows the answer of the question at `round-once`, so the question is on `exact-fees`.
- State colours: In-flight for a message on its way, Committed for `DONE` and the posted lines, Failed for `FAILED`. No step lights a fourth (PAL-8).

## Reduced motion

In reduced motion each step ends on the frame of full motion, with its messages at rest and with order badges. At most four messages rest (NEP-32): the last four of the step. The cards give the order of events in words. Each chip has its word, and each row its text, so no step needs colour to be read.

Node names in reading order (A11Y-11): Payments service, Fee service, Fee ledger, Reconciler.

## Phone and narrow screens

Narrower than 864 px the camera shows a window (RSP-5). The built page gives these results at the end of each step:

- **768 px:** no window cuts a text, a box, a packet, a tag, a chip or a badge, with motion and in reduced motion.
- **375 px, with motion:** no window cuts a text, a packet, a tag, a chip or a badge (RSP-10). In some steps, 5 px of the side of an unlit table show at an edge. In a still, the edge cuts the rows of Fee service under its header.
- **375 px, reduced motion:** as with motion, but the edge cuts the tag of one `LINE` in step 1, and one order badge in steps 6 and 11. Each belongs to an earlier message of the step. They are in the list of **CAM-14**.
- **1280 px, with motion:** steps 7, 8 and 12 show each box whole. In step 9 the camera zooms on Fee service, and the edge cuts the top of the dimmed Fee ledger. It cuts no text. In reduced motion it cuts nothing.
- No table text has an ellipsis at any width, and no text is on other text.

## Compare mode

| Pair               | Steps                           | What differs                                                                                                                    |
| ------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Fix, naive         | The fix steps                   | The naive side posts three times 0.25 EUR and ends `FAILED`. The fixed side posts 0.26, 0.25 and 0.25 EUR                       |
| Half-up, half-even | `alt-half-even`, `alt-one-cent` | Row `fee-1`: 0.01 EUR or 0.00 EUR. Row `fee-3`: 0.03 EUR or 0.02 EUR. The totals: 0.10 EUR and `FAILED`, or 0.08 EUR and `DONE` |

Part 5 plays its second design, so compare mode pairs the first design with it (`defaultPair`). The fix run is a different day.

The difference of the two modes is 0.02 EUR, 2 minor units. The compare strip has four rows (CMP-6), and none is a money amount. The two tables and the two invariant bars show the amounts.

In compare mode the two runs are complete at both steps. The markers `start` and `rounded-alone` belong to earlier steps of the lesson, and a side does not know which steps play its run (`timeline.ts`, `partition`). See request 1.

`float-boundary` and `refund` play naive runs after the fix. The player calls such a run "the fixed design" (`designName`). So part 5 also names these two runs, and the page says "the binary float design" and "the signed rounding design". Compare mode offers them in its selectors.

## Requests to other tasks

1. **Player.** In compare mode, a lesson that uses one marker in two parts shows the end of the run from the first part on. This is also so in the published lessons.
2. **Player.** The compare strip shows no difference in money.

## Ready-to-paste scene block

The block is in [`lesson.toml`](../../../lessons/b7-decimals-and-rounding-in-ledgers/lesson.toml). It is the source: this page does not repeat it.

## Verification

- `cargo run -p sdc -- check` reports no problem. `vale` reports no error for the lesson.
- The golden test compares the eight traces. The numbers of the cards come from them. The numbers of the decide cards come from the model tests `split-two-parts` and `interest-daily`.
- `packages/site/e2e/a11y/b7-page.spec.ts` has the expectations of this page, written by hand. `camera.spec.ts` has the end of each step.
- 22 steps at 1280, 768 and 375 px, with motion and in reduced motion: 132 frames, in real Chromium.
- Not done: a second reader for the text.
