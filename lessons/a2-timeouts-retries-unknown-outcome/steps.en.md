# Timeouts, retries and the unknown outcome

## stakes: A wrong retry charges twice

If a service treats a lost reply as a failure and retries, a 120.00 EUR payment can cost 240.00 EUR.

The fault is not the retry. It is to read "no reply" as "failed" (failure catalogue, MF-18).

## timer-rule: The service waits 200 ms for core banking

This lesson assumes a 200 ms timer. The service's rule: no reply means the debit failed, so send a new debit.

## good-day: A good day: the reply takes 60 ms

Core banking debits 120.00 EUR. The service marks the payment captured (completed). The timer never runs out, so nothing tests the rule.

## answer-lost: The money moved, but the reply is lost

Core banking debited 120.00 EUR. The service cannot tell a lost reply from a debit that never arrived. A database transaction cannot prevent this.

## charged-twice: The blind retry charges 120.00 EUR again

After 50 ms the service sends a new debit with a new reference, p-1-r2, not p-1. Core banking debits again. The customer paid 240.00 EUR for one 120.00 EUR purchase, but the app shows one "paid". "Customer charged exactly once" is broken.

## held-unknown: A timeout means unknown, not failed

The reply of core banking is lost. The service marks payment p-1 unknown. The money may already have moved, so the service sends nothing that can move it again.

## inquire: Ask before you retry

After 50 ms the service asks core banking about the same reference, p-1. An inquiry moves no money, so it is safe to repeat.

## found: Core banking already debited p-1

Core banking replies "found", so the service marks the payment captured. In this run, the customer pays 120.00 EUR once. If the reply is "not found", the service retries with the same reference, never a new one.

## paid-once: One "paid", and one gap

The app shows "paid" after 360 ms, inside its 500 ms budget. The fix protects one hop only. If the app retries, its retry looks like a new payment. Each hop must check one reference that the app creates (lesson B1).

## alt-give-up: Alternative: report "failed" and do not retry

The customer pays once, as with the fix. But the app shows "failed" after 120.00 EUR left the account. A refund then leaves the customer refunded and the merchant paid (MF-19).

## alt-long-timeout: Alternative: wait longer, then retry

The service waits 1,000 ms, not 200 ms, then retries with a new reference. A lost reply never arrives. The app's 500 ms budget runs out first, and the retry still debits again at 1,105 ms.

## costs: What the unknown state costs

Indicative, against the blind retry. Verify with SME before sizing.

| Dimension   | Hold as unknown, then ask                        |
| ----------- | ------------------------------------------------ |
| Consistency | One debit per reference, if core refuses repeats |
| Latency     | Lost reply: as blind; lost debit: +1 round trip  |
| Storage     | One more status and the core reference           |
| Operations  | An unknown queue, with an age alert              |
| Failure     | Core down mid-call: "pending", not "failed"      |

## when-not: When not to use an inquiry

- The call moves no money, such as a balance read.
- The reply is a definite reject, such as "account closed": a retry changes nothing.
- Core banking has no inquiry. Settle the unknown payment by reconciliation (verify with SME).
- Core banking accepts a repeated reference. If the first debit is late, a retry can charge twice (verify with SME).

## audit: What an auditor can check

Each payment row keeps its states, the core banking reference and each inquiry result. An auditor can sample timed-out payments and confirm one debit per reference. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME).

## resolve-unknown: Each unknown needs an owner and a deadline

An unknown payment starts no alert by default. Give it an owner, a deadline and an ageing report (MF-25). When no inquiries are left, reconciliation settles it. Never refund on a timeout. Reverse an earlier wallet debit only after a definite reject (MF-19).

## decide-timeout: Decide: what does a timeout mean?

Core banking does not reply to a 120.00 EUR debit in 200 ms. Hold the payment as unknown and ask, mark it failed, or retry with a new reference? Hold it as unknown and ask. "Failed" can be false: the money may have moved. A new reference can charge 240.00 EUR (MF-18).

## decide-refund: Decide: refund on a timeout?

Your wallet debited 120.00 EUR, then the payment rail timed out. The customer wants the money back. Refund now, or wait for a definite reply? Wait. If you refund now and the rail completes later, the customer is refunded and the merchant is paid (MF-19).

## decide-spent: Decide: no inquiries left

The service has no inquiries left for payment p-1. The last reply was "not found". Tell the customer "failed", tell the customer "pending", or retry with a new reference? Pending: an earlier debit may still arrive, and reconciliation settles the payment. "Failed" can be false. A new reference can charge twice.

## decide-balance-read: Decide: a balance read times out

A balance read to core banking gets no reply in 200 ms. Read again, or hold it as unknown and send an inquiry? Do not use an inquiry: read again. A balance read moves no money, so a repeat is safe. The unknown state adds a queue and an alert that protect no money.

## Outcomes

- explain-no-reply: Explain why a timeout means unknown, not failed.
- explain-blind-retry: Explain how a blind retry charges a customer twice.
- hold-as-unknown: Hold a timed-out payment as unknown.
- inquire-before-retry: Ask before a retry, and keep the same reference.
- compare-alternatives: Compare the unknown state with the two alternatives.
- weigh-costs: Name what the unknown state costs.
- never-reverse-on-timeout: Explain why you reverse a payment only after a definite reject, never on a timeout.

## Predict

- answer-lost: The timer runs out with no reply. What does this service do?
  - new-debit: It sends a new debit with a new reference.
  - hold-unknown: It marks the payment unknown and sends nothing.
  - tell-failed: It tells the app "failed" and stops.
  - Reason: Its rule reads no reply as a failure. Core banking sees a new reference and debits again.
- held-unknown: The payment is unknown. What does the service send to core banking next?
  - same-debit: The same debit again, at once.
  - inquiry: An inquiry about reference p-1.
  - reply-failed: Nothing. It replies "failed" to the app.
  - Reason: The money may already have moved, and an inquiry only reads. Its reply tells the service to finish or to retry with the same reference.

## Fields

- method: GET only reads, so the service can repeat it safely. POST can move money, so a repeat can charge the customer twice.
- reference: Core banking debits each reference from the service one time only. The service can safely retry with the same reference. A retry with a new one can debit again.
- state: Core banking says debited when the money moved. If that reply is lost, the service does not know. The service says paid after it gets that reply.
