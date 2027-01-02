# Partitioning accounts and hot keys

## stakes: One busy account makes payments late

One busy merchant account can make each payment to it late. Then a customer sees "unknown" for a payment of 120.00 EUR (MF-17).

The ledger has 3 partitions. A partition is one part of the database, with a part of the accounts. Our customer has the wallet `c1`, with 500.00 EUR.

## good-day: The naive design: a hash of the account key

A hash of the account key selects the partition of each account. 6 customers pay 6 different merchants, 120.00 EUR each. The hash puts 2 payments on each partition. So no payment waits.

## two-rows: One payment changes 2 rows

The payment of our customer debits `c1` on partition 2 and credits `m5` on partition 1. The reply comes in 56 ms. This model posts the 2 entries together. A real ledger with 2 partitions needs a saga for that (lesson D3).

Partitions are not replicas: each account is on one partition only (lesson C1 has the replicas).

## one-merchant: 9 customers pay one merchant

On payday, 9 customers pay merchant `m7` in one moment, 120.00 EUR each. Our customer is the last one. Each payment credits one row: the account of `m7`, on partition 3.

## one-row: 8 payments wait for one row

Only one write can change a row at one time. So one credit posts, and 8 wait in line for the row of `m7`. Partitions 1 and 2 have no work.

A key that gets many writes at one time is a hot key.

## late: The last 2 payments have no reply in time

Each write takes 40 ms, so payments 8 and 9 wait for more than 300 ms. Their timers run out, and our customer sees "unknown". Then the ledger posts that payment too (lesson A2).

This breaks "Each payment gets its reply before the timeout". It looks like too little capacity. The cause is the design.

## parts: The fix: sub-accounts for the hot account

Divide only the hot account into sub-accounts: `m7/1`, `m7/2` and `m7/3`. Each part is a row with its own key, so the hash puts the 3 parts on 3 partitions. The number 3 is an example, not a rule.

## payment-id: A hash of the payment ID selects the part

The service selects the part from a hash of the payment ID. So a retry goes to the same part, and that part rejects the duplicate (lesson B1). If the part is selected at random, a retry can go to a different part. Then the customer pays twice.

## in-time: Each payment has its reply in time

The 9 credits go to 3 rows, so each line has 2 writes at most. Our customer has the reply in 104 ms, and a balance of 380.00 EUR. The total of `m7` is the sum of its parts: 3 times 360.00 EUR is 1 080.00 EUR.

## six-partitions: Alternative: more partitions

Here the team keeps one row for `m7` and adds 3 partitions. The picture has 2 boxes, with 3 partitions in each. The wallet of our customer moves to partition 5. The hash puts `m7` on partition 3 again.

## same-line: 6 partitions, and the same line

The same 9 customers pay `m7`. Partition 3 gets all 9 credits, and the 5 other partitions get none. 8 credits wait for the row of `m7`.

## same-late: The same 2 payments are late

Payments 8 and 9 have no reply in time, as with 3 partitions. More partitions, or a better hash, divide many keys. They do not divide one key.

## options: 4 designs for a hot account

| Design                        | Pro           | Con                          |
| ----------------------------- | ------------- | ---------------------------- |
| More partitions               | No new code   | No help for one key          |
| Sub-accounts and a sweep      | Short lines   | A total must sum the parts   |
| Postings only, total by a job | No shared row | The total has an age         |
| One writer, in groups         | Fewer writes  | A credit waits for its group |

## payout: The cost: no part has the total

The merchant requests a payout of 900.00 EUR. The total of `m7` is 1 080.00 EUR, and each part has 360.00 EUR. The service sends the payout to one part: `m7/1`.

## payout-refused: The ledger refuses the payout

`m7/1` has 360.00 EUR, so the ledger refuses a debit of 900.00 EUR. No balance changes. The merchant has the money and gets no payout, because one part does not know the total.

## costs: What sub-accounts cost

Indicative (verify with SME).

| Dimension  | Sub-accounts and a sweep                             |
| ---------- | ---------------------------------------------------- |
| Reads      | A total sums each part, or it has an age             |
| Payout     | After a sweep, from the main row only                |
| Operations | A list of the hot accounts, and the sweep job        |
| Checks     | Reconciliation and limits need the total, not a part |

## sweep: A sweep moves the parts to the main row

A sweep moves the balance of each part to the main row `m7`. Each move is a debit and a credit with its own reference. Then `m7` has 1 080.00 EUR, and the total is the same.

## payout-posted: The payout debits one row

The service sends the payout to the main row `m7`. The ledger posts it, and 180.00 EUR stays. Between 2 sweeps, show the total with its age (lesson C4).

## when-not: When sub-accounts are the wrong design

- An account has few writes: one row is sufficient.
- Nobody reads the balance during the day: post entries only, and a job calculates the total.
- A check needs the exact total now: do not divide the account.
- The keys grow with time, such as a date: all new rows go to one partition. Use a hash.

## audit: What an auditor can check

The total of `m7` must equal the sum of its credits, before and after each sweep. Reconciliation, limits and monitoring use the total, not a part (lesson G1). A sweep is a set of ledger entries. Its reference must show that it is not customer activity (verify with SME).

## decide-which: Decide: which accounts get sub-accounts

Your ledger has 2 million accounts, and 5 of them have a line of writes. Give sub-accounts to all accounts, or to the 5 hot ones? To the 5 hot ones. Each divided account makes its total more work to read.

## decide-part: Decide: how to select the part

The service must select a part for each credit: at random, in turn, or from the payment ID? From the payment ID. A retry then goes to the same part (lesson B1). At random or in turn, it can go to a different part.

## decide-payout: Decide: the payout needs the total

A payout needs the total of the merchant. Debit each of the 3 parts, or sweep first? Sweep first. The payout is then one debit of one row. A debit of 3 parts is 3 writes. A failure between them leaves a part of the payout (lesson D3).

## decide-fee: Decide: the fee account is hot too

Each payment credits the fee account of the bank, and nobody reads its balance during the day. More partitions, sub-accounts, or postings only with a total by a job? Postings only: no write waits for a shared row. Many core systems post such a total at the end of the day (verify with SME).

## Designs

- hot-merchant: 3 partitions, one row
- hot-six-partitions: 6 partitions, one row
- payout-one-part: a payout from one part
- payout-after-sweep: a sweep, then the payout

## Outcomes

- explain-hot-key: Explain how one hot account makes each payment to it late.
- explain-more-partitions: Explain why more partitions do not help for one hot key.
- apply-sub-accounts: Divide a hot account into sub-accounts, and select the part from the payment ID.
- select-design: Select one of 4 designs for a hot account.
- explain-sweep: Explain why a payout needs a sweep, and what a sweep must record.
- name-the-limits: Name 3 cases in which sub-accounts are the wrong design.

## Predict

- one-merchant: 9 payments go to one merchant. How many partitions get a credit?
  - all-three: 3: the hash divides the payments.
  - one: 1: each credit goes to the row of m7.
  - two: 2: one has too much work, and a second one helps.
  - Reason: The hash uses the account key. Each of the 9 credits has the key m7, so each one goes to the same row.
- six-partitions: The ledger has 6 partitions now. How many payments are late?
  - none: None: each partition has less work.
  - half: Half: the line is half as long.
  - the-same: The same number: the line is the same.
  - Reason: The hash of one key selects one partition. The 9 credits go to the same row again.
- payout: Each part has 360.00 EUR. Does the ledger accept a payout of 900.00 EUR from part m7/1?
  - accepts: Yes: the total is 1 080.00 EUR.
  - refuses: No: the part has 360.00 EUR.
  - Reason: The debit goes to one row, and that row has 360.00 EUR. The row does not know the other parts.
