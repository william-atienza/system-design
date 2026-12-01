---
type: fit
status: draft
design: '[[transactional-outbox]]'
target: '[[postgresql]]'
level: 3
why: 'The outbox row commits in the same transaction as the ledger change. The team adds the relay that publishes the rows.'
caveats:
  - 'Sequence values are assigned before commit, so a polling relay can see rows out of commit order.'
  - 'Published rows must be deleted or archived, or the outbox table grows without bound.'
evidence:
  - 'PostgreSQL documentation, Logical Decoding: https://www.postgresql.org/docs/current/logicaldecoding.html'
  - 'PostgreSQL documentation, Transaction Isolation: https://www.postgresql.org/docs/current/transaction-iso.html'
ops_cost: medium
---

# Transactional outbox on PostgreSQL

Level 3, good. The database gives the one thing the design needs: a single transaction over the ledger tables and the outbox table. It does not publish the rows. The team builds or adopts a relay, by polling the table or by reading the write-ahead log through logical decoding.

This note is a draft. It names a reviewer when it has had its first review.
