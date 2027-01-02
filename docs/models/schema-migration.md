# Schema migration model (G5)

Model id: `schema-migration`. Source: `crates/sim-models/src/schema_migration.rs` (P1-40, slice G5). Bundle: `module-g5`, which lesson G5 has for itself.

It shows a change of a ledger column, with 2 versions of the service in use. The column has euros with 2 decimals, and then whole cents. It also shows BK-43: old code does not know a new field.

**Review state:** no person and no SME agent has reviewed this page.

## The model is simplified

- The ledger has one table, `postings`. One row is one posting: it has the account to debit, the account to credit and the amount. So each row is a pair of entries with Dr = Cr. The ledger component of P1-03 checks each posting. The model records no `post-entry` event. The box is a table, because the columns are the topic.
- The amount cells are text, as the column stores them: `120.00`, `12000`, `120`. They are not money values, so the player does not format them.
- The ledger gives a balance as money. It reads each row in the unit of the column that the readers use. A real version 1 also reads a balance, and it reads cents as euros. The model shows only the wrong write.
- After the change in place, the column holds whole numbers. The model stores `120.00` as `120`, and it rounds a half away from zero. A real database can store it, round it or refuse it. That depends on the product and on the column type.
- No run adds a column. The player has no such motion, so a run starts with the columns that it needs.
- A removed column stays in the rows, with no value (`null`). The player shows it as a dash.
- The currency is EUR only: 2 minor digits. Other currencies have 0 or 3 (lesson B7).
- The second customer pays through version 2. That app is not in the run. After the contract, our customer has no service in the picture, because version 1 is gone.
- "Version 2" is one box. In the 2 contract runs it is the next release of version 2, which uses only the new column.
- The app has no timer, and the model supports no fault. Each reply to the app comes 16 ms after the payment.
- The times are short and are examples. A real fill of a large table takes hours.

## Actors and edges

| Actor         | Kind      | Name on the box | Role                                                           |
| ------------- | --------- | --------------- | -------------------------------------------------------------- |
| `app`         | `client`  | Mobile app      | The app of our customer, who has the wallet `w-1`              |
| `payments-v1` | `service` | Payments v1     | The old version. It knows only the column `amount`, in euros   |
| `payments-v2` | `service` | Payments v2     | The new version. What it writes depends on `design` and `step` |
| `job`         | `service` | Migration job   | It changes the table, fills the new column and does the check  |
| `ledger`      | `store`   | Wallet ledger   | Table `postings`                                               |

| Run                    | Actors in the trace            |
| ---------------------- | ------------------------------ |
| `one-version-quiet`    | `app`, `payments-v1`, `ledger` |
| `contract-after-check` | `payments-v2`, `job`, `ledger` |
| The 4 other runs       | All 5                          |

| Edge                    | Messages                                    |
| ----------------------- | ------------------------------------------- |
| `app-to-payments-v1`    | `pay`                                       |
| `payments-v1-to-app`    | `done`, `failed`, `balance`                 |
| `payments-v1-to-ledger` | `post`, `read`                              |
| `ledger-to-payments-v1` | `posted`, `error`, `balance`                |
| `payments-v2-to-ledger` | `post`                                      |
| `ledger-to-payments-v2` | `posted`                                    |
| `job-to-ledger`         | `convert`, `fill`, `check`, `drop-column`   |
| `ledger-to-job`         | `converted`, `filled`, `checked`, `dropped` |

There are 8 edges. A run has only the edges of its actors.

## Ops and message fields

`amount` of a message is always money: a minor-unit string with a currency code (P1-40). The text that a version writes into a column is in the content.

| `op`                                      | `ref`       | `amount`                                         | Content                                                                                              |
| ----------------------------------------- | ----------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `pay`                                     | `p-41`      | 120.00 EUR                                       | None                                                                                                 |
| `post`                                    | The posting | 120.00 EUR: what the customer paid               | `http-request`: line `method` `POST`, `path` `/postings`; body as the table below                    |
| `posted`                                  | The posting | What the ledger recorded, as the readers read it | `http-response`: line `status` `201`; body `balance` (money) and `posting.id`. `reply_to` the `post` |
| `error`                                   | `p-41`      | None                                             | `http-response`: line `status` `500`; body `reason` = `no column amount`. `reply_to` the `post`      |
| `done`, `failed`                          | `p-41`      | 120.00 EUR                                       | None                                                                                                 |
| `read`                                    | None        | None                                             | None                                                                                                 |
| `balance`                                 | None        | The balance of `w-1`                             | None                                                                                                 |
| `convert`, `fill`, `check`, `drop-column` | None        | None                                             | None                                                                                                 |
| `converted`, `dropped`                    | None        | None                                             | None                                                                                                 |
| `filled`                                  | None        | None                                             | `http-response`: line `status` `200`; body `rows` = `2` or `1`                                       |
| `checked`                                 | None        | None                                             | `http-response`: line `status` `200`; body `differ` = `0` or `1`                                     |

The body of a `post`. The names are in ASCII order. A body has no field with the plain name `amount`, so the equal-amount rule of the trace contract does not apply.

| Sender and run                         | `posting.amount` | `posting.amount_minor` | `posting.credit` | `posting.debit` | `posting.id` |
| -------------------------------------- | ---------------- | ---------------------- | ---------------- | --------------- | ------------ |
| `payments-v1`, each run                | `120.00`         | Not in the body        | `m-1`            | `w-1`           | `p-41`       |
| `payments-v2`, `in-place-two-versions` | `12000`          | Not in the body        | `m-1`            | `w-2`           | `p-40`       |
| `payments-v2`, `expand-two-versions`   | `120.00`         | `12000`                | `m-1`            | `w-2`           | `p-40`       |
| `payments-v2`, `contract-after-check`  | Not in the body  | `12000`                | `m-1`            | `w-2`           | `p-42`       |

The packet labels: `PAY`, `POST`, `POSTED`, `ERROR`, `DONE`, `FAILED`, `READ`, `BALANCE`, `CONVERT`, `CONVERTED`, `FILL`, `FILLED`, `CHECK`, `CHECKED`, `DROP COLUMN`, `DROPPED`. No two ops give one label.

## The table

| Actor    | Table      | Key                                        | Fields                                                                                  |
| -------- | ---------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `ledger` | `postings` | `open-1`, `open-2`, `p-40`, `p-41`, `p-42` | `amount` (text or null), `amount-minor` (text or null), `credit` (text), `debit` (text) |

Each field is a column of the ledger table of the bank. No row has a `status`.

| Row      | `debit` | `credit` | What it is                                          |
| -------- | ------- | -------- | --------------------------------------------------- |
| `open-1` | `bank`  | `w-1`    | The opening of the wallet of our customer           |
| `open-2` | `bank`  | `w-2`    | The opening of the wallet of the second customer    |
| `p-40`   | `w-2`   | `m-1`    | The payment of the second customer, by version 2    |
| `p-41`   | `w-1`   | `m-1`    | The payment of our customer, by version 1           |
| `p-42`   | `w-2`   | `m-1`    | A payment of the second customer after the contract |

**Which fields a row has.** The lesson names no `columns`, so the player shows the first 2 fields in name order. This gives each run its columns:

| Runs                                         | Fields of each row                          | Columns in the picture    |
| -------------------------------------------- | ------------------------------------------- | ------------------------- |
| `one-version-quiet`, `in-place-two-versions` | `amount`, `credit`, `debit`                 | KEY, AMOUNT, CREDIT       |
| The 4 runs with `expand-contract`            | `amount`, `amount-minor`, `credit`, `debit` | KEY, AMOUNT, AMOUNT MINOR |

In an `expand-contract` run, each row has the 2 amount fields from its insert. A column with no value is `null`, never absent. If the first row does not have `amount-minor`, the player shows CREDIT and not AMOUNT MINOR.

A table has 4 rows at most. Each run has 3 or 4.

**How the ledger stores `posting.amount`:**

| State of the column | Stored text                                               | The readers read it as   |
| ------------------- | --------------------------------------------------------- | ------------------------ |
| `in-euros`          | The text as sent: `120.00`                                | Euros: 120.00 EUR        |
| `in-cents`          | The whole number: `12000` → `12000`, and `120.00` → `120` | Cents: `120` is 1.20 EUR |
| `amount-removed`    | Nothing. A `post` with `posting.amount` gets `error`      | Not read                 |

`posting.amount_minor` is stored as sent. A `post` with no `posting.amount_minor` leaves `amount-minor` as `null`.

**Which column the readers use:** `amount`, in its unit, in the runs with `step` `none`, `change` and `old-writer`. `amount-minor` in the 2 contract runs. The balance of a wallet is its credits minus its debits.

## States

| Actor    | States                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------ |
| `ledger` | `empty`, and `in-euros` at 0 ms. Then `in-cents` (`convert`) or `amount-removed` (`drop-column`) |
| `app`    | `idle` from the start, with no event. Then `waiting`, then `done` or `failed`                    |
| `job`    | `idle` from the start, with no event. Then `differ-1` or `differ-0`, when it receives `checked`  |

## Parameters

| Name         | Default           | Values                                                              |
| ------------ | ----------------- | ------------------------------------------------------------------- |
| `design`     | `expand-contract` | `in-place`, `expand-contract`                                       |
| `step`       | `change`          | `none`, `change`, `old-writer`, `contract-early`, `contract`        |
| `opening`    | 500.00 EUR        | 100 to 10^12 minor units, EUR only. Each of the 2 wallets           |
| `amount`     | 120.00 EUR        | 100 to 10^12 minor units, and not more than `opening`. Each payment |
| `latency`    | 4 ms              | 1 to 60,000. One way, on each edge                                  |
| `fill-group` | 2 rows            | 1 to 4. The rows of one `fill`                                      |

`in-place` permits only the steps `none` and `change`. The model refuses another pair. The ledger does its work at the receipt of a message, and it replies at the same time. The job sends `fill` until a reply has fewer rows than `fill-group`. Then it sends `check`.

## The six runs

Each run has the seed **42**. The seed changes nothing, because the model draws no value. No run has a fault.

| Run                     | `design`          | `step`           | Messages | Ends at | Result                                                  |
| ----------------------- | ----------------- | ---------------- | -------: | ------: | ------------------------------------------------------- |
| `one-version-quiet`     | `expand-contract` | `none`           |        5 |   40 ms | All hold                                                |
| `in-place-two-versions` | `in-place`        | `change`         |        9 |   80 ms | `amount-as-paid` is violated by 118.80 EUR              |
| `expand-two-versions`   | `expand-contract` | `change`         |       13 |  124 ms | All hold                                                |
| `expand-old-writer`     | `expand-contract` | `old-writer`     |       11 |   84 ms | `columns-agree` is violated: 1 row, from 64 ms to 80 ms |
| `contract-early`        | `expand-contract` | `contract-early` |        9 |   68 ms | `no-removed-column` is violated: 1 request              |
| `contract-after-check`  | `expand-contract` | `contract`       |        6 |   48 ms | All hold                                                |

In the tables below, each line is: time, event, **marker**. The order of the lines at one time is the order of the events. An amount cell is `amount` / `amount-minor`. The rows of one change have one `concurrent` group. A change of one row has no group.

The payment of the good day has the markers `quiet-pay-sent` and `quiet-done-sent`. In the other runs, these markers are `pay-sent` and `done-sent`. With the same names, Compare mode showed the break beside the good day.

### `one-version-quiet`

| ms  | Event                                                                   | Marker              |
| --- | ----------------------------------------------------------------------- | ------------------- |
| 0   | ledger `in-euros`                                                       | **ready**           |
| 0   | ledger: insert `open-1` `500.00` and `open-2` `500.00`. Group `opening` |                     |
| 20  | app sends `pay` 120.00 EUR, `ref` `p-41`; app `waiting`                 | **quiet-pay-sent**  |
| 24  | payments-v1 receives it; it sends `post` with `posting.amount` `120.00` | **post-sent**       |
| 28  | ledger: insert `p-41` `120.00`                                          | **posted**          |
| 28  | ledger sends `posted` 120.00 EUR, with the balance 380.00 EUR           |                     |
| 32  | payments-v1 receives it; it sends `done` 120.00 EUR                     | **quiet-done-sent** |
| 36  | app receives it; app `done`. payments-v1 sends `balance` 380.00 EUR     | **balance-sent**    |
| 40  | app receives it                                                         |                     |

### `in-place-two-versions`

| ms  | Event                                                                                       | Marker            |
| --- | ------------------------------------------------------------------------------------------- | ----------------- |
| 0   | ledger `in-euros`                                                                           | **ready**         |
| 0   | ledger: insert `open-1` `500.00` and `open-2` `500.00`. Group `opening`                     |                   |
| 20  | job sends `convert`                                                                         | **convert-sent**  |
| 24  | ledger: update `open-1` `500.00` → `50000` and `open-2` `500.00` → `50000`. Group `convert` | **converted**     |
| 24  | ledger `in-cents`, in the same group; it sends `converted`                                  |                   |
| 28  | job receives it                                                                             |                   |
| 40  | payments-v2 sends `post` 120.00 EUR, `ref` `p-40`, with `posting.amount` `12000`            | **new-post-sent** |
| 44  | ledger: insert `p-40` `12000`; it sends `posted` 120.00 EUR                                 |                   |
| 48  | payments-v2 receives it                                                                     |                   |
| 60  | app sends `pay` 120.00 EUR, `ref` `p-41`; app `waiting`                                     | **pay-sent**      |
| 64  | payments-v1 receives it; it sends `post` 120.00 EUR with `posting.amount` `120.00`          | **post-sent**     |
| 68  | ledger: insert `p-41` `120`                                                                 | **posted**        |
| 68  | ledger sends `posted` **1.20 EUR**, with the balance 498.80 EUR                             |                   |
| 72  | payments-v1 receives it; it sends `done` 120.00 EUR                                         | **done-sent**     |
| 76  | app receives it; app `done`. payments-v1 sends `balance` 498.80 EUR                         | **balance-sent**  |
| 80  | app receives it                                                                             |                   |

The ledger reads `120` as 120 cents: 1.20 EUR. The customer paid 120.00 EUR. 120.00 − 1.20 = **118.80 EUR**: the discrepancy of `amount-as-paid`, from 68 ms. The wallet: 50000 − 120 = 49880 cents = **498.80 EUR**. Version 1 does not compare the amount of `posted` with its payment.

### `expand-two-versions`

The payments are at the same times as in `in-place-two-versions`, and the markers have the same names. `convert-sent` and `converted` are not in this run.

| ms  | Event                                                                                                                | Marker                    |
| --- | -------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 0   | ledger `in-euros`                                                                                                    | **ready**                 |
| 0   | ledger: insert `open-1` `500.00` / null and `open-2` `500.00` / null. Group `opening`                                |                           |
| 40  | payments-v2 sends `post` 120.00 EUR, `ref` `p-40`, with `posting.amount` `120.00` and `posting.amount_minor` `12000` | **new-post-sent**         |
| 44  | ledger: insert `p-40` `120.00` / `12000`; it sends `posted` 120.00 EUR                                               |                           |
| 48  | payments-v2 receives it                                                                                              |                           |
| 60  | app sends `pay` 120.00 EUR, `ref` `p-41`; app `waiting`                                                              | **pay-sent**              |
| 64  | payments-v1 receives it; it sends `post` 120.00 EUR with `posting.amount` `120.00`                                   | **post-sent**             |
| 68  | ledger: insert `p-41` `120.00` / null                                                                                | **posted**                |
| 68  | ledger sends `posted` 120.00 EUR, with the balance 380.00 EUR                                                        |                           |
| 72  | payments-v1 receives it; it sends `done` 120.00 EUR                                                                  | **done-sent**             |
| 76  | app receives it; app `done`. payments-v1 sends `balance` 380.00 EUR                                                  | **balance-sent**          |
| 80  | app receives it                                                                                                      |                           |
| 100 | job sends `fill`                                                                                                     | **fill-sent**             |
| 104 | ledger: update `open-1` null → `50000` and `open-2` null → `50000`. Group `fill-1`                                   | **filled**                |
| 104 | ledger sends `filled`, `rows` `2`                                                                                    |                           |
| 108 | job receives it; it sends `fill`                                                                                     |                           |
| 112 | ledger: update `p-41` null → `12000`. It sends `filled`, `rows` `1`                                                  | **fill-ended** (the send) |
| 116 | job receives it; it sends `check`                                                                                    | **check-sent**            |
| 120 | ledger sends `checked`, `differ` `0`                                                                                 | **check-clean**           |
| 124 | job receives it; job `differ-0`                                                                                      |                           |

The fill changes only `amount-minor`. It never changes `amount`. 500.00 EUR is 50000 cents, and 120.00 EUR is 12000 cents. The wallet: 500.00 − 120.00 = 380.00 EUR.

### `expand-old-writer`

The run starts after the fill of `expand-two-versions`. Version 1 is still in use.

| ms  | Event                                                                                                               | Marker           |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 0   | ledger `in-euros`                                                                                                   | **ready**        |
| 0   | ledger: insert `open-1` `500.00` / `50000`, `open-2` `500.00` / `50000`, `p-40` `120.00` / `12000`. Group `opening` |                  |
| 20  | app sends `pay` 120.00 EUR, `ref` `p-41`; app `waiting`                                                             | **pay-sent**     |
| 24  | payments-v1 receives it; it sends `post` 120.00 EUR with `posting.amount` `120.00`                                  | **post-sent**    |
| 28  | ledger: insert `p-41` `120.00` / null                                                                               | **posted**       |
| 28  | ledger sends `posted` 120.00 EUR, with the balance 380.00 EUR                                                       |                  |
| 32  | payments-v1 receives it; it sends `done` 120.00 EUR                                                                 | **done-sent**    |
| 36  | app receives it; app `done`. payments-v1 sends `balance` 380.00 EUR                                                 | **balance-sent** |
| 40  | app receives it                                                                                                     |                  |
| 60  | job sends `check`                                                                                                   | **check-sent**   |
| 64  | ledger sends `checked`, `differ` `1`                                                                                | **check-found**  |
| 68  | job receives it; job `differ-1`. It sends `fill`                                                                    | **fill-sent**    |
| 72  | ledger: update `p-41` null → `12000`                                                                                | **filled**       |
| 72  | ledger sends `filled`, `rows` `1`                                                                                   | **fill-ended**   |
| 76  | job receives it; it sends `check`                                                                                   |                  |
| 80  | ledger sends `checked`, `differ` `0`                                                                                | **check-clean**  |
| 84  | job receives it; job `differ-0`                                                                                     |                  |

### `contract-early`

| ms  | Event                                                                                                               | Marker           |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 0   | ledger `in-euros`                                                                                                   | **ready**        |
| 0   | ledger: insert `open-1` `500.00` / `50000`, `open-2` `500.00` / `50000`, `p-40` `120.00` / `12000`. Group `opening` |                  |
| 20  | job sends `drop-column`                                                                                             | **drop-sent**    |
| 24  | ledger: update `open-1`, `open-2` and `p-40`: `amount` → null. Group `drop`                                         | **dropped**      |
| 24  | ledger `amount-removed`, in the same group; it sends `dropped`                                                      |                  |
| 28  | job receives it                                                                                                     |                  |
| 40  | app sends `pay` 120.00 EUR, `ref` `p-41`; app `waiting`                                                             | **pay-sent**     |
| 44  | payments-v1 receives it; it sends `post` 120.00 EUR with `posting.amount` `120.00`                                  | **post-sent**    |
| 48  | ledger writes no row; it sends `error`                                                                              | **post-refused** |
| 52  | payments-v1 receives it; it sends `failed` 120.00 EUR                                                               | **failed-sent**  |
| 56  | app receives `failed`; app `failed`                                                                                 |                  |
| 56  | payments-v1 sends `read`                                                                                            | **read-sent**    |
| 60  | ledger receives it; it sends `balance` 500.00 EUR                                                                   |                  |
| 64  | payments-v1 receives it; it sends `balance` 500.00 EUR                                                              | **balance-sent** |
| 68  | app receives it                                                                                                     |                  |

Version 1 sends `read` one `latency` after `failed`. So the `ERROR` packet and the balance can be in different steps. The ledger reads `amount-minor`: 50000 cents = 500.00 EUR. No money moved. `no-removed-column` is violated from 48 ms: 1 request.

### `contract-after-check`

| ms  | Event                                                                                                               | Marker            |
| --- | ------------------------------------------------------------------------------------------------------------------- | ----------------- |
| 0   | ledger `in-euros`                                                                                                   | **ready**         |
| 0   | ledger: insert `open-1` `500.00` / `50000`, `open-2` `500.00` / `50000`, `p-40` `120.00` / `12000`. Group `opening` |                   |
| 20  | job sends `check`                                                                                                   | **check-sent**    |
| 24  | ledger sends `checked`, `differ` `0`                                                                                | **check-clean**   |
| 28  | job receives it; job `differ-0`. It sends `drop-column`                                                             | **drop-sent**     |
| 32  | ledger: update `open-1`, `open-2` and `p-40`: `amount` → null. Group `drop`                                         | **dropped**       |
| 32  | ledger `amount-removed`, in the same group; it sends `dropped`                                                      |                   |
| 36  | job receives it                                                                                                     |                   |
| 40  | payments-v2 sends `post` 120.00 EUR, `ref` `p-42`, with `posting.amount_minor` `12000`                              | **new-post-sent** |
| 44  | ledger: insert `p-42` null / `12000`                                                                                | **posted**        |
| 44  | ledger sends `posted` 120.00 EUR                                                                                    |                   |
| 48  | payments-v2 receives it                                                                                             |                   |

## Run values

A money run value reads `amount` from the first event with its marker.

| Marker           | Run                                                             | `amount` |
| ---------------- | --------------------------------------------------------------- | -------: |
| `quiet-pay-sent` | `one-version-quiet`                                             |   120.00 |
| `pay-sent`       | The 4 other runs with the app                                   |   120.00 |
| `balance-sent`   | `one-version-quiet`, `expand-two-versions`, `expand-old-writer` |   380.00 |
| `balance-sent`   | `in-place-two-versions`                                         |   498.80 |
| `balance-sent`   | `contract-early`                                                |   500.00 |

## Invariants

| Id                  | Name                                               | Measured                                                              | Expected            |
| ------------------- | -------------------------------------------------- | --------------------------------------------------------------------- | ------------------- |
| `amount-as-paid`    | Each posting has the amount that the customer paid | The sum of the payment postings, as the readers read them             | 120.00 EUR for each |
| `columns-agree`     | The last check found 0 rows that differ            | The `differ` of the last `checked`: the rows where the columns differ | 0 rows              |
| `no-removed-column` | No version in service uses a removed column        | The requests that name a removed column                               | 0 requests          |

- `amount-as-paid` has the discrepancy: the money that the customers paid minus the money that the ledger recorded. In `in-place-two-versions` it is 240.00 − 121.20 = 118.80 EUR.
- 2 columns of a row differ when `amount-minor` is null, or when it is not `amount` × 100. `columns-agree` holds before the first `checked`. It is violated after a `checked` with 1 row or more, and it holds again after a `checked` with 0 rows.
- A test shows each invariant in the two directions (holds, and violated).
- The lesson shows `amount-as-paid` and `no-removed-column` (2 rows, INV-2). Before the first check, `columns-agree` holds beside rows that differ. The chip of the job shows the result of each check.

## Faults

None. The lesson has `supported_faults = []`.

## Differences from the contract

The script writer wrote a contract before the model. The model is different in these points:

1. `contract-early` ends at 68 ms and not at 64 ms. It has the marker `read-sent`.
2. The last `filled` has the marker `fill-ended`. So the step of the fill ends on the filled rows.
3. The good day has the markers `quiet-pay-sent` and `quiet-done-sent`.
4. `opening` and `amount` are 1.00 EUR or more. The model refuses a payment that is larger than the wallet.
5. The state change of the ledger is in the group of the rows that change.
6. `columns-agree` has a different name, and the lesson does not show it.
7. The 2 service boxes have the names "Payments v1" and "Payments v2".

## Tests

`crates/sim-models/tests/schema_migration.rs` has the events of the six runs as tables. The author wrote them by hand from this page, and did not copy them from a run. `crates/sim-models/tests/properties/schema_migration.rs` has the property tests. One example: `expand-contract` records each amount as the customer paid it.
