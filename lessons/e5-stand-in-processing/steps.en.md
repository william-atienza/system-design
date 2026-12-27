# Stand-in processing

## stakes: Core banking is down, and cards must still pay

Core banking is down for 30 minutes. The issuing bank (the cardholder's bank) can approve each payment with no limit. Then one account ends 110.00 EUR below zero.

On a good day, the account has 200.00 EUR. Core banking approves 120.00 EUR, refuses a second 120.00 EUR, then approves 40.00 and 30.00 EUR. The balance is 10.00 EUR.

## no-reply: The naive design: no reply, so refuse

Now core banking is down. The debit of payment 1 gets no reply. The timer runs out, and the circuit breaker opens (lesson E1). The service refuses the payment. The outcome of the debit is unknown (lesson A2).

## all-refused: The terminal counts 4 refused payments

The breaker is open, so the service refuses payments 2, 3 and 4 immediately. The 4 payments are 310.00 EUR. On a good day, core banking approves 190.00 EUR of them. Core banking comes back, and the service sends a `reverse` for payment 1. The balance stays 200.00 EUR.

## fail-open: The rule "refuse" fails open

A fault changes the rule: with no reply, the service approves. It approves all 4 payments, 310.00 EUR, with no limit and no stand-in log. The issuing bank agreed to risk 150.00 EUR for one account. This breaks "Stand-in exposure never exceeds the agreed limit".

## below-zero: The account is 110.00 EUR below zero

Core banking is back. An approval binds the issuing bank, so core banking posts all 4 payments. The balance is −110.00 EUR. A longer fault can give a larger loss.

## stand-in: The fix: a stand-in service decides

Core banking is down. A stand-in service decides in its place. The issuing bank (the cardholder's bank) agreed the limits before the fault.

## in-limit: Payment 1 fits the limits

The stand-in service does not know the balance. It has 2 limits: 150.00 EUR for each account and 1 000.00 EUR for all accounts. The service adds 120.00 EUR to the used amount, writes the approval to the stand-in log, then approves.

## limit-reached: The limit refuses 120.00 and 40.00 EUR

120.00 + 120.00 EUR is more than 150.00 EUR, so the stand-in service refuses payment 2. It refuses payment 3 also: 120.00 + 40.00 EUR.

## fits: 30.00 EUR fits

120.00 + 30.00 EUR is not more than 150.00 EUR, so the stand-in service approves payment 4. The used amount is 150.00 EUR. This approval is like a hold (lesson B5): core banking posts the money later.

## replay: Core banking is back: replay the log

A ping gets a reply. The breaker stays half-open: live payments wait. The stand-in service replays the log in order. Each row has the idempotency key of its payment (lesson B1), so core banking posts it one time. The balance is 50.00 EUR.

## live-first: Alternative: live payments first

Here the breaker closes when a ping gets its reply. The stand-in service approves payment 1 and refuses payment 2, as in the fix.

## live-return: Core banking is back before the replay

The log has 2 approvals, 150.00 EUR. Core banking is back, and its balance is 200.00 EUR. Next, the terminal sends a live payment of 200.00 EUR.

## old-balance: Core banking approves 200.00 EUR on an old balance

Core banking compares the live payment with its old balance and approves. The balance is 0.00 EUR. Then the replay posts 120.00 and 30.00 EUR. The balance is −150.00 EUR. No invariant breaks: the exposure is 150.00 EUR, and that is the limit.

## options: 4 designs for the time when core banking is down

| Design          | Pro                 | Con                  |
| --------------- | ------------------- | -------------------- |
| Refuse all      | No loss             | Each payment fails   |
| Approve all     | No refused payment  | No limit on the loss |
| Stand-in limits | A limit on the loss | 2 stores, 1 replay   |
| Balance copy    | It knows a balance  | The copy can be old  |

Examples of stand-in: Mastercard Stand-In Authorization and Visa Stand-In Processing (verify with SME).

## live-waits: The fix: live payments wait

This run has the same live payment. In the fix, it waits: the breaker stays half-open until the replay ends. Here it waits a short time. In practice, the stand-in service continues to decide until the replay ends (verify with SME).

## same-return: The breaker is half-open

Core banking is back. Next, the terminal sends the same live payment of 200.00 EUR.

## live-refused: After the replay, core banking refuses 200.00 EUR

The replay posts 120.00 and 30.00 EUR, and the balance is 50.00 EUR. Then the breaker closes, and core banking refuses the live payment.

## costs: What stand-in costs

Indicative (verify with SME).

| Dimension    | Stand-in with limits                                                 |
| ------------ | -------------------------------------------------------------------- |
| Risk         | The issuing bank can lose the limit in each period, such as each day |
| Availability | The 2 stores must stay up                                            |
| Latency      | A live payment waits for the replay                                  |
| Operations   | Set the used amount to zero at the start of each period              |

## when-not: When not to use stand-in

- An instant credit transfer needs its own, stricter rules (verify with SME). The payer's bank cannot take it back if the payee's bank refuses. This lesson shows card payments.
- One limit in 2 regions: each region counts only its own approvals (lesson G4).
- A class of payment with no agreed limit: each limit is a risk decision.

## audit: What an auditor can check

The stand-in log shows each approval and its one posting. If stand-in skips a fraud check, it must record this (MF-82). A record does not replace a sanctions check (verify with SME). DORA (EU) applies from 2025-01-17. Under it, a bank must have plans for an outage of its systems and test them (verify with SME).

## decide-no-limit: Decide: no refused payment

Your limit is 150.00 EUR for each account. The business wants no refused payment while core banking is down. Approve all, or keep a limit? Keep a limit. It is the largest loss that the issuing bank accepts for one account in one period.

## decide-return: Decide: core banking is back

The stand-in log has approvals that are not posted. Send live payments to core banking immediately, or first replay the log? First replay the log. Before the replay, core banking reads an old balance.

## decide-low-balance: Decide: the balance is too low

The replay sends an approval of 120.00 EUR, and the balance is lower. Refuse it, or post it? Post it (verify with SME). The approval binds the issuing bank.

## decide-stores: Decide: the place of the stores

Your limits and your log are tables in the core banking database. Keep them there, or move them? Move them. Stand-in works only when core banking is down, so its stores must not fail with it.

## Designs

- stand-in-live-first: live payments before the replay
- stand-in-replay-first: the replay before live payments

## Outcomes

- explain-fail-open: Explain the loss that a rule causes when it fails open.
- apply-limits: Decide a card payment with a stand-in limit.
- explain-replay: Explain how the replay posts each approval one time.
- explain-return-risk: Explain why live payments wait for the replay.
- select-degraded-design: Select a design for a time with no core banking.

## Predict

- fail-open: Core banking gets 4 approved payments, 310.00 EUR. The balance is 200.00 EUR. What does core banking do?
  - refuses-all: It refuses all 4 payments.
  - posts-some: It posts payments until the balance is zero.
  - posts-all: It posts all 4 payments.
  - Reason: An approval binds the issuing bank.
- limit-reached: Payment 4 is 30.00 EUR. What does the stand-in service do?
  - refuses: It refuses the payment.
  - approves: It approves the payment.
  - Reason: 120.00 + 30.00 EUR is 150.00 EUR, and that is the limit.
- live-return: What does core banking do with the live payment of 200.00 EUR?
  - approves: It approves the payment.
  - refuses: It refuses the payment.
  - waits: It waits for the replay.
  - Reason: Core banking does not have the 2 approvals.
