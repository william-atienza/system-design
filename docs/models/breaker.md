# Model note: circuit breaker and bulkhead

Task P1-07, lesson E1. The model id is `circuit-breaker`. It is in the `module-e` bundle. The rustdoc of [`breaker.rs`](../../crates/sim-models/src/breaker.rs) gives the parameters, actors, edges, faults and invariants.

## Scenarios

The fault acts on `core-banking` with `at` 100 ms and `for` 500 ms. For `dependency-slow`, `by` is 2,000 ms. All other values are the defaults. The fault plan decides the result: the model draws no random number.

| `variant`          | Fault             | Events | Wallet payments that miss the deadline |
| ------------------ | ----------------- | -----: | -------------------------------------: |
| `shared-pool`      | `dependency-slow` |    173 |                                      2 |
| `breaker-bulkhead` | `dependency-slow` |    137 |                                      0 |
| `shared-pool`      | `dependency-down` |    153 |                                      2 |
| `breaker-bulkhead` | `dependency-down` |    125 |                                      0 |

With `breaker-bulkhead`, the breaker opens at 530 ms. It is half open at 730 ms. It sends one probe at 810 ms and closes at 850 ms. These times are the same for both faults.

A run with a breaker starts with the state change `idle` to `closed`. After a timeout, the payments service changes from `timeout` to `up`. This occurs at its next `paid` or `rejected` answer, or when a late reply arrives.

## Markers

A lesson step binds to these names. `breaker::MARKERS` lists them.

| Marker            | Meaning                                             | Where it occurs                |
| ----------------- | --------------------------------------------------- | ------------------------------ |
| `start`           | The app sends the first account payment             | all runs                       |
| `wallet-start`    | The app sends the first wallet payment              | all runs                       |
| `pool-full`       | The shared pool or the core pool has no free slot   | runs with a fault              |
| `wallet-queued`   | A wallet payment waits for a slot                   | `shared-pool`                  |
| `wallet-paid`     | The first wallet payment is paid                    | all runs                       |
| `timeout`         | A call gets no answer in time                       | runs with a fault              |
| `deadline-missed` | A wallet payment misses its deadline                | `shared-pool`                  |
| `rejected-full`   | A full pool refuses a payment                       | `breaker-bulkhead`             |
| `breaker-open`    | The breaker opens                                   | `breaker-bulkhead`             |
| `rejected-open`   | The breaker refuses a payment                       | `breaker-bulkhead`             |
| `half-open`       | The breaker is half open                            | `breaker-bulkhead`             |
| `probe`           | The first probe takes a slot, before its `debit`    | `breaker-bulkhead`             |
| `probe-failed`    | A probe times out and the breaker opens again       | `for` 800, 16 account payments |
| `breaker-closed`  | The breaker closes                                  | `breaker-bulkhead`             |
| `bypassed`        | A call passes because the breaker check failed open | `policy-bypass` on `payments`  |

## Limits of the model

- A payment that times out is `pending`. The model does not resolve it. The payment path model shows how to resolve it.
- The payments service ignores a reply that comes after the timeout.
- The breaker counts timeouts in a row. It does not use an error rate or a time window.
