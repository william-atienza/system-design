# Toy: a payment request and its reply

## stakes

A retry can charge a customer twice: 120.00 EUR becomes 240.00 EUR.

## first-attempt

The app sends the payment and waits for the reply.

## reply-lost

The service charges the customer. Then its reply is lost.

## key-found

The app retries. The service finds the key and replays its reply without a second charge.

## compare

The naive service charges again on every retry. The keyed service does not.

## costs

Keys cost a write per request and a table to keep them.

## when-not

Skip keys when the operation is naturally idempotent.

## audit

The key table shows each payment once, with its stored reply.

## decide

Pick a key scope and an expiry for your own API.
