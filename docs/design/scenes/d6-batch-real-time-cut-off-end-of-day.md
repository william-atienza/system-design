# D6 Batch versus real time, cut-off and end of day: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built with the page (P1-110.D6). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md).

**Each id, parameter, marker, row field and time on this page is from the model:** [`docs/models/batch-cutoff.md`](../../models/batch-cutoff.md).

Sources:

- The script: [`lessons/d6-batch-real-time-cut-off-end-of-day/`](../../../lessons/d6-batch-real-time-cut-off-end-of-day/), with 24 steps and six runs.
- The model: `batch-cutoff` (P1-100 slice D6), in the bundle `module-d6`.
- MF-28 and MF-29 of the plan: the 2 failures. BK-37: a late event is never dropped.
- The provider pages of the cloud rows are in [`lessons/clouds.toml`](../../../lessons/clouds.toml), with the words that support each claim.

## The main picture

Step 7, `no-file`. The table of the orders has 4 rows with the date `2027-06-14`. The file row of the job reads `3 payments` and `360.00 EUR`. The chip of Payments service 2 reads `SKEWED`.

- Step 10, `next-day`, is the same picture with the calendar: the row `p-4` has the date `2027-06-15`, and the calendar row has `2027-06-15`. The chip `SKEWED` is there too. The same late clock, and a correct date.
- Step 12, `two-pass`, is the third picture: 2 rows of 450.00 EUR with 2 different dates.

## Layout

| Actor id     | Name on the node   | Icon               | Zone     | Kind          | Centre x, y |
| ------------ | ------------------ | ------------------ | -------- | ------------- | ----------- |
| `app`        | Mobile app         | `mobile-app`       | customer | node          | 200, 64     |
| `payments-1` | Payments service 1 | `payments-service` | services | node          | 600, 312    |
| `payments-2` | Payments service 2 | `payments-service` | services | node          | 200, 264    |
| `job`        | End-of-day job     | `scheduler`        | services | store, 1 row  | 1000, 312   |
| `orders`     | Payment orders     | `database`         | data     | store, 4 rows | 600, 520    |
| `calendar`   | Business calendar  | `database`         | data     | store, 1 row  | 1000, 504   |

| Box                | Left to right | Top to bottom |
| ------------------ | ------------- | ------------- |
| Mobile app         | 64 to 336     | 32 to 96      |
| Payments service 1 | 464 to 736    | 280 to 344    |
| Payments service 2 | 64 to 336     | 232 to 296    |
| End-of-day job     | 824 to 1176   | 252 to 372    |
| Payment orders     | 424 to 776    | 424 to 616    |
| Business calendar  | 824 to 1176   | 444 to 564    |

- **The services and the job write the tables in place** (ST-17), as the wallet service of D4 does. So the scene has one pair of rails: the app and Payments service 2. The rails are at x 192 and x 208, from y 96 to y 232. They are 136 px long, so 3 packets with their amounts have room, one below the other.
- **Why only one service has a rail.** One app above 2 services has no straight place for the second pair. Rule 3c of NEP-18 is for 2 boxes above one box. So the payments of the other customers start in Payments service 1, and their apps are not in the scene. The model of C3 does the same.
- **Payments service 2 is 48 px above the other boxes of Services.** So the zone label is not below the chip `CLOSED` of the job. The long rail keeps the amount of a packet away from the chip `SKEWED`, at each width.
- **Three columns, at x 200, x 600 and x 1000.** They use the full width of the scene at 1280 px. In the 2 limit runs, the orders stay in the centre column, so no half of the scene is empty.
- The orders are below Payments service 1, and the calendar is below the job, which changes it. The path of our payment is at the left.
- The tags of a packet end at about x 440. Payments service 1 starts at x 464.
- The job has a table, so it is a store: 352 px wide. Its kind is `store` in each run, so its box has one size before and after the file row (ST-6).
- Each table names its columns. The key column is the payment, the calendar or the file.

| Table      | KEY         | Column 2 | Column 3      |
| ---------- | ----------- | -------- | ------------- |
| `orders`   | `p-1`…`p-4` | AMOUNT   | BUSINESS DATE |
| `calendar` | `EUR`       | CUT OFF  | BUSINESS DATE |
| `files`    | `file-14`   | PAYMENTS | TOTAL         |

- **Each column is a real field.** The 3 tables are tables of the bank or the state of our own job. No row has a status. The instant of an order is a field of the row. It shows in the accessible name, in "What changed" and in the inspector.
- A date is `2027-06-14`: 10 characters. The heading BUSINESS DATE has 13. The 2 are whole at each width. The key of the calendar is short, `EUR`, because a longer key cuts the date.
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

`waiting`, `done` and `failed` are the chips of the app. `processing` and `idle` are the chips of Payments service 1: they show who writes the rows. `closed` is the chip of the job. `skewed` is the chip that the fault `clock-skew` gives to Payments service 2. A row has no state word.

## Time

1 ms of the run is 1 s of the day. In the 4 cut-off runs, 0 ms is 16:55:00 and the cut-off is at 300 ms. In the 2 limit runs, 0 ms is 07:49:00. The timeline shows milliseconds. The cards give the times of day.

## Runs

| Scenario               | Played by               | Set                                              | What it shows                                                               |
| ---------------------- | ----------------------- | ------------------------------------------------ | --------------------------------------------------------------------------- |
| `before-cut-off-quiet` | stakes, naive           | `own-clock`; no fault                            | 3 orders with 14 June. The file: 3 payments, 360.00 EUR. Balance 380.00 EUR |
| `own-clock-skew`       | break                   | `own-clock`; the clock of service 2 is 90 s late | The order of 17:00:40 has 14 June. 480.00 EUR against 360.00 EUR            |
| `stored-date-skew`     | fix, compliance, decide | `calendar`; the same fault                       | The order of 17:00:40 has 15 June                                           |
| `utc-date-limit`       | alternatives            | `utc-clock`; 2 payments of 450.00 EUR            | 2 orders with 2 dates. Balance 100.00 EUR                                   |
| `business-date-limit`  | trade-offs              | `calendar`; the same 2 payments                  | One order. `REFUSED`. Balance 550.00 EUR                                    |
| `in-flight-at-cut-off` | when-not                | `calendar`; the payment arrives at 16:59:59      | The order has 15 June                                                       |

Compare mode puts `own-clock-skew` beside `stored-date-skew`. At steps 11 to 13 it puts `business-date-limit` beside `utc-date-limit`.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                      | Scenario               | Marker            | Shows                                                                                                     | Phone   |
| ----- | ------------------------- | ---------------------- | ----------------- | --------------------------------------------------------------------------------------------------------- | ------- |
| 1     | `stakes`                  | `before-cut-off-quiet` | `ready`           | 2 rows come into the orders, with 14 June                                                                 | Idle    |
| 2     | `good-day`                | `before-cut-off-quiet` | `early-pay-sent`  | `PAY` 120.00 EUR; the row `p-3`; `DONE`; `BALANCE` 380.00 EUR                                             | Done    |
| 3     | `end-of-day`              | `before-cut-off-quiet` | `day-closed`      | The file row: 3 payments, 360.00 EUR; the job: `CLOSED`; the row `p-4` with 15 June                       | 380.00  |
| 4     | `late-clock`              | `own-clock-skew`       | `ready`           | `SKEWED` on service 2; 3 rows; the file row. The predict question                                         | Idle    |
| 5     | `wrong-day`               | `own-clock-skew`       | `pay-sent`        | `PAY`; the row `p-4` with 14 June; the invariant is violated                                              | Sending |
| 6     | `app-says-done`           | `own-clock-skew`       | `not-in-file`     | `DONE`; the app: `DONE`. The predict question                                                             | Done    |
| 7     | `no-file`                 | `own-clock-skew`       | `balance-sent`    | `BALANCE` 380.00 EUR                                                                                      | 380.00  |
| 8     | `one-date`                | `stored-date-skew`     | `ready`           | The calendar row with 14 June; 3 rows in the orders                                                       | Idle    |
| 9     | `close-and-change`        | `stored-date-skew`     | `day-closed`      | The file row, and the calendar row changes to 15 June: one bracket                                        | Idle    |
| 10    | `next-day`                | `stored-date-skew`     | `pay-sent`        | `PAY`; the row `p-4` with 15 June; `DONE`; `BALANCE`. The inspector                                       | Done    |
| 11    | `utc-day`                 | `utc-date-limit`       | `ready`           | `PAY` 450.00 EUR; the row `p-1` with 14 June; `DONE`; `BALANCE` 550.00 EUR. The predict question          | Done    |
| 12    | `two-pass`                | `utc-date-limit`       | `second-pay-sent` | `PAY`; the row `p-2` with 15 June; `DONE`; `BALANCE` 100.00 EUR; the invariant is violated                | 100.00  |
| 13    | `options`                 | `utc-date-limit`       | `second-pay-sent` | Still                                                                                                     | none    |
| 14    | `limit-day`               | `business-date-limit`  | `ready`           | The calendar row with 15 June; `PAY` 450.00 EUR; the row `p-1` with 15 June; `DONE`; `BALANCE` 550.00 EUR | Done    |
| 15    | `limit-refused`           | `business-date-limit`  | `second-pay-sent` | `PAY`; `REFUSED`; `BALANCE` 550.00 EUR; no second row                                                     | Failed  |
| 16    | `holiday`                 | `business-date-limit`  | `second-pay-sent` | Still                                                                                                     | 550.00  |
| 17    | `costs`                   | `business-date-limit`  | `second-pay-sent` | Still                                                                                                     | none    |
| 18    | `in-flight`               | `in-flight-at-cut-off` | `ready`           | 3 rows; `PAY` in flight; the close; then the row `p-4` with 15 June                                       | Done    |
| 19    | `when-not`                | `in-flight-at-cut-off` | `ready`           | Still                                                                                                     | none    |
| 20-24 | `audit`, the decide steps | `stored-date-skew`     | `pay-sent`        | Stills                                                                                                    | none    |

- Focal element: the row `p-4` at steps 5, 10 and 18. It is the file row at steps 3 and 7, and the calendar row at step 9. At step 12 it is the 2 rows, and at step 15 the app.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for `REFUSED`, `FAILED` or a violated invariant row.
- No step has more than one packet at a time. The largest run has 6 messages.
- At step 5 the invariant row changes before the question of step 6. The question asks where the payment is, and the row says only that the file is not complete.
- The full play takes 41 s at 1x. A scene in motion has 185 elements at most (the limit is 400).

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; Payments service 2, Payments service 1, End-of-day job; Payment orders, Business calendar.
- At 375 px one window holds the app and Payments service 2. A second one holds Payments service 1 and the orders. A third one holds the job and the calendar: the window goes there at the close (CAM-14).
- At 768 px the window is 997 scene px wide. The job ends at x 1176, so the window follows the change.
- At 1280 px the scene is whole.
- In reduced motion each step shows its end state. So each card names the order of the events.

## Known gaps

- **375 px, steps 4 and 8.** The window ends on the app and Payments service 2, with the chip `SKEWED`. The 3 new rows are below the window. The card has the amount.
- **375 px, steps 2, 10, 12, 14 and 18.** The window follows the messages, so the new row of the orders is not in the last view. The card gives its date.
- **The 2 services have the same icon and almost the same name.** Only the chip `SKEWED` shows which clock is late.
- **The timeline shows milliseconds.** The cards give the time of day. The timeline has no mark for the cut-off.
- **The chip of the app stays `FAILED` at steps 16 and 17.** The phone shows the balance at step 16.
- **The limit runs are 1,268 ms long**, with nothing from 68 ms to 1,260 ms. The timeline shows the gap.
- **No cloud options.** The cloud pages change names and sentences only.

## Captures

`/mnt/project-files/batch29/d6/` of the project files (not in the repository) has each step at 375 and 1280 px. It also has 3 steps at 320, 768 and 3840 px, the cloud pages, Compare mode and full screen.
