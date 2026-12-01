---
type: fit
status: draft
design: '[[idempotency-keys]]'
target: '[[postgresql]]'
level: 3
why: 'A unique constraint on the key lets the key record and the money movement commit in one transaction. The team adds the key table, the stored result and the replay.'
caveats:
  - 'A second request with the same key waits on the unique index until the first transaction ends, so set a lock timeout.'
  - 'Stored keys need a retention job, and the retention period must exceed the longest client retry.'
evidence:
  - 'PostgreSQL documentation, INSERT, the ON CONFLICT clause: https://www.postgresql.org/docs/current/sql-insert.html'
  - 'PostgreSQL documentation, Transaction Isolation: https://www.postgresql.org/docs/current/transaction-iso.html'
ops_cost: medium
---

# Idempotency keys on PostgreSQL

Level 3, good. The database does not offer idempotency keys as a feature, but its unique constraints and transactions are the two mechanisms the design is made of.

This note is a draft. It names a reviewer when it has had its first review.
