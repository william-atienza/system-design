# Circuit breaker and bulkhead

## stakes: A slow system makes other payments late

A slow core banking system can make a wallet payment of 120.00 EUR late.

An account payment needs core banking. On a good day, it takes 60 ms.

## good-day: The naive design: one pool for all calls

A wallet payment needs only the wallet. Each call from the payments service takes a slot from one pool of 2 slots. The wallet payment takes 60 ms.

## slow-core: Core banking is slow

Each reply from core banking now comes 2 seconds late. The app sends account payment 1, and 200 ms later account payment 2. Each takes a slot and waits. The pool is full.

## wallet-waits: The wallet payment waits for a slot

The app sends a wallet payment. Its deadline is 80 ms: the app needs the reply by then. No slot is free, so the payment waits. The wallet gets no call.

## deadline-missed: The wallet payment misses its deadline

The deadline passes. This breaks "Payments that do not need core banking meet their deadline". Then the timer of account payment 1 runs out after 320 ms. The wallet payment takes its slot.

## paid-late: Paid late, and 360.00 EUR unknown

The wallet payment takes 140 ms, not 60 ms. Account payments 2 and 3 also get no reply in time. Core banking pays account payment 4. Three payments, 360.00 EUR, have an unknown outcome (lesson A2). Core banking debited all three.

## own-pools: The fix, part 1: a bulkhead

A bulkhead gives each called system its own pool. Each pool here has 1 slot. Core banking is slow again. Account payment 1 takes the core banking slot. The app sends account payment 2.

## rejected-full: A full pool rejects at once

The core banking pool is full. In this design a payment does not wait for a slot: the service rejects account payment 2 at once. A reject is definite: the service sent nothing, so no money moves.

## wallet-on-time: The wallet payment is on time

The wallet payment takes the wallet slot, and the wallet pays it in 60 ms. The bulkhead alone keeps the deadline.

## breaker-open: The fix, part 2: a circuit breaker

A circuit breaker starts closed: it allows each call to core banking. It counts the calls with no reply, and its limit here is 1. The timer of account payment 1 runs out, so the breaker opens. The app sends account payment 3.

## rejected-open: An open breaker rejects at once

The service rejects account payment 3: it takes no slot and makes no call to core banking. With the bulkhead alone, this payment waits 320 ms and its outcome is unknown.

## half-open: The breaker is half-open

Core banking is fast again. The open time of the breaker is 200 ms. Then the breaker is half-open: it allows 1 payment as a probe. The app sends account payment 4.

## probe: The probe gets a reply, and the breaker closes

The probe gets its reply in time, so the breaker closes. If a probe gets no reply, the breaker opens again. Result: 1 account payment paid, 2 rejected, 1 unknown.

## alt-bulkhead-only: Alternative: a bulkhead with no breaker

The wallet payment is on time. But account payment 3 takes the free slot and gets no reply in 320 ms. Account payment 4 finds the pool full. Result: 0 paid, 2 rejected, 2 unknown.

## alt-larger-pool: Alternative: a larger shared pool

One pool of 4 slots. The wallet payment is on time here: only 2 calls are slow at one time. The service rejects no payment. But 3 account payments have an unknown outcome.

## costs: What a breaker and a bulkhead cost

Indicative (verify with SME).

| Dimension   | Breaker and bulkhead                                     |
| ----------- | -------------------------------------------------------- |
| Consistency | A reject is definite; no reply is unknown                |
| Latency     | A reject comes at once; a slow call takes the timeout    |
| Capacity    | A full pool rejects while another pool has free slots    |
| Operations  | Pool size, limit and open time for each system           |
| Failure     | Low limit: rejects good payments. High limit: opens late |

## when-not: When not to use a breaker or a bulkhead

- To learn the outcome of a payment with no reply: send an inquiry (lesson A2).
- When each payment needs the slow system: a bulkhead protects no payment.
- To limit the requests of one client: use a rate limit (lesson E2).

## records: What an auditor can check

Record each breaker change with its time and cause. Record each rejected payment with its reason: pool full or breaker open. An auditor can then check that no rejected payment has a ledger entry.

## rules: The rules behind this design

This design limits the effect of one slow system. That is commonly mapped to operational resilience rules, such as DORA in the EU (verify with SME). This is teaching material, not legal advice.

## decide-limit: Decide: the limit of the breaker

Each day, 1 call in 100 to core banking gets no reply. Open the breaker after 1 such call, or after 5 in a row? After 5: a limit of 1 rejects good payments each day.

## decide-open-reply: Decide: the reply when the breaker is open

The breaker is open. Reject the payment, or hold it and send it later? Reject it: no money moved, and the customer can send again. A held payment can debit the account after the customer sends again.

## decide-no-reply: Decide: a payment with no reply

Account payment 1 got no reply. Use the open breaker as proof that it failed, or send an inquiry? Do not use the breaker: core banking debited this payment. Send an inquiry (lesson A2).

## decide-probe-count: Decide: after the open time

The open time ends. Allow 1 probe, or all payments again? One probe: if core banking is still slow, only 1 payment gets no reply. With all payments, the pool fills again.

## Outcomes

- explain-shared-pool: Explain how one slow system makes payments late that do not call it.
- describe-bulkhead: Describe how a pool for each called system keeps other payments on time.
- tell-reject-from-unknown: Tell a definite reject from an unknown outcome.
- describe-breaker-states: Describe the three states of a circuit breaker: closed, open and half-open.
- compare-alternatives: Compare the fix with a bulkhead alone and with a larger shared pool.
- weigh-costs: Name the costs of a breaker and a bulkhead.
- name-the-limits: Name three problems that a breaker and a bulkhead do not solve.
- name-the-evidence: Name the records that show what the breaker did.

## Predict

- slow-core: The app now sends a wallet payment. The wallet is fast. What happens?
  - paid-on-time: The wallet pays it in 60 ms.
  - waits: It waits for a free slot.
  - rejected: The service rejects it at once.
  - Reason: Both slots hold calls to core banking. A wallet payment needs a slot too, so it waits.
- rejected-full: The app now sends the wallet payment. What happens?
  - paid-on-time: The wallet pays it in 60 ms.
  - waits: It waits for a free slot.
  - rejected: The service rejects it at once.
  - Reason: The wallet has its own pool. A slow core banking system cannot take that slot.
- breaker-open: The core banking slot is free again. What does the service do with account payment 3?
  - sends-it: It sends it to core banking.
  - rejects-it: It rejects it at once.
  - holds-it: It holds it until core banking is fast.
  - Reason: The breaker is open, so the service rejects each account payment at once. It makes no call to core banking.
