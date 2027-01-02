# C2 Consistency for balances: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: built, `unreviewed` (batch 20 lanes B and C).

The four actors have the names, the x places and the rails of [C1](c1-replication-and-rpo.md). Each read of the replica uses [the pair with one bend](c1-replication-and-rpo.md#the-pair-with-one-bend). This page gives only the differences.

Sources:

- The script: [`lessons/c2-consistency-for-balances/`](../../../lessons/c2-consistency-for-balances/), with 19 steps and five runs. The lesson file names the source of each sentence that the model does not show.
- The model: [`balance-consistency`](../../models/consistency.md), and MF-30 of the failure catalogue.

## Differences from the C1 scene

- **Three boxes are higher.** Payments service is at y 208, and the two databases are at y 480. In C1 they are at y 232 and y 496. With the places of C1, the edge of the window at 375 px cuts the badge "lost" of step 13. With Payments service at y 216, it cuts 1 px of the badge.
- **The tables hold one balance.** One row, `wallet-a`, with the columns `balance` and `seq`. `seq` is the version of the balance.
- **A read is a message.** `READ` and `BALANCE` are between the app and the service. `GET`, `ROW` and `LATE` are between the service and a database.
- **Two of the three invariants are on the page.** With three, the deck goes out of the window at 1280 by 800 px. `answer-on-time` is violated only in `primary-down`, where the chip `UNKNOWN` shows the result.

## State words

`waiting`, `done`, `unknown`, `lagging` and `down` have a role. `idle`, `up` and `in-sync` have none: the chip is ink (K-10). In the model, `lagging` is the fault: the replica applies each copy late. The fault ends at 1,100 ms, when the replica applies `pay-2`. So steps 7 and 10 end with `IN SYNC`.

## Runs

| Scenario         | Played by                         | Set                                                                 | What it shows                                                |
| ---------------- | --------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------ |
| `replica-good`   | stakes, naive                     | `eventual`                                                          | The app shows 380.00 EUR                                     |
| `replica-late`   | break                             | `eventual`; `replica-lag` on `replica`, `by` 600 ms, `for` 1,100 ms | The app shows 500.00 EUR, and the customer pays again        |
| `own-write-late` | fix, when-not, compliance, decide | `own-writes`; the same lag                                          | The replica replies `LATE`, and the primary gives 380.00 EUR |
| `primary-late`   | alternatives                      | `strong`; the same lag                                              | The primary gives 380.00 EUR                                 |
| `primary-down`   | trade-offs                        | `strong`; `dependency-down` on `primary`, `at` 100 ms               | No balance at 1,500 ms                                       |

With a lag of 600 ms, `PAID` arrives before the replica changes. So no message is on its way when `double` ends. Compare mode puts `replica-late` beside `own-write-late`.

## Per-step table

R is "The customer pays the rent one time" and O is "The balance shows the customer's own payment": H is holds, V is violated.

| #        | Step                              | Scenario         | Marker         | Shows                                                                       | R, O |
| -------- | --------------------------------- | ---------------- | -------------- | --------------------------------------------------------------------------- | ---- |
| 1        | `stakes`                          | `replica-good`   | `start`        | `PAY`, `POST`. The two tables have version 1                                | H, H |
| 2        | `read-replica`                    | `replica-good`   | `posted`       | Version 2 on the two databases; `READ`, `GET`, `ROW`, `BALANCE`: 380.00 EUR | H, H |
| 3        | `paid`                            | `replica-late`   | `start`        | `PAY` to `PAID`. Version 2 on the primary, version 1 on the replica         | H, H |
| 4        | `old-balance`                     | `replica-late`   | `looked`       | `READ`, `GET`, `ROW`, `BALANCE`: 500.00 EUR                                 | H, V |
| 5        | `pays-again`                      | `replica-late`   | `paid-again`   | A second `PAY`, `POST`                                                      | H, V |
| 6        | `double`                          | `replica-late`   | `paid-twice`   | 260.00 EUR on the primary; `OK`, `PAID`                                     | V, V |
| 7        | `late-or-wrong`                   | `replica-late`   | `copied`       | The app shows 380.00 EUR. Then the replica has 260.00 EUR and `IN SYNC`     | V, V |
| 8        | `same-payment`                    | `own-write-late` | `start`        | As step 3                                                                   | H, H |
| 9        | `asks-version`                    | `own-write-late` | `looked`       | `READ`, `GET` to the replica, which has version 1                           | H, H |
| 10       | `own-write`                       | `own-write-late` | `replica-late` | `LATE`; `GET` to the primary, `ROW`, `BALANCE`: 380.00 EUR. Then `IN SYNC`  | H, H |
| 11, 12   | The two alternatives              | `primary-late`   | `looked`       | `READ`, `GET` to the primary, `ROW`, `BALANCE`. Step 12 is a still          | H, H |
| 13, 14   | `primary-down`, `costs`           | `primary-down`   | `looked`       | `READ`, then `GET` lost; `UNKNOWN`. Step 14 is a still                      | H, H |
| 15 to 19 | `when-not`, `audit`, decide steps | `own-write-late` | `replica-late` | Stills                                                                      | H, H |

Step 9 ends before `LATE` leaves the replica. So the window at 375 px ends on Replica, zone B, with the old version.

The first step of each run also holds the events before its marker. So steps 11 and 13 hold the payment too.

In step 13 no balance arrives after the payment. So O holds at 500.00 EUR, the balance before it, and the card says so.

Each predict answer is on its reveal step: `paid` on `old-balance`, `pays-again` on `double`, `asks-version` on `own-write`.

The version that `READ` carries is a rule of the model and is not in the trace. The card `asks-version` says it in words.

## App view

The phone shows what the app has at the end of each step (P1-144). In play, it changes when the answer arrives (PANE-11). A step with no view keeps the last view of its run.

| Step                | The phone shows                                              |
| ------------------- | ------------------------------------------------------------ |
| `stakes`            | Sending, 120.00 EUR                                          |
| `read-replica`      | Balance 380.00 EUR, updated 180 ms ago (from the replica)    |
| `paid`              | Paid, 120.00 EUR                                             |
| `old-balance`       | Balance 500.00 EUR, updated 240 ms ago (from the replica)    |
| `pays-again`        | Sending, 120.00 EUR                                          |
| `double`            | Both paid                                                    |
| `late-or-wrong`     | Balance 380.00 EUR, updated 60 ms ago (from the replica)     |
| `same-payment`      | Paid, 120.00 EUR                                             |
| `own-write`         | Balance 380.00 EUR, updated now (from the primary)           |
| `alt-primary`       | Balance 380.00 EUR, updated now (from the primary)           |
| `alt-fixed-replica` | Ready to pay. This design has no run, so it shows no balance |
| `primary-down`      | Paid, 120.00 EUR. No balance arrives                         |

`primary-down` does not use the screen "Checking your payment": the app has the answer to the payment.

## Reduced motion

As C1. The two tables show the two versions at rest, so the late replica needs no motion.

## Phone and narrow screens

As C1. A table has one row, so the window at 768 px cuts no table in the stills. In step 9, which ends on Replica, zone B, it cuts the boxes of Mobile app and Primary, zone A. Their names are whole.

## Verification

As C1, with `packages/site/e2e/a11y/c2-page.spec.ts`.
