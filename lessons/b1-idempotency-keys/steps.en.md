# Idempotency keys

## stakes: One lost reply, two charges

A lost reply and one automatic resend can charge a customer 240.00 EUR for a 120.00 EUR payment (MF-01).

## one-tap: The app sends one payment

The customer taps "Pay 120.00 EUR". The app sends the payment through the API gateway to the payments service. The service records it as pending and asks core banking to debit the account.

## good-day: On a good day, it works

Core banking debits 120.00 EUR and answers. The service marks the payment captured and replies "paid", and the app shows success. The design has one rule for trouble: if no reply comes before the timeout, send the payment again.

## reply-lost: The money moved, but the reply is lost

Core banking debits 120.00 EUR, and the service replies "paid". The reply is lost between the gateway and the app, as on a weak mobile signal. No reply comes before the app's timeout. The app cannot tell a lost reply from a payment that never happened.

## charged-twice: The resend charges 120.00 EUR again

The app resends the payment, as its rule says: attempt 2, with the same reference. This design has no key, so to the service the resend is a new payment. It records a second one and debits again. The customer paid 240.00 EUR for one 120.00 EUR purchase. "Customer charged exactly once" is broken.

## key-sent: The app sends a key with the payment

When the payment screen opens, the app creates one random key for this payment, such as k-1578. It sends the key with the request, and the same key with every resend. A second tap reuses it too (MF-02).

## key-inserted: The key is written first, as in progress

Before any money moves, the service inserts the key into the idempotency key table, scoped to this customer. The row says in-progress and holds a fingerprint of the request. A unique rule on customer and key lets only one insert win (MF-13).

## reply-stored: The reply is stored with the key

Core banking debits 120.00 EUR once. The service saves the reply "paid" on the key row and marks it completed. Then the reply is lost on the way to the app, exactly as before.

## replayed: The resend gets the stored reply

The app resends with the same key. The service finds the completed row, checks that the fingerprint matches, and returns the stored "paid". Core banking is not called. The customer is charged 120.00 EUR once, and the invariant holds.

## alt-unique-reference: Alternative: a unique payment reference

The app sends its own payment reference, and the payment records table refuses a second row with it. Like the key table, the resend moves no money. Unlike it, the app gets a "duplicate" answer, not "paid", so its run ends rejected, and it must ask for the result. The first payment stands.

## alt-dedupe-window: Alternative: a duplicate window on the server

With no client key, the service refuses a payment that matches a recent one: same customer, payee and amount within a few minutes. It stops this resend, and the run ends rejected, as with a unique reference. It also blocks a genuine second purchase of 120.00 EUR, and misses a resend that arrives after the window.

## costs: What the key table costs

Indicative, against the naive design. Verify with SME before you size a system.

| Dimension   | Key table                                     |
| ----------- | --------------------------------------------- |
| Consistency | One debit per key                             |
| Latency     | One insert and one update per payment         |
| Storage     | One row per key, kept past the longest resend |
| Operations  | An expiry job and a sweep for stuck rows      |
| Failure     | If the key table is down, payments stop       |

## when-not: When a key is the wrong tool

- The operation is naturally idempotent, such as setting a status or replacing a record.
- The system below already refuses a repeated reference and returns the first result (verify with SME).
- A batch file carries a unique file id that the receiver checks.
- The request is a read: it moves no money.

## audit: What an auditor can check

The key table links every request to one payment and its stored reply. An auditor can sample resent requests and confirm one debit per key. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME). This is teaching material, not legal advice.

## data-scope: What the key table may hold

Store a fingerprint of the request, such as a hash, not the request itself. Keep card numbers and credentials out of stored replies, or the table may come into PCI DSS scope (verify with SME). Delete rows by policy once the longest resend has passed.

## decide-scope: Decide: how wide is a key?

Your API serves many merchants, and each picks its own keys, so two may send the same one. Scope keys per client, or globally? Per client. A global scope would replay one merchant's reply to another and skip a real payment.

## decide-retention: Decide: how long do you keep a key?

Your app queues payments offline and resends for up to 24 hours. Keep keys for one hour, past the longest resend, or forever? Past the longest resend. A key that expires first lets a late resend charge again (MF-08). Forever costs storage and gains nothing.

## decide-mismatch: Decide: same key, different amount

A client bug sends key k-1578 again, but for 95.00 EUR. Replay the stored reply, charge 95.00 EUR, or reject? Reject with a clear error and move no money. A replay hides the bug, and a charge breaks the promise of the key (MF-07).

## decide-race: Decide: two requests, one key, same moment

Two requests with one key arrive at the same moment. Check for the key and then insert it, or insert first under a unique rule? Insert first. With check-then-insert, both requests find nothing and both charge (MF-13).

## Outcomes

- explain-double-charge: Explain how a lost reply and an automatic resend charge a customer twice.
- insert-key-first: Describe why the key is inserted as in progress before any money moves.
- replay-the-reply: Show how a resend with the same key gets the stored reply instead of a second debit.
- compare-alternatives: Compare a key table with a unique payment reference and a server-side duplicate window.
- weigh-costs: Name what a key table costs in latency, storage, operations and failure behaviour.
- name-the-evidence: Name the evidence a key table gives an auditor, and what it must not store.
- choose-scope-and-retention: Choose a key scope, a retention period and a race-safe insert for your own payment API.

## Predict

- reply-lost: The app resends the payment, and this design has no key. What does the service do with the resend?
  - second-payment: It records a second payment and debits again.
  - find-first: It finds the first payment and replies "paid".
  - refuse: It refuses the resend as a duplicate.
  - Reason: This design checks nothing that could match the two requests. With no key and no rule on the reference, the service takes the resend as a new payment and asks core banking for a new debit.
- key-sent: The request arrives with its key. What does the service do first?
  - debit-first: It asks core banking to debit, then stores the key.
  - insert-first: It inserts the key as in progress, before any money moves.
  - ask-core: It asks core banking whether it has seen the key.
  - Reason: The insert is the guard. With the key written first under a unique rule, a second request with the same key finds the row and cannot start a second debit.
- reply-stored: The app resends with the same key. What does the service return?
  - debit-again: A new "paid", after it debits a second time.
  - refuse: A "duplicate" error with no result.
  - stored-reply: The stored "paid", without calling core banking.
  - Reason: The key row is completed and holds the first reply. The service returns it, so the app gets the answer it missed and no money moves again.
