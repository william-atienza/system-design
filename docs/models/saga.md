# Transfer saga model (D3)

Model id: `transfer-saga`. Source: `crates/sim-models/src/saga.rs` (P1-06, slice 1). Bundle: `module-d`. The module documentation has the actors, the edges and the full rules.

Slice 1 has the design with no saga and the orchestrated saga. The choreographed saga is slice 2.

## Parameters

| Name               | Default        | Values                                                         |
| ------------------ | -------------- | -------------------------------------------------------------- |
| `variant`          | `orchestrated` | `no-saga`, `orchestrated`                                      |
| `receiver-account` | `open`         | `open`, `closed`. A closed account refuses each credit         |
| `transfers`        | 1              | 1 to 4                                                         |
| `gap`              | 400 ms         | 1 to 60,000. The time between two transfers                    |
| `amount`           | 120.00 EUR     | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                |
| `latency`          | 20 ms          | 1 to 60,000. One way, on every edge                            |
| `retry-after`      | 200 ms         | 1 to 60,000. The first wait before a resend. Orchestrated only |
| `step-deadline`    | 1,000 ms       | 1 to 60,000. The longest time in one step                      |

## Scenarios that teach

| Scenario            | Set                                    | Fault                                                        | Result                                                                       |
| ------------------- | -------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Partial transfer    | `no-saga`                              | `crash-after-commit` on `transfers`, `nth` 2                 | The sender paid 120.00 EUR. The discrepancy of `clearing` is 120.00 EUR      |
| Lost credit         | `no-saga`                              | `drop` on `transfers-to-receiver`                            | The same discrepancy. The app shows `failed`                                 |
| Refused credit      | `no-saga`, `receiver-account` `closed` | none                                                         | The same discrepancy. The app shows `failed`                                 |
| The fix             | `orchestrated`                         | `crash-after-commit` on `transfers`, `nth` 2, with a restart | The saga continues from the saga log and completes                           |
| Compensation        | `orchestrated`, `closed`               | none                                                         | The coordinator refunds the sender                                           |
| Failed compensation | `orchestrated`, `closed`               | `crash-before-commit` on `sender`, `nth` 2, with a restart   | The coordinator sends the refund again. After the deadline, the alarm occurs |
| Late credit         | `orchestrated`                         | `delay` of each `credit` past the deadline                   | The receiver writes a tombstone and rejects the late credit                  |
| Repair              | `orchestrated`, `closed`               | `crash-before-commit` on `sender`, `nth` 2, no restart       | After two days, the saga goes to `needs-repair`. A person must look at it    |

## How a saga ends

| State          | Where the money is                                                            |
| -------------- | ----------------------------------------------------------------------------- |
| `completed`    | The receiver has it                                                           |
| `compensated`  | The sender has it                                                             |
| `needs-repair` | The journal shows it. In most cases it is in `clearing`. A person must decide |

Every saga ends in one of these three states. A test checks this for each fault that the model accepts.

## Invariants

| Invariant                  | It says                                            | The naive design                               |
| -------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| `transfer-whole`           | Every transfer ends completed or fully compensated | Violated. It counts the partial transfers      |
| `debits-equal-credits`     | Debits equal credits                               | Holds. Each entry balances                     |
| `clearing-returns-to-zero` | Clearing account returns to zero                   | Violated. The discrepancy is the missing money |

Money in `clearing` is correct while the transfer is open. A saga in `needs-repair` is open, so the invariants hold for it. The state shows that it needs work.

## Limits of the model

- One journal shows the entries of both wallet services. In a real system, each service has its own ledger and its own clearing account.
- The app gets one answer for each transfer. If a fault loses that answer, the app stays in `waiting`. Lesson A2 shows how to solve this.
- The words `debiting`, `crediting`, `cancelling`, `stuck` and `needs-repair` have no palette role in [kind-to-visual.md](../design-language/kind-to-visual.md). The player shows them with no colour.

## Markers

A run records each marker at most once.

| Marker                 | It is on                                                         |
| ---------------------- | ---------------------------------------------------------------- |
| `start`                | the first `transfer` from the app                                |
| `saga-started`         | the first row in `sagas`                                         |
| `debited`              | the first line of the first debit entry                          |
| `credited`             | the first line of the first credit entry                         |
| `credit-refused`       | the first credit that a closed account refuses                   |
| `coordinator-crashed`  | a scene marker after `transfers` crashes                         |
| `wallet-crashed`       | a scene marker after `sender` or `receiver` crashes              |
| `partial-transfer`     | a scene marker when the naive design leaves money in `clearing`  |
| `step-retried`         | the first repeated `debit` or `credit`                           |
| `compensation-started` | the first saga that changes to `cancelling` or `refunding`       |
| `credit-cancelled`     | the first tombstone of the receiver                              |
| `debit-cancelled`      | the first tombstone of the sender                                |
| `compensation-retried` | the first repeated `cancel` or `refund`                          |
| `refunded`             | the first line of the first refund entry                         |
| `late-step-rejected`   | a scene marker when a service rejects a late step                |
| `saga-stuck`           | the stuck-saga alarm: the first `state` event to `stuck`         |
| `needs-repair`         | the first saga that changes to `needs-repair`                    |
| `completed`            | the first saga that changes to `completed`                       |
| `compensated`          | the first saga that changes to `compensated`                     |
| `done`                 | the app when every transfer completed                            |
| `failed`               | the app when every transfer has an answer and one or more failed |
