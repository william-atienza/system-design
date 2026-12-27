# Isolation levels and balances

## stakes: 2 withdrawals read one balance

A customer sends 2 withdrawals at the same time: one in the mobile app, one in online banking. They take 200.00 EUR, but the balance falls by only 80.00 EUR (MF-09).

The wallet starts with 500.00 EUR.

## one-at-a-time: The naive design: read, write, commit

The payments service runs each withdrawal as one database transaction: read the balance, write the new balance, commit. The mobile app sends withdrawal w-1: 120.00 EUR. Its transaction reads 500.00 EUR, writes 380.00 EUR and commits.

## good-day: On a good day, w-2 starts after w-1 commits

Online banking sends withdrawal w-2: 80.00 EUR. Its transaction reads 380.00 EUR, writes 300.00 EUR and commits. The balance equals the ledger: 300.00 EUR.

The isolation level sets what one transaction sees of another. Here it is read committed: a read takes the last committed balance and no lock.

## both-read: Both withdrawals read 500.00 EUR

In a second run, the app sends w-1 and online banking sends w-2 at the same time. Each transaction reads 500.00 EUR before the other writes.

## second-waits: w-1 writes, and w-2 waits for the row lock

w-1 writes 380.00 EUR and does not commit yet. A write locks the row until its transaction ends, so the transaction of w-2 waits for the lock. Online banking waits for its reply.

## replaced: w-2 replaces the result of w-1

w-1 commits 380.00 EUR. Then w-2 gets the lock. It does not read again: it writes 500.00 EUR minus 80.00 EUR. Then it commits 420.00 EUR.

## lost-update: The balance is 120.00 EUR too high

The ledger has both debits, so its balance is 300.00 EUR. The wallet shows 420.00 EUR. This breaks "The wallet balance equals its ledger balance". Each channel gets "done", and no error occurs. This is a lost update (MF-09).

## snapshot: The fix: snapshot isolation

Each committed balance has a version: v1, then v2. With snapshot isolation, a transaction reads from a snapshot: the committed data at its start. In this run, both withdrawals read 500.00 EUR at version v1.

## first-writer: w-1 writes first, and w-2 waits

w-1 writes 380.00 EUR: 500.00 EUR minus 120.00 EUR. It does not commit yet, so w-2 waits for the row lock.

## version-check: The version check aborts w-2

w-1 commits: the balance is 380.00 EUR at version v2. Before w-2 writes, the database checks the version of the row. w-2 read v1, and the row now has v2. So the database aborts w-2 with the error "write-conflict". The first writer wins.

## retry: The cost: w-2 aborts and starts again

The application must start the whole transaction again, from its first read. w-2 now reads 380.00 EUR at version v2, writes 300.00 EUR and commits. The balance equals the ledger. The cost: w-2 does its work 2 times, and the application needs code for this.

## alt-row-lock: Alternative: a row lock for each read

With lock-based repeatable read, a read takes a shared lock on the row and keeps it until the transaction ends. Readers share this lock. A writer waits until no other transaction holds it. Both withdrawals read 500.00 EUR, so both hold the shared lock.

## alt-deadlock: Each waits for the other: a deadlock

w-1 waits for w-2 to release its lock, and w-2 waits for w-1. Neither can continue: this is a deadlock. The database finds it and aborts one transaction. In this model, that is the transaction that started last: w-2.

## alt-lock-cost: The cost: waits, a deadlock and a second attempt

w-1 gets the lock, writes 380.00 EUR and commits. w-2 starts again: it reads 380.00 EUR and commits 300.00 EUR. The balance is correct. The cost: both waited, and the database aborted one. Other databases select the transaction to abort by other rules.

## alt-serializable: Alternative: serializable snapshot isolation

The scene does not change: it still shows the first alternative. Open Compare to see this run beside the fix.

In this run, serializable snapshot isolation does the same as the fix. It also records which transaction read a row that another transaction wrote. The next run shows why.

## two-wallets: A limit on 2 rows

This run has snapshot isolation again. One customer has 2 wallets: wallet-1 holds 300.00 EUR and wallet-2 holds 200.00 EUR. The combined limit: one wallet can go below zero, but their sum cannot.

## both-check: Each withdrawal reads 500.00 EUR

w-1 takes 300.00 EUR from wallet-1, and w-2 takes 300.00 EUR from wallet-2. Each reads both rows: 500.00 EUR together. For each, 200.00 EUR stays. That is not below zero, so each continues.

## skew: Different rows: no wait and no abort

w-1 writes 0.00 EUR to wallet-1. w-2 writes −100.00 EUR to wallet-2. The rows are different, so no withdrawal waits. No row has a newer version, so each version check finds no conflict.

## limit-broken: The wallets are 100.00 EUR below zero

Both withdrawals commit, and the sum of the 2 wallets is −100.00 EUR. This breaks "The sum of the 2 wallets is not below zero". Each channel gets "done", and no error occurs. This is write skew (MF-11). Read committed also allows it. Row locks prevent it, but only for rows that exist.

## costs: What snapshot isolation costs

Indicative (verify with SME).

| Dimension   | Snapshot isolation                                    |
| ----------- | ----------------------------------------------------- |
| Consistency | Prevents a lost update; allows write skew             |
| Latency     | A read does not wait; a write waits for a write       |
| Storage     | Old versions of a row, while a transaction reads them |
| Operations  | Code for a second attempt; an alert on the abort rate |
| Failure     | Abort, start again; after the last attempt, it fails  |

## serializable-aborts: Serializable snapshot isolation aborts w-2

The same 2 withdrawals, with serializable snapshot isolation. Each read a row that the other wrote. w-1 commits. The database finds the conflict and refuses the commit of w-2: the error is "serialization-failure".

## serializable-rejects: w-2 starts again, and the limit stops it

w-2 starts again from its first read. The wallets now hold 200.00 EUR together, and w-2 takes 300.00 EUR. The sum would go below zero, so online banking gets "rejected". The wallets keep 200.00 EUR. The cost: safe transactions also abort. Long ones abort more often.

## when-not: When not to use snapshot isolation alone

- A check reads a row that the transaction does not write: use a serializable behaviour (MF-11).
- Many transactions write one row, such as a fee account: aborts increase. Use a race control (lesson B4).
- The transaction calls a different system: a second attempt sends that call again (lesson B1).

## level-names: The level name does not tell the behaviour

2 databases can use one level name for 2 behaviours. In one product, "repeatable read" is lock-based. In another, it is snapshot isolation. Find the behaviour in the documentation of your database. Then test it with 2 transactions at the same time.

## audit: What an auditor can check

The ledger has one entry for each committed withdrawal, with its reference, such as w-1. An auditor can sum the entries and compare the result with the balance. Record each abort: withdrawal, attempt and error. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME).

## decide-combined-limit: Decide: 2 cards share one limit

2 cards share a limit of 900.00 EUR. Each payment reads the totals of both cards and writes the total of its own card. Read committed, snapshot isolation or serializable snapshot isolation? Serializable snapshot isolation: each payment reads a row that it does not write. The other 2 allow write skew, so the cards can exceed the limit.

## decide-no-retry: Decide: no code for a second attempt

Your payment code does not start an aborted transaction again. You change from read committed to snapshot isolation. Release now, or add that code first? Add that code first. Without it, each write conflict is a failed payment for the customer.

## decide-fee-account: Decide: a fee account with many writes

Each payment adds a fee to one fee account: 200 writes each second. Snapshot isolation, lock-based repeatable read, or neither? Neither: do not use an isolation level alone. With snapshot isolation, payments abort and start again many times. With row locks, they wait and deadlock (verify with SME). Use a race control (lesson B4).

## decide-level-name: Decide: a new database with the same level name

You move to a different database. Each product names its level "repeatable read". Your limit check reads 2 rows and writes 1. Keep the code, or test the behaviour first? Test first. Lock-based repeatable read prevents this write skew. If the new level is snapshot isolation, it allows it.

## Outcomes

- explain-lost-update: Explain how 2 transactions that read one balance lose a debit with no error.
- describe-version-check: Describe how snapshot isolation aborts the second writer of a row.
- handle-abort: State what the application must do after the database aborts a transaction.
- explain-deadlock: Explain how 2 shared locks on one row cause a deadlock.
- explain-write-skew: Explain why snapshot isolation allows write skew on a combined limit.
- weigh-costs: Name the costs of snapshot isolation and of row locks.
- name-the-limits: Name 3 cases where snapshot isolation alone is not sufficient.
- name-the-evidence: Name the evidence that shows each committed withdrawal in the balance.

## Predict

- second-waits: w-1 commits 380.00 EUR, and then w-2 gets the lock. What does w-2 write?
  - reads-again: 300.00 EUR: it reads the new balance first.
  - old-read: 420.00 EUR: it uses the 500.00 EUR that it read.
  - aborted: Nothing: the database aborts w-2.
  - Reason: Read committed has no check before a write. w-2 uses the balance that it read, so the debit of w-1 is lost.
- first-writer: w-1 commits version v2, but w-2 read version v1. What does the database do with w-2?
  - writes-old: It lets w-2 write 420.00 EUR.
  - reads-again: It gives w-2 the new balance of 380.00 EUR.
  - aborts: It aborts w-2.
  - Reason: The row has a newer version than the snapshot of w-2. The database does not change what a transaction read. It aborts the transaction, and the application starts it again.
- alt-row-lock: Both withdrawals hold the shared lock, and each must now write. What occurs?
  - second-waits: w-2 waits, and then it writes 300.00 EUR.
  - deadlock: Each waits for the other, and the database aborts one.
  - both-write: Both write, and one debit is lost.
  - Reason: A writer waits until no other transaction holds the shared lock. Each withdrawal holds it, so neither write can start.
