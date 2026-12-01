---
type: design
status: unreviewed
title: 'Idempotency keys'
summary: 'The client sends one stable key per payment intent. The server stores the key with the result and replays that result on a retry.'
pros:
  - 'A retry after a timeout cannot move the money twice.'
  - 'The client can retry freely, so a timeout needs no manual follow-up.'
cons:
  - 'The server stores every key and result for longer than the longest retry.'
  - 'The key record and the money movement must commit together, or the guarantee is lost.'
composes_with:
  - '[[transactional-outbox]]'
mitigates:
  - '[[mf-01]]'
exposes_to:
  - '[[mf-13]]'
---

# Idempotency keys

The client creates a key when the payer confirms the payment, and sends the same key on every retry. The server inserts the key before it moves money. A second request with the same key gets the stored result, not a second payment.

## Trade-off

The design moves the problem from the network to the key store. The store must hold keys long enough, and it must not let two requests with one key both start. That race is failure mode MF-13.

## Where it is taught

Lesson B1 runs the naive design, the retry that breaks it and this fix.
