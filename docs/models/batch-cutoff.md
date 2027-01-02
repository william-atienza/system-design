# Batch cut-off model (D6)

Model id: `batch-cutoff`. Source: `crates/sim-models/src/batch_cutoff.rs` (P1-100, slice D6). Bundle: `module-d6`, which lesson D6 has for itself.

It reproduces MF-28 (clock skew at the cut-off) and MF-29 (the date comes from UTC). It also shows BK-37: a late payment goes to the next day, and the bank never drops it.

**Review state:** no person and no SME agent has reviewed this page.

## The model is simplified

- **1 ms of the run is 1 s of the day.** A run of 482 ms is 8 minutes and 2 seconds of the day. A message takes 2 s and a commit takes 2 s. These times are examples.
- The bank is 8 hours ahead of UTC, with no summer time. The offset is one whole number. A real zone can change its offset.
- The days of the lesson are 14 and 15 June 2027, a Monday and a Tuesday. The model has no weekend and no holiday. The calendar has one row.
- The model uses one date, the business date. It has no booking date, value date or settlement date.
- The wallet ledger is not in the scene. The service debits the wallet when it writes the order, and it keeps the balance in its own state. A refused payment debits nothing.
- The payments of the other customers start in Payments service 1. Their apps are not in the run.
- The file is one row of the job. No rail and no payee are in the model.
- A payment that the limit refuses has no row.
- The daily limit is for our customer only. The other customers pay one time each.
- The app has no timer. The model supports no fault that loses a message.
- The job closes one day. A run is shorter than a day.
- The business calendar and the payment orders are in one database. So a service reads the date and writes the order in one transaction, and the job writes the file and changes the date in one transaction.

## Actors and edges

| Actor        | Kind      | Name on the box    | Role                                                                 |
| ------------ | --------- | ------------------ | -------------------------------------------------------------------- |
| `app`        | `client`  | Mobile app         | The app of our customer                                              |
| `payments-1` | `service` | Payments service 1 | It writes the orders of the other customers. Its clock is correct    |
| `payments-2` | `service` | Payments service 2 | It writes the orders of our customer. The fault makes its clock late |
| `calendar`   | `store`   | Business calendar  | Table `calendar`. Only with `date-from` = `calendar`                 |
| `orders`     | `store`   | Payment orders     | Table `orders`                                                       |
| `job`        | `store`   | End-of-day job     | It closes the day. Table `files`. Only with `end-of-day` = `yes`     |

`payments-1` is in a run only if `others-before` is 1 or more, or `other-after` is `yes`. An actor that is not in a run is not in the `actors` list of its trace.

The job has the kind `store`, so that its box has one size before and after the file row.

| Edge                | Messages                     |
| ------------------- | ---------------------------- |
| `app-to-payments-2` | `pay`                        |
| `payments-2-to-app` | `done`, `refused`, `balance` |

There are 2 edges. The services and the job write the 3 tables in place, as the wallet service of D4 writes its 2 tables. No other edge is in a trace.

## Ops and message fields

| `op`      | From, to        | `ref` | `amount`                  | Content                                                                                                                         |
| --------- | --------------- | ----- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `pay`     | app, payments-2 | `p-4` | The amount of the payment | `http-request`: line `method` `POST`, `path` `/payments`; body `amount`, `payment`                                              |
| `done`    | payments-2, app | `p-4` | The amount of the payment | `http-response`: line `status` `201`; body `amount`, `business_date`, `instant`, `payment`. `reply_to` the `pay`                |
| `refused` | payments-2, app | `p-2` | The amount of the payment | `http-response`: line `status` `422`; body `amount`, `payment`, `reason` = `daily limit` or `low balance`. `reply_to` the `pay` |
| `balance` | payments-2, app | None  | The balance of the wallet | None                                                                                                                            |

- The packet labels are `PAY`, `DONE`, `REFUSED` and `BALANCE`. No two ops give one label.
- `business_date` in a body is text, such as `2027-06-15`. `instant` is text in UTC, such as `2027-06-14T09:00:42Z`. The two are the values of the order row.
- The body field `amount` is equal to the `amount` of the message.
- No message has a `key`.

## Time

`start-day` and `start-at` give the local time of 0 ms. The local time of an event is that time plus its `t` in seconds. The UTC time is the local time minus `zone-offset` hours.

| Run kind           | 0 ms, local time      | 0 ms in UTC            | The cut-off 17:00:00 is at |
| ------------------ | --------------------- | ---------------------- | -------------------------- |
| The 4 cut-off runs | `2027-06-14T16:55:00` | `2027-06-14T08:55:00Z` | 300 ms                     |
| The 2 limit runs   | `2027-06-15T07:49:00` | `2027-06-14T23:49:00Z` | Not in the run             |

The model has no date library. It accepts a start in June 2027, from day 3 to day 27.

**The true business date of an instant:** the local date. If the local time is at the cut-off or after it, the next day. The invariants use this rule with the true time of the run.

## Designs

| `date-from` | Who gives the business date of an order                                       | Who gives the instant                    | The limit counts                    |
| ----------- | ----------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------- |
| `own-clock` | The service: the true-business-date rule, with its own clock (`local_millis`) | The clock of the service                 | The orders with the same date field |
| `utc-clock` | The service: the UTC date of the instant. It has no cut-off rule              | The clock of the service                 | The orders with the same date field |
| `calendar`  | The row `EUR` of the calendar, read in the transaction that writes the order  | The clock of the database: the true time | The orders with the same date field |

The field `business-date` of an order always has the date that the design gives. In `utc-clock` it is the UTC date. That is the defect.

The job, with `own-clock` and `utc-clock`: at the cut-off on its own clock (which is correct), it writes the file of the day that ends. With `calendar`: at the cut-off, in one transaction, it writes the file of the date in the calendar and adds one day to the date in the calendar.

**A transaction is one handler at one time.** Its row events are one `concurrent` group. The close of the day has the group `close-14`: first the file row, then the calendar row, then the state `closed` of the job.

A service commits `work` after it receives a payment. So a payment that arrives at 299 ms commits at 301 ms, after the close at 300 ms. It sends `done` or `refused` at the commit, and `balance` one `latency` later.

The design `none` gives no business date. The order has the instant only, and it is in no file. Only a test uses it.

## Tables

Each field is a column of a database table of the bank, or the state of our own job.

| Actor      | Table      | Key         | Fields                                                                          | Columns in the picture     |
| ---------- | ---------- | ----------- | ------------------------------------------------------------------------------- | -------------------------- |
| `orders`   | `orders`   | `p-1`…`p-4` | `amount` (money), `business-date` (text), `instant` (text)                      | `amount`, `business-date`  |
| `calendar` | `calendar` | `EUR`       | `business-date` (text), `cut-off` (text `17:00`)                                | `cut-off`, `business-date` |
| `job`      | `files`    | `file-14`   | `payments` (quantity, unit `payments`), `total` (money), `business-date` (text) | `payments`, `total`        |

- A table has 4 rows at most. The parameters that give more are refused.
- The order keys are `p-1`, `p-2`, and so on, in the order in which the payments start.
- No row has a `status`.
- A date is text in the form `2027-06-14`. An instant is text in the form `2027-06-14T08:58:04Z`.

## States

| Actor        | States                                                                  |
| ------------ | ----------------------------------------------------------------------- |
| `app`        | `waiting`, then `done` or `failed`. No state before the first payment   |
| `payments-1` | `processing` from a payment to its order, then `idle`                   |
| `job`        | `closed` at the close. No state before it                               |
| `payments-2` | None from the model. The fault `clock-skew` gives `skewed` (the engine) |

`calendar` and `orders` have no state.

## Parameters

| Name            | Default       | Values                                                                      |
| --------------- | ------------- | --------------------------------------------------------------------------- |
| `date-from`     | `calendar`    | `own-clock`, `utc-clock`, `calendar`, `none`                                |
| `start-day`     | 14            | 3 to 27. The day of June 2027 at 0 ms. Unit `day-of-june`                   |
| `start-at`      | 1,015 (16:55) | 0 to 1,439. Minutes after midnight, local time of 0 ms                      |
| `zone-offset`   | 8 hours       | -12 to 14. A whole number                                                   |
| `cut-off`       | 1,020 (17:00) | 1 to 1,439. Minutes after midnight, local time                              |
| `opening`       | 500.00 EUR    | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD. The wallet of our customer |
| `amount`        | 120.00 EUR    | 1 to 10^12 minor units. Each payment                                        |
| `limit`         | 500.00 EUR    | 1 to 10^12 minor units. The daily limit of our customer                     |
| `others-before` | 3 payments    | 0 to 3. Payments of other customers: they start at 60, 120 and 180 ms       |
| `other-after`   | `no`          | `yes`: one more payment of another customer starts at 480 ms                |
| `pay-at`        | 338 ms        | 1 to 60,000. The app sends the first payment                                |
| `second-pay-at` | 0 ms          | 0 to 60,000. 0: no second payment                                           |
| `end-of-day`    | `yes`         | `no`: the job is not in the run                                             |
| `latency`       | 2 ms          | 1 to 10,000. One way, on each edge                                          |
| `work`          | 2 ms          | 1 to 10,000. From the receipt, or the start, of a payment to its commit     |

Amounts are integer minor units. All amounts have the currency of `opening`. A run with more than 4 payments ends with an error, because a table has 4 rows. The unit of a time is `milliseconds`, of `start-at` and `cut-off` is `minutes`, of `zone-offset` is `hours`, of `others-before` is `payments`.

A payment of another customer starts in `payments-1` and commits `work` later. The state of `payments-1` is `processing` between the two.

## The six runs

Each run has the seed **42**. The seed changes nothing: the model draws no value. The fault `late-clock` is a `clock-skew` on `payments-2` with `by` = **-90 ms** and no `for`. It is 90 s in the day.

| Run                    | Set                                                                                                                                                                                          | Fault        | Messages |  Ends at | Result                                                           |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------: | -------: | ---------------------------------------------------------------- |
| `before-cut-off-quiet` | `date-from` `own-clock`, `others-before` 2, `other-after` `yes`, `pay-at` 180 ms                                                                                                             | None         |        3 |   482 ms | All hold                                                         |
| `own-clock-skew`       | `date-from` `own-clock`                                                                                                                                                                      | `late-clock` |        3 |   346 ms | MF-28. `closed-day-in-file` is violated by 120.00 EUR            |
| `stored-date-skew`     | None                                                                                                                                                                                         | `late-clock` |        3 |   346 ms | All hold                                                         |
| `utc-date-limit`       | `date-from` `utc-clock`, `start-day` 15, `start-at` 469 (07:49), `opening` 1,000.00 EUR, `amount` 450.00 EUR, `others-before` 0, `pay-at` 60 ms, `second-pay-at` 1,260 ms, `end-of-day` `no` | None         |        6 | 1,268 ms | MF-29. `limit-one-day` is violated: 900.00 EUR, limit 500.00 EUR |
| `business-date-limit`  | The same, with `date-from` `calendar`                                                                                                                                                        | None         |        6 | 1,268 ms | All hold. The second payment is refused                          |
| `in-flight-at-cut-off` | `pay-at` 297 ms                                                                                                                                                                              | None         |        3 |   305 ms | All hold. The order has the date 2027-06-15                      |

Payments service 1 has the state `processing` 2 ms before each of its orders, and `idle` in the group of the order (`order-1`, `order-2` and so on). The tables below do not show it.

In the tables below, each line is: time, time of day, event, **marker**. An event with no marker has none. The first `pay` has the marker `early-pay-sent` if its order commits before the cut-off, and `pay-sent` if not. So Compare mode puts the two late payments beside one another. The order of the lines at one time is the order of the events.

### `before-cut-off-quiet`

| ms  | Local    | Event                                                                                | Marker                      |
| --- | -------- | ------------------------------------------------------------------------------------ | --------------------------- |
| 0   | 16:55:00 | A marker on `app`                                                                    | **ready**                   |
| 62  | 16:56:02 | orders: insert `p-1`: 120.00 EUR, `2027-06-14`, `2027-06-14T08:56:02Z`               | **others-paid**             |
| 122 | 16:57:02 | orders: insert `p-2`: 120.00 EUR, `2027-06-14`, `2027-06-14T08:57:02Z`               |                             |
| 180 | 16:58:00 | app sends `pay` 120.00 EUR, `ref` `p-3`; app `waiting`                               | **early-pay-sent**          |
| 182 | 16:58:02 | payments-2 receives it                                                               |                             |
| 184 | 16:58:04 | orders: insert `p-3`: 120.00 EUR, `2027-06-14`, `2027-06-14T08:58:04Z`               | **order-written**           |
| 184 |          | payments-2 sends `done` 120.00 EUR                                                   | **done-sent**               |
| 186 | 16:58:06 | app receives it; app `done`. payments-2 sends `balance` 380.00 EUR                   | **balance-sent** (the send) |
| 188 | 16:58:08 | app receives it                                                                      |                             |
| 300 | 17:00:00 | job: files: insert `file-14`: 3 payments, 360.00 EUR, `2027-06-14`. Group `close-14` | **day-closed**              |
| 300 |          | job `closed`                                                                         |                             |
| 482 | 17:03:02 | orders: insert `p-4`: 120.00 EUR, `2027-06-15`, `2027-06-14T09:03:02Z`               | **after-cut-off**           |

The file: 3 × 120.00 = 360.00 EUR. The wallet: 500.00 − 120.00 = 380.00 EUR. The orders of 14 June: 360.00 EUR. The order `p-4` is for the file of 15 June.

### `own-clock-skew`

| ms  | Local (true) | Event                                                                                                                      | Marker            |
| --- | ------------ | -------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| 0   | 16:55:00     | The engine: payments-2 `skewed`                                                                                            |                   |
| 0   | 16:55:00     | A marker on `app`                                                                                                          | **ready**         |
| 62  | 16:56:02     | orders: insert `p-1`: 120.00 EUR, `2027-06-14`, `…T08:56:02Z`                                                              | **others-paid**   |
| 122 | 16:57:02     | orders: insert `p-2`: 120.00 EUR, `2027-06-14`, `…T08:57:02Z`                                                              |                   |
| 182 | 16:58:02     | orders: insert `p-3`: 120.00 EUR, `2027-06-14`, `…T08:58:02Z`                                                              |                   |
| 300 | 17:00:00     | job: files: insert `file-14`: 3 payments, 360.00 EUR, `2027-06-14`. Group `close-14`                                       | **day-closed**    |
| 300 |              | job `closed`                                                                                                               |                   |
| 338 | 17:00:38     | app sends `pay` 120.00 EUR, `ref` `p-4`; app `waiting`                                                                     | **pay-sent**      |
| 340 | 17:00:40     | payments-2 receives it                                                                                                     |                   |
| 342 | 17:00:42     | The clock of payments-2 reads 252 ms: **16:59:12**. orders: insert `p-4`: 120.00 EUR, `2027-06-14`, `2027-06-14T08:59:12Z` | **order-written** |
| 342 |              | A `marker` event on `job`                                                                                                  | **not-in-file**   |
| 342 |              | payments-2 sends `done` 120.00 EUR, with `business_date` `2027-06-14`                                                      | **done-sent**     |
| 344 | 17:00:44     | app receives it; app `done`. payments-2 sends `balance` 380.00 EUR                                                         | **balance-sent**  |
| 346 | 17:00:46     | app receives it                                                                                                            |                   |

The clock: 342 − 90 = 252 ms. 252 s after 16:55:00 is 16:59:12, which is before the cut-off. So the service gives the date of 14 June.

The orders of 14 June: 4 × 120.00 = 480.00 EUR. The file of 14 June: 360.00 EUR. **120.00 EUR is in no file.** `closed-day-in-file` is violated from 342 ms, with the discrepancy −120.00 EUR.

### `stored-date-skew`

The customers pay at the same times as in `own-clock-skew`, and the markers have the same names. So Compare mode puts the steps beside one another.

| ms  | Local (true) | Event                                                                                                      | Marker            |
| --- | ------------ | ---------------------------------------------------------------------------------------------------------- | ----------------- |
| 0   | 16:55:00     | The engine: payments-2 `skewed`                                                                            |                   |
| 0   | 16:55:00     | A marker on `app`                                                                                          | **ready**         |
| 0   |              | calendar: insert `EUR`: `2027-06-14`, cut-off `17:00`                                                      | **date-stored**   |
| 62  | 16:56:02     | orders: insert `p-1`: 120.00 EUR, `2027-06-14`, `…T08:56:02Z`                                              | **others-paid**   |
| 122 | 16:57:02     | orders: insert `p-2`: 120.00 EUR, `2027-06-14`, `…T08:57:02Z`                                              |                   |
| 182 | 16:58:02     | orders: insert `p-3`: 120.00 EUR, `2027-06-14`, `…T08:58:02Z`                                              |                   |
| 300 | 17:00:00     | job: files: insert `file-14`: 3 payments, 360.00 EUR, `2027-06-14`. Group `close-14`                       | **day-closed**    |
| 300 |              | calendar: update `EUR`: `business-date` `2027-06-14` → `2027-06-15`. Group `close-14`                      | **date-changed**  |
| 300 |              | job `closed`                                                                                               |                   |
| 338 | 17:00:38     | app sends `pay` 120.00 EUR, `ref` `p-4`; app `waiting`                                                     | **pay-sent**      |
| 340 | 17:00:40     | payments-2 receives it                                                                                     |                   |
| 342 | 17:00:42     | orders: insert `p-4`: 120.00 EUR, `2027-06-15`, `2027-06-14T09:00:42Z`                                     | **order-written** |
| 342 |              | payments-2 sends `done` 120.00 EUR, with `business_date` `2027-06-15` and `instant` `2027-06-14T09:00:42Z` | **done-sent**     |
| 344 | 17:00:44     | app receives it; app `done`. payments-2 sends `balance` 380.00 EUR                                         | **balance-sent**  |
| 346 | 17:00:46     | app receives it                                                                                            |                   |

The orders of 14 June: 360.00 EUR, and the file has 360.00 EUR. The order `p-4` is for the file of 15 June. `not-in-file` is not in this run. `date-stored` and `date-changed` are not in `own-clock-skew`.

### `in-flight-at-cut-off`

The lines from 0 ms to 182 ms are those of `stored-date-skew`, with no `skewed` state.

| ms  | Local    | Event                                                                                    | Marker            |
| --- | -------- | ---------------------------------------------------------------------------------------- | ----------------- |
| 297 | 16:59:57 | app sends `pay` 120.00 EUR, `ref` `p-4`; app `waiting`                                   | **pay-sent**      |
| 299 | 16:59:59 | payments-2 receives it                                                                   |                   |
| 300 | 17:00:00 | job: files: insert `file-14`: 3 payments, 360.00 EUR, `2027-06-14`. Group `close-14`     | **day-closed**    |
| 300 |          | calendar: update `EUR`: `2027-06-14` → `2027-06-15`. Group `close-14`. Then job `closed` | **date-changed**  |
| 301 | 17:00:01 | orders: insert `p-4`: 120.00 EUR, `2027-06-15`, `2027-06-14T09:00:01Z`                   | **order-written** |
| 301 |          | payments-2 sends `done` 120.00 EUR, with `business_date` `2027-06-15`                    | **done-sent**     |
| 303 | 17:00:03 | app receives it; app `done`. payments-2 sends `balance` 380.00 EUR                       | **balance-sent**  |
| 305 | 17:00:05 | app receives it                                                                          |                   |

### `utc-date-limit`

| ms    | Local, 15 June | UTC               | Event                                                                                                     | Marker                   |
| ----- | -------------- | ----------------- | --------------------------------------------------------------------------------------------------------- | ------------------------ |
| 0     | 07:49:00       | 14 June, 23:49:00 | A marker on `app`                                                                                         | **ready**                |
| 60    | 07:50:00       | 23:50:00          | app sends `pay` 450.00 EUR, `ref` `p-1`; app `waiting`                                                    | **early-pay-sent**       |
| 62    | 07:50:02       |                   | payments-2 receives it                                                                                    |                          |
| 64    | 07:50:04       | 23:50:04          | The limit: 0.00 + 450.00 ≤ 500.00. orders: insert `p-1`: 450.00 EUR, `2027-06-14`, `2027-06-14T23:50:04Z` | **order-written**        |
| 64    |                |                   | payments-2 sends `done` 450.00 EUR                                                                        | **done-sent**            |
| 66    | 07:50:06       |                   | app receives it; app `done`. payments-2 sends `balance` 550.00 EUR                                        | **balance-sent**         |
| 68    | 07:50:08       |                   | app receives it                                                                                           |                          |
| 1,260 | 08:10:00       | 15 June, 00:10:00 | app sends `pay` 450.00 EUR, `ref` `p-2`; app `waiting`                                                    | **second-pay-sent**      |
| 1,262 | 08:10:02       |                   | payments-2 receives it                                                                                    |                          |
| 1,264 | 08:10:04       | 00:10:04          | The limit: 0.00 + 450.00 ≤ 500.00. orders: insert `p-2`: 450.00 EUR, `2027-06-15`, `2027-06-15T00:10:04Z` | **second-order-written** |
| 1,264 |                |                   | payments-2 sends `done` 450.00 EUR                                                                        | **second-done-sent**     |
| 1,266 | 08:10:06       |                   | app receives it; app `done`. payments-2 sends `balance` 100.00 EUR                                        | **second-balance-sent**  |
| 1,268 | 08:10:08       |                   | app receives it                                                                                           |                          |

The wallet: 1,000.00 − 450.00 = 550.00 EUR, then 550.00 − 450.00 = 100.00 EUR. The true business date of the two payments is 15 June: they are on the morning of 15 June, before the cut-off. The sum of that day is 900.00 EUR. `limit-one-day` is violated from 1,264 ms: 900.00 EUR, which is 400.00 EUR more than the limit.

### `business-date-limit`

| ms    | Local, 15 June | Event                                                                                                     | Marker                  |
| ----- | -------------- | --------------------------------------------------------------------------------------------------------- | ----------------------- |
| 0     | 07:49:00       | A marker on `app`                                                                                         | **ready**               |
| 0     |                | calendar: insert `EUR`: `2027-06-15`, cut-off `17:00`                                                     | **date-stored**         |
| 60    | 07:50:00       | app sends `pay` 450.00 EUR, `ref` `p-1`; app `waiting`                                                    | **early-pay-sent**      |
| 62    | 07:50:02       | payments-2 receives it                                                                                    |                         |
| 64    | 07:50:04       | The limit: 0.00 + 450.00 ≤ 500.00. orders: insert `p-1`: 450.00 EUR, `2027-06-15`, `2027-06-14T23:50:04Z` | **order-written**       |
| 64    |                | payments-2 sends `done` 450.00 EUR                                                                        | **done-sent**           |
| 66    | 07:50:06       | app receives it; app `done`. payments-2 sends `balance` 550.00 EUR                                        | **balance-sent**        |
| 68    | 07:50:08       | app receives it                                                                                           |                         |
| 1,260 | 08:10:00       | app sends `pay` 450.00 EUR, `ref` `p-2`; app `waiting`                                                    | **second-pay-sent**     |
| 1,262 | 08:10:02       | payments-2 receives it                                                                                    |                         |
| 1,264 | 08:10:04       | The limit: 450.00 + 450.00 = 900.00 > 500.00. No row. payments-2 sends `refused` 450.00 EUR               | **refused-sent**        |
| 1,266 | 08:10:06       | app receives it; app `failed`. payments-2 sends `balance` 550.00 EUR                                      | **second-balance-sent** |
| 1,268 | 08:10:08       | app receives it                                                                                           |                         |

The date in the calendar is 15 June from the start: the job changed it at 17:00 on 14 June. The instant of `p-1` has the UTC date 14 June, and its business date is 15 June.

## Run values

A money run value reads `amount` from the first event with its marker.

| Marker                | Run                      | `amount` |
| --------------------- | ------------------------ | -------: |
| `early-pay-sent`      | `before-cut-off-quiet`   |   120.00 |
| `pay-sent`            | The 3 other cut-off runs |   120.00 |
| `balance-sent`        | The 4 cut-off runs       |   380.00 |
| `early-pay-sent`      | The 2 limit runs         |   450.00 |
| `balance-sent`        | The 2 limit runs         |   550.00 |
| `second-balance-sent` | `utc-date-limit`         |   100.00 |
| `second-balance-sent` | `business-date-limit`    |   550.00 |

## Invariants

| Id                   | Name                                        | Measured                                                 | Expected                             |
| -------------------- | ------------------------------------------- | -------------------------------------------------------- | ------------------------------------ |
| `one-business-date`  | Each payment has exactly one business date  | The number of orders with no date                        | 0 payments                           |
| `closed-day-in-file` | Each payment of a closed day is in its file | The total of the file of each closed day                 | The sum of the orders with that date |
| `limit-one-day`      | The daily limit counts one business day     | The largest sum of our customer in one true business day | At most `limit`                      |

- `closed-day-in-file` has the discrepancy: the total of the file minus the sum of the orders of the day. A day is closed when its file row exists.
- `limit-one-day` uses the true business date of each accepted payment, not the field of the row.
- `one-business-date` holds in each run of the lesson. A row has one field for the date, so it cannot have 2 dates. A test violates it with `date-from` = `none`.
- Test each invariant in the two directions (holds, and violated).
- The lesson shows `closed-day-in-file` and `limit-one-day` (2 rows, INV-2).

## Faults

The model supports `clock-skew` on `payments-1`, on `payments-2` and on `job`. It refuses each other kind. A skew on `job` moves the close of the day in the designs with a clock. No run of the lesson has it.

A `clock-skew` has an effect on a design with a clock: it changes the date or the instant of an order. With `calendar`, a skew on a service changes no row. `sdc build` reports a fault that changes nothing in a trace (SDC074). The state `skewed` is in the trace, so the run `stored-date-skew` passes that check.
