# Replication model (C1)

Model id: `ledger-replication`. Source: `crates/sim-models/src/replication.rs` (P1-36). Bundle: `module-c`. The module documentation has the actors, the edges and the full rules.

The primary database sends a copy of each payment to one replica. If the primary crashes, the replica takes its place. The model has two designs:

- `async`: the primary answers after its own commit. It sends the copy later.
- `sync`: the primary answers after the replica has the row.

## Parameters

| Name             | Default    | Values                                                              |
| ---------------- | ---------- | ------------------------------------------------------------------- |
| `variant`        | `sync`     | `async`, `sync`                                                     |
| `payments`       | 2          | 1 to 4                                                              |
| `gap`            | 100 ms     | 1 to 60,000. The time between two payments                          |
| `amount`         | 120.00 EUR | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                     |
| `latency`        | 20 ms      | 1 to 60,000. One way, on every edge                                 |
| `copy-lag`       | 150 ms     | 1 to 60,000. The time from the commit to the copy. For `async` only |
| `retry-after`    | 400 ms     | 1 to 60,000. The first wait before a second `pay` or `copy`         |
| `failover-after` | 200 ms     | 1 to 60,000. The time from the crash to the check                   |
| `answer-limit`   | 1,500 ms   | 1 to 60,000. The longest time that a customer waits for an answer   |

## Scenarios that teach

| Scenario            | Set     | Fault                                        | Result                                                              |
| ------------------- | ------- | -------------------------------------------- | ------------------------------------------------------------------- |
| Lost payment        | `async` | `crash-after-commit` on `primary`, `nth` 2   | `pay-1` has an answer and is lost. The discrepancy is -120.00 EUR   |
| The fix             | `sync`  | The same                                     | The replica has `pay-1`. No payment is lost                         |
| Fast answers        | `async` | `dependency-down` on `replica`               | Each payment has an answer. The replica has no row                  |
| The price           | `sync`  | The same                                     | No payment has an answer at the limit. `answer-on-time` is violated |
| The replica is back | `sync`  | `dependency-down` on `replica`, for 1,000 ms | The copies start again. Each payment has an answer before the limit |

With no fault, `sync` answers 40 ms later than `async`: one round trip to the replica.

In the lost payment scenario, the app sends `pay-2` again. The new primary gives it number 1, which is the number of the lost `pay-1`. Do not use a database counter as an external payment reference.

Just before the failover, the payments service records a `timeout`: it stops waiting for the last `post` that has no `ok`. It is `up` again at the next `pay`.

A failover starts only after a crash (`crash-before-commit` or `crash-after-commit`). A `dependency-down` or `partition` fault on the primary starts no failover.

After a failover, the old primary is fenced and the new primary has no replica. Lesson G3 has the full failover.

## Invariants

| Id                  | Measured                                                        | Expected                               |
| ------------------- | --------------------------------------------------------------- | -------------------------------------- |
| `paid-payment-kept` | The money of the answered payments that the current primary has | The money of all the answered payments |
| `answer-on-time`    | The number of payments with no answer at `answer-limit`         | 0                                      |

## Markers

A run records each marker at most once.

| Marker            | It is on                                                              |
| ----------------- | --------------------------------------------------------------------- |
| `start`           | the first `pay` from the app                                          |
| `posted`          | the first row on the primary                                          |
| `paid`            | the first `paid` from the payments service                            |
| `copied`          | the first copied row on the replica                                   |
| `copy-retried`    | the first `copy` that the primary sends again                         |
| `primary-crashed` | a scene marker after the primary crashes                              |
| `primary-timeout` | the payments service when it stops waiting for the crashed primary    |
| `promoted`        | the replica when it becomes the primary                               |
| `payment-lost`    | a scene marker when an answered payment is not in the current primary |
| `pay-retried`     | the first `pay` that the app sends again                              |
| `number-reused`   | the first row that takes the number of a lost payment                 |
| `answer-late`     | the app when it changes to `unknown` for the first time               |
| `done`            | the app when every payment has an answer                              |
