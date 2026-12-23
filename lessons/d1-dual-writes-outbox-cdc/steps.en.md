# Dual writes, the transactional outbox and CDC

## stakes: A payment that no other service learns of

A crash can leave a payment of 120.00 EUR in the ledger, and no other service learns of it.

A customer pays 120.00 EUR. The payments service must write a posting and tell other services.

## dual-write: The naive design: two writes

The service commits the posting in its ledger. Then it publishes an event to the broker, which delivers it to other services. It replies to the app. The notifications service sends the customer one message. No transaction covers the two writes: the ledger and the broker are two systems.

## commit-crash: The service crashes between the two writes

The service commits the posting of 120.00 EUR. Then it crashes, before it publishes the event.

## event-lost: A posting with no event

No event exists: it was only in the memory of the service. The customer paid 120.00 EUR, and no other service learns of it. This breaks "Every committed posting has an event" (MF-21).

## publish-first: The other order: publish first, then commit

The scene still shows the first order. The other order has its own failure. If the service publishes first, a crash before the commit leaves the ledger with no posting. The customer then gets a message for a payment of 120.00 EUR that did not commit. That order breaks "No event without a committed posting" (MF-21).

## one-transaction: The fix: the event is a row in the same transaction

One transaction writes the posting and an outbox row, which holds the event. Both commit, or neither commits. The row has sequence stamp 1 and status pending. Then the service crashes again.

## relay-reads: A relay reads the outbox

A relay reads the outbox rows in stamp order. It is a different process, so the crash does not stop it. Change data capture (CDC) is a relay that reads the database log, not the table. This relay is CDC: it gets the row 40 ms after the commit.

## relay-publishes: The relay publishes, then writes its checkpoint

The relay publishes the event, and the broker acknowledges it. Then the relay writes its checkpoint: the row status changes to published. This model shows the log position of a real CDC relay as the row status.

## notified: The crash removed no event

The customer gets one message for the payment of 120.00 EUR. Both invariants hold. The app still has no reply: lesson A2 shows that problem.

## alt-polling: Alternative: a polling relay

A polling relay reads the outbox table each second, not the database log. It is simple and needs no access to the log. But it is slower, and each read loads the table. The events are those of the fix. Only the wait for the row differs. The customer waits up to 1,060 ms for the message, not 100 ms.

## relay-crash: The cost: the relay can crash before its checkpoint

Here the service does not crash. The relay publishes the event, and the broker acknowledges it. Then the relay crashes, before it writes its checkpoint. The row stays pending.

## published-again: At least once: the customer gets two messages

The customer gets one message. Then the relay restarts and reads the pending row again, as attempt 2. It publishes the event again, then writes its checkpoint. The customer gets a second message. Delivery is at least once, so each consumer, a service that gets events, must accept a duplicate. Lesson D4 shows how.

## costs: What an outbox with a relay costs

Indicative (verify with SME).

| Dimension   | Outbox with a relay                                |
| ----------- | -------------------------------------------------- |
| Consistency | One commit for posting and event; at least once    |
| Latency     | The broker gets the event 60 ms after the commit   |
| Storage     | One row for each event; archive published rows     |
| Operations  | A relay to run; an alert on the oldest pending row |
| Failure     | Relay down: rows stay pending; events are late     |

## when-not: When not to use an outbox

- Both writes are in one database: one transaction covers them.
- The caller needs the result of the other service in its reply.
- A consumer cannot accept a duplicate: change the consumer first (lesson D4).

## publish-lost: The broker does not get the event

Here no process crashes. The relay publishes the event, and the broker does not get it. No acknowledgement comes, so the relay writes no checkpoint. The row stays pending, and the relay reads it again.

## late-not-lost: The event is late, not lost

The relay publishes again, as attempt 2. The broker acknowledges it, and the row changes to published. The customer gets one message, 200 ms late.

## audit: What an auditor can check

Count the postings and the outbox rows: each posting has one row. The oldest pending row shows how late events are. Where events feed risk reports, complete and timely data is commonly mapped to BCBS 239 (verify with SME).

## decide-lost-notices: Decide: merchants get no payment message

Your service commits a posting, then publishes. After a crash, some merchants get no message. Publish again from memory, use an outbox, or publish first? Use an outbox. A crash removes the memory. If you publish first, the service sends messages for payments that did not commit.

## decide-same-database: Decide: a balance table in the same database

A balance table is in the database of the ledger. Update it through an outbox and a relay, or in the transaction of the posting? Do not use an outbox: one transaction covers both writes. A relay makes the balance late.

## decide-relay-down: Decide: 4,000 pending rows

The relay was down for 2 hours: 4,000 rows are pending. Restart the relay, delete the rows, or publish them yourself? Restart the relay: it publishes in stamp order. Deleted rows leave postings with no event. If you publish them yourself, a refund can come before its payment.

## decide-two-messages: Decide: customers get two messages

Some customers get two messages for one payment. Write the checkpoint before the relay publishes, or make the consumer accept a duplicate? Change the consumer (lesson D4). With the checkpoint first, a relay crash loses the event.

## Outcomes

- explain-dual-write: Explain how a crash between two writes leaves a posting with no event, or an event with no posting.
- describe-outbox: Describe how one transaction and a relay give each committed posting an event.
- compare-relays: Compare a relay that reads the database log with a polling relay.
- explain-at-least-once: Explain why a relay can publish one event two times.
- weigh-costs: Name the costs of an outbox with a relay.
- name-the-limits: Name three cases where an outbox is the wrong choice.
- name-the-evidence: Name the evidence that shows which events the relay published and which are late.

## Predict

- commit-crash: The service crashed after its commit and before it published the event. What do the other services learn?
  - nothing: Nothing: no event exists.
  - after-restart: The service publishes the event after its restart.
  - rolled-back: Nothing is missing: the database removes the posting.
  - Reason: The event was only in the memory of the service, and the crash removed it. The posting is committed, so it stays.
- one-transaction: The service crashed again, and it published no event. What happens to the outbox row?
  - lost: The crash removes it.
  - relay-reads: A different process reads it.
  - after-restart: It waits until the service restarts.
  - Reason: The row committed with the posting, so the crash did not remove it. The relay is a different process, and it reads the row.
- relay-crash: The relay restarts, and the row still says pending. What does the relay do?
  - publishes-again: It publishes the event again.
  - skips-row: It skips the row: the broker has the event.
  - asks-broker: It asks the broker, then skips the row.
  - Reason: The checkpoint is the only record of what the relay published. The row is after the checkpoint, so the relay publishes it again.
