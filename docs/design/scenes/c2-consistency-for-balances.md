# C2 Consistency for balances: scene and motion specification

Owner: P1-106 (Motion and Visual Designer). Status: draft (batch 20 lanes B and C). The script is bound to the model and its goldens. The lesson cannot be published until [the missing pair](c1-replication-and-rpo.md#the-missing-pair) of C1 has a decision: in C2, each read of the replica uses that pair.

The four actors have the names, places and rails of [C1](c1-replication-and-rpo.md). This page gives only the differences.

Sources:

- The script: [`lessons/c2-consistency-for-balances/`](../../../lessons/c2-consistency-for-balances/), with 19 steps and five runs. The lesson file names the source of each sentence that the model does not show.
- The model: [`balance-consistency`](../../models/consistency.md), and MF-30 of the failure catalogue.

## Differences from the C1 scene

- **The tables hold one balance.** One row, `wallet-a`, with the columns `balance` and `seq`. `seq` is the version of the balance.
- **A read is a message.** `READ` and `BAL` are between the app and the service. `GET`, `ROW` and `LATE` are between the service and a database.
- **Two of the three invariants are on the page.** With three, the deck goes out of the window at 1280 by 800 px. `answer-on-time` is violated only in `primary-down`, where the chip `UNKNOWN` shows the result.

## State words

`waiting`, `done`, `unknown`, `lagging` and `down` have a role. `idle`, `up` and `in-sync` have none: the chip is ink (K-10).

## Runs

| Scenario         | Played by                         | Set                                                   | What it shows                                                |
| ---------------- | --------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| `replica-good`   | stakes, naive                     | `eventual`                                            | The app shows 380.00 EUR                                     |
| `replica-late`   | break                             | `eventual`; `replica-lag` on `replica`, `by` 600 ms   | The app shows 500.00 EUR, and the customer pays again        |
| `own-write-late` | fix, when-not, compliance, decide | `own-writes`; the same lag                            | The replica replies `LATE`, and the primary gives 380.00 EUR |
| `primary-late`   | alternatives                      | `strong`; the same lag                                | The primary gives 380.00 EUR                                 |
| `primary-down`   | trade-offs                        | `strong`; `dependency-down` on `primary`, `at` 100 ms | No balance at 1,500 ms                                       |

With a lag of 600 ms, `PAID` arrives before the replica changes. So no message is on its way when `double` ends. Compare mode puts `replica-late` beside `own-write-late`.

## Per-step table

R is "The customer pays the rent one time" and O is "The balance shows the customer's own payment": H is holds, V is violated.

| #        | Step                              | Scenario         | Marker          | Shows                                                                   | R, O |
| -------- | --------------------------------- | ---------------- | --------------- | ----------------------------------------------------------------------- | ---- |
| 1        | `stakes`                          | `replica-good`   | `start`         | `PAY`, `POST`. The two tables have version 1                            | H, H |
| 2        | `read-replica`                    | `replica-good`   | `posted`        | Version 2 on the two databases; `READ`, `GET`, `ROW`, `BAL`: 380.00 EUR | H, H |
| 3        | `paid`                            | `replica-late`   | `start`         | `PAY` to `PAID`. Version 2 on the primary, version 1 on the replica     | H, H |
| 4        | `old-balance`                     | `replica-late`   | `looked`        | `READ`, `GET`, `ROW`, `BAL`: 500.00 EUR                                 | H, V |
| 5        | `pays-again`                      | `replica-late`   | `paid-again`    | A second `PAY`, `POST`                                                  | H, V |
| 6        | `double`                          | `replica-late`   | `paid-twice`    | 260.00 EUR on the primary; `OK`, `PAID`                                 | V, V |
| 7        | `late-or-wrong`                   | `replica-late`   | `copied`        | The app shows 380.00 EUR. Then the replica has 260.00 EUR               | V, V |
| 8        | `same-payment`                    | `own-write-late` | `start`         | As step 3                                                               | H, H |
| 9        | `asks-version`                    | `own-write-late` | `looked`        | `READ`, `GET`, `LATE`                                                   | H, H |
| 10       | `own-write`                       | `own-write-late` | `primary-asked` | `GET` to the primary, `ROW`, `BAL`: 380.00 EUR                          | H, H |
| 11, 12   | The two alternatives              | `primary-late`   | `looked`        | `READ`, `GET` to the primary, `ROW`, `BAL`. Step 12 is a still          | H, H |
| 13, 14   | `primary-down`, `costs`           | `primary-down`   | `looked`        | `READ`, then `GET` lost; `UNKNOWN`. Step 14 is a still                  | H, H |
| 15 to 19 | `when-not`, `audit`, decide steps | `own-write-late` | `primary-asked` | Stills                                                                  | H, H |

The first step of each run also holds the events before its marker. So steps 11 and 13 hold the payment too.

Each predict answer is on its reveal step: `paid` on `old-balance`, `pays-again` on `double`, `asks-version` on `own-write`.

The version that `READ` carries is a rule of the model and is not in the trace. The card `asks-version` says it in words.

## Reduced motion

As C1. The two tables show the two versions at rest, so the late replica needs no motion.

## Verification

As C1: `sdc check` and `sdc build` pass, and the goldens are committed. The publish change is open.
