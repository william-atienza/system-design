# Isolation behaviours and their anomalies (B3)

Model id: `balance-isolation`. Source: `crates/sim-models/src/isolation/` (P1-04). Bundle: `module-b3`, which lesson B3 has for itself. The module documentation has the actors, the parameters and the full rules.

**Review state:** the SME has not reviewed this page. Treat each cell as unreviewed. The sources were read on 2026-12-22.

## The matrix

"Allowed" means that the anomaly can occur with no error. "Prevented" means that it cannot occur. Instead, one transaction waits or aborts.

| Behaviour (`isolation`)   | Lost update         | Write skew, row reads | Write skew, predicate read          |
| ------------------------- | ------------------- | --------------------- | ----------------------------------- |
| `read-committed`          | Allowed [S1]        | Allowed [S1]          | Allowed [S1] (verify with SME)      |
| `repeatable-read-locking` | Prevented [S1]      | Prevented [S1]        | Allowed [S1] [S2] (verify with SME) |
| `snapshot`                | Prevented [S1] [S3] | Allowed [S1] [S4]     | Allowed [S1]                        |
| `serializable-locking`    | Prevented [S1]      | Prevented [S1]        | Prevented [S1] [S2]                 |
| `serializable-snapshot`   | Prevented [S3] [S4] | Prevented [S3] [S4]   | Prevented [S3] [S4]                 |

Tests assert the first two columns, in both directions. For each cell they run every schedule and 1,000 seeds. Slice 3 of P1-04 adds the predicate column.

Two cells have a tag, because no source gives them in these words. S1 names the phantom, not the predicate form of write skew. These two behaviours allow the phantom, and we conclude that they allow this write skew.

## The anomalies

- **Lost update (MF-09).** Two transactions read 500.00. Each writes its own result. The second write replaces the first, so one debit is not in the balance. S1 calls it P4.
- **Write skew, row reads (MF-11).** Two transactions read the same rows and check one combined limit. Then each updates a different row. S1 calls it A5B.
- **Write skew, predicate read.** Each transaction reads "all rows that match", such as the debits of today. Then each adds a row that matches. A lock on the rows that exist does not stop a new row. S1 gives an example in section 4.2: two tasks of one hour each pass a limit of eight hours.

## Why each behaviour gives this result

| Behaviour                 | Mechanism                                                                                     | Source    | Cost                                        |
| ------------------------- | --------------------------------------------------------------------------------------------- | --------- | ------------------------------------------- |
| `read-committed`          | A read keeps no lock. A write uses the value that the transaction read before                 | [S1]      | A writer waits for a writer                 |
| `repeatable-read-locking` | A shared lock stays on each row that was read, but not on the predicate                       | [S1] [S2] | Waits and deadlocks                         |
| `snapshot`                | Reads use one snapshot. A write to a row that changed after the snapshot aborts               | [S1] [S3] | Aborts and retries                          |
| `serializable-locking`    | A shared lock stays on each row and on each predicate                                         | [S1] [S2] | More waits and deadlocks                    |
| `serializable-snapshot`   | As `snapshot`. It also aborts a transaction when read-write dependencies make a dangerous set | [S3] [S4] | Aborts and retries, some of them not needed |

With `repeatable-read-locking` and `serializable-locking`, "read, then update" on one row can deadlock. Both transactions hold the shared lock, and each waits for the exclusive lock [S5].

After an abort, the application must do the full transaction again, from the first read [S3].

## The level name does not tell the behaviour

The model names behaviours, not products. Two products can use one level name for two behaviours. P2-19 gives the full list per product.

| Product and level             | What its documentation says                                                                               | Source |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- | ------ |
| PostgreSQL, Repeatable Read   | It is snapshot isolation                                                                                  | [S3]   |
| SQL Server, REPEATABLE READ   | Shared locks stay until the transaction completes. Other transactions can insert rows that match          | [S2]   |
| MySQL InnoDB, REPEATABLE READ | A plain `SELECT` uses a snapshot. An `UPDATE` uses the most recent state                                  | [S6]   |
| Oracle Database, serializable | A transaction sees the changes committed before it began. A write to a row that changed later is an error | [S7]   |

Two results follow from these texts, but the texts do not state them:

- InnoDB REPEATABLE READ does not prevent a lost update when a plain `SELECT` reads the balance (verify with SME).
- The serializable level of Oracle Database allows write skew (verify with SME).

## What the model does

These are choices of the model. A database can do them in another way.

- **Read committed** reads the last committed version and does not wait for a writer. SQL Server with its default setting waits instead [S2]. The two still lose the update when both reads come before the first write.
- **First writer wins.** The check for a newer version is at the write, after the wait for the lock. S1 describes the check at the commit ("First-Committer-Wins").
- **The deadlock victim** is the transaction in the cycle that started last. A retry is a new start. It is not important which transaction closed the cycle. Databases use other rules. SQL Server selects by priority, then by the cost of the rollback [S8]. InnoDB tries to select a small transaction [S9]. PostgreSQL says not to rely on the selection [S10].
- **Read-write dependencies.** The check is at the commit. A transaction aborts if it read a row that a concurrent committed transaction changed, and a concurrent transaction read a row that it changes. The model does not look for the full cycle.
- **The two locking behaviours** give the same events now, because the model has no predicate read. Slice 3 adds it.
- **The conditional update** is one statement that reads, checks and writes. It prevents the lost update with every behaviour. With `read-committed` and `snapshot` it does not lock the other wallet, so it does not prevent the write skew (verify with SME).

## Channels

One customer uses two channels at the same time. `app` sends `w-1` and `online-banking` sends `w-2`. Both go to one `payments` service, which runs one transaction for each on `accounts` and `ledger`. Each channel gets the result of its own withdrawal only.

- A channel is `waiting` from its request to its reply. A transaction is `blocked` when it waits for a lock. These are two different waits.
- The table `withdrawals` of the service has the state, the attempt and the last error of each transaction. The table `transactions` of the service has what each transaction read and wrote. It is what the service knows of its own transactions. A database has no table with these rows, so the database has the table `accounts` only.
- With `concurrent-pair`, both channels send at `at`. The schedule starts when the service has both requests.
- The channels add no isolation rule. The tests of the matrix check the same balances and the same aborts as before.

## Scenario: lost update

`workload` is `one-wallet`. Two withdrawals, 120.00 EUR (`w-1`) and 80.00 EUR (`w-2`), from a wallet with 500.00 EUR. The fault is `concurrent-pair` on `accounts` with `at` 0 ms and `schedule` `ababab`: both read, both write, both commit. The correct balance is 300.00 EUR.

| `isolation`               | Final balance | Events | What `w-2` does                          |
| ------------------------- | ------------: | -----: | ---------------------------------------- |
| `read-committed`          |    420.00 EUR |     42 | waits, then replaces the result of `w-1` |
| `repeatable-read-locking` |    300.00 EUR |     45 | deadlock, abort, retry                   |
| `snapshot`                |    300.00 EUR |     43 | waits, write conflict, abort, retry      |
| `serializable-locking`    |    300.00 EUR |     45 | deadlock, abort, retry                   |
| `serializable-snapshot`   |    300.00 EUR |     43 | waits, write conflict, abort, retry      |

## Scenario: write skew on row reads

`workload` is `two-wallets`. One customer has `wallet-1` with 300.00 EUR and `wallet-2` with 200.00 EUR. The bank has a combined limit: one wallet can go below zero, but the sum cannot. `w-1` takes 300.00 EUR from `wallet-1`, and `w-2` takes 300.00 EUR from `wallet-2`. Each transaction reads both rows and checks the sum of 500.00 EUR. The sum pays for one withdrawal. The fault is the same.

| `isolation`               | `wallet-1` | `wallet-2` |    Combined | Events | What `w-2` does                             |
| ------------------------- | ---------: | ---------: | ----------: | -----: | ------------------------------------------- |
| `read-committed`          |       0.00 |    -100.00 | -100.00 EUR |     45 | commits                                     |
| `repeatable-read-locking` |       0.00 |     200.00 |  200.00 EUR |     43 | deadlock, abort, retry, reject              |
| `snapshot`                |       0.00 |    -100.00 | -100.00 EUR |     45 | commits                                     |
| `serializable-locking`    |       0.00 |     200.00 |  200.00 EUR |     43 | deadlock, abort, retry, reject              |
| `serializable-snapshot`   |       0.00 |     200.00 |  200.00 EUR |     41 | the commit is refused, abort, retry, reject |

No row is written two times, so `snapshot` finds no write conflict. The balances agree with the ledger, and the debits equal the credits. Only the invariant `combined-balance-not-negative` shows the overdraft.

## Schedules

Each scenario has 20 schedules. With `read-committed`, 18 of them lose an update. With `read-committed` or `snapshot`, 18 of them give a write skew. The other two run one transaction after the other. With no `schedule`, the seed selects one. With no fault, Online banking sends `w-2` when Mobile app has the result of `w-1`, and every behaviour is correct.

The steps of the schedule all occur at one simulated time, 20 ms after the requests. The player shows them in order.

## Markers

A run records each marker at most once. `isolation::MARKERS` lists them.

| Marker                  | Meaning                                                           | Where it occurs                              |
| ----------------------- | ----------------------------------------------------------------- | -------------------------------------------- |
| `opening`               | The first wallet gets its opening balance                         | all runs                                     |
| `first-request`         | Mobile app sends `w-1`                                            | all runs                                     |
| `second-request`        | Online banking sends `w-2`                                        | all runs                                     |
| `first-read`            | The first transaction reads the balance                           | all runs                                     |
| `second-read`           | The other transaction reads the balance                           | all runs in which both read                  |
| `first-write`           | The first new balance, not committed                              | all runs that write                          |
| `lock-wait`             | A transaction first waits for a lock                              | runs in which locks conflict                 |
| `lock-granted`          | A transaction first continues after a wait                        | runs in which a wait ends with the lock      |
| `deadlock`              | The victim of a deadlock first aborts                             | the two locking behaviours                   |
| `write-conflict`        | A transaction first aborts because the row changed                | the two snapshot behaviours, one wallet      |
| `serialization-failure` | A transaction first aborts because its dependencies are dangerous | `serializable-snapshot`, two wallets         |
| `retry`                 | A transaction first starts again                                  | runs with an abort                           |
| `first-commit`          | The first commit changes the balance                              | all runs that commit                         |
| `second-commit`         | The second commit changes the balance                             | runs with two commits                        |
| `lost-update`           | The balance first differs from the ledger                         | `read-committed`, one wallet                 |
| `write-skew`            | The combined balance is first below zero                          | `read-committed` and `snapshot`, two wallets |
| `rejected`              | The balance is too low for a withdrawal                           | an amount above the balance                  |
| `failed`                | A transaction aborted on its last attempt                         | `max-attempts` 1                             |
| `done`                  | Each channel has its result                                       | all runs                                     |

## Sources

- **S1** H. Berenson, P. Bernstein, J. Gray, J. Melton, E. O'Neil, P. O'Neil, "A Critique of ANSI SQL Isolation Levels", 1995: Table 2 (lock durations), Table 4 (anomalies per level) and section 4.2 (snapshot isolation). <https://arxiv.org/abs/cs/0701157>
- **S2** Microsoft, SQL Server documentation, "SET TRANSACTION ISOLATION LEVEL". <https://learn.microsoft.com/en-us/sql/t-sql/statements/set-transaction-isolation-level-transact-sql?view=sql-server-ver17>
- **S3** PostgreSQL 19 documentation, section 13.2, "Transaction Isolation". <https://www.postgresql.org/docs/19/transaction-iso.html>
- **S4** D. Ports, K. Grittner, "Serializable Snapshot Isolation in PostgreSQL", 2012: sections 2.1, 3.2, 3.3 and 5.2. <https://arxiv.org/abs/1208.4179>
- **S5** Microsoft, SQL Server documentation, "Transaction locking and row versioning guide". <https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-transaction-locking-and-row-versioning-guide?view=sql-server-ver17>
- **S6** MySQL 8.4 Reference Manual, section 17.7.2.1, "Transaction Isolation Levels". <https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html>
- **S7** Oracle AI Database 26 documentation, "Data Concurrency and Consistency". <https://docs.oracle.com/en/database/oracle/oracle-database/26/cncpt/data-concurrency-and-consistency.html>
- **S8** Microsoft, SQL Server documentation, "Deadlocks guide". <https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-deadlocks-guide?view=sql-server-ver17>
- **S9** MySQL 8.4 Reference Manual, section 17.7.5.2, "Deadlock Detection". <https://dev.mysql.com/doc/refman/8.4/en/innodb-deadlock-detection.html>
- **S10** PostgreSQL 19 documentation, section 13.3, "Explicit Locking". <https://www.postgresql.org/docs/current/explicit-locking.html>
