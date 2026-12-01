---
type: pattern
status: unreviewed
title: 'Conditional update'
summary: 'The write states its own precondition, such as a minimum balance or a version number. The database applies it only if the precondition still holds.'
pros:
  - 'No lock is held while the service waits on a client or another system.'
  - 'A lost race is visible: the update reports that no row changed.'
cons:
  - 'The caller must handle the lost race, by retrying or by rejecting the request.'
  - 'Under heavy contention on one row, most attempts fail and retry.'
alternatives:
  - '[[row-lock]]'
mitigates:
  - '[[mf-09]]'
---

# Conditional update

The service does not read a balance and then write a new one. It sends one statement that carries the check, for example "subtract 100 where the balance is at least 100". Two concurrent debits cannot both pass, because the database evaluates each check against the current row.

## Trade-off

Compared with a row lock, nothing waits, so latency stays flat on quiet accounts. On a hot account the losers retry, and the retries are the cost.
