# Replication and RPO

## stakes: A paid payment that no database has

A crash can lose a payment of 120.00 EUR that the app showed as paid.

The primary database had the posting. The replica did not, and the replica became the primary.

## two-databases: The naive design: asynchronous replication

The primary is the database that takes each write. It commits posting p-1 and replies, and the app shows "Paid". Then the primary sends a copy of p-1 to the replica, a second database. This is asynchronous replication: the reply does not wait for the replica.

## crash: The primary crashes after the reply

The primary commits p-1 and replies. The app shows "Paid" for 120.00 EUR. Then the primary crashes, before it sends the copy of p-1.

## lost: The failover loses the payment

The replica becomes the primary: this is a failover. It has no posting p-1. The customer has a "Paid" screen for 120.00 EUR, and the wallet has no debit. This breaks "Each paid posting stays after a failover". No request failed, so no error shows the loss.

## rpo: RPO: the loss that you accept

The replica was 1 posting late: that is the lag. The RPO (recovery point objective) is the time to which the data must come back (NIST SP 800-34). With asynchronous replication, a crash loses the postings of the lag. So an RPO of zero permits no lag.

## waits: The fix: synchronous replication

The primary sends the copy of p-1 before it replies. The replica writes p-1 and confirms. Only then the primary replies, and the app shows "Paid" for 120.00 EUR. Then the primary crashes.

## kept: The replica has the posting

The replica becomes the primary, and it has posting p-1. Each posting is in 2 databases before the app shows "Paid". So a failover loses 0 paid postings: the RPO is zero.

## alt-one-of-two: Alternative: wait for 1 of 2 replicas

Add a second replica. The primary replies when 1 of the 2 replicas confirms. So 1 replica can be down, and writes continue. At a failover, use the replica that has the most postings. PostgreSQL has this mode (PostgreSQL documentation, "Synchronous Replication"). The scene still shows 1 replica.

## alt-timeout: Alternative: wait only for a set time

The primary waits for the replica for a set time. If no confirmation comes, the primary replies and continues with asynchronous replication. Writes never stop. But a slow replica brings the loss back, and no request fails. MySQL does this (MySQL Reference Manual, "Semisynchronous Replication"). Put an alarm on each change of mode.

## replica-down: The replica is down

Here the replica is down. The primary commits p-1 and sends the copy. No confirmation comes.

## writes-stop: Writes stop while the replica is down

The primary waits and sends no reply. The timer of the service runs out, and the payment is unknown (lesson A2). The primary has p-1, but no reply said so. No payment completes until the replica is back. The cost of an RPO of zero: each write needs 2 databases.

## costs: Synchronous compared with asynchronous

Indicative, from the runs of this model (verify with SME).

| Dimension   | Synchronous, compared with asynchronous          |
| ----------- | ------------------------------------------------ |
| Consistency | 0 paid postings lost; asynchronous: the lag      |
| Latency     | 150 ms in this model; asynchronous: 70 ms        |
| Storage     | Both: 2 copies of each posting                   |
| Operations  | An alarm on the replica; asynchronous: on lag    |
| Failure     | Replica down: writes stop; asynchronous: no stop |

## when-not: When not to use synchronous replication

- You can make the data again: a search index, a balance view (lesson C5).
- The replica is in a different region, and each write is then above your budget (lesson A2).
- You have 1 replica, and writes must continue while it is down.

Then state the RPO that you accept, and put an alarm on the lag.

## audit: What an auditor can check

Give each database of money data an RPO. Keep the replication mode of each database, and the lag with its time. Do a failover test, and keep the result: the last posting of each database. This evidence is commonly mapped to SOC 2 availability (AICPA Trust Services Criteria, A1.2 and A1.3) (verify with SME).

## reference: One reference for 2 payments

A late replica also has an old counter. After the failover, the new primary can give the number of p-1 to a new payment. Then 2 payments have one reference in each other system. So make the payment reference in the service, not from a database counter (Kleppmann, "Designing Data-Intensive Applications", chapter 5).

## decide-ledger: Decide: the replication of a wallet ledger

Your wallet ledger has an RPO of zero and 1 replica. Asynchronous or synchronous replication? Synchronous. With asynchronous replication, a crash loses the postings of the lag. Add a second replica: with 1 replica, each fault of the replica stops payments.

## decide-timeout: Decide: a timeout on the confirmation

Your RPO is zero. After 10 s with no confirmation, your database continues with asynchronous replication. Keep the timeout, or let writes wait? Let writes wait, and send an alarm to a person. With the timeout, a slow replica makes the lag possible again, and no request fails.

## decide-reference: Decide: the reference that the processor gets

Your service sends the row number of the database to the processor as the payment reference. Keep the row number, or make a reference in the service? Make it in the service. After a failover, a late replica can give a used number to a new payment.

## Outcomes

- explain-lost-posting: Explain how a failover loses a posting that the app showed as paid.
- define-rpo: State what an RPO is, and how lag sets the loss.
- describe-synchronous: Describe how synchronous replication keeps each paid posting.
- name-the-cost: State what synchronous replication does when the replica is down.
- compare-modes: Compare synchronous with asynchronous replication.
- name-the-limits: Name 3 cases where synchronous replication is the wrong choice.
- choose-reference: Explain why a database counter is a bad payment reference.

## Predict

- crash: The replica becomes the primary. What does it have for p-1?
  - posting: The posting of 120.00 EUR.
  - nothing: Nothing.
  - pending: A pending posting.
  - Reason: The copy did not leave the primary. The replica has only the postings that arrived.
- waits: The replica becomes the primary. What does it have for p-1 now?
  - posting: The posting of 120.00 EUR.
  - nothing: Nothing.
  - Reason: The primary replied only after the replica confirmed. So the replica has p-1.
- replica-down: No confirmation comes from the replica. What does the primary do?
  - replies: It replies: paid.
  - waits: It waits, and sends no reply.
  - deletes: It deletes p-1 and replies: failed.
  - Reason: A reply before the confirmation is asynchronous replication. So the primary waits.
