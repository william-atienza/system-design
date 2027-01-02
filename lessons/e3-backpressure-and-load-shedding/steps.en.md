# Backpressure and load shedding

## stakes: A service that accepts each request replies too late

On a busy day, a service that accepts each request replies too late. What does a customer see for a payment of 120.00 EUR?

The wallet has 500.00 EUR. Core banking posts a debit in 40 ms.

## good-day: The naive design: a line with no limit

A request that the service cannot start waits in a line. The line has no limit. Today 2 customers pay 120.00 EUR each, and no request waits. Each app waits 300 ms for a reply: its timeout (lesson A2). Each reply comes in time. Our customer has 380.00 EUR.

## payday: Payday: core banking is slow

On payday morning, core banking takes 100 ms for each debit. 6 payments arrive in 60 ms. The service accepts each one, so the line grows to 5 requests.

## unknown: Payment 5 has no reply in time

Payments 1 to 3 get their replies in time. Payment 5 waits for more than 300 ms. The timer of the app runs out, and the app shows "unknown". It retries with the same idempotency key (lesson B1). Payments 4 to 6 are late. This breaks "Each accepted payment gets its reply before the timeout".

## late-debit: The debit posts later, with no message

Later, core banking posts the debit of payment 5. The key prevents a second debit, so no customer pays 2 times. But the replies come after the timeout of each send, and the app ignores them. So no message tells the customer: the balance is 380.00 EUR.

## limit: The fix: a line with a limit

The line has a limit of 2 requests. Core banking takes 100 ms for each debit, and 6 payments arrive in 60 ms.

## refused: The service refuses at once, before a debit

Payments 4 and 5 find the line full. The service refuses each one at once, before a debit. The reply says "try later" and gives a wait time. Over HTTP, a common form is status 503 with a Retry-After header. This is load shedding: the service refuses the work that it cannot do in time.

## accepted: Each accepted payment gets its reply in time

The app shows "Payment failed" after 10 ms. The customer was not charged, and can pay later. The line never has more than 2 requests, so the longest wait here is 286 ms. Each accepted payment gets its reply before the timeout of 300 ms.

## not-charged: The customer was not charged

Our customer looks at the balance: 500.00 EUR. The message was true, because the refusal came before the debit. "A refused request moves no money" holds.

## reads-first: The limit of the fix: one line for all requests

Balance reads and payments use one line. On payday, 3 balance reads arrive first. Core banking does the first read, and the other 2 fill the line. Then a payment arrives.

## payments-refused: The service refuses the payment

The line has no room, so the service refuses the payment. A limit protects the service. It does not select the important work: you must do that.

## options: 4 ways to treat a full service

| Design                     | Use it for                   | Cost                                      |
| -------------------------- | ---------------------------- | ----------------------------------------- |
| Line with no limit         | Quiet days only              | Late replies, also after a debit          |
| Limit and refusal          | Senders that you cannot slow | Refused apps must try later               |
| Backpressure               | Your own senders             | The sender must wait, and keep its work   |
| Accept, store, reply later | Orders that can wait         | The reply does not say "paid" (lesson D2) |

## old-balance: Payments first: a read takes no place in the line

Here a balance read takes no place in the line. The service replies at once with the balance that it keeps. That value can be old, so the app shows its age (lesson C4). The 3 reads leave the line free.

## payments-first: The service does the payment

The payment finds room. The service sends the debit at once, and the reply comes before the timeout. "Payments first" is a business decision: a balance read can be the step before a payment.

## job: A sender that you can slow

The payroll job of the bank sends 4 postings. A refusal does not help here: the job must then send the same posting again. But the bank owns this sender, so the service can slow it.

## job-waits: Backpressure: the job waits for room

With backpressure, the job sends the next posting only when the service has room. The service refuses nothing, and the line stays in its limit. Core banking posts each of the 4 postings. The cost: the job must wait, and keep the postings that it did not send.

## when-not: When a limit and a refusal are not sufficient

- You own the sender: use backpressure.
- The refusal comes after the debit: then "Payment failed" is false.
- Core banking is slow for a long time: use stand-in limits (lesson E5).
- A card payment at a till: a refusal is a lost sale. The card scheme sets the reply time (verify with SME).

## audit: What an auditor can check

Record each refusal: the time, the type of request and the state of the line. An auditor can then check that no refused request has a ledger entry. EU law sets a maximum time for an instant credit transfer in euro (verify with SME). Write down which requests you refuse first.

## decide-before-debit: Decide: where to refuse

The service must refuse a payment. Refuse it before the debit, or after it? Before the debit. Then the customer is not charged. After the debit, the customer paid and sees a failure.

## decide-sender: Decide: which sender gets backpressure

The line is full. The senders are the payroll job, the mobile app and a third-party provider. Which one gets backpressure? The payroll job: you own it. You cannot slow the other 2, so refuse them with one rule. A lower limit for third parties only can be an obstacle (lesson E2, verify with SME).

## decide-send-again: Decide: what the app does after "try later"

The app gets "try later" with a wait time. Send the payment again at once, let the customer pay again after the wait time, or show "unknown"? Let the customer pay again after the wait time. At once, all refused apps come back together, and the line is full again. "Unknown" is false: the service refused before the debit.

## decide-slow-hour: Decide: core banking is slow for 1 hour

Core banking is slow for 1 hour. Refuse payments, make the line longer, or approve with stand-in limits (lesson E5)? Stand-in limits, where the bank agreed to that risk (verify with SME). A longer line gives late replies. With refusals for 1 hour, many customers cannot pay.

## Designs

- shed-reads-first: one line for all requests
- shed-payments-first: payments first, reads from a kept value
- job-backpressure: backpressure for the payroll job

## Outcomes

- explain-late-work: Explain how a line with no limit makes the replies of a service too late.
- apply-limit: Refuse a request before the debit, with a true message and a wait time.
- select-first-work: Select the requests that a full service does first.
- apply-backpressure: Use backpressure for a sender that you own, and a refusal for the others.
- select-design: Select one of 4 designs for a service that gets more work than it can do.
- name-the-limits: Name 3 cases in which a limit and a refusal are not sufficient.

## Predict

- payday: 6 payments arrive, and core banking is slow. What does customer 5 see?
  - done: "Done": the line keeps each request.
  - failed: "Failed": the service refuses the payment.
  - unknown: "Unknown": no reply comes in 300 ms.
  - Reason: The service accepts each request, so payment 5 waits behind 4 others. The app waits only 300 ms.
- limit: The line is full. What does the service do with the next payment?
  - waits: It keeps the payment until the line has room.
  - refuses: It refuses the payment at once, and no money moves.
  - removes-oldest: It removes the oldest request from the line.
  - Reason: A refusal before the debit is fast and true. A payment that waits gets a late reply again.
- reads-first: Balance reads fill the line. Which request does the service refuse?
  - a-read: A balance read.
  - a-payment: A payment.
  - none: None: a payment always has room.
  - Reason: The line has one limit for all requests. It does not know that a payment is more important than a read.

## Fields

- status: 503 says that the service cannot do the request now.
- Retry-After: The service sets this wait time. The app sends no new request before it ends. Different wait times keep the apps from a return at the same time.
