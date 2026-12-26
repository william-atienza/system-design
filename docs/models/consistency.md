# Balance consistency model (C2)

Model id: `balance-consistency`. Source: `crates/sim-models/src/consistency.rs` (P1-36). Bundle: `module-c`. The module documentation has the actors, the edges and the full rules. The actors and the edges are those of the [replication model](replication.md).

A customer pays the rent, then looks at the balance. If the balance does not show the payment, the customer pays again (MF-30). The model has three designs:

- `eventual`: the replica answers with the balance that it has.
- `own-writes`: the replica answers only if it has the customer's last payment. If not, the primary answers.
- `strong`: the primary answers each look.

The model has no failover: the replica never takes the place of the primary. So these runs show no balance while the primary is down:

- `strong`, for each look.
- `own-writes`, when the replica does not have the customer's last payment.

## Parameters

| Name              | Default      | Values                                                                  |
| ----------------- | ------------ | ----------------------------------------------------------------------- |
| `variant`         | `own-writes` | `eventual`, `own-writes`, `strong`                                      |
| `opening`         | 500.00 EUR   | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                         |
| `amount`          | 120.00 EUR   | 1 to 10^12 minor units, in the currency of `opening`                    |
| `latency`         | 20 ms        | 1 to 60,000. One way, on every edge                                     |
| `look-after`      | 100 ms       | 1 to 60,000. The time from the answer to the look                       |
| `pay-again-after` | 200 ms       | 1 to 60,000. The time from an old balance to the second payment         |
| `retry-after`     | 400 ms       | 1 to 60,000. The first wait before a second send of one `pay` or `copy` |
| `replica-limit`   | 300 ms       | 1 to 60,000. The longest wait for the replica                           |
| `answer-limit`    | 1,500 ms     | 1 to 60,000. The longest wait of the customer                           |

## Scenarios that teach

| Scenario              | Set          | Fault                                     | Result                                                                          |
| --------------------- | ------------ | ----------------------------------------- | ------------------------------------------------------------------------------- |
| Old balance           | `eventual`   | `replica-lag` on `replica`, by 500 ms     | The app shows 500.00 EUR. The customer pays again: 240.00 EUR leaves the wallet |
| The fix               | `own-writes` | The same                                  | The replica answers `late`. The primary gives 380.00 EUR. One payment           |
| The other fix         | `strong`     | The same                                  | The primary gives 380.00 EUR. One payment                                       |
| The fix still answers | `own-writes` | `dependency-down` on `primary`, at 100 ms | The replica gives 380.00 EUR                                                    |
| The price of `strong` | `strong`     | The same                                  | No balance at the limit. `answer-on-time` is violated                           |

In the first scenario, the second look shows 380.00 EUR, but the wallet has 260.00 EUR. The customer does not see the second payment. The replica gets the correct balance later. The second payment stays.

With no fault, each design shows the balance at 260 ms. With the late replica, `own-writes` shows it at 300 ms and `strong` at 260 ms.

## Invariants

| Id                 | Measured                                                          | Expected                                      |
| ------------------ | ----------------------------------------------------------------- | --------------------------------------------- |
| `rent-paid-once`   | The money that left the wallet on the primary                     | One `amount`, or 0 before the first payment   |
| `own-payment-seen` | The last balance on the screen                                    | The balance after the customer's last payment |
| `answer-on-time`   | The number of payments and looks with no answer in `answer-limit` | 0                                             |

## Markers

A run records each marker at most once.

| Marker           | It is on                                                                    |
| ---------------- | --------------------------------------------------------------------------- |
| `opened`         | the first row on the replica, with the opening balance                      |
| `start`          | the first `pay` from the app                                                |
| `posted`         | the first payment on the primary                                            |
| `paid`           | the first `paid` from the payments service                                  |
| `copied`         | the first payment that shows on the replica                                 |
| `looked`         | the first `read` from the app                                               |
| `replica-late`   | the first `late` from the replica                                           |
| `primary-asked`  | the first `get` to the primary after the replica gave no balance            |
| `first-balance`  | the `bal` of the first look; its `amount` is the balance that the app gets  |
| `second-balance` | the `bal` of the second look; its `amount` is the balance that the app gets |
| `old-balance`    | a scene marker when the app shows a balance without the customer's payment  |
| `new-balance`    | a scene marker when the app shows a balance with the customer's payment     |
| `paid-again`     | the `pay` for the second payment                                            |
| `paid-twice`     | the second payment on the primary                                           |
| `answer-late`    | the app when it changes to `unknown` for the first time                     |
| `refused`        | the app when the balance is too low for the first payment                   |
| `done`           | the app after the last look                                                 |
