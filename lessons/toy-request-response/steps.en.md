# Toy: a payment request and its reply

## stakes: A retry can charge twice

A retry can charge 240.00 EUR for a 120.00 EUR payment.

## first-attempt: One payment

The app sends the payment and waits.

## reply-lost: The reply is lost

The service charges the customer. Then its reply is lost.

## key-found: The key stops a second charge

The app retries. The service finds the key and sends its stored reply without a second charge.

## compare: With and without a key

Without a key, each retry charges again.

## costs: What a key costs

Each request adds one write and one stored row.

## when-not: When you do not need a key

You do not need a key if a repeated request changes nothing more.

## audit: What an auditor can check

The key table shows each payment once, with its reply.

## decide: Your decision

Set a key scope and an expiry for your API.

## Outcomes

- name-the-risk: Explain how a retry can charge a customer twice.
- use-a-key: Show how an idempotency key prevents a second charge.
- choose-scope: Choose a key scope and an expiry.
