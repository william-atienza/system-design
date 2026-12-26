# Toy: a payment request and its reply

## stakes: A retry can charge twice

A retry can charge a customer twice: 120.00 EUR becomes 240.00 EUR.

## first-attempt: The app sends one payment

The app sends the payment and waits for the reply.

## reply-lost: The reply is lost

The service charges the customer. Then its reply is lost.

## key-found: The key stops a second charge

The app retries. The service finds the key and replays its reply without a second charge.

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

## old-balance: The app shows a copy

The app shows a balance that it read before, and the age of that balance.

## present-balance: The app shows the ledger

The app shows the balance that the ledger gives now.

## balance-no-age: The app shows no age

The app shows a balance and does not say how old it is.

## Outcomes

- name-the-risk: Explain how a retry after a lost reply can charge a customer twice.
- use-a-key: Show how an idempotency key replays the stored reply instead of charging again.
- choose-scope: Choose a key scope and an expiry for your own payment API.
