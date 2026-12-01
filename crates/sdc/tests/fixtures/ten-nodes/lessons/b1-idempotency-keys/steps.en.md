# Idempotency keys

## stakes

A retry can charge a customer twice: 120.00 EUR becomes 240.00 EUR.

## first-attempt

The app sends the payment and waits for the reply.

## reply-lost

The reply is lost. The app retries, and the API charges the customer again.

## key-found

The API finds the idempotency key and replays the stored reply.

## compare

A unique constraint or a dedupe window could also stop the second charge.

## costs

Keys cost a write per request and a store to keep them.

## when-not

Skip keys when the operation is naturally idempotent.

## audit

The key store shows each request once, with its stored reply.

## decide

Pick a key scope and an expiry for your API.
