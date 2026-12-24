# Idempotency keys

## stakes: One lost reply, two charges

One automatic retry after a lost reply can charge 240.00 EUR for a 120.00 EUR payment (MF-01).

## one-tap: The app sends one payment

The customer taps "Pay 120.00 EUR". The payments service records the payment as pending and requests a debit.

## good-day: A good day: one payment, one debit

Core banking debits 120.00 EUR, and the service replies "paid". This design has one rule: if the timer runs out, the app retries.

## reply-lost: The money moved, but the reply is lost

Core banking debited 120.00 EUR. The reply to the app is lost, and the timer runs out. The app cannot tell a lost reply from a payment that never happened.

## charged-twice: The retry charges 120.00 EUR again

The app retries with the same reference. Without a key, the service records a second payment and requests a second debit. The customer paid 240.00 EUR for one 120.00 EUR purchase. "Customer charged exactly once" is broken.

## key-sent: The app sends a key with the payment

When the payment screen opens, the app creates one random key, such as k-1578. Each retry or second tap sends the same key (MF-02).

## key-inserted: The service writes the key first

Before any money moves, the service inserts the key into the key table. The row says in-progress and holds a request fingerprint, such as a hash. A unique rule on customer and key accepts only one insert (MF-13).

## reply-stored: The service stores the reply with the key

Core banking debits 120.00 EUR. The service stores "paid" on the key row and marks the row completed. Then the reply is lost.

## replayed: The retry gets the stored reply

The app retries with the same key. The service finds the completed row, checks the fingerprint and returns the stored "paid". It does not call core banking, so the customer pays 120.00 EUR once.

## alt-unique-reference: Alternative: a unique payment reference

Payment records refuses a second row with the app's payment reference. The retry moves no money, but the app gets "duplicate" and must ask for the result. The server can create the reference instead, for 1 more round trip.

## alt-dedupe-window: Alternative: a duplicate window on the server

The app sends no key. The service refuses a payment that matches a recent one: same customer, payee and amount within a few minutes. The app gets "duplicate" again. The window also blocks a genuine second purchase of 120.00 EUR, and misses a retry that arrives after the window.

## costs: What the key table costs

Indicative, against the design with no key. Verify with SME before you size a system.

| Dimension   | Key table                                 |
| ----------- | ----------------------------------------- |
| Consistency | A key protects only hops that check it    |
| Latency     | Each payment: 1 insert and 1 update       |
| Storage     | One row per key, kept past the last retry |
| Operations  | Jobs for expired and stuck rows           |
| Failure     | Key table down: payments stop             |

## when-not: When not to use a key

- The request is already idempotent: a repeat changes nothing more, such as when you set a status.
- The called system already refuses a repeated reference and returns the first result (verify with SME).
- A batch file has a unique file id that the receiver checks.
- The request moves no money, such as a balance read.

## audit: What an auditor can check

The key table links each request to one payment and its stored reply. An auditor can sample retries and confirm one debit per key. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME).

## data-scope: What the key table may hold

Store the fingerprint, not the request itself. Keep card numbers and credentials out of stored replies. Otherwise the table may come into PCI DSS scope (verify with SME). Delete rows by policy after the last possible retry.

## decide-scope: Decide: how wide is a key?

Your API serves many merchants. Each creates its own keys, so two can send the same key. Scope keys per client, or globally? Per client. A global scope can send one merchant's reply to another and skip a real payment.

## decide-retention: Decide: how long do you keep a key?

Your app queues payments offline and retries for up to 24 hours. Keep keys for one hour, past the last retry, or forever? Past the last retry. If a key expires first, a late retry charges again (MF-08). Keys kept forever only cost storage.

## decide-mismatch: Decide: same key, different amount

A client bug sends key k-1578 again, but for 95.00 EUR. Return the stored reply, charge 95.00 EUR, or reject? Reject with a clear error and move no money. The stored reply hides the bug. A charge breaks the rule of one payment per key (MF-07).

## decide-race: Decide: two requests, one key, same moment

Two requests with one key arrive at the same moment. Check for the key and then insert it, or insert first under a unique rule? Insert first. If you check first, both requests find no key and both charge (MF-13).

## Outcomes

- explain-double-charge: Explain how a lost reply and a retry charge a customer twice.
- insert-key-first: Explain why the service inserts the key before any money moves.
- replay-the-reply: Explain how a retry gets the stored reply, not a second debit.
- compare-alternatives: Compare a key table with a unique reference and a duplicate window.
- weigh-costs: Name what a key table costs.
- name-the-evidence: Name the evidence that a key table gives, and the data that it must not store.
- choose-scope-and-retention: Choose a key scope, a retention period and a safe insert for your API.

## Predict

- reply-lost: The app retries, and this design has no key. What does the service do?
  - second-payment: It records a second payment and requests a new debit.
  - find-first: It finds the first payment and replies "paid".
  - refuse: It refuses the retry as a duplicate.
  - Reason: This design has no key and no rule on the reference. The service cannot match the two requests, so the retry becomes a new payment.
- key-sent: The request arrives with its key. What does the service do first?
  - debit-first: It requests the debit, then stores the key.
  - insert-first: It inserts the key as in-progress, before any money moves.
  - ask-core: It asks core banking if it knows the key.
  - Reason: The service writes the key first, under a unique rule. A second request with the same key finds the row and cannot start a second debit.
- reply-stored: The app retries with the same key. What does the service return?
  - debit-again: A new "paid", after a second debit.
  - refuse: A "duplicate" error with no result.
  - stored-reply: The stored "paid", without a call to core banking.
  - Reason: The key row is completed and holds the first reply. The service returns that reply, and no money moves again.

## Fields

- Idempotency-Key: The app creates one key for each payment. A retry sends the same key, so the service can find the first payment. The service copies the key into its reply.
- X-Customer-Id: The gateway sets this after it checks the token. In the key table, a key belongs to one customer, so two customers can use the same key.
- payment: The payments service creates this id for each new payment. Without a key, the retry gets a second id. With a key, it gets the first id.
- reference: The app repeats its reference on a retry. The payments service sends core banking its own reference for each payment, so a second payment gets a new one.
