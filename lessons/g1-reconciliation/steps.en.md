# Reconciliation

## stakes: A second charge that the ledger does not show

A payment processor can take 120.00 EUR twice. The ledger shows one payment.

The payments service collects three payments through the processor. Each posting debits the clearing account: money that the processor owes.

## good-day: The naive design: match with a tolerance

The processor sends a statement: one line for each payment. The reconciler matches each line to its posting. A difference of up to 1.00 EUR still matches: the tolerance. The clearing account returns to zero.

## three-faults: A day with three faults

A fault makes the processor take 119.50 EUR for payment 1, not 120.00 EUR. Payment 2 gets there a day late, and payment 3 twice. The reconciler posts line 1 of the statement: 119.50 EUR.

## hidden: The tolerance hides 0.50 EUR

0.50 EUR is below the tolerance, so the reconciler records nothing. The 0.50 EUR stays in the clearing account (MF-40). This breaks "No unexplained money in clearing or suspense". It records the other two faults.

## zero-tolerance: The fix: zero tolerance

The same day runs again, with the same three faults. Now the tolerance is zero. The statement arrives, and the reconciler posts line 1: 119.50 EUR.

## mismatch: A difference becomes a break

The amounts differ. The reconciler records a break: a difference that a person must resolve. Its class is amount mismatch (verify with SME), for 0.50 EUR. Then line 2 matches payment 3.

## duplicate: A second line for one payment

The reconciler puts the second 120.00 EUR in the suspense account, which holds money that no posting explains. It records a break: duplicate (verify with SME), 120.00 EUR. The customer paid twice.

## day-1-close: Day 1 ends: payment 2 has no line

Payment 2 has a posting and no line. The reconciler records a break: missing in statement (verify with SME), 120.00 EUR. The day-2 statement has the line, and the reconciler posts it.

## cleared: The late line clears the break

Only the day differs. The reconciler changes the class to timing difference (verify with SME) and clears the break. The row stays. Two breaks are still open: 0.50 EUR and 120.00 EUR.

## alt-no-reconciliation: Alternative: no reconciliation

The service trusts its own ledger, and no one reads the statement. No fault gets a record. The clearing account never returns to zero: 360.00 EUR stays there (MF-40).

## alt-gross-settlement: Alternative: gross settlement

Here the processor charges 1.00 EUR for each payment. Net settlement: one line pays 119.00 EUR. Gross settlement: one line pays 120.00 EUR, and a second line charges the fee (MF-39). These words say how the processor takes its fee, not how banks settle.

## costs: What reconciliation costs

Indicative (verify with SME).

| Dimension   | Reconciliation with zero tolerance      |
| ----------- | --------------------------------------- |
| Consistency | It finds a difference; it prevents none |
| Latency     | One day late; two days for a late line  |
| Cost        | One comparison for each statement line  |
| Operations  | A person must resolve each open break   |
| Failure     | With no statement, the day has no check |

## when-not: When not to use reconciliation

- To stop a second charge before money moves: use an idempotency key (lesson B1).
- To learn the outcome of one payment now: send an inquiry (lesson A2).
- When no second record exists: a ledger compared with its own copy shows no difference.

## evidence: What an auditor can check

An auditor reads the breaks table. Each row has a payment reference, a class, an amount and a resolution: open or cleared. A cleared row stays in the table.

## rules: The rules behind this design

A daily reconciliation of customer money is commonly mapped to rules that protect customer money (verify with SME). This is teaching material, not legal advice.

## decide-small-tolerance: Decide: a small tolerance

Each day, 2,000 lines differ by 0.01 EUR. Keep zero tolerance, or accept 0.05 EUR to save work? Keep zero: 0.05 EUR on 2,000 lines can hide 100.00 EUR a day. Find the cause of the 0.01 EUR.

## decide-no-line: Decide: a payment with no line

A payment of 120.00 EUR has no line at the end of day 1. Reverse its posting now, or keep the break open for one day? Keep it open: a late line clears it. After a reversal, the late line makes a second break.

## decide-no-reply: Decide: a payment with no reply

A customer pays 120.00 EUR, and the app gets no reply. Support must give the outcome in one hour. Send an inquiry, or use the next reconciliation? Do not use reconciliation: it is a day late. Send an inquiry (lesson A2).

## Outcomes

- explain-tolerance-risk: Explain how a tolerance hides a real difference.
- describe-matching: Describe how a reconciler matches a statement line to a posting.
- name-break-classes: Name four classes of break and the cause of each.
- tell-late-from-missing: Tell a late line from a payment that the processor did not pay.
- compare-alternatives: Compare the fix with no reconciliation and with gross settlement.
- weigh-costs: Name the costs of reconciliation.
- name-the-limits: Name three problems that reconciliation does not solve.
- name-the-evidence: Name the record that shows what the reconciler found.

## Predict

- three-faults: Line 1 is 0.50 EUR less than its posting. The tolerance is 1.00 EUR. What does the reconciler do?
  - matches: It matches the line and records nothing.
  - records-break: It records a break of 0.50 EUR.
  - holds-line: It holds the line for a person.
  - Reason: 0.50 EUR is below the tolerance, so the line matches. No record shows the difference.
- mismatch: Line 3 names payment 3 again, for 120.00 EUR. What does the reconciler do?
  - matches-again: It matches the line to payment 3 again.
  - holds-money: It holds the money in a separate account and records a break.
  - drops-line: It drops the line and posts nothing.
  - Reason: One posting can match one line. The second 120.00 EUR is real money with no posting.
- day-1-close: The late line agrees with payment 2. What happens to the break?
  - stays-open: It stays open until a person closes it.
  - cleared: The reconciler clears it as a timing difference.
  - deleted: The reconciler deletes the row.
  - Reason: The amounts agree, and only the day differs. The reconciler clears the break and keeps the row.
