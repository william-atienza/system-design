# Transfer saga model (D3)

Model id: `transfer-saga`. Source: `crates/sim-models/src/saga.rs` and `crates/sim-models/src/saga/choreography.rs` (P1-06). Bundle: `module-d`. The module documentation has the actors, the edges and the full rules.

The model has three designs:

- `no-saga`: the transfers service calls the two wallet services and keeps nothing.
- `orchestrated`: a coordinator writes the state of each transfer to a saga log, and sends commands.
- `choreographed`: there is no coordinator. Each service writes an event to its outbox, and the other services react to it.

## Parameters

| Name               | Default        | Values                                                                      |
| ------------------ | -------------- | --------------------------------------------------------------------------- |
| `variant`          | `orchestrated` | `no-saga`, `orchestrated`, `choreographed`                                  |
| `receiver-account` | `open`         | `open`, `closed`. A closed account refuses each credit                      |
| `transfers`        | 1              | 1 to 4                                                                      |
| `gap`              | 400 ms         | 1 to 60,000. The time between two transfers                                 |
| `amount`           | 120.00 EUR     | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                             |
| `latency`          | 20 ms          | 1 to 60,000. One way, on every edge                                         |
| `retry-after`      | 200 ms         | 1 to 86,400,000 (one day). The first wait before a resend. Not in `no-saga` |
| `step-deadline`    | 1,000 ms       | 1 to 60,000. The longest time in one step                                   |

## Scenarios that teach

| Scenario            | Set                                    | Fault                                                        | Result                                                                        |
| ------------------- | -------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Partial transfer    | `no-saga`                              | `crash-after-commit` on `transfers`, `nth` 2                 | The sender paid 120.00 EUR. The discrepancy of `clearing` is 120.00 EUR       |
| Late debit          | `no-saga`                              | `delay` on `transfers-to-sender`, by 3,000 ms                | The app shows `failed`. The debit is then posted, and no one sends the credit |
| Lost credit         | `no-saga`                              | `drop` on `transfers-to-receiver`                            | The same discrepancy. The app shows `failed`                                  |
| Refused credit      | `no-saga`, `receiver-account` `closed` | none                                                         | The same discrepancy. The app shows `failed`                                  |
| The fix             | `orchestrated`                         | `crash-after-commit` on `transfers`, `nth` 2, with a restart | The saga continues from the saga log and completes                            |
| Compensation        | `orchestrated`, `closed`               | none                                                         | The coordinator refunds the sender                                            |
| Failed compensation | `orchestrated`, `closed`               | `crash-before-commit` on `sender`, `nth` 2, with a restart   | The coordinator sends the refund again. After the deadline, the alarm occurs  |
| Late credit         | `orchestrated`                         | `delay` of each `credit` past the deadline                   | The receiver writes a tombstone and rejects the late credit                   |
| Repair              | `orchestrated`, `closed`               | `crash-before-commit` on `sender`, `nth` 2, no restart       | After two days, the saga goes to `needs-repair`. A person must look at it     |

The scenarios of the choreographed design:

| Scenario              | Set                       | Fault                                                      | Result                                                                                    |
| --------------------- | ------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Success               | `choreographed`           | none                                                       | `requested`, `debited`, `credited`. The last service gives the success                    |
| Crash after the debit | `choreographed`           | `crash-after-commit` on `sender`, with a restart           | The event is in the outbox. The sender publishes it after the restart                     |
| Duplicate event       | `choreographed`           | `duplicate` on `broker-to-receiver`                        | The receiver ignores the second `debited`. One credit                                     |
| Compensation          | `choreographed`, `closed` | none                                                       | The receiver writes `rejected`. The sender refunds                                        |
| Failed compensation   | `choreographed`, `closed` | `crash-before-commit` on `sender`, `nth` 2, with a restart | The broker sends `rejected` again. After 2 × `step-deadline`, the alarm occurs            |
| Late event            | `choreographed`           | `delay` of each `debited` on `broker-to-receiver`          | The sender writes `timed-out`. The receiver writes a tombstone and rejects the late event |
| Stopped before credit | `choreographed`           | `crash-before-commit` on `receiver`, no restart            | `debits` is `timed-out` and `requests` is `needs-repair`. The money is in `clearing`      |
| Stopped after credit  | `choreographed`           | `crash-after-commit` on `receiver`, no restart             | `debits` and `requests` are the same as in the row above. The receiver has the money      |

## The two sagas side by side

| Question                            | `orchestrated`                                   | `choreographed`                                             |
| ----------------------------------- | ------------------------------------------------ | ----------------------------------------------------------- |
| Who starts the next step?           | The coordinator                                  | The service that reads the last event                       |
| Where is the state of a transfer?   | In one row of `sagas`                            | In no one place. Each service has the state of its own step |
| Who has the deadline of the credit? | The coordinator. The saga log has the alarm      | The sender. It holds the money in flight                    |
| What does the alarm say?            | The step, for example `refunding` to `stuck`     | Only `requested` to `stuck`                                 |
| When does the alarm occur?          | At `step-deadline`, in a state that cannot go on | At 2 × `step-deadline` after the request                    |
| What stops the alarm?               | Nothing in this model                            | A crash of `transfers`                                      |

**A stopped choreography has no single place that knows the state.** The two "Stopped" scenarios show it. The `sender` and the `transfers` service have the same rows in both. The money is in different places. A test checks this for each of the three services.

**The deadline is a timer.** It works when no reply arrives. The timer reads the state again before it acts, because a reply can arrive at the same moment.

## The states of a saga

| State          | Is it an end?                               | Where the money is                                                            |
| -------------- | ------------------------------------------- | ----------------------------------------------------------------------------- |
| `completed`    | Yes                                         | The receiver has it                                                           |
| `compensated`  | Yes                                         | The sender has it                                                             |
| `needs-repair` | No. The saga is open and waits for a person | The journal shows it. In most cases it is in `clearing`. A person must decide |

An orchestrated saga always gets to one of these three states. The choreographed saga has the same three, in the `requests` table, with one exception: if `transfers` stays down, the row stays `requested`. Tests check this for each fault kind that the model accepts.

Two things lead to `needs-repair`: a service that stays down, or messages that are lost or late for two days.

The palette role of each word is in [kind-to-visual.md](../design-language/kind-to-visual.md#state-vocabulary). `stuck` and `needs-repair` have the Waiting role, not the Failed role: the saga is open. `timed-out` also has the Waiting role: the sender waits for a result.

## Answers

An answer of a wallet service has a short `op`, so its packet label is not the label of its command. The events of the choreographed design keep their names.

| `op`   | Answer to                   | Meaning                                                 |
| ------ | --------------------------- | ------------------------------------------------------- |
| `ok`   | `debit`, `credit`, `cancel` | The entry is posted. To a `cancel`: the credit is there |
| `no`   | `credit`, `cancel`          | The account is closed. No credit                        |
| `void` | `cancel`                    | A tombstone is there. A late credit gets this answer    |
| `back` | `refund`                    | The sender has the money                                |

## Invariants

| Invariant                  | Rule that must be true                             | Result in `no-saga`                            |
| -------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| `transfer-whole`           | Every transfer ends completed or fully compensated | Violated. It counts the partial transfers      |
| `debits-equal-credits`     | Debits equal credits                               | Holds. Each entry balances                     |
| `clearing-returns-to-zero` | Clearing account returns to zero                   | Violated. The discrepancy is the missing money |

The three designs use the same definitions. Money in `clearing` is correct while the transfer is open. A saga in `needs-repair` is open, so the invariants hold for it. The state shows that it needs work.

In `choreographed`, a transfer is open while the `debits` row is `posted` or `timed-out`: the sender waits for a result.

## Limits of the model

- One journal shows the entries of both wallet services. In a real system, each service has its own ledger and its own clearing account.
- The broker of the choreographed design never crashes.
- An outbox has one row for each transfer. The row shows the last event of the service.
- The app gets one answer for each transfer. If a fault loses that answer, the app stays in `waiting`. Lesson A2 shows how to solve this.

## Markers

A run records each marker at most once. The markers `partial-transfer` and `debit-cancelled` never occur in `choreographed`. The markers `event-published` and `duplicate-ignored` occur only there.

| Marker                 | Event that has the marker                                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start`                | the first `transfer` from the app                                                                                                                                                   |
| `saga-started`         | the first row in `sagas` or `requests`                                                                                                                                              |
| `debited`              | the first line of the first debit entry                                                                                                                                             |
| `credited`             | the first line of the first credit entry                                                                                                                                            |
| `credit-refused`       | the first credit that a closed account refuses                                                                                                                                      |
| `coordinator-crashed`  | a scene marker after `transfers` crashes                                                                                                                                            |
| `wallet-crashed`       | a scene marker after `sender` or `receiver` crashes                                                                                                                                 |
| `partial-transfer`     | a scene marker when the naive design leaves money in `clearing`                                                                                                                     |
| `step-retried`         | the first repeated `debit`, `credit`, `requested` or `debited`                                                                                                                      |
| `compensation-started` | the first saga that changes to `cancelling` or `refunding`. In `choreographed`: the first `rejected` that the receiver sends, or the first `debits` row that changes to `timed-out` |
| `credit-cancelled`     | the first tombstone of the receiver                                                                                                                                                 |
| `debit-cancelled`      | the first tombstone of the sender                                                                                                                                                   |
| `compensation-retried` | the first repeated `cancel`, `refund`, `rejected`, `timed-out` or `cancelled`                                                                                                       |
| `refunded`             | the first line of the first refund entry                                                                                                                                            |
| `late-step-rejected`   | a scene marker when a service rejects a late step                                                                                                                                   |
| `saga-stuck`           | the stuck-saga alarm: the first `state` event to `stuck`                                                                                                                            |
| `needs-repair`         | the first `sagas` or `requests` row that changes to `needs-repair`                                                                                                                  |
| `completed`            | the first `sagas` or `requests` row that changes to `completed`                                                                                                                     |
| `compensated`          | the first `sagas` or `requests` row that changes to `compensated`                                                                                                                   |
| `done`                 | the app when every transfer completed                                                                                                                                               |
| `failed`               | the app when every transfer has an answer and one or more failed                                                                                                                    |
| `event-published`      | the first event that goes to the broker                                                                                                                                             |
| `duplicate-ignored`    | a scene marker when a service gets an event again and posts nothing                                                                                                                 |
