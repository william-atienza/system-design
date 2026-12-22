# Dual writes, the transactional outbox and CDC

## stakes: A payment that no other service knows

A crash can leave a payment of 120.00 EUR in the ledger that no other service knows.

A customer pays 120.00 EUR. The payments service must write a posting and tell other services.

## dual-write: The naive design: two writes

The service commits the posting in its ledger. Then it publishes an event, which tells other services of the posting. It replies to the app, and the broker delivers the event.

## good-day: The customer gets one message

The notifications service sends the customer one message and acknowledges the event. No transaction covers the two writes of the payments service: its ledger and the broker are two systems.

## commit-crash: The service crashes between the two writes

The same payment, with one fault. The service commits the posting of 120.00 EUR. Then it crashes, before it publishes the event.

## event-lost: A posting with no event

No event exists: it was only in the memory of the service. The customer paid 120.00 EUR, and no other service knows. This breaks "Every committed posting has an event" (MF-21).

## one-transaction: The fix: the event is a row in the same transaction

One transaction writes the posting and an outbox row, which holds the event. Both commit, or neither commits. The row has sequence stamp 1 and status pending. Then the service crashes again.

## relay-reads: A relay reads the outbox

A relay reads the outbox rows in stamp order. It is a different process, so the crash does not stop it. A relay that reads the database log is change data capture (CDC).

## relay-publishes: The relay publishes, then writes its checkpoint

The relay publishes the event, and the broker acknowledges it. Then the relay writes its checkpoint: the row status changes to published. The broker delivers the event.

## notified: The crash removed no event

The customer gets one message for the payment of 120.00 EUR. Both invariants hold. The app still has no reply: lesson A2 shows that problem.

## alt-publish-first: Alternative: publish first, then commit

Here the service publishes first. Then it crashes before the commit: the ledger has no posting. The customer gets a message for 120.00 EUR that nobody paid. This breaks "No event without a committed posting".

## relay-crash: The cost: the relay can crash before its checkpoint

Here the service does not crash. The relay publishes the event, and the broker acknowledges it. Then the relay crashes, before it writes its checkpoint. The row stays pending.

## relay-restarts: The relay restarts from its checkpoint

The customer gets one message. Then the relay restarts. It reads from its checkpoint, so it reads the pending row again, as attempt 2.

## published-again: At least once: the customer gets two messages

The relay publishes the event again, then writes its checkpoint. The customer gets a second message. Delivery is at least once, so each consumer must accept a duplicate. Lesson D4 shows how.

## costs: What an outbox with a relay costs

Indicative (verify with SME).

| Dimension   | Outbox with a relay                                |
| ----------- | -------------------------------------------------- |
| Consistency | One commit for posting and event; at least once    |
| Latency     | The broker gets the event 60 ms after the commit   |
| Storage     | One row for each event; delete published rows      |
| Operations  | A relay to run; an alert on the oldest pending row |
| Failure     | Relay down: rows stay pending; events are late     |

## when-not: When not to use an outbox

- Both writes are in one database: one transaction covers them.
- The caller needs the result of the other service in its reply.
- A consumer cannot accept a duplicate: change the consumer first (lesson D4).

## publish-lost: The broker does not get the publish

Here no process crashes. The relay publishes the event, and the publish is lost. No acknowledgement comes, so the relay writes no checkpoint. The row stays pending, and the relay reads it again.

## late-not-lost: The event is late, not lost

The relay publishes again, as attempt 2. The broker acknowledges, and the row changes to published. The customer gets one message, 200 ms late. If a relay is down, its rows stay pending too.

## audit: What an auditor can check

Count the postings and the outbox rows: each posting has one row. The oldest pending row shows how late events are. Timely report data is commonly mapped to BCBS 239 (verify with SME). This is teaching material, not legal advice.

## decide-lost-notices: Decide: merchants get no payment notice

Your service commits a posting, then publishes. After a crash, some merchants get no notice. Publish again from memory, publish first, or use an outbox? Use an outbox. A crash removes the memory. Publish first sends notices for payments that did not commit.

## decide-same-database: Decide: a balance table in the same database

A balance table is in the database of the ledger. Update it through an outbox and a relay, or in the transaction of the posting? Do not use an outbox: one transaction covers both writes. A relay makes the balance late.

## decide-relay-down: Decide: 4,000 pending rows

The relay was down for 2 hours: 4,000 rows are pending. Delete the rows, publish them by hand, or restart the relay? Restart the relay: it publishes in stamp order. Deleted rows leave postings with no event. By hand, a refund can come before its payment.

## decide-two-messages: Decide: customers get two messages

Some customers get two messages for one payment. Write the checkpoint before the publish, or make the consumer accept a duplicate? Change the consumer (lesson D4). With the checkpoint first, a relay crash loses the event.

## Outcomes

- explain-dual-write: Explain how a crash between two writes leaves a posting with no event, or an event with no posting.
- describe-outbox: Describe how one transaction and a relay give each committed posting an event.
- explain-at-least-once: Explain why a relay can publish one event two times.
- weigh-costs: Name the costs of an outbox with a relay.
- name-the-limits: Name three cases where an outbox is the wrong choice.
- name-the-evidence: Name the evidence that shows which events are out and which are late.

## Predict

- commit-crash: The service crashed after its commit and before the publish. What do the other services learn?
  - nothing: Nothing: no event exists.
  - after-restart: The service publishes the event after its restart.
  - rolled-back: Nothing is missing: the database removes the posting.
  - Reason: The event was only in the memory of the service, and the crash removed it. The posting is committed, so it stays.
- one-transaction: The service crashed again, before any publish. What happens to the event?
  - lost: It is lost, as before.
  - relay-publishes: A relay reads the committed row and publishes the event.
  - after-restart: It waits until the service restarts.
  - Reason: The row committed with the posting, so the crash did not remove it. The relay is a different process, and it reads the row.
- relay-crash: The relay restarts, and the row still says pending. What does the relay do?
  - publishes-again: It publishes the event again.
  - skips-row: It skips the row: the broker has the event.
  - asks-broker: It asks the broker, then skips the row.
  - Reason: The relay keeps no record of a publish but its checkpoint. The row is after the checkpoint, so the relay publishes it again.
