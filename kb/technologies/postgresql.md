---
type: technology
status: unreviewed
title: 'PostgreSQL'
category: database
summary: 'An open-source relational database with ACID transactions, row locks, unique constraints and several isolation levels.'
pros:
  - 'Transactions, unique constraints and row locks are built in.'
cons:
  - 'The default isolation level, read committed, allows a lost update when a balance is read and then written back.'
exposes_to:
  - '[[mf-09]]'
---

# PostgreSQL

A relational database. For money designs, the features that matter are transactions that span several tables, unique constraints, explicit row locks and a choice of isolation level.

## What to know before building on it

The default isolation level is read committed. Under it, two transactions can each read a balance and write back their own result, and one write is lost (MF-09). The design must prevent this with a conditional update, a row lock or a stricter isolation level.
