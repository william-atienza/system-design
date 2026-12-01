# Idempotency keys

## stakes

A retry can charge a customer twice: 120.00 EUR becomes 240.00 EUR. <span>raw</span>

## first-attempt

The app sends the payment and waits for the reply.

## reply-lost

The reply is lost. The app retries, and the API charges the customer again.

## key-found

The API finds the idempotency key and replays the stored reply.

## compare

Read [this](javascript:alert(1)) first.

## costs

word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word

## when-not

Skip keys when the operation is naturally idempotent.

## audit

The key store shows each request once, with its stored reply.

## bonus

Extra text.

## audit

The key store shows each request once, with its stored reply.
