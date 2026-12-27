# Consistency for balances

## stakes: An old balance, and a second payment

An old balance on the screen can make a customer pay 240.00 EUR for a rent of 120.00 EUR (MF-30).

The first payment was correct. The balance came from a late replica, so the customer paid again.

## read-replica: The naive design: read from the replica

The replica is in a different zone (data centre) of the same region. The customer pays the rent, and the primary has 380.00 EUR. The replica has the copy. Then the app reads the balance, and the service reads the replica. The app shows 380.00 EUR.

## paid: The replica is late

The service posts pay-1. The primary has version 2 (SEQ) of the balance: 380.00 EUR. The app shows "Paid". But the replica applies each copy 600 ms late. So it still has version 1: 500.00 EUR.

## old-balance: The app shows the old balance

The service reads the replica: 500.00 EUR. So the app shows 500.00 EUR after "Paid". The replica got this balance before pay-1, and its age is on the screen. This breaks "The balance shows the customer's own payment". For the customer, the payment did not occur.

## pays-again: The customer pays again

The customer sees no debit on the screen. So the customer pays the rent a second time.

## double: 240.00 EUR for one rent

A person sent this payment, so it has its own reference, pay-2. An idempotency key does not stop it (lesson B1). The primary has 260.00 EUR. This breaks "The customer pays the rent one time". No server made an error, so no alarm shows it.

## late-or-wrong: Late is not wrong

The replica applies pay-1: the app shows 380.00 EUR. Then it applies pay-2. The replica is correct again: a wait repairs late data. But the second payment stays: no wait repairs wrong data (Kleppmann, "Designing Data-Intensive Applications", chapter 12).

## same-payment: The fix: keep the version of the payment

The replica is late again. The service posts pay-1, and the primary has version 2. The app keeps version 2 as its last payment.

## asks-version: The read names a version

The app reads the balance and sends version 2. The service asks the replica for it. The replica has only version 1.

## own-write: The primary gives the balance

The replica replies "LATE", so the service reads the primary: 380.00 EUR. The customer sees their own payment and does not pay again. When the replica has version 2, the replica replies.

## alt-primary: Alternative: each read from the primary

The service reads the primary directly, and no version is necessary. The balance is current. The cost: the primary takes each read, so the replica adds no capacity.

## alt-fixed-replica: Alternative: one fixed replica for each customer

With 2 replicas, a balance can go back in time: 380.00 EUR, then 500.00 EUR. One fixed replica for each customer prevents this. But that replica can be late, and then the balance is old (Kleppmann, chapter 5). The scene still shows 1 replica.

## primary-down: The primary is down

Here each read goes to the primary, and the primary stops after pay-1. The app shows "Paid", but it gets no balance: after 1 500 ms, its state is UNKNOWN. The check "The balance shows the customer's own payment" still has 500.00 EUR, from before the payment. With the fix, the replica has version 2 and replies: 380.00 EUR.

## costs: Own-write reads compared with replica reads

Indicative, from the runs of this model (verify with SME).

| Dimension   | Own-write reads, compared with replica reads         |
| ----------- | ---------------------------------------------------- |
| Consistency | The own payment; replica: an old balance             |
| Latency     | Late replica: 120 ms; replica: 80 ms                 |
| Storage     | One version in the app; replica: none                |
| Operations  | Some reads on the primary; replica: none             |
| Failure     | Primary down: the replica replies, if it is not late |

## when-not: When not to use own-write reads

- The reader did not write the data: a merchant reads the payments of customers.
- The read decides a debit: read the balance in the transaction of the debit (lesson B3).
- You have one database and no replica.

## audit: What an auditor can check

For each screen that shows a balance, record where it reads: the primary or a replica. Record the largest lag that you permit, and its alarm. Keep the version of each read: it shows that the customer saw 500.00 EUR after pay-1. This evidence is commonly mapped to SOC 2 processing integrity (AICPA Trust Services Criteria, PI1.4) (verify with SME).

## decide-debit-check: Decide: the balance check of a debit

A debit must check that the wallet has sufficient money. The replica is at most 50 ms late. Read the balance from the replica, or from the primary? From the primary, in the transaction of the debit. An old balance can permit a debit that the wallet cannot pay (lesson B3).

## decide-statement: Decide: a monthly summary from a late replica

A job makes the monthly summary of each account from a replica that is 1 hour late. Move the job to the primary, or keep the replica? Keep the replica, and print the time of the data. A summary can be late. Its sum must never be wrong.

## decide-two-devices: Decide: a phone and a laptop

A customer pays on the phone and reads the balance on a laptop. Keep the version of the last payment in the app, or in the service? In the service, for each customer. The laptop does not have the version that the phone keeps (Kleppmann, chapter 5).

## Outcomes

- explain-old-balance: Explain how a late replica shows an old balance after a payment.
- explain-second-payment: Explain why an idempotency key does not stop the second payment.
- separate-late-and-wrong: Tell late data from wrong data.
- describe-own-write: Describe how a version sends a read to the primary.
- compare-read-rules: Compare own-write reads with replica reads.
- name-the-limits: Name 3 cases where own-write reads are the wrong choice.
- find-second-payment: State what evidence shows why a customer paid again.

## Predict

- paid: The app reads the balance now. Which balance does it show?
  - new: 380.00 EUR, the balance after pay-1.
  - old: 500.00 EUR, the balance before pay-1.
  - none: No balance: the read fails.
  - Reason: The service reads the replica, and the replica does not have pay-1.
- pays-again: The second payment arrives. What does the service do?
  - stops: It finds pay-1 and posts nothing.
  - posts: It posts a second payment, pay-2.
  - rejects: It rejects the payment.
  - Reason: The payment has a new reference, and the wallet has 380.00 EUR.
- asks-version: The replica does not have version 2. What does the service do?
  - old: It gives the old balance.
  - primary: It reads the primary.
  - waits: It waits for the replica.
  - Reason: The primary has each payment, so no wait is necessary.
