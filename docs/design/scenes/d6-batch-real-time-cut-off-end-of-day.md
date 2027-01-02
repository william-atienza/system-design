# D6 Batch versus real time, cut-off and end of day: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: draft (P1-110.D6). The model is not built. No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

**Each id, parameter, marker, row field and time on this page is from the model contract.** The script writer wrote the contract before the model (`d6-model.md` in the briefs of batch 29). The model builder follows it, and publishes it as `docs/models/batch-cutoff.md`. The wiring compares this page with that file.

Sources:

- The script: [`lessons/d6-batch-real-time-cut-off-end-of-day/`](../../../lessons/d6-batch-real-time-cut-off-end-of-day/), with 23 steps and six runs.
- The model: `batch-cutoff` (P1-100 slice D6), in the bundle `module-d6`.
- MF-28 and MF-29 of the plan: the 2 failures. BK-37: a late event is never dropped.
- The provider pages of the cloud rows are in [`lessons/clouds.toml`](../../../lessons/clouds.toml), with the words that support each claim.

## The main picture

Step 7, `no-file`. The table of the orders has 4 rows with the date `2027-06-14`. The file row of the job reads `3 payments` and `360.00 EUR`. The chip of Payments service 2 reads `SKEWED`.

- Step 10, `next-day`, is the same picture with the calendar: the row `p-4` has the date `2027-06-15`, and the calendar row has `2027-06-15`. The chip `SKEWED` is there too. The same late clock, and a correct date.
- Step 12, `two-pass`, is the third picture: 2 rows of 450.00 EUR with 2 different dates.

## Layout

| Actor id     | Name on the node   | Icon               | Zone     | Kind           | Centre x, y |
| ------------ | ------------------ | ------------------ | -------- | -------------- | ----------- |
| `app`        | Mobile app         | `mobile-app`       | customer | node           | 480, 64     |
| `payments-1` | Payments service 1 | `payments-service` | services | node           | 160, 224    |
| `payments-2` | Payments service 2 | `payments-service` | services | node           | 480, 224    |
| `job`        | End-of-day job     | `scheduler`        | services | store, 1 row   | 1000, 224   |
| `orders`     | Payment orders     | `database`         | data     | store, 4 rows  | 320, 432    |
| `calendar`   | Business calendar  | `database`         | data     | store, 1 row   | 1000, 432   |

| Box                | Left to right | Top to bottom |
| ------------------ | ------------- | ------------- |
| Mobile app         | 344 to 616    | 32 to 96      |
| Payments service 1 | 24 to 296     | 192 to 256    |
| Payments service 2 | 344 to 616    | 192 to 256    |
| End-of-day job     | 824 to 1176   | 164 to 284    |
| Payment orders     | 144 to 496    | 336 to 528    |
| Business calendar  | 824 to 1176   | 372 to 492    |

- **The services and the job write the tables in place** (ST-17), as the wallet service of D4 does. So the scene has one pair of rails: the app and Payments service 2. The rails are at x 472 and x 488, from y 96 to y 192. The rail is 96 px long, so it has a time badge (NEP-34).
- **Why only one service has a rail.** One app above 2 services has no straight place for the second pair. Rule 3c of NEP-18 is for 2 boxes above one box. So the payments of the other customers start in Payments service 1, and their apps are not in the scene. The model of C3 does the same.
- **Checked by calculation, with the rules of `crates/sdc/src/check/scene.rs`.** Each box is 24 px or more from the sides and the bottom. Each box is 32 px or more from the top (SDC090). The services are 96 px below the app, and the job is 68 px below it. The orders are 52 px below the job and 80 px below the services. The calendar is 88 px below the job (SDC091, 48 px or more). The pair is in line (SDC092). The rail is in no box (SDC094). `sdc check` ran the pair rule. It runs the 3 other rules only when the model exists.
- The orders are below and between the 2 services, which write them. The calendar is below the job, which changes it. No table is below a box that does not write it.
- The tag row of a `PAY` packet goes to about x 768 at scale 0.72 (ST-18). The job starts at x 824.
- The job has a table, so it is a store: 352 px wide. Its kind is `store` in each run, so its box has one size before and after the file row (ST-6).
- Each table names its columns. The key column is the payment, the calendar or the file.

| Table      | KEY         | Column 2        | Column 3        |
| ---------- | ----------- | --------------- | --------------- |
| `orders`   | `p-1`…`p-4` | AMOUNT          | BUSINESS DATE   |
| `calendar` | `transfers` | BUSINESS DATE   | CUT-OFF         |
| `files`    | `file-14`   | PAYMENTS        | TOTAL           |

- **Each column is a real field.** The 3 tables are tables of the bank or the state of our own job. No row has a status. The instant of an order is a field of the row. It shows in the accessible name, in "What changed" and in the inspector.
- A date is `2027-06-14`: 10 characters. The heading BUSINESS DATE has 13. The wiring looks at the 2 at scale 0.72.
- Each packet label is a full word: `PAY`, `DONE`, `REFUSED`, `BALANCE`.

Decisions:

- **Zones (ST-10).** The job is in Services, and the 2 tables are in Data. The lesson teaches no zone boundary.
- **One box for the job.** The breakdown test gives "no" at question 4 for the parts of the job. Each part needs a rail to a table, and the scene has no place for them. The plan decides the same. The card `end-of-day` names the 3 parts: a timer, the close and the file builder.
- **The calendar is only in the runs with a stored date.** In the naive design no store has the date. The fix adds the box.
- **No wallet ledger.** The plan has 6 actors and no ledger. The service sends the balance to the app.
- **Two invariants on the page.** The model has a third, "Each payment has exactly one business date". With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2).
- **No stage.** One step has the inspector: `next-day`.
- **The phone (PANE-7)** is the phone of our customer. It has no field for a date.

## State words

`idle`, `waiting`, `done` and `failed` are the chips of the app. `waiting` and `closed` are the chips of the job. `skewed` is the chip that the fault `clock-skew` gives to Payments service 2. A row has no state word.

## Time

1 ms of the run is 1 s of the day. In the 4 cut-off runs, 0 ms is 16:55:00 and the cut-off is at 300 ms. In the 2 limit runs, 0 ms is 07:49:00. The timeline shows milliseconds. The cards give the times of day.

## Runs

| Scenario               | Played by               | Set                                              | What it shows                                                        |
| ---------------------- | ----------------------- | ------------------------------------------------ | -------------------------------------------------------------------- |
| `before-cut-off-quiet` | stakes, naive           | `own-clock`; no fault                            | 3 orders with 14 June. The file: 3 payments, 360.00 EUR. Balance 380.00 EUR |
| `own-clock-skew`       | break                   | `own-clock`; the clock of service 2 is 90 s late | The order of 17:00:40 has 14 June. 480.00 EUR against 360.00 EUR     |
| `stored-date-skew`     | fix, compliance, decide | `calendar`; the same fault                       | The order of 17:00:40 has 15 June                                    |
| `utc-date-limit`       | alternatives            | `utc-clock`; 2 payments of 450.00 EUR            | 2 orders with 2 dates. Balance 100.00 EUR                            |
| `business-date-limit`  | trade-offs              | `calendar`; the same 2 payments                  | One order. `REFUSED`. Balance 550.00 EUR                             |
| `in-flight-at-cut-off` | when-not                | `calendar`; the payment arrives at 16:59:59      | The order has 15 June                                                |

Compare mode puts `own-clock-skew` beside `stored-date-skew`. At steps 11 to 13 it puts `business-date-limit` beside `utc-date-limit`.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                      | Scenario               | Marker            | Shows                                                                                     | Phone   |
| ----- | ------------------------- | ---------------------- | ----------------- | ----------------------------------------------------------------------------------------- | ------- |
| 1     | `stakes`                  | `before-cut-off-quiet` | `ready`           | 2 rows come into the orders, with 14 June                                                 | Idle    |
| 2     | `good-day`                | `before-cut-off-quiet` | `pay-sent`        | `PAY` 120.00 EUR; the row `p-3`; `DONE`; `BALANCE` 380.00 EUR                             | Done    |
| 3     | `end-of-day`              | `before-cut-off-quiet` | `day-closed`      | The file row: 3 payments, 360.00 EUR; the job: `CLOSED`; the row `p-4` with 15 June       | 380.00  |
| 4     | `late-clock`              | `own-clock-skew`       | `ready`           | `SKEWED` on service 2; 3 rows; the file row. The predict question                         | Idle    |
| 5     | `wrong-day`               | `own-clock-skew`       | `pay-sent`        | `PAY`; the row `p-4` with 14 June; the invariant is violated                              | Sending |
| 6     | `app-says-done`           | `own-clock-skew`       | `not-in-file`     | `DONE`; the app: `DONE`. The predict question                                             | Done    |
| 7     | `no-file`                 | `own-clock-skew`       | `balance-sent`    | `BALANCE` 380.00 EUR                                                                      | 380.00  |
| 8     | `one-date`                | `stored-date-skew`     | `ready`           | The calendar row with 14 June; 3 rows in the orders                                       | Idle    |
| 9     | `close-and-change`        | `stored-date-skew`     | `day-closed`      | The file row, and the calendar row changes to 15 June: one bracket                        | Idle    |
| 10    | `next-day`                | `stored-date-skew`     | `pay-sent`        | `PAY`; the row `p-4` with 15 June; `DONE`; `BALANCE`. The inspector                       | Done    |
| 11    | `utc-day`                 | `utc-date-limit`       | `ready`           | `PAY` 450.00 EUR; the row `p-1` with 14 June; `DONE`; `BALANCE` 550.00 EUR. The predict question | Done |
| 12    | `two-pass`                | `utc-date-limit`       | `second-pay-sent` | `PAY`; the row `p-2` with 15 June; `DONE`; `BALANCE` 100.00 EUR; the invariant is violated | 100.00  |
| 13    | `options`                 | `utc-date-limit`       | `second-pay-sent` | Still                                                                                     | none    |
| 14    | `limit-day`               | `business-date-limit`  | `ready`           | The calendar row with 15 June; the row `p-1`; the second `PAY`; `REFUSED`; no second row  | Failed  |
| 15    | `holiday`                 | `business-date-limit`  | `ready`           | Still                                                                                     | 550.00  |
| 16    | `costs`                   | `business-date-limit`  | `ready`           | Still                                                                                     | none    |
| 17    | `in-flight`               | `in-flight-at-cut-off` | `ready`           | `PAY` in flight; the close; then the row `p-4` with 15 June                               | Done    |
| 18    | `when-not`                | `in-flight-at-cut-off` | `ready`           | Still                                                                                     | none    |
| 19-23 | `audit`, the decide steps | `stored-date-skew`     | `pay-sent`        | Stills                                                                                    | none    |

- Focal element: the row `p-4` at steps 5, 10 and 17; the file row at steps 3 and 7; the calendar row at step 9; the 2 rows at step 12; the app at step 14.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for `REFUSED`, `FAILED` or a violated invariant row.
- No step has more than one packet at a time. The largest run has 6 messages.
- At step 5 the invariant row changes before the question of step 6. The question asks where the payment is, and the row says only that the file is not complete.
- The full play must take 90 s or less at 1x. The lesson has 24 messages in all its runs, so the wiring expects a short play. The first cut of the plan: the run `in-flight-at-cut-off` becomes one card.

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; Payments service 1, Payments service 2, End-of-day job; Payment orders, Business calendar.
- At 375 px the window is 520 by 442 scene px. The app, Payments service 2 and the orders are 472 px wide: x 144 to x 616. So one window holds the path of our payment from left to right. The job and the calendar are at the right: the window goes there at the close (CAM-14).
- At 768 px the window is 997 scene px wide. The job ends at x 1176, so the window follows the change.
- At 1280 px the scene is whole.
- In reduced motion each step shows its end state. So each card names the order of the events.

## Known gaps

- **The model is not built.** No golden trace proves a number of a card. The contract has each number, with the calculation.
- **Payments service 1 has no rail and no chip.** Its work shows only as new rows. If that is not clear in the picture, the model can give it a state when it writes.
- **The 2 services have the same icon and almost the same name.** Only the chip `SKEWED` shows which clock is late.
- **The close at 17:00 is one moment in a run of 346 ms.** The cards give the time of day. The timeline has no mark for the cut-off.
- **The fault in `stored-date-skew` changes no row.** `sdc build` refuses a fault with no effect (SDC074). The state `skewed` is in the trace, so the contract expects that the check passes. The model builder confirms it.
- **The limit runs are 1,268 ms long**, with nothing from 68 ms to 1,260 ms. The timeline shows the gap.
- **No cloud options.** The groups for `scheduler` and `records` are in the file from earlier lessons.

## Captures

None. The wiring puts each step at 375 and 1280 px, Compare mode and full screen into `/mnt/project-files/batch29/d6/`.
