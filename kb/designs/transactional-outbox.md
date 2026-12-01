---
type: design
status: unreviewed
title: 'Transactional outbox'
summary: 'The service writes the ledger change and an outgoing event row in one database transaction. A relay then publishes the rows to the broker.'
pros:
  - 'The ledger and the event cannot disagree: both commit, or neither does.'
  - 'No distributed transaction is needed between the database and the broker.'
cons:
  - 'Delivery is at least once, so every consumer must tolerate duplicates.'
  - 'The relay is one more component to run, monitor and keep in order.'
requires:
  - '[[inbox-dedup]]'
composes_with:
  - '[[idempotency-keys]]'
mitigates:
  - '[[mf-21]]'
exposes_to:
  - '[[mf-04]]'
---

# Transactional outbox

A service that writes to its ledger and then publishes an event makes two writes that can fail apart. The outbox turns them into one write. The event is a row in the same database, committed with the ledger change. A relay reads the rows and publishes them.

## Trade-off

The relay can publish a row and crash before it records that it did. The row is then published again. The design trades a lost or phantom event (MF-21) for a duplicate one (MF-04), which the consumer must absorb.

## Where it is taught

Lesson D1.
