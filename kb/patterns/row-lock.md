---
type: pattern
status: unreviewed
title: 'Row lock (pessimistic)'
summary: 'The transaction locks the account row before it reads the balance. Other writers wait until it commits.'
pros:
  - 'The check and the write see the same balance, so check-then-act is safe.'
  - 'It is simple to reason about: one writer at a time for each row.'
cons:
  - 'Writers queue behind the lock, which adds latency on busy accounts.'
  - 'Two transactions that lock the same rows in opposite order can deadlock.'
alternatives:
  - '[[conditional-update]]'
mitigates:
  - '[[mf-09]]'
exposes_to:
  - '[[mf-16]]'
---

# Row lock (pessimistic)

The transaction takes an exclusive lock on the account row, reads the balance, decides and writes. A second transaction on the same account waits for the first to finish, then reads the new balance.

## Trade-off

Compared with a conditional update, no attempt is wasted, but every writer on a busy account waits. A transfer locks two rows. Unless every transfer locks them in one fixed order, opposite transfers can deadlock (MF-16).
