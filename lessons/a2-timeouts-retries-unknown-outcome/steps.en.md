# Timeouts, retries and the unknown outcome

## stakes: Silence read as failure charges twice

A service that reads a lost answer as failure and retries can charge 240.00 EUR for a 120.00 EUR payment.

The retry is not the fault. Reading "no reply" as "failed" is (failure catalogue, MF-18).

## timer-rule: The service waits 200 ms for core banking

The payment reaches the payments service, which records it as pending. It sends the debit to core banking with reference p-1 and starts a timer. This lesson assumes 200 ms. The service's rule for trouble: no answer before the timer fires means the debit failed, so send a new one.

## good-day: On a good day, the answer comes in 60 ms

Core banking debits 120.00 EUR, and the answer is back 60 ms after the debit left. The service marks the payment captured (completed), and the app shows "paid". The timer never fires, so the rule is never tested.

## answer-lost: The money moved, but the answer is lost

Core banking debits 120.00 EUR and answers. The answer is lost on the way back. After 200 ms the service's timer fires. To the service, a lost answer and a debit that never arrived look the same: silence. "No reply" does not mean "failed".

## charged-twice: The blind retry charges 120.00 EUR again

The service follows its rule. After 50 ms it sends a new debit with a new reference, p-1-r2. Core banking sees a new instruction and debits again. The customer paid 240.00 EUR for one 120.00 EUR purchase, and the app shows a single "paid". "Customer charged exactly once" is broken.

## held-unknown: A timeout means unknown, not failed

Same lost answer, same 200 ms timer. This time the service marks payment p-1 unknown, not failed. Unknown means the money may already have moved, so the service sends nothing that could move it again.

## inquire: Ask before you act

After 50 ms the service asks core banking about the same reference, p-1: did this debit happen? An inquiry only reads. It moves no money, so it is safe to send again.

## found: Core banking already debited p-1

Core banking answers "found". The service marks the payment captured (completed) and replies "paid". The customer is charged 120.00 EUR once, and the invariant holds in this run. Had core banking answered "not found", the service would resend the debit with the same reference, p-1, never a new one.

## paid-once: One "paid", and the gap that is left

The app shows "paid" 360 ms after the tap, inside its 500 ms budget. The fix guards one hop only. The app can time out too, and its resend reaches the service as a new payment. That gap is the next lesson, B1 Idempotency keys.

## alt-give-up: Alternative: give up on the timeout

The service reads the timeout as failure but never retries. It marks the payment failed, and the app shows "failed". Like the fix, it charges once. Unlike it, the customer is told "failed" about 120.00 EUR that has left. Refund that, and the customer is refunded while the merchant is paid (MF-19).

## alt-long-timeout: Alternative: wait longer, then retry

The service waits 1,000 ms instead of 200 ms, then retries with a new reference. A lost answer never arrives, however long the wait. The app's 500 ms budget runs out first, and the retry still debits again at 1,105 ms. A longer timeout only makes the double charge slower.

## costs: What the unknown state costs

Indicative, against the blind retry. Verify with SME before sizing.

| Dimension   | Hold as unknown, then inquire                    |
| ----------- | ------------------------------------------------ |
| Consistency | One debit per reference, if core refuses repeats |
| Latency     | Lost answer: as blind; lost debit: +1 round trip |
| Storage     | One more status and the core reference           |
| Operations  | An unknown queue, with an age alert              |
| Failure     | Core down mid-call: "pending", not "failed"      |

## when-not: When inquiry is the wrong tool

- The call moves no money and is safe to repeat, such as a balance read.
- Core banking has no status inquiry. Hold the payment unknown and settle it by reconciliation (verify with SME).
- Core banking does not refuse a repeated reference. Then a same-reference retry can still charge twice when the first debit is only late (verify with SME).

## audit: What an auditor can check

Each payment row keeps its path: pending, unknown, captured, with the core reference and each inquiry result. An auditor can sample timed-out payments and confirm one debit per reference. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME). This is teaching material, not legal advice.

## resolve-unknown: Every unknown needs an owner and a deadline

An unknown payment is not an error, so no alert fires by default. Give each one a deadline, an ageing report and an owner (MF-25). When inquiries are spent, reconciliation against core banking settles it. Never refund on a timeout. Reverse a prior wallet debit only on a definite reject (MF-19).

## decide-timeout: Decide: what does a timeout mean?

Core banking has not answered within 200 ms. Mark the payment failed, retry with a new reference, or hold it as unknown and inquire? Hold it as unknown. "Failed" may be false, and a new reference can charge twice (MF-18).

## decide-refund: Decide: refund on a timeout?

Your wallet debited the customer 120.00 EUR before it called the payment rail, and the rail timed out. Refund the wallet now, or wait for a definite answer? Wait. If the rail completes later, a refund now leaves the customer refunded and the merchant paid (MF-19).

## decide-spent: Decide: inquiries spent, still no record

Your service has used its inquiries, and the last answer was "not found". Tell the customer "failed", or "pending"? Pending. An earlier debit may still be on its way and land later. Reconciliation settles the payment, and the customer hears once it does.

## Outcomes

- explain-no-reply: Explain why a timeout leaves the outcome of a payment unknown, not failed.
- explain-blind-retry: Explain how a blind retry with a new reference charges a customer twice.
- hold-as-unknown: Hold a timed-out payment as unknown, so that nothing moves the money again.
- inquire-before-retry: Inquire with the same reference before any retry, and retry only with that reference.
- compare-alternatives: Compare holding as unknown with giving up on the timeout and with a longer timeout.
- weigh-costs: Name what the unknown state costs in latency, operations and failure behaviour.
- never-reverse-on-timeout: Explain why a payment is never reversed on a timeout, only on a definite reject.

## Predict

- answer-lost: The timer fires with no answer from core banking. What does this service do?
  - new-debit: It sends a new debit with a new reference.
  - hold-unknown: It marks the payment unknown and sends nothing.
  - tell-failed: It tells the app "failed" and stops.
  - Reason: Its rule reads silence as failure, so it tries again. Core banking sees a new reference, cannot tell that it repeats the first debit, and debits a second time.
- held-unknown: The payment is held as unknown. What does the service send to core banking next?
  - same-debit: The same debit again, at once.
  - inquiry: An inquiry about reference p-1.
  - reply-failed: Nothing: it answers "failed" to the app.
  - Reason: The money may already have moved. An inquiry only reads, so it is safe to send, and its answer tells the service whether to finish or to resend with the same reference.
