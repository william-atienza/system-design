# B7 Decimals and rounding in ledgers: scene and motion specification

Owner: P1-115 (Motion and Visual Designer). Status: draft. The lesson is `draft` until the decimals model (P1-73) is on `main`.

This page fixes where each actor of the B7 lesson sits, and what each step lights and moves. It follows the [scene template](../scene-template.md) and the Live Rails rules of the [design language](../../design-language.md).

Sources:

- The script: [`lessons/b7-decimals-and-rounding-in-ledgers/`](../../../lessons/b7-decimals-and-rounding-in-ledgers/), with 23 steps and eight runs.
- The decimals model (P1-73, `crates/sim-models/src/decimals.rs`, `decimals::MARKERS`), at commit `2bb18a0` of the branch of lane A, and its notes for the author (`/mnt/project-files/batch19/b7-model-notes.md`). It is not on `main`.

**What is measured.** The lesson was built on a copy of that model. `sdc build` compiled it, and each marker of the 23 steps was in its trace. Each step was measured on the built page at 375 and 1280 px, with motion and with reduced motion ([Verification](#verification)). The numbers on this page are not goldens (ST-42): P1-110.B7 measures again on the merged model.

## The scene at a glance

```text
x:   0  32   304            776      1128  1200
y128 [ Reconciler ] <------ [ Fee ledger ]     DATA
                              ACCOUNT  Dr  Cr
y232 [ Payments service ]         ^
            |                     |
            v      +--------------+   y 440
y552 [ Fee service ]
       KEY    POSTED    UNROUNDED
       fee-1  0.25 EUR  25.4
```

Four nodes, three rails, one zone. The money goes down at the left, up to the ledger at the right, and its total goes left to the reconciler.

| Picture                    | Where                      | What the viewer sees                                                                                        |
| -------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A fraction that is lost    | `fee-rounds`               | Row `fee-1`: UNROUNDED `25.4` beside POSTED `0.25 EUR`                                                      |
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

### Each table gets its messages from above or from below

A phone window is 474 by 403 scene px. A table is 352 wide. A message that comes to a table from the side rests beside it with its amount tag, and the two are wider than the window: the first layout cut `POST` and its amount in 6 steps. So:

- The rail to Fee service comes straight down from Payments service. The messages rest on it one above the other, with their tags at the right (MON-2).
- The rail to Fee ledger comes from below. Its bends are 16 px above Fee service (NEP-18 rule 3), so its last part is 208 px long and holds each `POST` of a step.
- The rail to the Reconciler goes sideways. A node is 272 wide, so the node, a `TOT` and its tag fit in one window.
- Two tables are never in one window. Fee ledger is 400 px right of the window on Fee service, and Fee service starts below the window on the Reconciler.

### Zones

| Zone | Actors   | Zone rule | Label (ID-12)                |
| ---- | -------- | --------- | ---------------------------- |
| Data | All four | none      | `DATA`, right edge at x 1188 |

- **Decision (ST-10).** The rail to the ledger must go up, so the ledger is above its sender. With two zones, a box of Services is then below a box of Data, and ID-10 refuses that. The lesson does not teach a zone boundary. The ledger holds the money, so it keeps its zone, and the three services are drawn in it. The Design gate must accept this, or name a different zone.
- The lowest box is Fee service. It ends at y 648, under 651 (ST-8). The first box starts at y 32 (ST-9).
- Fee ledger ends at x 1128, so it keeps off the label `DATA` (NEP-19). The window on Fee ledger holds the label whole.

### Actors

| Actor id     | Name             | Icon               | Kind (from the trace)             | Centre x, y | Box at its tallest     |
| ------------ | ---------------- | ------------------ | --------------------------------- | ----------- | ---------------------- |
| `control`    | Reconciler       | `payments-service` | `service`: node                   | 168, 128    | 32 to 304, 96 to 160   |
| `ledger`     | Fee ledger       | `ledger`           | `ledger`: T-account, 4 lines      | 952, 128    | 776 to 1128, 32 to 224 |
| `payments`   | Payments service | `payments-service` | `service`: node                   | 200, 232    | 64 to 336, 200 to 264  |
| `calculator` | Fee service      | `database`         | `service` with rows: 3 rows, or 4 | 200, 552    | 24 to 376, 456 to 648  |

- Each centre is on the 8 px grid, and each box keeps 24 px from the scene's edges (ST-4).
- Fee service has 4 rows in `fee-batch-naive` and `statement-half-even`, 2 rows in `refund-sign-naive` and 3 rows in each other run. Its place is for 4 rows (ST-5).
- A run posts 3 or 4 entries. The T-account shows 4 lines and a count (K-9).
- Each of the four places was moved for a measured reason:

| Place                   | Reason, at 375 px                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| Fee service, y 552      | The first message at rest above it is below the window on the Reconciler, not on its edge              |
| Payments service, y 232 | Its box is above the window on Fee service, and its order badge is in that window whole                |
| Fee ledger, x 952       | The `20 ms` badge of its rail is left of its window. The label `DATA` is in its window whole           |
| The rail at y 440       | The order badges and the `20 ms` badge on it are below the windows on the Reconciler and on Fee ledger |

### Edges

| Order | Edge id                  | Route (scene px)                                        | Length | Carries          | Latency |
| ----- | ------------------------ | ------------------------------------------------------- | ------ | ---------------- | ------- |
| 1     | `payments-to-calculator` | x 200 from y 264 to 456                                 | 192    | `line`, `refund` | 20 ms   |
| 2     | `calculator-to-ledger`   | x 200 from y 456 to 440; y 440 to x 952; x 952 to y 224 | 984    | `post`           | 20 ms   |
| 3     | `ledger-to-control`      | y 128 from x 776 to 304                                 | 472    | `total`          | 20 ms   |

- Edges 1 and 2 share the top port of Fee service and the 16 px above it (NEP-18 rule 5). One comes in and one goes out.
- No rail goes through a box, a chip or the zone label (NEP-19). No rail is one of a pair, so ST-15 and ST-16 do not apply.

### Glyphs, tags and labels used

Only existing tokens, icons and glyphs are used (ST-26).

| Element       | Where in B7                                                                                              | Rule           |
| ------------- | -------------------------------------------------------------------------------------------------------- | -------------- |
| Packet labels | `LINE` (`line`), `POST` (`post`), `TOT` (`total`), `REF` (`refund`). Four ops, four labels: no clash     | NEP-24, NEP-25 |
| Amount tag    | Each message carries its amount                                                                          | MON-1          |
| Chips         | The Reconciler: `DONE` (Committed) or `FAILED` (Failed). Both are in the vocabulary                      | K-10           |
| Table         | KEY, POSTED and UNROUNDED (measured). In the fixed fee run the POSTED cells are empty until the rounding | K-7            |
| T-account     | One line for each leg, with `Dr` and `Cr`. Never red and green                                           | K-9, MON-7     |

- An amount changes by text replacement with the crossfade of MON-11. No number counts up or down.
- UNROUNDED is text in minor units: `25.4` is 0.254 EUR. The card `exact-fees` says so.

## Designs and runs

| Scenario                | Played by               | Parameters that differ                      | Markers, in trace order                                                                                 |
| ----------------------- | ----------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `fee-batch-naive`       | stakes                  | `naive`, `fee`, 12.70 EUR, 2 000 000 lines  | `start`, `rounded-alone`, `first-posted`, `rest-posted`, `total-sent`, `break-found`                    |
| `fee-whole-cents-naive` | naive                   | `naive`, `fee`, 100.00 EUR, 3 lines         | `start`, `rounded-alone`, `first-posted`, `total-sent`, `totals-match`                                  |
| `fee-lines-naive`       | break                   | `naive`, `fee`, 12.70 EUR, 3 lines          | `start`, `rounded-alone`, `first-posted`, `total-sent`, `break-found`                                   |
| `fee-lines-fixed`       | fix, compliance, decide | `fixed`, `fee`, 12.70 EUR, 3 lines          | `start`, `accrued`, `rounded-once`, `remainder-allocated`, `first-posted`, `total-sent`, `totals-match` |
| `statement-half-even`   | alternatives            | `naive`, `statement`, 0.25 EUR, `half-even` | `start`, `rounded-alone`, `rounded-to-zero`, `first-posted`, `total-sent`, `totals-match`               |
| `statement-half-up`     | compare mode only       | `naive`, `statement`, 0.25 EUR, `half-up`   | `start`, `rounded-alone`, `mode-mismatch`, `first-posted`, `total-sent`, `break-found`                  |
| `payment-float-naive`   | trade-offs              | `naive`, `payment`, 19.99 EUR, 3 lines      | `start`, `float-read`, `float-truncated`, `first-posted`, `total-sent`, `break-found`                   |
| `refund-sign-naive`     | when-not                | `naive`, `refund`, 1.25 EUR                 | `start`, `rounded-alone`, `first-posted`, `refund-sent`, `refund-posted`, `total-sent`, `break-found`   |

The rate is 2% in each fee run, and the seed is 73, as in the model's fixtures. Each actor is in each run, at the same place (CMP-4). The model draws no random number. In the two `statement` runs the Reconciler rounds half-even: the half-up run ends `FAILED`, and the half-even run ends `DONE`. Neither mode is the correct one; the cards say so.

## Complexity counts

| Budget                     | Limit | B7                                      | How measured                         |
| -------------------------- | ----- | --------------------------------------- | ------------------------------------ |
| Nodes                      | 9     | 4                                       | Count                                |
| Edges                      | 12    | 3                                       | Count                                |
| SVG elements, Live Rails   | 400   | Not measured                            | P1-110.B7                            |
| Elements animating at once | 12    | Not measured                            | P1-110.B7, `every-step.spec.ts`      |
| Packets visible            | 4     | 4 at most at rest: the renderer's limit | NEP-32; `stakes` sends 9 messages    |
| State colours lit at once  | 3     | 3 at most: In-flight, Committed, Failed | The state events of each step, below |
| Distinct keys              | 4     | 0                                       | Count                                |

## Per-step table

A step holds the events from its marker up to the next step's marker in the same run. The first step of each run opens at the run's first event (ST-27). A step whose marker is already used is a still (ST-29). Column A is "The sum of the parts equals the whole". In steps 16 to 18 it is "A charge plus its refund equals zero".

| #        | Step                              | Scenario                | Marker, events                  | Shows                                                                                                                                     | Focal element              | A                                              |
| -------- | --------------------------------- | ----------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------- |
| 1        | `stakes`                          | `fee-batch-naive`       | `start`, 0 to 36                | Rows `fee-1` to `fee-3` with `0.25 EUR`, then row `rest` with 499 999.25 EUR. Four postings. The total goes to the Reconciler: `FAILED`   | Row `rest`, then the strip | Violated: 500 000.00, expected 508 000.00 EUR  |
| 2        | `round-each`                      | `fee-whole-cents-naive` | `rounded-alone`, 0 to 6         | A `LINE` of 100.00 EUR. Row `fee-1`: `2.00 EUR`, `200`. A `POST` goes to the ledger                                                       | Row `fee-1`                | Holds                                          |
| 3        | `good-day`                        | `fee-whole-cents-naive` | `first-posted`, 7 to 28         | Three entries of 2.00 EUR. The total, 6.00 EUR, goes to the Reconciler: `DONE`                                                            | The chip `DONE`            | Holds                                          |
| 4        | `fee-rounds`                      | `fee-lines-naive`       | `rounded-alone`, 0 to 6         | A `LINE` of 12.70 EUR. Row `fee-1`: `0.25 EUR`, `25.4`. The predict question opens                                                        | Row `fee-1`                | Holds                                          |
| 5        | `two-more`                        | `fee-lines-naive`       | `first-posted`, 7 to 24         | Three entries of 0.25 EUR. Rows `fee-2` and `fee-3` come in                                                                               | The ledger, then the strip | Violated: 0.50, expected 0.51 EUR, at event 17 |
| 6        | `cent-missing`                    | `fee-lines-naive`       | `total-sent`, 25 to 28          | A `TOT` of 0.75 EUR goes to the Reconciler: `FAILED`                                                                                      | The chip `FAILED`          | Violated: 0.75, expected 0.76 EUR              |
| 7        | `money-type`                      | `fee-lines-fixed`       | `start`, 0 to 3                 | The run starts again. A `LINE` of 12.70 EUR goes to Fee service                                                                           | The `LINE`                 | Holds                                          |
| 8        | `exact-fees`                      | `fee-lines-fixed`       | `accrued`, 4 to 10              | Rows `fee-1` to `fee-3` come in with `25.4` and no POSTED amount. No `POST`. The predict question opens                                   | The column UNROUNDED       | Holds                                          |
| 9        | `round-once`                      | `fee-lines-fixed`       | `rounded-once`, 11 to 14        | The three POSTED cells come in: `0.26 EUR`, `0.25 EUR`, `0.25 EUR`                                                                        | The column POSTED          | Holds                                          |
| 10       | `last-cent`                       | `fee-lines-fixed`       | `remainder-allocated`, 15 to 16 | One `POST` of 0.76 EUR, with the reference `batch`, goes to the ledger                                                                    | The `POST`                 | Holds                                          |
| 11       | `parts-sum`                       | `fee-lines-fixed`       | `first-posted`, 17 to 26        | Three entries: 0.26, 0.25 and 0.25 EUR. A `TOT` of 0.76 EUR goes to the Reconciler: `DONE`                                                | The ledger, then `DONE`    | Holds: 0.76, expected 0.76 EUR                 |
| 12       | `alt-half-even`                   | `statement-half-even`   | `start`, 0 to 3                 | A `LINE` of 0.25 EUR goes to Fee service. The predict question opens                                                                      | The `LINE`                 | Holds                                          |
| 13       | `alt-one-cent`                    | `statement-half-even`   | `rounded-alone`, 4 to 33        | Rows `fee-1` to `fee-4`: `0.00`, `0.02`, `0.02`, `0.04 EUR` beside `0.5`, `1.5`, `2.5`, `3.5`. Three entries. A `TOT` of 0.08 EUR: `DONE` | The column POSTED          | Holds: 0.08, expected 0.08 EUR                 |
| 14       | `float-boundary`                  | `payment-float-naive`   | `float-read`, 0 to 28           | Rows `payment-1` to `payment-3`: `19.98 EUR`. Three entries. A `TOT` of 59.94 EUR: `FAILED`                                               | Row `payment-1`            | Violated: 59.94, expected 59.97 EUR            |
| 15       | `costs`                           | `payment-float-naive`   | still                           | The last frame of step 14                                                                                                                 | None                       |                                                |
| 16       | `refund`                          | `refund-sign-naive`     | `rounded-alone`, 0 to 19        | Row `fee-1`: `0.03 EUR`, `2.5`. A `REF`. Row `refund`: `−0.02 EUR`, `-2.5`. The second entry has its accounts exchanged. `FAILED`         | Row `refund`               | Violated: 0.01, expected 0.00 EUR              |
| 17 to 18 | `when-not`, `currency-digits`     | `refund-sign-naive`     | still                           | The last frame of step 16                                                                                                                 | None                       |                                                |
| 19 to 23 | `audit`, the four `decide-` steps | `fee-lines-fixed`       | still                           | The last frame of step 11                                                                                                                 | None                       |                                                |

- Steps 1, 13, 14 and 16 each play a whole run, with 5 to 9 messages. The model has no marker between two lines of a run. See request 4.
- Steps 9 and 10: the table shows the answer of the question at `round-once`, so the question is on `exact-fees`.
- State colours: In-flight for a message on its way, Committed for `DONE` and the posted lines, Failed for `FAILED`. No step lights a fourth (PAL-8).

## Reduced motion

In reduced motion each step ends on the frame of full motion, with its messages at rest and with order badges. At most four messages rest (NEP-32): the last four of the step. The cards give the order of events in words. Each chip has its word, and each row its text, so no step needs colour to be read.

Node names in reading order (A11Y-11): Reconciler, Fee ledger, Payments service, Fee service.

## Phone and narrow screens

Narrower than 864 px the camera shows a window (RSP-5). At 375 px it is 474 by 403 scene px. The built page gives these results at the end of each step, with motion and in reduced motion:

- **No window cuts a text, a packet, a tag, a chip or an order badge** (RSP-10). No text is on other text.
- The window on Fee service holds its table whole, and the messages at rest above it.
- The window on Fee ledger holds the T-account, each `POST` at rest under it and the label `DATA`.
- The window on the Reconciler holds the node, its chip, the `TOT` and its amount, and Payments service whole.
- The margins are small: 2 to 10 scene px at four places ("Actors", second table). A change of a box size or of a rest place in the player needs a new measurement.
- Three texts have an ellipsis at each width. The scene cannot fix them: requests 1 and 2.
- **768 px is not solved.** The window there is wider, and it cuts rows of Fee service or of Fee ledger in most steps. P1-110.B7 must measure it, or the lead must accept it.

At 1280 px no text is cut. In steps 7 to 9 and 12 the camera zooms on Fee service, and the edge of the frame cuts the boxes of the dimmed Fee ledger and Reconciler, not their text.

## Compare mode

| Pair               | Steps                           | What differs                                                                                                                    |
| ------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Fix, naive         | The fix steps                   | The naive side posts three times 0.25 EUR and ends `FAILED`. The fixed side posts 0.26, 0.25 and 0.25 EUR                       |
| Half-up, half-even | `alt-half-even`, `alt-one-cent` | Row `fee-1`: 0.01 EUR or 0.00 EUR. Row `fee-3`: 0.03 EUR or 0.02 EUR. The totals: 0.10 EUR and `FAILED`, or 0.08 EUR and `DONE` |

The difference of the two modes is 0.02 EUR, 2 minor units. The two sides share the markers `start`, `rounded-alone`, `first-posted` and `total-sent`. `first-posted` is at 40 ms for half-up and at 140 ms for half-even, which posts nothing for `fee-1`. The compare strip has four rows (CMP-6), and none is a money amount: request 3.

## Requests to other tasks

1. **Model (P1-73).** The account name `fee-income` is cut to "fee inco…" in the T-account at each width. A name of 8 characters or fewer, such as `fees`, is whole.
2. **Model (P1-73) or player.** In `payment-float-naive` the head `UNROUNDED` is cut to "UNROUND…" and the value to "1998.999…". The card gives the whole number. A shorter field name, such as `exact`, repairs the head only.
3. **Player (P1-115 note).** The compare strip shows no difference in money. Until it does, the card `alt-one-cent` and the two tables give the 0.02 EUR.
4. **Model (P1-73).** A marker on the second line of a run, such as `second-line`, lets `stakes`, `float-boundary`, `refund` and `alt-one-cent` be two steps each.
5. **Wiring (P1-110.B7).** Compare mode must offer the pair `statement-half-up` and `statement-half-even`. The fix run is a different batch, so "fix beside half-even" compares two different days.
6. **Wiring (P1-110.B7).** Check each number of the cards against the goldens of the merged model: the list is in the comment at the top of `lesson.toml`. Three runs of the lesson have no fixture in the model: `fee-whole-cents-naive`, `fee-lines-naive` and `fee-lines-fixed` (`fee` with 3 lines).

## Ready-to-paste scene block

The block is in [`lesson.toml`](../../../lessons/b7-decimals-and-rounding-in-ledgers/lesson.toml). It is the source: this page does not repeat it.

## Verification

- `cargo run -p sdc -- check` reports no problem on this branch. `vale` reports no error for the lesson.
- `cargo run -p sdc -- build` stops with SDC072 on this branch: the model is not on `main`. On a copy with the model of lane A (`2bb18a0`) it compiles the lesson: 28 894 B, about 6 453 B gzipped.
- 23 steps at 375 and 1280 px, with motion and in reduced motion: 92 frames, in real Chromium. The captures are in `/mnt/project-files/batch19/lane-b/`.
- Not done: goldens, the digest lines, both themes, 768 px, the element counts, the accessibility run and compare mode on the page.
