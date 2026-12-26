# Replication and RPO

## stakes: A paid payment that no database has

A crash can lose a payment of 120.00 EUR that the app showed as paid.

The primary database had the payment. The replica did not, and the replica became the primary.

## two-databases: The naive design: asynchronous replication

The primary is the database that takes each write. The replica is a copy of it in a different zone (data centre) of the same region. The primary commits pay-1 and replies, and the app shows "Paid". It sends the copy 150 ms after the commit. This is asynchronous replication: the reply does not wait for the replica.

## reply-first: The primary replies before the copy

The primary commits pay-1 and replies at once. The replica does not have pay-1.

## crash: The primary crashes before the copy

The app shows "Paid" for pay-1. Then it sends pay-2. The primary commits pay-2 and crashes. The copy of pay-1 was due 30 ms later.

## lost: The failover loses the payment

No reply comes for pay-2, so the payments service makes the replica the primary: this is a failover. The replica does not have pay-1. The customer has a "Paid" screen for 120.00 EUR, and the new primary has no payment. This breaks "Each paid payment is in the database". No request for pay-1 failed, so no error shows the loss.

## rpo: RPO: the loss that you accept

The replica was late by 1 paid payment: that is the lag. The RPO (recovery point objective) is the point in time to which the data must come back (NIST SP 800-34). With asynchronous replication, a failover loses the payments of the lag. So an RPO of zero permits no lag.

## waits: The fix: synchronous replication

The primary writes pay-1 as pending, and sends the copy before it replies. The app waits.

## confirmed: The replica confirms, then the primary replies

The replica writes pay-1 and confirms. Only then the primary posts pay-1 and replies.

## crash-again: The same crash

The app shows "Paid" for pay-1: 2 databases have it. Then the primary writes pay-2 and crashes. The primary sent no reply for pay-2.

## kept: The replica has the paid payment

The replica becomes the primary, and it has pay-1. So the failover loses 0 paid payments. This meets an RPO of zero.

## sends-again: The payment with no reply

The app has no reply for pay-2, so it retries pay-2. The new primary did not have pay-2. It posts pay-2 as number 2 (SEQ).

## alt-one-of-two: Alternative: wait for 1 of 2 replicas

Add a second replica. The primary replies when 1 of the 2 replicas confirms. So 1 replica can be down, and writes continue. At a failover, use the replica that has the most payments. PostgreSQL has this mode (PostgreSQL documentation, "synchronous_standby_names"). The scene still shows 1 replica.

## alt-timeout: Alternative: wait only for a set time

If no confirmation comes in the set time, the primary replies and continues with asynchronous replication. MySQL does this (MySQL Reference Manual, "Semisynchronous Replication"). Writes continue. But with a slow replica, a failover can lose a paid payment, and no request fails. Put an alarm on each change of mode.

## replica-down: The replica is down

Here the replica is down. The app sends pay-1, and the primary gets it.

## writes-stop: Writes stop while the replica is down

The primary writes pay-1 as pending and sends the copy. No confirmation comes, so the primary sends no reply. After 1 500 ms, the payment is unknown in the app (lesson A2). This breaks "Each payment has a reply on time". The cost of an RPO of zero: each write needs 2 databases.

## replica-back: The replica is up again

After 2 000 ms, the primary sends the copy again. The replica is up again, so it confirms. Then the primary replies, and the app shows "Paid". No payment is lost, but the write waited.

## costs: Synchronous compared with asynchronous

Indicative, from the runs of this model (verify with SME).

| Dimension   | Synchronous, compared with asynchronous          |
| ----------- | ------------------------------------------------ |
| Consistency | 0 paid payments lost; asynchronous: the lag      |
| Latency     | 120 ms in this model; asynchronous: 80 ms        |
| Storage     | Both: 2 copies of each payment                   |
| Operations  | An alarm on the replica; asynchronous: on lag    |
| Failure     | Replica down: writes stop; asynchronous: no stop |

## when-not: When not to use synchronous replication

- You can make the data again: a search index, a balance view (lesson C5).
- The replica is in a different region, and each write is then above your budget (lesson A2).
- You have 1 replica, and writes must continue while it is down.

Then state the RPO that you accept, and put an alarm on the lag.

## reference: One number for 2 payments

This is the naive run after the failover. The app retries pay-2, and the new primary gives it number 1 (SEQ). The lost pay-1 had number 1. In another system, 2 payments then have one reference. So make the payment reference in the service, not from a database counter (Kleppmann, "Designing Data-Intensive Applications", chapter 5).

## audit: What an auditor can check

Give each database of money data an RPO. Keep the replication mode of each database, and the lag with its time. Do a failover test, and keep the result: the last payment of each database. This evidence is commonly mapped to SOC 2 availability (AICPA Trust Services Criteria, A1.2 and A1.3) (verify with SME).

## decide-ledger: Decide: the replication of a wallet ledger

Your wallet ledger has an RPO of zero and 1 replica. Asynchronous or synchronous replication? Synchronous. With asynchronous replication, a failover loses the payments of the lag. Add a second replica: with 1 replica, each fault of the replica stops payments.

## decide-timeout: Decide: a timeout on the confirmation

Your RPO is zero. After 10 s with no confirmation, your database continues with asynchronous replication. Keep the timeout, or let writes wait? Let writes wait, and send an alarm to a person. With the timeout, a slow replica makes the lag possible again, and no request fails.

## decide-reference: Decide: the reference that the processor gets

Your service sends the row number of the database to the processor as the payment reference. Keep the row number, or make a reference in the service? Make it in the service. After a failover, a late replica can give a used number to a new payment.

## Outcomes

- explain-lost-payment: Explain how a failover loses a payment that the app showed as paid.
- define-rpo: State what an RPO is, and how lag sets the loss.
- describe-synchronous: Describe how synchronous replication keeps each paid payment.
- name-the-cost: State what synchronous replication does when the replica is down.
- compare-modes: Compare synchronous with asynchronous replication.
- name-the-limits: Name 3 cases where synchronous replication is the wrong choice.
- choose-reference: Explain why a database counter is a bad payment reference.

## Predict

- crash: The replica becomes the primary. What does it have for pay-1?
  - payment: The payment of 120.00 EUR.
  - nothing: Nothing.
  - pending: A pending payment.
  - Reason: The copy did not leave the primary. The replica has only the payments that arrived.
- crash-again: The replica becomes the primary. What does it have for pay-1 now?
  - payment: The payment of 120.00 EUR.
  - nothing: Nothing.
  - Reason: The primary replied only after the replica confirmed. So the replica has pay-1.
- replica-down: The replica is down, so no confirmation can come. What does the primary do?
  - replies: It replies: paid.
  - waits: It waits, and sends no reply.
  - deletes: It deletes pay-1 and replies: failed.
  - Reason: A reply before the confirmation is asynchronous replication. So the primary waits.
