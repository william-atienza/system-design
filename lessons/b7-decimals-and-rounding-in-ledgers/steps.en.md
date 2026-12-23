# Decimals and rounding in ledgers

## stakes: 2 000 000 postings, each correct to the nearest cent

A provider posted 2 000 000 fees. Each exact fee was 0.254 EUR, and each posting was 0.25 EUR. Each posting lost 0.004 EUR. The break was 8 000.00 EUR (MF-33).

## round-each: The naive design: round each fee

A provider takes a fee of 2% from each payment. The fee service rounds each fee to the cent, and the ledger posts it. The first payment is 100.00 EUR, so fee-1 is 2.00 EUR.

## good-day: On a good day, each fee is a whole number of cents

After 3 payments, the ledger holds 6.00 EUR. By the contract, the fee of a day is 2% of the total: 6.00 EUR also. The sum of the parts equals the whole.

## fee-rounds: A fee of 0.254 EUR becomes 0.25 EUR

On a second day, each payment is 12.70 EUR. The exact fee is 0.254 EUR. The ledger holds whole minor units: for EUR, cents. So the service rounds fee-1 to 0.25 EUR.

## two-more: Each posting is correct to the nearest cent

The service rounds fee-2 to 0.25 EUR also. The ledger holds 0.50 EUR. By the contract, 2% of 25.40 EUR is 0.508 EUR: 0.51 EUR.

## cent-missing: 0.01 EUR is missing

The service rounds fee-3 to 0.25 EUR, so the ledger holds 0.75 EUR. By the contract, 2% of 38.10 EUR is 0.762 EUR: 0.76 EUR. The reconciler records a break of 0.01 EUR (MF-33).

## money-type: The fix: whole minor units, never a float

The ledger posts a whole number of minor units with a currency code. An amount before its rounding, such as 0.254 EUR, is a fixed-scale decimal. That is a whole number and a fixed count of decimals. Neither is a binary float (lesson B2). A rate is a different type.

## exact-fees: The service keeps each exact fee

The day has the same 3 payments of 12.70 EUR. The fee service records each exact fee, 0.254 EUR, and does not round it. The total of the 3 exact fees is 0.762 EUR.

## round-once: The rounding policy: one point, one mode

The rounding policy states 3 things: the rounding point, the rounding mode and the tie rule. The point is the total of the day. The mode is half-up, which rounds a half away from zero. So 0.762 EUR becomes 0.76 EUR. Each fee first gets 0.25 EUR, and 0.01 EUR remains.

## last-cent: Largest remainder: fee-1 gets the last cent

The service allocates the last 0.01 EUR to the fee with the largest remainder. Here the 3 remainders are equal: 0.004 EUR. The tie rule says that the first fee gets it. So fee-1 changes from 0.25 EUR to 0.26 EUR.

## parts-sum: The parts sum to the whole

The ledger posts each amount of the Fee service table as one entry: 0.26, 0.25 and 0.25 EUR. The 3 entries sum to 0.76 EUR, which is the whole. The reconciler finds no break.

## alt-half-even: Alternative: the rounding mode half-even

On a third day, 4 fees each end in a half: 0.005, 0.015, 0.025 and 0.035 EUR. Half-up rounds each one up: 0.10 EUR. Half-even rounds a half to the nearest even digit.

## alt-two-cents: The 2 modes differ by 0.02 EUR

Half-even gives 0.00, 0.02, 0.02 and 0.04 EUR: 0.08 EUR. The modes differ only on a half. Open Compare: the reconciler rounds half-even, so it records a break for half-up (MF-48). Neither mode is wrong. Use the mode that the contract names.

## float-boundary: A float at a boundary loses 0.01 EUR each time

A client sends 2 payments of 19.99 EUR as JSON numbers. The receiver reads each one as a binary float and multiplies it by 100. The result is 1998.9999999999998 minor units. The table shows it in EUR: 19.989999. The receiver removes the fraction: 1 998 minor units, or 19.98 EUR (MF-46). So send a string or whole minor units.

## costs: What minor units and one rounding policy cost

Indicative (verify with SME).

| Dimension   | Minor units and one rounding policy               |
| ----------- | ------------------------------------------------- |
| Consistency | The parts sum to the whole; one mode for all      |
| Latency     | A fee is final only after the rounding point      |
| Storage     | Exact amounts with more digits, until the posting |
| Operations  | A rounding policy; tests for each currency        |
| Failure     | A float or an unknown currency is an error        |

## refund: A refund must round as its charge does

A fee of 0.025 EUR rounds to 0.03 EUR. Some functions round each half toward the larger number. So the refund, −0.025 EUR, becomes −0.02 EUR, and 0.01 EUR remains (MF-54). Round the amount without its sign, and then set the sign.

## when-not: When not to round at the total of a day

- The customer must see the final fee with each payment: round each fee, and name that point in the contract.
- 0.3% of 1.00 EUR rounds to 0.00 EUR: set a minimum fee (MF-53).
- Interest for each day: round at the posting, not each day (MF-50).

## currency-digits: Some currencies do not have 2 minor digits

ISO 4217 gives the minor digits of each currency: JPY has 0, EUR has 2 and KWD has 3. So 1 000 minor units is 1 000 JPY, 10.00 EUR or 1.000 KWD (MF-34). Always send the currency code with the amount.

## audit: What an auditor can check

An auditor can compute the whole again from the exact fees and compare it with the postings. Record which fee got the remainder. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME).

## decide-split: Decide: 0.05 EUR for 2 partners

2 partners share a fee of 0.05 EUR in the ratio 70 to 30. The exact parts are 0.035 and 0.015 EUR. Round each part, or allocate? Allocate: 0.04 and 0.01 EUR. Rounded parts give 0.04 and 0.02 EUR: 0.06 EUR from 0.05 EUR.

## decide-interest: Decide: interest for each day

An account holds 1 000.00 EUR. The rate is 2% for a year of 365 days: about 0.055 EUR for 1 day. The contract pays after 30 days. Round each day, or keep the exact amounts? Keep them: 30 days give 1.64 EUR. Rounded days give 1.50 EUR (MF-50).

## decide-new-currency: Decide: an API for JPY and KWD

Your API sends 10.5 as a JSON number, and each client reads it as EUR. Now you add JPY and KWD. Keep the number, or send minor units as a string with the currency code? Send the string and the code: many clients read a JSON number as a float (MF-46).

## Outcomes

- explain-rounded-parts: Explain how a break occurs when each posting is correct to the cent.
- name-the-policy: Name the 3 things that a rounding policy states.
- allocate-remainder: Allocate an amount so that the parts sum to the whole.
- compare-modes: State when half-up and half-even differ.
- explain-float: Explain how a binary float loses a cent at a boundary.
- weigh-costs: Name the costs of one rounding policy.
- read-minor-digits: Find the minor digits of a currency before you send an amount.
- name-the-evidence: Name the evidence that shows where each remainder went.

## Predict

- fee-rounds: A day has 3 payments of 12.70 EUR. The contract fee is 0.76 EUR. What does the ledger hold?
  - less: 0.75 EUR: 0.01 EUR is missing.
  - equal: 0.76 EUR: each posting is correct.
  - more: 0.78 EUR: each fee rounds up.
  - Reason: Each fee of 0.254 EUR rounds down to 0.25 EUR.
- round-once: Each of the 3 fees has 0.25 EUR, and the total is 0.76 EUR. What does the service post for the 3 fees?
  - none: 0.25 EUR for each fee: 0.01 EUR is in no posting.
  - any: 0.26 EUR for one fee, which the service selects.
  - first: 0.26 EUR for fee-1, and 0.25 EUR for the others.
  - Reason: The policy has a tie rule, so each service gives the same 3 postings.
- alt-half-even: The 4 exact fees are 0.08 EUR together, and half-up posts 0.10 EUR. What does half-even post?
  - same: 0.10 EUR: the 2 modes round a half the same way.
  - even: 0.08 EUR: 2 fees go down, and 2 go up.
  - down: 0.06 EUR: each fee goes down.
  - Reason: 0.005 and 0.025 EUR go down. 0.015 and 0.035 EUR go up.
