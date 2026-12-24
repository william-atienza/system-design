# Active-active regions model (G4)

Model id: `dr-active-active`. Source: `crates/sim-models/src/dr_active_active.rs` (P1-36). Bundle: `module-g`. The module documentation has the edges and the full rules. The four actors and the eight edges are those of the request path of the [active-passive model](dr-active-passive.md): `app`, `forwarder`, `region-a` and `region-b`. No account gets a new home, so there is no failover controller and no lease store.

Two regions take payments at the same time. Each region checks its own balance, posts the payment and sends a copy to the other region later. The model has two designs:

- `nearest`: the region that is nearest to the customer takes the payment.
- `home`: the home region of the account takes the payment.

The forwarder has the table `routes`. In `nearest` it has one row: `all`, `nearest`. In `home` it has one row for each account, with its home region.

Each account has two customers in two places. `pay-1` and `pay-2` are for `acc-1`, and its home is region A. `pay-3` and `pay-4` are for `acc-2`, and its home is region B. `pay-2` and `pay-4` come from a place that is far from the home region.

## Parameters

| Name             | Default    | Values                                                            |
| ---------------- | ---------- | ----------------------------------------------------------------- |
| `variant`        | `home`     | `nearest`, `home`                                                 |
| `payments`       | 2          | 1 to 4                                                            |
| `gap`            | 100 ms     | 1 to 60,000. The time between two payments                        |
| `opening`        | 500.00 EUR | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD. For each account |
| `amount`         | 300.00 EUR | 1 to 10^12 minor units, in the currency of `opening`              |
| `latency`        | 20 ms      | 1 to 60,000. One way, on each edge of the forwarder               |
| `region-latency` | 40 ms      | 1 to 60,000. One way, between the regions, and to a far region    |
| `copy-lag`       | 150 ms     | 1 to 60,000. The time from a row to its copy                      |
| `retry-after`    | 400 ms     | 1 to 60,000. The first wait before a second `pay` or `copy`       |
| `answer-limit`   | 1,500 ms   | 1 to 60,000. The longest time that a customer waits for an answer |

## Scenarios that teach

| Scenario         | Set                                   | Fault                                 | Result                                                                                       |
| ---------------- | ------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------- |
| Two debits       | `nearest`                             | None                                  | The two payments are `paid`: 600.00 EUR from 500.00 EUR. Each region then shows -100.00 EUR  |
| The fix          | `home`                                | None                                  | Region A posts `pay-1` and refuses `pay-2`. Each region shows 200.00 EUR                     |
| Two accounts     | `home`, `payments` 3                  | None                                  | Region B posts `pay-3` for its own account. The two regions work at the same time            |
| Region A is down | `nearest`, `payments` 3, `amount` 200 | `dependency-down` on `region-a`       | The forwarder sends `pay-1` to region B at 420 ms. Each payment is `paid` by 560 ms          |
| The price        | `home`, `payments` 3, `amount` 200    | The same                              | Only `pay-3` is `paid`. `acc-1` has no answer at the limit. `answer-on-time` is violated     |
| No link          | `nearest`, `gap` 1,000 ms             | `partition` on `region-a-to-region-b` | An overdraft of 100.00 EUR, one second after the first payment. With the link, there is none |

In the table, `amount` 200 is 200.00 EUR.

The first scenario needs no fault. The payments are 100 ms apart, and a copy needs 190 ms.

In the fix, the customer of `pay-2` waits 160 ms and not 80 ms, because the home region is far. That is two times `region-latency`.

When a region is down, `home` does not move its accounts. That is a failover, and it needs a fence ([lesson G3](dr-active-passive.md)). The model has no crash fault.

In `nearest`, region B can refuse a payment that region A posted, when the answer of region A is late. The copy then changes the row to `posted`, but the customer still has the answer `no`.

## Invariants

| Id                      | Measured                                                | Expected                                             |
| ----------------------- | ------------------------------------------------------- | ---------------------------------------------------- |
| `account-not-overdrawn` | The money of the posted payments, each payment one time | The same money, but at most `opening` for an account |
| `answer-on-time`        | The number of payments with no answer at `answer-limit` | 0                                                    |

## Markers

A run records each marker at most once.

| Marker         | It is on                                                                  |
| -------------- | ------------------------------------------------------------------------- |
| `start`        | the first `pay` from the app                                              |
| `posted`       | the first `posted` row                                                    |
| `paid`         | the first `paid` from the forwarder                                       |
| `sent-home`    | the first `post` to a home region that is far                             |
| `second-debit` | the first row that a region posts without the payment of the other region |
| `rejected`     | the first `rejected` row                                                  |
| `refused`      | the first `no` from the forwarder to the app                              |
| `copied`       | the first row from a `copy`                                               |
| `overdrawn`    | a scene marker when a copy makes the balance of a region negative         |
| `pay-retried`  | the first `pay` that the app sends again                                  |
| `rerouted`     | the first `post` of a second try to the other region, in `nearest`        |
| `answer-late`  | the app when it changes to `unknown` for the first time                   |
| `done`         | the app when every payment has an answer                                  |
