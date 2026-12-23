# Outbox model (D1)

Model id: `transactional-outbox`. Source: `crates/sim-models/src/outbox.rs` (P1-05). Bundle: `module-d`. The module documentation has the actors, the edges and the full rules.

## Parameters

| Name          | Default        | Values                                                  |
| ------------- | -------------- | ------------------------------------------------------- |
| `variant`     | `outbox`       | `dual-write`, `outbox`                                  |
| `order`       | `ledger-first` | `ledger-first`, `event-first`. For `dual-write` only    |
| `payments`    | 2              | 1 to 4                                                  |
| `gap`         | 400 ms         | 1 to 60,000. The time between two payments              |
| `amount`      | 120.00 EUR     | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD         |
| `latency`     | 20 ms          | 1 to 60,000. One way, on every edge except the row read |
| `relay-lag`   | 40 ms          | 1 to 60,000. The time from the commit to the row read   |
| `retry-after` | 200 ms         | 1 to 60,000. The first wait before a resend             |

## Scenarios that teach

| Scenario                | Set                          | Fault                                                    | Result                                                       |
| ----------------------- | ---------------------------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| Missing event           | `dual-write`, `ledger-first` | `crash-after-commit` on `payments`                       | `posting-has-event` is violated                              |
| Missing event, no crash | `dual-write`                 | `drop` on `payments-to-broker`                           | `posting-has-event` is violated. The app shows `done`        |
| Phantom event           | `dual-write`, `event-first`  | `crash-before-commit` on `payments`                      | `event-has-posting` is violated. The customer gets a message |
| The fix                 | `outbox`                     | `crash-after-commit` on `payments`                       | Both invariants hold. The relay publishes the event          |
| Duplicate               | `outbox`                     | `crash-before-commit` on `relay`, `restart-after` 100 ms | Both invariants hold. The relay publishes `p1` two times     |

A `dual-write` run has no outbox and no relay. It does not declare them, and it refuses a fault on them.

Delivery is at least once. A consumer must accept a duplicate. Lesson D4 shows how.

If the relay stays down, the events are late and not lost. The rows stay `pending`, and both invariants hold. While the relay is down, the outbox looks at it at least once each minute. So publishing resumes soon after a long outage.

The broker does not know that a republished event is a repeat. It delivers each copy as `attempt` 1.

## Markers

A run records each marker at most once.

| Marker               | It is on                                                           |
| -------------------- | ------------------------------------------------------------------ |
| `start`              | the first `pay` from the app                                       |
| `posted`             | the first line of the first ledger entry                           |
| `row-read`           | the first outbox row that goes to the relay                        |
| `published`          | the first `publish` to the broker, in both designs                 |
| `publish-lost`       | a scene marker after the first `publish` that a fault drops        |
| `checkpointed`       | the first outbox row that changes to `published`                   |
| `service-crashed`    | a scene marker after `payments` crashes                            |
| `relay-crashed`      | a scene marker after `relay` crashes                               |
| `republished`        | the first `publish` that the relay repeats                         |
| `notified`           | the first customer message for a payment that is in the ledger     |
| `phantom-notified`   | the first customer message for a payment that is not in the ledger |
| `duplicate-notified` | the first time a customer gets a second message for one event      |
| `done`               | the app when every payment has an answer                           |
