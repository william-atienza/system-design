# Toy: a payment request and its reply

## stakes: A retry can charge twice

A retry can charge a customer twice: 120.00 EUR becomes 240.00 EUR.

## first-attempt: The app sends one payment

The app sends the payment and waits for the reply.

## reply-lost: The reply is lost

The service charges the customer. Then its reply is lost.

## timeout-fires: The app gives up waiting

The reply never comes. The app's timer fires.

## retry-sent: The app sends it again

The app sends the same payment again. The naive service charges a second time.

## key-found: The payment carries a key

The app sends the payment with a key. The service stores the key with the charge.

## replayed-reply: The stored reply comes back

The app retries with the same key. The service replays its stored reply and does not charge again.

## compare: Naive and keyed, side by side

The naive service charges again on every retry. The keyed service does not.

## costs: What a key costs

Keys cost a write per request and a table to keep them.

## when-not: When you do not need a key

Skip keys when the operation is naturally idempotent.

## audit: What an auditor can check

The key table shows each payment once, with its stored reply.

## decide: Your decision

Pick a key scope and an expiry for your own API.

## Predict

- first-attempt: The reply to the payment is lost. What does the app do next?
  - resend: It sends the payment again.
  - wait: It waits for the reply for ever.
  - give-up: It tells the customer the payment failed.
  - Reason: A lost reply looks like a lost request, so the app cannot tell whether the charge happened and sends it again.
- key-found: The app retries with the same key. What does the service do?
  - charge-again: It charges the customer again.
  - replay-reply: It replays the stored reply.
  - refuse: It refuses the payment.
  - Reason: The key table holds the first reply, so the service returns it and writes nothing new.

## Outcomes

- name-the-risk: Explain how a retry after a lost reply can charge a customer twice.
- use-a-key: Show how an idempotency key replays the stored reply instead of charging again.
- choose-scope: Choose a key scope and an expiry for your own payment API.
