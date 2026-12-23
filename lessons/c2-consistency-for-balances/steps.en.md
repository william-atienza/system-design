# Consistency for balances

## stakes: An old balance, and a second payment

An old balance on the screen can make a customer pay 240.00 EUR for one purchase of 120.00 EUR (MF-30).

The payment was correct. The balance came from a late replica, so the customer paid again.

## read-replica: The naive design: read from the replica

The service posts payment p-1 on the primary: the balance goes from 500.00 EUR to 380.00 EUR. The primary sends a copy to the replica. Then the app reads the balance. The service reads the replica, which has the copy. The app shows 380.00 EUR.

## paid: The replica is late

The service posts p-1. The primary has version 2 of the balance: 380.00 EUR. The app shows "Paid". The copy of p-1 does not arrive: the replica still has version 1.

## old-balance: The app shows the old balance

The app reads the balance, and the service reads the replica: 500.00 EUR, version 1. So the app shows 500.00 EUR after "Paid". The primary is correct, but the customer cannot know this. For the customer, the payment did not occur.

## pays-again: The customer pays again

The customer sees no debit on the screen. So the customer pays the 120.00 EUR a second time.

## double: 240.00 EUR for one purchase

A person sent this payment, so it has a new idempotency key (lesson B1). The service posts p-2, and the primary has 260.00 EUR. The customer paid 240.00 EUR for one purchase. This breaks "A customer reads their own payment". No server made an error, so no alarm shows it (MF-30).

## new-balance: The fix: the reply has the new balance

The primary returns the new balance with the posting: 380.00 EUR, version 2. The service puts the balance in its reply. So the app shows "Paid" and 380.00 EUR, and needs no read. The service keeps version 2 as the last write of this customer.

## own-write: A read after a write goes to the primary

The app reads the balance while the replica is late. The replica has version 1, and the last write of the customer is version 2. So the service reads the primary: 380.00 EUR. The customer reads their own write and does not pay again. When the replica has version 2, the service reads the replica.

## alt-primary: Alternative: each read from the primary

Each read is then current, and the service keeps no version. The cost: the primary takes each read, so the replica adds no capacity. While the primary is down, the app shows no balance. A read that decides a debit must use the primary in each design (lesson B3).

## alt-fixed-replica: Alternative: one fixed replica for each customer

With 2 replicas, 2 reads can go to different replicas. Then a balance can go back in time: 380.00 EUR, then 500.00 EUR. One fixed replica for each customer prevents this. But that replica can be late, and then the balance is old (Kleppmann, "Designing Data-Intensive Applications", chapter 5). The scene still shows 1 replica.

## late-or-wrong: Late is not wrong

Ask 2 questions about each read. Is the data late? Then a wait repairs it: the replica gets version 2. Is the data wrong? Then no wait repairs it. A balance on a screen can be late, if the screen shows its time. A sum in the ledger must never be wrong (Kleppmann, chapter 12).

## costs: Own-write reads compared with replica reads

Indicative, from the runs of this model (verify with SME).

| Dimension   | Own-write reads, compared with replica reads  |
| ----------- | --------------------------------------------- |
| Consistency | The new balance; replica: an old balance      |
| Latency     | 50 ms in this model; replica: the same        |
| Storage     | One version for each customer; replica: none  |
| Operations  | More reads on the primary; replica: none      |
| Failure     | Primary down: no balance; replica: an old one |

## when-not: When not to read your own write from the primary

- The reader did not write the data: a merchant reads the payments of customers.
- The read decides a debit: read the balance in the transaction of the debit (lesson B3).
- You have one database and no replica.

A list of postings has one more rule: it never shows a refund before its payment (Kleppmann, chapter 5).

## audit: What an auditor can check

For each screen and each API that shows a balance, record where it reads: the primary or a replica. Record the largest lag that you permit, and the alarm on it. Show the time of each balance that can be late. This evidence is commonly mapped to SOC 2 processing integrity (AICPA Trust Services Criteria, PI1.4) (verify with SME).

## two-postings: What the second payment looks like

Postings p-1 and p-2 are both valid: 2 keys, one customer, one amount. Reconciliation finds no break (lesson G1). So keep the version that each read returned. Then support can see that the customer read 500.00 EUR after p-1, and can refund p-2.

## decide-debit-check: Decide: the balance check of a debit

A debit must check that the wallet has sufficient money. The replica is at most 50 ms late. Read the balance from the replica, or from the primary? From the primary, in the transaction of the debit. An old balance can permit a debit that the wallet cannot pay (lesson B3).

## decide-statement: Decide: a statement from a late replica

A job makes each monthly statement from a replica that is 1 hour late. Move the job to the primary, or keep the replica? Keep the replica, and print the time of the data. A statement can be late. Its sum must never be wrong.

## decide-two-devices: Decide: a phone and a laptop

A customer pays on the phone and reads the balance on a laptop. Keep the version of the last write in the app, or in the service? In the service, for each customer. The laptop does not have the version that the phone got (Kleppmann, chapter 5).

## Outcomes

- explain-old-balance: Explain how a late replica shows an old balance after a payment.
- explain-second-payment: Explain why an idempotency key does not stop the second payment.
- describe-own-write: Describe how a version sends a read to the primary.
- compare-read-rules: Compare a read of your own write with replica reads.
- separate-late-and-wrong: Tell late data from wrong data.
- name-the-limits: Name 3 cases where a read from the primary after a write is the wrong choice.
- find-second-payment: State what evidence shows that a customer paid again.

## Predict

- paid: The app reads the balance now. Which balance does it show?
  - new: 380.00 EUR, the balance after p-1.
  - old: 500.00 EUR, the balance before p-1.
  - none: No balance: the read fails.
  - Reason: The service reads the replica, and the replica does not have p-1.
- pays-again: The second payment arrives. What does the service do?
  - stops: It finds the key of p-1 and posts nothing.
  - posts: It posts a second payment, p-2.
  - rejects: It rejects the payment.
  - Reason: The payment has a new key, and the wallet has 380.00 EUR. So each check passes.
- new-balance: The replica is still late, and the app reads the balance. Where does the service read?
  - replica: The replica, as for each read.
  - primary: The primary.
  - waits: The replica, after a wait for version 2.
  - Reason: The replica has version 1, and the customer wrote version 2. The primary has that write.
