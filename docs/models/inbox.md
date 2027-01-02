# Inbox model (D4)

Model id: `inbox`. Source: `crates/sim-models/src/inbox.rs` (P1-100, slice D4). Bundle: `module-d4`, which lesson D4 has for itself. The module documentation has the actors, the edges and the full rules.

It reproduces MF-03 (a duplicate deposit notice is credited two times) and MF-05 (the customer gets a second message).

**Review state:** an AI agent with the SME role reviewed the model in #435. No person has reviewed it.

## The model is simplified

- There is one wallet, one deposit and one currency.
- The inbox and the ledger are in one database. In many banks, the ledger is in a different system. Then one transaction is not possible, and the ledger must refuse a second posting with the same reference.
- The key is the id of the event, `evt-41`. The model does not show how a sender makes this id.
- The model does not check who sent the event.
- The message goes out after the commit, at the same time. The trace has the result of each invariant between the commit and the message. If the service stops between the two, no message goes out. Lesson D1 (the outbox) closes this gap.
- Notifications sends each message that it gets. It has no check for a duplicate.
- The broker stops its own new deliveries after 10 deliveries. A late replay can add an 11th delivery, if each `ACK` is lost.
- The broker has no queue for a message that fails (lesson D2).
- The times are short. The time that a row stays, 300 ms, is an example and not a rule.

## The broker

The model has a small broker of its own. It keeps the delivery contract of the outbox model (P1-05): at least once, with a stable event id. It does not use the code of that model.

The broker delivers the event at `deliver-at`. If no ACK comes in `redeliver-after`, it delivers the event again. Each delivery is a new message with the next `attempt`. A replay at `replay-at` delivers the event again, also after the ACK.

## Designs

| `design`       | Commits of one delivery           | A second delivery                   |
| -------------- | --------------------------------- | ----------------------------------- |
| `no-inbox`     | 1: the credit                     | Credits again                       |
| `inbox`        | 1: the inbox row and the credit   | Finds the key, writes nothing, ACKs |
| `inbox-two-tx` | 2: the inbox row, then the credit | The same, also with no credit       |

## Parameters

| Name              | Default    | Values                                                                |
| ----------------- | ---------- | --------------------------------------------------------------------- |
| `design`          | `inbox`    | `no-inbox`, `inbox`, `inbox-two-tx`                                   |
| `first-read`      | `no`       | `yes`: the app reads the balance at 0 ms too                          |
| `amount`          | 100.00 EUR | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                       |
| `opening`         | 20.00 EUR  | 0 to 10^12 minor units                                                |
| `latency`         | 20 ms      | 1 to 60,000. One way, on every edge                                   |
| `work`            | 20 ms      | 1 to 60,000. From the receipt of the event to the commit              |
| `deliver-at`      | 100 ms     | 1 to 60,000. The first delivery                                       |
| `redeliver-after` | 300 ms     | 1 to 60,000. From a delivery with no ACK to the next delivery         |
| `keep-for`        | 0 ms       | 0 to 60,000. From the commit of the row to its removal. 0: it stays   |
| `replay-at`       | 0 ms       | 0 to 60,000. 0: no replay. Before the first delivery, it does nothing |
| `read-at`         | 520 ms     | 1 to 60,000. The last read of the app                                 |

Amounts are integer minor units. `opening` has the currency of `amount`. An `opening` of zero can have any currency.

## The six runs

Each run has the seed 42.

- The fault `ack-lost` is a `drop` on `wallet-to-broker` with `nth` 1.
- The fault `stop` is a crash on `wallet` with `nth` 1 and `restart-after` 100 ms. The lesson uses 270 ms: the service then starts again at 410 ms, before the second delivery arrives. No balance changes.

| Run                 | Set                                                              | Fault                         | Balance at the end | Result                                      |
| ------------------- | ---------------------------------------------------------------- | ----------------------------- | -----------------: | ------------------------------------------- |
| `no-inbox-quiet`    | `no-inbox`, `first-read` `yes`, `read-at` 240 ms                 | None                          |         120.00 EUR | All invariants hold                         |
| `no-inbox-ack-lost` | `no-inbox`                                                       | `ack-lost`                    |         220.00 EUR | MF-03 and MF-05. 100.00 EUR is created      |
| `inbox-ack-lost`    | `inbox`                                                          | `ack-lost`                    |         120.00 EUR | All hold                                    |
| `inbox-split-stop`  | `inbox-two-tx`                                                   | `stop`, `crash-after-commit`  |          20.00 EUR | `acked-in-ledger` is violated by 100.00 EUR |
| `inbox-one-tx-stop` | `inbox`                                                          | `stop`, `crash-before-commit` |         120.00 EUR | All hold                                    |
| `inbox-late-replay` | `inbox`, `keep-for` 300 ms, `replay-at` 700 ms, `read-at` 820 ms | None                          |         220.00 EUR | BK-34. 100.00 EUR is created                |

## The balance after each event

We calculated these amounts by hand. A test compares each event of each run, with its time and its order. All amounts are in EUR. An event that is not here changes no balance and no credit.

| Run                 | Time   | Event                                                  | Calculation     | Balance | Credits |
| ------------------- | ------ | ------------------------------------------------------ | --------------- | ------: | ------: |
| Each run            | 0 ms   | The wallet opens                                       | 20.00           |   20.00 |       0 |
| `no-inbox-quiet`    | 140 ms | The service credits the deposit                        | 20.00 + 100.00  |  120.00 |       1 |
| `no-inbox-ack-lost` | 140 ms | The service credits the deposit. The ACK is lost       | 20.00 + 100.00  |  120.00 |       1 |
|                     | 440 ms | The service credits the second delivery                | 120.00 + 100.00 |  220.00 |       2 |
| `inbox-ack-lost`    | 140 ms | One transaction: the inbox row and the credit          | 20.00 + 100.00  |  120.00 |       1 |
|                     | 440 ms | The service finds the key                              | No change       |  120.00 |       1 |
| `inbox-split-stop`  | 140 ms | The inbox row is committed. The service stops          | No change       |   20.00 |       0 |
|                     | 440 ms | The service finds the key, and sends the ACK           | No change       |   20.00 |       0 |
| `inbox-one-tx-stop` | 140 ms | The service stops. The transaction does not commit     | No change       |   20.00 |       0 |
|                     | 440 ms | One transaction: the inbox row and the credit          | 20.00 + 100.00  |  120.00 |       1 |
| `inbox-late-replay` | 140 ms | One transaction: the inbox row and the credit          | 20.00 + 100.00  |  120.00 |       1 |
|                     | 440 ms | The inbox removes the row                              | No change       |  120.00 |       1 |
|                     | 740 ms | One transaction for the replay: the row and the credit | 120.00 + 100.00 |  220.00 |       2 |

## Tables

| Actor           | Table      | Key        | Fields                                                     |
| --------------- | ---------- | ---------- | ---------------------------------------------------------- |
| `broker`        | `events`   | `evt-41`   | `amount`, `sent` (the number of deliveries)                |
| `inbox`         | `inbox`    | `evt-41`   | `status` (`done`, `removed`)                               |
| `ledger`        | `accounts` | `wallet-a` | `balance`, `credits` (the number of credits for the event) |
| `notifications` | `messages` | `evt-41`   | `sent` (the number of messages for the event)              |

- The row of the broker has no status, because a real broker keeps none. An ACK changes no field. The [delivery count](https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-dead-letter-queues) is real.
- The broker is a log here: the row stays after the ACK, because the replay delivers the event again. A queue deletes the event after the ACK.
- The trace contract has no row delete. A removed row has the status `removed`, and the service reads it as no row. A run removes one row at most.
- The rows of one transaction are one `concurrent` group: `tx-evt-41`. The second transaction has the group `tx-evt-41-2`.
- The journal has two legs for each credit, and the ledger component of P1-03 checks them. The trace has no `post-entry` event, because a node with such events shows its postings and not its rows.

Only `wallet` has state events. `duplicate` says that the insert failed on the key. It stays until the service commits again. No run of the lesson does that.

## Invariants

- `credited-once`: "No deposit is credited more than one time". The discrepancy is the money that is created.
- `acked-in-ledger`: "Each confirmed deposit is in the ledger". The discrepancy is the money that is lost.
- `one-message`: "The customer gets no more than one message for each deposit". A lost message does not violate it: the invariant counts the messages above one.

## Faults

The model supports `drop`, `crash-before-commit` and `crash-after-commit`. Each other kind is refused.

A crash is for `wallet` only. No other actor has a commit. The engine accepts a crash of another actor, but the fault takes no effect. `sdc build` then refuses the lesson.

## Markers

A run records each marker at most once.

| Marker            | It is on                                                                |
| ----------------- | ----------------------------------------------------------------------- |
| `first-read`      | the `read` at 0 ms                                                      |
| `balance-opened`  | the answer to it, with the balance as `amount`                          |
| `delivered`       | the first `evt`                                                         |
| `inbox-written`   | the first inbox row                                                     |
| `credited`        | the ledger row, at the first credit                                     |
| `message-sent`    | the first `msg`                                                         |
| `ack-lost`        | a scene marker directly after the first `ack` that a fault drops        |
| `service-stopped` | a scene marker directly after the first crash                           |
| `row-removed`     | the inbox row, when it is removed                                       |
| `redelivered`     | the first `evt` that goes out because no ACK came                       |
| `replayed`        | the `evt` of the replay                                                 |
| `duplicate-found` | the first change to `duplicate`                                         |
| `credited-again`  | the ledger row, at the second credit                                    |
| `message-again`   | the second `msg`                                                        |
| `acked`           | a marker on `wallet` directly after the first `ack` that is not dropped |
| `balance-asked`   | the `read` at `read-at`                                                 |
| `balance-read`    | the answer to it, with the balance as `amount`                          |
