# Active-active regions

## stakes: Two regions debit one balance

2 regions can each approve a payment of 300.00 EUR from an account with 500.00 EUR.

Each region saw only its own payment.

## two-regions: The naive design: the nearest region posts

Each region takes payments, and the router sends a payment to the nearest region. The region posts it and replies. It sends a copy to the other region 150 ms later.

## first-debit: Region A posts the first payment

The account acc-1 has 500.00 EUR. Region A posts pay-1 of 300.00 EUR, and the balance is 200.00 EUR. The copy for region B is not there yet. Next, pay-2 of 300.00 EUR comes, 100 ms after pay-1, nearest to region B.

## second-debit: Region B posts the second payment

Region B does not have pay-1: a copy needs 190 ms. So it reads 500.00 EUR and posts pay-2. The app shows "Paid" for the 2 payments. 600.00 EUR left an account that had 500.00 EUR. This breaks "No account is below zero".

## overdrawn: The copies arrive: 100.00 EUR below zero

Each region gets the copy of the other payment. Each region then shows −100.00 EUR. No fault occurred: each region is correct alone, and the 2 are wrong together.

## home: The fix: one home region for each account

Each account has one home region. Only the home region posts its debits. The home region of acc-1 is region A, and region A posts pay-1.

## sent-home: The home region rejects pay-2

pay-2 comes nearest to region B. The router sends it to region A, the home region of acc-1. Region A has pay-1, so the balance is 200.00 EUR. It rejects pay-2.

## rejected: The app gets "no"

The router replies "no" to the app. The customer of pay-2 waits 160 ms. The nearest region needs 80 ms. Region B gets the copy of pay-1, so each region shows 200.00 EUR.

## alt-one-writer: Alternative: one region takes all payments

Region A is the primary, and region B gets copies (lesson G3). No 2 regions debit one balance. But region B takes no payment before a failover. The scene still shows the home regions.

## alt-split-limit: Alternative: a part of the balance for each region

Give each region a part of the balance, such as 250.00 EUR each. A region approves a payment only from its part. Each region decides alone, and the sum is safe. But a region can refuse a payment that the account can pay. The scene still shows the home regions.

## home-down: The home region is down

Here region A is down, and each payment is 200.00 EUR. The router sends pay-1 and pay-2 to region A, the home region of acc-1. No reply comes.

## no-reply: The app retries, and no reply comes

Region B posts pay-3 for acc-2, its own account. The app retries pay-1 and pay-2. The router sends them to region A again, and no reply comes. Region B sends its copy again until region A is up.

## unknown: The payments of acc-1 are unknown

After 1 500 ms with no reply, the payments of acc-1 are unknown in the app (lesson A2). This breaks "Each payment has a reply on time". No account is below zero. To move acc-1 to region B is a failover (lesson G3).

## costs: The nearest region or the home region

Indicative, from the runs of this model (verify with SME).

| Design  | 2 payments | pay-2 waits |
| ------- | ---------- | ----------- |
| Nearest | 2 paid     | 80 ms       |
| Home    | 1 paid     | 160 ms      |

Nearest: the account is 100.00 EUR below zero. Home: a region that is down stops its accounts.

## when-not: When not to use home regions

- Customers of one account pay from far regions: each payment has the longer path.
- Payments must continue when a region is down: you then need a failover with a fence (lesson G3).
- The data is not money, and a wrong value does no harm: each region can then write (lesson A5).

## audit: What an auditor can check

Keep the home region of each account, and each change of it. Keep the result of each test with a region down. After such a test, reconcile the 2 regions (lesson G1). This evidence is commonly mapped to DORA, Articles 11 and 12 (verify with SME).

## decide-debit: Decide: where a debit is posted

You have 2 regions, and a customer can pay from each. Does the nearest region post a debit, or the home region? The home region. 2 regions that decide alone can approve more than the balance.

## decide-home-down: Decide: the home region is down

The home region of an account is down. Does the other region post its payments at once, or do they wait? They wait. The other region can lack the last payments. Do a failover with a fence first (lesson G3).

## decide-read: Decide: where the balance is read

The app shows the balance on a screen. No payment uses this number. Does the nearest region reply, or the home region? The nearest region. The number can be old, so do not use it for a debit (lesson C2).

## Outcomes

- explain-two-debits: Explain how 2 regions approve more than the balance with no fault.
- describe-home-region: Describe how a home region keeps the balance correct.
- name-the-cost: State what home regions cost when a region is down.
- name-the-limits: Name 3 cases where home regions are the wrong choice.

## Predict

- first-debit: pay-2 arrives at region B, which does not have pay-1. What does region B do?
  - refuses: It refuses pay-2.
  - posts: It posts pay-2.
  - Reason: Region B reads its own balance, 500.00 EUR. The copy of pay-1 is not there.
