# Active-passive disaster recovery model (G3)

Model id: `dr-active-passive`. Source: `crates/sim-models/src/dr_active_passive.rs` (P1-36). Bundle: `module-g`. The module documentation has the actors, the edges and the full rules.

Region A is the primary. It takes each payment and sends a copy to region B later. If region A does not answer, the payment router makes region B the primary. The model has two designs:

- `unfenced`: region A can still take a write after the failover.
- `fenced`: the router fences region A first. Region A refuses each write. When it is up again, it sends its last rows to region B.

The [replication model](replication.md) shows how the copy mode sets the loss. This model shows the failover. The four actors are `app`, `router`, `region-a` and `region-b`.

## Parameters

| Name             | Default    | Values                                                               |
| ---------------- | ---------- | -------------------------------------------------------------------- |
| `variant`        | `fenced`   | `unfenced`, `fenced`                                                 |
| `payments`       | 3          | 1 to 4                                                               |
| `gap`            | 250 ms     | 1 to 60,000. The time between two payments                           |
| `opening`        | 500.00 EUR | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                      |
| `amount`         | 120.00 EUR | 1 to 10^12 minor units, in the currency of `opening`                 |
| `latency`        | 20 ms      | 1 to 60,000. One way, on each edge of the router                     |
| `region-latency` | 40 ms      | 1 to 60,000. One way, between the regions                            |
| `copy-lag`       | 300 ms     | 1 to 60,000. The time from a row to its copy                         |
| `retry-after`    | 400 ms     | 1 to 60,000. The first wait before a second `pay`, `copy` or `late`  |
| `failover-after` | 200 ms     | 1 to 60,000. How long the router waits for an answer                 |
| `answer-limit`   | 1,500 ms   | 1 to 60,000. The longest time that a customer waits for an answer    |
| `rpo`            | 400 ms     | 1 to 60,000. The most data, as a time, that the bank accepts to lose |
| `rto`            | 500 ms     | 1 to 60,000. The longest time that the bank accepts with no payments |

The times are short so that a run is short. They are not the times of a real bank.

## Scenarios that teach

Each scenario has the default parameters, unless the table gives another value.

| Scenario                 | Set                             | Fault                                               | Result                                                                                                    |
| ------------------------ | ------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Region A is down         | either design                   | `crash-before-commit` on `region-a`, `nth` 3        | `pay-2` is lost: -120.00 EUR. The loss is 250 ms of data, and the outage is 400 ms                        |
| Region A is up again     | `fenced`                        | The same, with `restart-after` 800 ms               | Region A sends `late` at 1,520 ms. Region B has `pay-2` at 1,560 ms. The loss is 0                        |
| Two primaries            | `unfenced`                      | `delay` on `router-to-region-a`, `nth` 2, by 300 ms | Region A writes `pay-2` after the failover. Each region has 260.00 EUR. The correct balance is 140.00 EUR |
| The fix                  | `fenced`                        | The same                                            | Region A answers `no`. Region B has the three payments and 140.00 EUR                                     |
| A longer wait            | either, `failover-after` 600 ms | The same                                            | No failover. Region A has the three payments                                                              |
| The price of a long wait | either, `failover-after` 600 ms | `crash-before-commit` on `region-a`, `nth` 3        | The outage is 1,200 ms. `back-within-rto` is violated                                                     |
| Copies that are too late | either, `copy-lag` 600 ms       | The same                                            | `pay-1` and `pay-2` are lost: 500 ms of data. `loss-within-rpo` is violated                               |

A fence does not prevent the loss of the first scenario. The copies are late in the two designs. The fence keeps one correct ledger, so that region A can send the lost payment later.

The fence is a control on the network and the storage of region A, outside of region A. The trace does not show its messages. This is an assumption of the model (verify with SME).

There is one failover in a run. Region A does not become the primary again. The regions do not refuse a payment for a low balance.

## Invariants

| Id                  | Measured                                                        | Expected                               |
| ------------------- | --------------------------------------------------------------- | -------------------------------------- |
| `paid-payment-kept` | The money of the answered payments that the current primary has | The money of all the answered payments |
| `loss-within-rpo`   | The time from the row of the oldest lost payment to the failure | At most `rpo`                          |
| `back-within-rto`   | The time from the failure to the first new payment on region B  | At most `rto`                          |

The failure is the crash of region A. With no crash, it is the `post` that got no answer. The failure ends at the first new payment on region B. Before a failover, it also ends when the router gets an answer of region A while region A is up. An answer that left region A before a crash does not end it.

## Markers

A run records each marker at most once.

| Marker              | It is on                                                              |
| ------------------- | --------------------------------------------------------------------- |
| `start`             | the first `pay` from the app                                          |
| `posted`            | the first row on region A                                             |
| `paid`              | the first `paid` from the router                                      |
| `copied`            | the first copied row on region B                                      |
| `region-crashed`    | a scene marker after region A crashes                                 |
| `router-timeout`    | the router when it stops waiting for region A                         |
| `fenced`            | region A when it shows the fence                                      |
| `promoted`          | region B when it becomes the primary                                  |
| `payment-lost`      | a scene marker when an answered payment is not in the current primary |
| `pay-retried`       | the first `pay` that the app sends again                              |
| `service-back`      | the first new payment on region B                                     |
| `old-primary-wrote` | the first row on region A after the failover                          |
| `write-refused`     | the first `no` from region A                                          |
| `late-sent`         | the first `late` from region A                                        |
| `recovered`         | the first row on region B from a `late`                               |
| `answer-late`       | the app when it changes to `unknown` for the first time               |
| `done`              | the app when every payment has an answer                              |
