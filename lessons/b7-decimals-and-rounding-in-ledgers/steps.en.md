# Decimals and rounding in ledgers

## stakes: 2 000 000 postings, each correct to the nearest cent

Each of 2 000 000 fee postings lost 0.004 EUR. Together they became a break of 8 000.00 EUR (MF-33).

Each exact fee was 0.254 EUR. Each posting was 0.25 EUR: correct to the nearest cent.

## round-each: The naive design: round each fee

A provider takes a fee of 2% from each payment. The fee service computes each fee, rounds it to the cent and tells the ledger to post it. The first payment is 100.00 EUR, so fee-1 is 2.00 EUR.

## good-day: On a good day, each fee is a whole number of cents

fee-2 and fee-3 are 2.00 EUR also. The ledger holds 6.00 EUR and sends this total to the reconciler. By the contract, the fee of a day is 2% of the total: 6.00 EUR also. The sum of the parts equals the whole.

## fee-rounds: A fee of 0.254 EUR becomes 0.25 EUR

On a second day, each payment is 12.70 EUR. The exact fee is 0.254 EUR. The ledger holds whole minor units: for EUR, cents. So the service rounds fee-1 to 0.25 EUR. 0.004 EUR is lost.

## two-more: Each posting is correct to the nearest cent

The ledger posts 0.25 EUR for fee-1. fee-2 and fee-3 are 0.254 EUR also: 2 more postings of 0.25 EUR. After fee-2, the ledger holds 0.50 EUR. But 2% of 25.40 EUR is 0.508 EUR: 0.51 EUR.

## cent-missing: 0.01 EUR is missing

After fee-3, the ledger holds 0.75 EUR. By the contract, 2% of 38.10 EUR is 0.762 EUR: 0.76 EUR. The reconciler records a break of 0.01 EUR. This breaks "The sum of the parts equals the whole". But each posting is correct to the nearest cent (MF-33).

## money-type: The fix: whole minor units, never a float

A money amount is a whole number of minor units with its currency code, or a fixed-scale decimal. It is never a binary float (lesson B2). A rate and a quantity are different types, each with its own digits.

## exact-fees: The service keeps each exact fee

The fee service records each exact fee in minor units, with its fraction: 25.4. It does not round the 3 fees, and the ledger posts nothing. Their total is 0.762 EUR.

## round-once: The rounding policy names the point and the mode

The contract names 2 things, and the rounding policy of the product records them for each calculation. The rounding point: the total of the day. The rounding mode: half-up, which rounds a half away from zero. So the service rounds one time: 0.762 EUR becomes 0.76 EUR.

## last-cent: Largest remainder: fee-1 gets the last cent

The service allocates 0.76 EUR to the 3 fees. Each first gets its part with the fraction removed: 0.25 EUR. 0.01 EUR remains. It goes to the largest remainder. The 3 remainders are equal, so the first fee gets it. Or post it to a named rounding account.

## parts-sum: The parts sum to the whole

The ledger gets 3 postings: 0.26, 0.25 and 0.25 EUR. They sum to 0.76 EUR, and the reconciler finds no break. The cost: a fee is final only after the rounding point.

## alt-half-even: Alternative: the rounding mode half-even

On a third day, 4 fees each end in a half: 0.005, 0.015, 0.025 and 0.035 EUR. Half-up posts 0.01, 0.02, 0.03 and 0.04 EUR. Half-even rounds a half to the nearest even digit, so the halves do not all go up.

## alt-one-cent: The 2 modes differ by 0.02 EUR

Half-even gives 0.00, 0.02, 0.02 and 0.04 EUR: 0.08 EUR, and no posting for 0.00 EUR. Half-up gives 0.10 EUR. The modes differ only on a half. Open Compare: the reconciler rounds half-even, so it records a break for half-up (MF-48). No mode is the correct one. Use the mode that the contract names.

## float-boundary: A float at a boundary loses 0.01 EUR

A client sends each payment of 19.99 EUR as a JSON number. The receiver reads a binary float and multiplies by 100: 1998.9999999999998. Its code removes the fraction: 1 998 minor units. Each of the 3 payments loses 0.01 EUR (MF-46). So the fix needs a string or whole minor units at each boundary.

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

A fee of 0.025 EUR rounds to 0.03 EUR. Its refund is −0.025 EUR. Some functions round each half toward the larger number: −0.02 EUR. Then 0.01 EUR remains. This breaks "A charge plus its refund equals zero" (MF-54). The money type rounds the amount without its sign, and then sets the sign.

## when-not: When not to round at the total of a day

- The customer must see the final fee with each payment: round each fee, and name that point in the contract.
- 0.3% of 1.00 EUR rounds to 0.00 EUR: set a minimum fee (MF-53).
- Interest for each day: round at the posting, not each day (MF-50).
- Java and Kotlin only: make a decimal from a string, not from a float (MF-47).

## currency-digits: Not each currency has 2 minor digits

ISO 4217 gives the minor digits of each currency: JPY has 0, EUR has 2 and KWD has 3. So 1 000 minor units is 1 000 JPY, 10.00 EUR or 1.000 KWD (MF-34). Send an amount as a string or as whole minor units, with the currency code beside it.

## audit: What an auditor can check

An auditor can compute the whole again from the exact fees and compare it with the postings. Record each remainder and the fee that got it. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME).

## decide-split: Decide: 0.05 EUR for 2 partners

2 partners share a fee of 0.05 EUR in the ratio 70 to 30. The exact parts are 0.035 and 0.015 EUR. Round each part, or allocate? Allocate: 0.04 and 0.01 EUR. Rounded parts give 0.04 and 0.02 EUR: 0.06 EUR from 0.05 EUR. State who gets the last cent.

## decide-interest: Decide: interest for each day

An account holds 1 000.00 EUR. The rate is 2% for a year of 365 days: about 0.055 EUR for 1 day. The contract pays after 30 days. Round each day, or keep the exact amounts? Keep them: 30 days give 1.64 EUR. Rounded days give 0.05 EUR 30 times: 1.50 EUR (MF-50).

## decide-new-currency: Decide: an API for JPY and KWD

Your API sends the amount 10.5 as a JSON number, and each client reads it as EUR. Now you add JPY and KWD. Keep the number, or send minor units as a string with the currency code? Send the string and the code. Many clients read a JSON number as a float (MF-46).

## decide-two-modes: Decide: 2 services, 2 rounding modes

Your fee service rounds half-up. The statement of a partner uses half-even. On some days, the totals differ by 0.01 EUR. Set a tolerance of 0.01 EUR, or use one mode in both? Use the mode that the contract names. The tolerance also hides a real break of 0.01 EUR (lesson G1).

## Outcomes

- explain-rounded-parts: Explain how a rounding of each fee makes a break with no wrong posting.
- name-the-policy: Name the 2 things that a rounding policy states.
- allocate-remainder: Allocate an amount so that the parts sum to the whole.
- compare-modes: State when half-up and half-even differ.
- explain-float: Explain how a binary float loses a cent at a boundary.
- weigh-costs: Name the costs of one rounding policy.
- read-minor-digits: Find the minor digits of a currency before you send an amount.
- name-the-evidence: Name the evidence that shows where each remainder went.

## Predict

- fee-rounds: A day has 3 payments of 12.70 EUR. The contract fee is 0.76 EUR. What does the ledger hold after 3 rounded fees?
  - less: 0.75 EUR: 0.01 EUR is missing.
  - equal: 0.76 EUR: each posting is correct.
  - more: 0.78 EUR: each fee rounds up.
  - Reason: Each fee of 0.254 EUR rounds down to 0.25 EUR. The 3 roundings lose 0.012 EUR.
- exact-fees: The policy rounds the total, 0.762 EUR, to 0.76 EUR. What does the service post for the 3 fees?
  - none: 0.25 EUR for each fee: 0.01 EUR is in no posting.
  - any: 0.26 EUR for one fee, which the service selects.
  - first: 0.26 EUR for fee-1, and 0.25 EUR for the others.
  - Reason: The policy names the order, so each service gives the same 3 postings.
- alt-half-even: The 4 exact fees are 0.08 EUR together, and half-up posts 0.10 EUR. What does half-even post?
  - same: 0.10 EUR: the 2 modes round a half the same way.
  - even: 0.08 EUR: 2 fees go down, and 2 go up.
  - Reason: 0.005 and 0.025 EUR go down. 0.015 and 0.035 EUR go up.
