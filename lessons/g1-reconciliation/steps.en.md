# Reconciliation

## stakes: A second charge that the ledger does not show

A payment processor can charge 120.00 EUR twice. The ledger shows 1 payment.

The payments service collects 3 payments through the processor. Each posting debits the clearing account: money that the processor owes.

## good-day: The naive design: match with a tolerance

The processor sends a statement: one line for each payment. The reconciler is a job that matches each line to its posting. A difference up to the tolerance, 1.00 EUR, still matches. When all lines match, the clearing account returns to zero.

## three-faults: A day with 3 faults

The processor pays 119.50 EUR for payment 1, not 120.00 EUR. Payment 2 reaches the processor a day late, and payment 3 reaches it twice. The reconciler posts line 1: 119.50 EUR.

## hidden: The tolerance hides 0.50 EUR

The reconciler matches line 1 and records nothing: 0.50 EUR is below the tolerance. The 0.50 EUR stays in the clearing account (MF-40). This breaks "No unexplained money in clearing or suspense". Then the reconciler records the duplicate and the late line.

## zero-tolerance: The fix: zero tolerance

The day has 3 faults. The processor pays 119.50 EUR for payment 1, not 120.00 EUR. Payment 2 reaches it a day late, and payment 3 reaches it twice. The tolerance is zero. The reconciler posts line 1: 119.50 EUR.

## mismatch: A difference becomes a break

The reconciler records a break: a difference that it cannot match. Its class is amount mismatch, "amount" in the table, for 0.50 EUR. Then line 2 matches payment 3.

## duplicate: A second line for one payment

The reconciler posts the second 120.00 EUR to the suspense account, which holds money that no posting explains. It records a break: duplicate, "twice" in the table, 120.00 EUR.

## day-1-close: Day 1 ends: payment 2 has no line

Payment 2 has a posting and no line. The reconciler records a break: missing in statement, "no-line" in the table, 120.00 EUR.

## late-line: Day 2: the late line arrives

Payment 2 reaches the processor a day late. The day-2 statement has a line for it, and the reconciler posts 120.00 EUR.

## cleared: The late line clears the break

The reconciler changes the class to timing difference, "late" in the table (verify with SME), and clears the break. The row stays. Still open: 2 breaks, 0.50 EUR and 120.00 EUR.

## alt-no-reconciliation: Alternative: no reconciliation

The service trusts its own ledger, and no one reads the statement. No fault gets a record. The clearing account never returns to zero: 360.00 EUR stays there (MF-40).

## alt-gross-settlement: Alternative: gross settlement

Here the processor charges 1.00 EUR for each payment. In net settlement, one line pays 119.00 EUR: a reconciler that expects 120.00 EUR records a break (MF-39). In gross settlement, one line pays 120.00 EUR, and a second line charges the fee. Here, net and gross say how the processor takes its fee, not how banks settle.

## costs: What reconciliation costs

Indicative (verify with SME).

| Dimension   | Reconciliation with zero tolerance      |
| ----------- | --------------------------------------- |
| Consistency | It finds a difference; it prevents none |
| Latency     | A day late; a late line clears on day 2 |
| Cost        | One comparison for each statement line  |
| Operations  | A person must resolve each open break   |
| Failure     | With no statement, the day has no check |

## when-not: When not to use reconciliation

- To stop a second charge before money moves: use an idempotency key (lesson B1).
- To learn the outcome of one payment now: send an inquiry (lesson A2).
- When no second record exists: a ledger compared with its own copy shows no difference.

## evidence: What an auditor can check

An auditor reads the breaks table. Each row has a payment reference, a status and an amount. An hourglass marks an open break, and a tick marks a cleared break.

## rules: The rules behind this design

A daily reconciliation is commonly mapped to rules for the safeguarding of customer money (verify with SME). Some firms keep a small tolerance and post each difference to a write-off account (verify with SME).

## decide-small-tolerance: Decide: a small tolerance

Each day, 2 000 lines differ by 0.01 EUR. Keep zero tolerance, or accept 0.05 EUR to save work? Keep zero: 0.05 EUR on 2 000 lines can hide 100.00 EUR a day. Find the cause of the 0.01 EUR.

## decide-no-line: Decide: a payment with no line

A payment has no line at the end of day 1. Reverse its posting now, or keep the break open for 1 day? Keep it open: a late line clears it. After a reversal, the late line makes a second break.

## decide-no-reply: Decide: a payment with no reply

A customer pays 120.00 EUR, and the app gets no reply. Support must give the outcome in 1 hour. Send an inquiry, or use the next reconciliation? Send an inquiry (lesson A2). Reconciliation is a day late.

## Outcomes

- explain-tolerance-risk: Explain how a tolerance hides a real difference.
- describe-matching: Describe how a reconciler matches a statement line to a posting.
- name-break-classes: Name 4 classes of break and the cause of each.
- tell-late-from-missing: Tell a late line from a payment that the processor did not pay.
- compare-alternatives: Compare the fix with no reconciliation and with gross settlement.
- weigh-costs: Name the costs of reconciliation.
- name-the-limits: Name 3 problems that reconciliation does not solve.
- name-the-evidence: Name the record that shows what the reconciler found.

## Predict

- three-faults: Line 1 is 0.50 EUR less than its posting. The tolerance is 1.00 EUR. What does the reconciler do?
  - matches: It matches the line and records nothing.
  - records-break: It records a break of 0.50 EUR.
  - holds-line: It holds the line for a person.
  - Reason: 0.50 EUR is below the tolerance, so the line matches. No record shows the difference.
- zero-tolerance: Line 1 is again 0.50 EUR less than its posting. Now the tolerance is zero. What does the reconciler do?
  - no-record: It records nothing: the amount is small.
  - records-break: It records a break of 0.50 EUR.
  - reverses: It reverses the posting of line 1.
  - Reason: With zero tolerance, each difference is a break. The 0.50 EUR now has a record.
- late-line: The late line agrees with payment 2. How many breaks stay open?
  - none: 0 breaks. The late line was the last fault.
  - one: 1 break: the duplicate.
  - two: 2 breaks: the 0.50 EUR and the duplicate.
  - Reason: The reconciler clears only the late break. The breaks of 0.50 EUR and 120.00 EUR stay open.
