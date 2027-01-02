# Partitioning model (C3)

Model id: `account-partitioning`. Source: `crates/sim-models/src/partitioning.rs` (P1-38, slice C3). Bundle: `module-c3`, which lesson C3 has for itself. The module documentation has the full rules.

It reproduces MF-17 (hot account contention). It also shows BK-27: more partitions do not help one hot key.

**Review state:** the SME has not reviewed this page.

## The model is simplified

- The debit of the customer and the credit of the merchant can be on two partitions. The model posts them together. A real system needs a saga for that (lesson D3).
- A partition works on many rows at one time. For one row it does one write at a time. So the line is the line of a row, not of a partition.
- Only the row of the merchant has a line. The row of a customer does not wait. In a sweep, the row `m7` does not wait.
- There are no replicas. Lesson C1 has them.
- The payments of 8 customers start in the payments service. Their apps are not in the run.
- The app closes its connection at its time limit. So the service does not answer it later. The ledger still posts the payment.
- A partition keeps the result of each payment, so a second copy moves no money. The tables do not show these results.
- The merchants start the day with 0.00 EUR.
- Three sub-accounts are an example and not a rule. A real number comes from a measurement of the writes.
- The times are short and are examples.

## Actors and edges

| Actor               | Kind      | Role                                                                   |
| ------------------- | --------- | ---------------------------------------------------------------------- |
| `app`               | `client`  | Mobile app of our customer, who has the account `c1`                   |
| `payments`          | `service` | Payments service. It selects the partition, and it does the sweep      |
| `partition-1`       | `store`   | Table `accounts`: the key is the account, and the field is `balance`   |
| `partition-2`       | `store`   | The same                                                               |
| `partition-3`       | `store`   | The same                                                               |
| `partitions-1-to-3` | `store`   | The same. One box for three partitions, only with `partitions` = `six` |
| `partitions-4-to-6` | `store`   | The same                                                               |

A run with six partitions has the last two boxes, and not `partition-1` to `partition-3`. The service has four sides, and each pair of rails needs one side. The app uses one of them. So a run has three boxes of partitions at most.

| Edge                                   | Messages                                      |
| -------------------------------------- | --------------------------------------------- |
| `app-to-payments`                      | `pay` 120.00 EUR                              |
| `payments-to-app`                      | `paid` or `refused` 120.00 EUR, and `balance` |
| `payments-to-`, then the id of the box | `post`, `sweep`, `payout`                     |
| The id of the box, then `-to-payments` | `posted`, `swept`, `paid-out`, `refused`      |

The field `key` of a message to a partition is the partition key: the account. It is not an idempotency key. The field `ref` is the payment ID, such as `p-4402`. A `post` has no `amount` in the trace, because the picture shows its key. Its amount is that of `pay`.

## Where an account is

The service calculates a hash of the key. The remainder after a division by the number of partitions gives the partition. Remainder 0 is partition 1. The hash is the `hashCode` of a Java string: for each character, 31 times the hash plus the character.

| Account | With 3 partitions | With 6 partitions |
| ------- | ----------------: | ----------------: |
| `c1`    |                 2 |                 5 |
| `m1`    |                 3 |                 3 |
| `m2`    |                 1 |                 4 |
| `m3`    |                 2 |                 5 |
| `m4`    |                 3 |                 6 |
| `m5`    |                 1 |                 1 |
| `m6`    |                 2 |                 2 |
| `m7`    |                 3 |                 3 |
| `m7/1`  |                 3 |                 3 |
| `m7/2`  |                 1 |                 4 |
| `m7/3`  |                 2 |                 5 |

So the 6 merchants of a good day are two on each partition, with each seed. With 6 partitions, `m7` is on partition 3 again. `c1` moves to partition 5. With 6 partitions and sub-accounts, the table of partitions 1 to 3 has no room for `m7/1`. No run of the lesson has both.

A key is short, so the key tag of the player shows it whole: a tag has the last four characters.

A table has four rows at most, and it does not show each account:

| Run                     | Merchants in the tables         |
| ----------------------- | ------------------------------- |
| `hot-share` = 0 percent | `m1` to `m6`                    |
| `partitions` = `six`    | `m1` to `m7`                    |
| A payout, sub-accounts  | `m7` only, and no `c1`          |
| Each other run          | `m2`, `m3`, `m4`, `m6` and `m7` |

In a run with `m7`, the first rows of the trace are those of its partition. So the picture of a phone starts there.

The number of a sub-account is not the number of its partition.

## Designs

| `design`       | A payment to the hot merchant `m7`                                         |
| -------------- | -------------------------------------------------------------------------- |
| `one-row`      | One row, `m7`. Each payment waits for the one before it                    |
| `sub-accounts` | Three more rows: `m7/1`, `m7/2` and `m7/3`. The payment ID selects the row |

Only the hot merchant has sub-accounts. The hash of the payment ID selects the sub-account. So a second try of the payment goes to the same row, and the partition finds its result.

With `part-from` = `random`, a second try can go to a different row. That row does not know the payment, and the customer pays two times. A test shows this: `merchant-total` is then violated. No run of the lesson has it.

## The postings

Each change of a balance is one posting of two entries, Dr = Cr. The ledger component of P1-03 checks each posting. The Fintech SME must review this table.

| Event       | Dr                     | Cr                                  |
| ----------- | ---------------------- | ----------------------------------- |
| The opening | `bank`                 | Each customer, 500.00 EUR           |
| A payment   | The customer           | The merchant, or its sub-account    |
| A sweep     | The sub-account        | `m7`                                |
| A payout    | `m7`, or a sub-account | `payouts`: owed to the bank of `m7` |

The tables show balances and not entries. The player draws a box as entries or as rows, not as both. All the changes, the answer and the line of one posting are one `concurrent` group, so the player shows them together. The debit is first. The first rows of a run are the group `opening`. The accounts of the other 8 customers, `bank` and `payouts` are not in a table.

A sweep has its own reference for each posting: `sweep-1` to `sweep-3`. It is not a payment of a customer.

## Parameters

| Name            | Default        | Values                                                                  |
| --------------- | -------------- | ----------------------------------------------------------------------- |
| `design`        | `sub-accounts` | `one-row`, `sub-accounts`                                               |
| `partitions`    | `three`        | `three`, `six`                                                          |
| `payout`        | `none`         | `none`, `one-part`, `after-sweep`                                       |
| `part-from`     | `payment-id`   | `payment-id`, `random`                                                  |
| `payments`      | 9 payments     | 1 to 9                                                                  |
| `hot-share`     | 100 percent    | 0 to 100. The chance that a payment goes to `m7`                        |
| `opening`       | 500.00 EUR     | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                         |
| `amount`        | 120.00 EUR     | 1 to 10^12 minor units                                                  |
| `payout-amount` | 900.00 EUR     | 1 to 10^13 minor units                                                  |
| `latency`       | 4 ms           | 1 to 60,000. One way, on every edge                                     |
| `gap`           | 4 ms           | 1 to 60,000. From one payment to the next                               |
| `row-work`      | 40 ms          | 1 to 60,000. One write of one row                                       |
| `answer-limit`  | 300 ms         | 1 to 60,000. From the payment of the app                                |
| `retry-after`   | 0 ms           | 0 to 60,000. 0: the app does not send again. Each try has its own limit |

Amounts are integer minor units. All amounts have the currency of `opening`.

The run draws from the seed the payment IDs, the order of the merchants, and the payments that go to `m7`. The seed decides how many payments each sub-account gets. Of the seeds 0 to 199, 13 give 3 payments to each of them. Seed 259 does so too, and it puts the payment of our customer on `m7/1`. So that payment goes to partition 3 with one row and with sub-accounts, and Compare mode shows one place.

## The six runs

Each run has the seed **259**. No run has a fault: the traffic causes the failure.

| Run                  | Set                                            | Messages | Ends at | Result                                   |
| -------------------- | ---------------------------------------------- | -------: | ------: | ---------------------------------------- |
| `spread-quiet`       | `one-row`, `hot-share` 0 percent, `payments` 6 |       15 |   80 ms | All hold                                 |
| `hot-merchant`       | `one-row`                                      |       19 |  372 ms | MF-17. `answer-in-time`: 2 of 9 are late |
| `hot-six-partitions` | `one-row`, `partitions` `six`                  |       19 |  372 ms | The same: 2 of 9 are late                |
| `hot-sub-accounts`   | None                                           |       21 |  144 ms | All hold                                 |
| `payout-one-part`    | `payout` `one-part`                            |        2 |   68 ms | The payout is refused. All hold          |
| `payout-after-sweep` | `payout` `after-sweep`                         |        8 |  124 ms | The payout is posted. All hold           |

Our customer is always the last to pay. Each message takes 4 ms. Each write takes 40 ms. With no line, the app has its answer 56 ms after it pays: 4 messages and one write.

Payment _n_ of a hot row has its answer 20 + 36 _n_ ms after its app sends it. Payment 7 needs 272 ms, payment 8 needs 308 ms and payment 9 needs 344 ms. The limit is 300 ms. So payments 8 and 9 are late.

In the tables below, each line is: time, event, **marker**.

### `spread-quiet`

| ms       | Event                                                                              | Marker                         |
| -------- | ---------------------------------------------------------------------------------- | ------------------------------ |
| 0        | The rows. `c1` has 500.00. Each merchant has 0.00                                  | **quiet-ready**                |
| 4 to 20  | payments sends 5 `post` for the other customers, one each 4 ms                     | **quiet-sent** (first)         |
| 20       | app sends `pay` 120.00; chip `waiting`                                             | **quiet-pay**                  |
| 24       | payments sends `post` with the key `m5`                                            |                                |
| 48       | partition 3: `m1` has 120.00. It sends `posted`                                    | **quiet-posted**               |
| 52 to 60 | `m6`, `m3` and `m2` have 120.00                                                    |                                |
| 64       | `m4` has 120.00                                                                    | **quiet-half** (fifth posting) |
| 68       | partition 2: `c1` 500.00 → 380.00. Partition 1: `m5` has 120.00. It sends `posted` | **quiet-debited**              |
| 72       | payments sends `paid` 120.00                                                       | **quiet-paid** (send)          |
| 76       | app chip `done`; payments sends `balance` 380.00                                   | **quiet-balance** (send)       |

Each partition has 2 payments.

### `hot-merchant` and `hot-six-partitions`

The two runs have the same times. In `hot-six-partitions`, the hot box is `partitions-1-to-3` and the markers start with `six-`.

| ms        | Event                                                                                    | Marker                    |
| --------- | ---------------------------------------------------------------------------------------- | ------------------------- |
| 0         | The rows                                                                                 | **hot-ready**             |
| 4 to 32   | payments sends 8 `post` for the other customers, one each 4 ms, each with the key `m7`   | **hot-sent** (first)      |
| 12 to 40  | The line of `m7` grows: chip `in-line-1` to `in-line-8`                                  |                           |
| 32        | app sends `pay` 120.00; chip `waiting`                                                   | **hot-pay**               |
| 36        | payments sends `post` for our customer                                                   |                           |
| 48        | `m7` has 120.00; `posted`; `in-line-7`                                                   | **hot-posted**            |
| 88 to 168 | One posting each 40 ms: 240.00, 360.00, 480.00                                           |                           |
| 208       | `m7` has 600.00; `posted`; `in-line-3`                                                   | **hot-half** (fifth)      |
| 248, 288  | 720.00, 840.00; `in-line-1`                                                              |                           |
| 328       | The time limit of payment 8 ends. `answer-in-time` is violated: 1. Then `m7` has 960.00  | **hot-late** (`payments`) |
| 332       | The time limit of our customer ends: a timeout, then chip `unknown`. `answer-in-time`: 2 | **hot-unknown**           |
| 368       | `c1` 500.00 → 380.00; `m7` has 1,080.00; `posted`. The app gets no answer                | **hot-debited**           |

The app says `unknown`, and the payment is posted 36 ms later (lesson A2). Partitions 1 and 2 get no message. Partition 2 has the account of our customer, so one row changes there at the end.

### `hot-sub-accounts`

The customers pay at the same times as in `hot-merchant`. The markers have the same names, so Compare mode puts the steps beside one another.

| ms         | Event                                                                                 | Marker                 |
| ---------- | ------------------------------------------------------------------------------------- | ---------------------- |
| 0          | The rows, with `m7/1`, `m7/2` and `m7/3` at 0.00                                      | **hot-ready**          |
| 4 to 32    | payments sends 8 `post`, with the keys `/3`, `/1`, `/2`, `/3`, `/3`, `/2`, `/2`, `/1` | **hot-sent** (first)   |
| 32         | app sends `pay` 120.00                                                                | **hot-pay**            |
| 36         | payments sends `post` for our customer, with the key `m7/1`                           |                        |
| 24 to 40   | Each partition gets 2 writes in line: `in-line-2`                                     |                        |
| 48         | partition 2: `m7/3` has 120.00                                                        | **hot-posted**         |
| 52, 56, 88 | `m7/1` and `m7/2` have 120.00. `m7/3` has 240.00                                      |                        |
| 92         | `m7/1` has 240.00                                                                     | **hot-half** (fifth)   |
| 96         | `m7/2` has 240.00                                                                     |                        |
| 128        | `m7/3` has 360.00                                                                     |                        |
| 132        | partition 2: `c1` 500.00 → 380.00. Partition 3: `m7/1` has 360.00                     | **hot-debited**        |
| 136        | `m7/2` has 360.00: the total is 1,080.00. payments sends `paid` 120.00                | **hot-paid** (send)    |
| 140        | app chip `done`; payments sends `balance` 380.00                                      | **hot-balance** (send) |

Our customer has the answer in 108 ms. `m7` stays at 0.00. `hot-late` and `hot-unknown` are not in this run. `hot-paid` and `hot-balance` are not in `hot-merchant`.

### `payout-one-part`

The run starts after the payments of `hot-sub-accounts`: each sub-account has 360.00 EUR and `m7` has 0.00. The tables show these 4 rows only. So each row that the picture marks is a row of the merchant.

| ms  | Event                                                                              | Marker                    |
| --- | ---------------------------------------------------------------------------------- | ------------------------- |
| 0   | The rows                                                                           | **payout-ready**          |
| 20  | payments sends `payout` 900.00 with the key `m7/1` to partition 3                  | **payout-sent**           |
| 64  | partition 3 sends `refused` with the balance of the row, 360.00. Nothing is posted | **payout-refused** (send) |

### `payout-after-sweep`

| ms         | Event                                                                  | Marker                                         |
| ---------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| 0          | The rows, as in `payout-one-part`                                      | **payout-ready**                               |
| 20, 28, 36 | payments sends 3 `sweep`, with the keys `m7/1`, `m7/2` and `m7/3`      | **sweep-sent** (first)                         |
| 64         | `m7` 0.00 → 360.00 and `m7/1` 360.00 → 0.00; partition 3 sends `swept` | **sweep-posted** (first)                       |
| 72         | `m7` has 720.00 and `m7/2` 360.00 → 0.00; partition 1 sends `swept`    |                                                |
| 80         | `m7` has 1,080.00 and `m7/3` 360.00 → 0.00; partition 2 sends `swept`  | **sweep-done** (last send)                     |
| 84         | payments sends `payout` 900.00 with the key `m7` to partition 3        | **payout-sent**                                |
| 128        | `m7` 1,080.00 → 180.00; partition 3 sends `paid-out` 900.00            | **payout-posted**, then **payout-done** (send) |

The `gap` is 8 ms. So each `swept` but the last arrives before the last move.

A sweep shows the main row first, so the picture of a phone goes to that row. The last `swept` is not in the group of its rows: a step can start with it.

The sweep does not change the total: 1,080.00. After the payout it is 180.00.

## Run values

A money run value reads `amount` from the first event with a marker.

| Marker                            | `amount` | In                                 |
| --------------------------------- | -------: | ---------------------------------- |
| `quiet-pay`, `hot-pay`, `six-pay` |   120.00 | The runs with payments             |
| `quiet-paid`, `hot-paid`          |   120.00 | `spread-quiet`, `hot-sub-accounts` |
| `quiet-balance`, `hot-balance`    |   380.00 | `spread-quiet`, `hot-sub-accounts` |
| `payout-sent`                     |   900.00 | The two payout runs                |
| `payout-refused`                  |   360.00 | `payout-one-part`                  |
| `payout-done`                     |   900.00 | `payout-after-sweep`               |

## Invariants

| Id               | Name                                               | Measured                     | Expected                                          |
| ---------------- | -------------------------------------------------- | ---------------------------- | ------------------------------------------------- |
| `answer-in-time` | Each payment has its answer in its time limit      | The number of late payments  | 0 payments                                        |
| `merchant-total` | The merchant total is its credits less its payouts | The sum of all merchant rows | 120.00 EUR for each payment, less the payouts     |
| `payout-covered` | A payout is never more than the merchant total     | The money paid out           | The same, or the sum of the credits if it is less |

- A payment is late if its time limit ends and its app has no answer.
- On the good day, `merchant-total` is the total of the 6 merchants: 720.00 EUR.
- After the payout, `merchant-total` is 180.00 EUR on both sides.
- `payout-covered` holds in each run, because each payout compares its amount with one row in the same write.

A lesson can show 2 of them on a page (INV-2).

## Faults

The model supports `drop`, `delay` and `duplicate`. A second copy of a message changes no balance. No run of the lesson has a fault.

## Chips

`in-line-1` and up is the number of writes that wait at a partition. The highest number is 8. There is no chip when no write waits: the state is `idle`. The app has `waiting`, then `done`, `failed` or `unknown`.
