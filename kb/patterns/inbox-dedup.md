---
type: pattern
status: unreviewed
title: 'Inbox table (idempotent consumer)'
summary: "The consumer records each message id in the same transaction as the message's effect. A message it has seen before is skipped."
pros:
  - 'A redelivered message changes nothing.'
  - 'It works with any broker that delivers at least once.'
cons:
  - 'Every message costs one more write, and the inbox table needs pruning.'
  - 'The dedup record and the effect must share one transaction, which ties the consumer to one database.'
mitigates:
  - '[[mf-04]]'
---

# Inbox table (idempotent consumer)

The consumer keeps a table of the message ids it has handled, with a unique constraint on the id. It inserts the id and applies the effect in one transaction. A duplicate fails the insert and is acknowledged without any effect.

## Trade-off

The pattern is cheap per message but permanent: the table grows until someone prunes it. Pruning too early lets a late duplicate through.
