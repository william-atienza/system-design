# Safe schema migration with expand and contract

## stakes: A change of one column can change each amount

A schema is the list of the columns of a table. A schema migration changes it. During a release, such a change can record a wrong amount for each payment, with no error.

The wallet ledger keeps each amount in euros, with 2 decimals. The team wants whole cents (lessons B2 and B7). Each wallet starts with 500.00 EUR.

## good-day: The good day: one version, one unit

Only version 1 of the payments service is in service. Our customer pays 120.00 EUR. Version 1 sends the amount in euros: 120.00. The ledger writes one row. The row has the wallet to debit, the merchant to credit and AMOUNT 120.00.

## one-unit: The column does not store its unit

The app shows "done". The ledger reads AMOUNT as euros. 500.00 EUR minus 120.00 EUR is 380.00 EUR. The column does not store its unit. Each system that reads or writes AMOUNT must know it. This lesson uses EUR only: some currencies have 0 or 3 minor digits (lesson B7).

## in-place: A change in place, with 2 versions in service

The team releases version 2, which sends cents. For some minutes, version 1 and version 2 are in service together. The migration job changes AMOUNT to cents in one step: 500.00 becomes 50000. The column keeps its name.

## wrong-amount: Version 1 sends euros to a column of cents

The second customer pays 120.00 EUR through version 2, which sends 12000. Then our customer pays 120.00 EUR through version 1. Version 1 sends 120.00, because its code did not change. The column holds whole numbers now, so the ledger stores 120. Each reader reads 120 as cents: 1.20 EUR.

## short: The ledger records 1.20 EUR for 120.00 EUR

The app shows "done". The customer paid 120.00 EUR in the shop, and the wallet has 498.80 EUR. The ledger is short by 118.80 EUR for this payment. No system reports an error. This breaks "Each posting has the amount that the customer paid".

## expand: The fix: expand first

Do not change the old column. Expand means: the job adds a new column beside it. Here the new column is AMOUNT MINOR, for whole cents. AMOUNT stays in euros. No code reads the new column, so version 1 and version 2 work. The picture starts after this step.

## two-columns: Version 2 writes the 2 columns

The second customer pays 120.00 EUR through version 2. It writes the 2 columns: 120.00 and 12000. Then our customer pays 120.00 EUR through version 1. Version 1 writes only AMOUNT, so its row has a dash in AMOUNT MINOR.

## old-column: Each version reads the old column

The 2 versions read AMOUNT, which is still in euros. So the dash does no harm. The app shows "done", and the wallet of our customer has 380.00 EUR. Each posting has the amount that the customer paid.

## fill: The job fills the old rows

The job fills AMOUNT MINOR in each row that does not have it, 2 rows at a time. With small groups, each write is short. The job never changes AMOUNT. A posted amount is evidence (lesson F3).

## check: The check must find 0 rows

A check counts the rows where the 2 columns differ. It must find 0 rows: DIFFER 0. Then a later version reads AMOUNT MINOR. Contract is the last step: the job removes AMOUNT, when no version and no job uses it. While each version writes AMOUNT, a step can go back with no loss.

## options: 4 ways to change a column

| Design                     | Pro                 | Con                           |
| -------------------------- | ------------------- | ----------------------------- |
| In place, service stopped  | One step            | No payments during the change |
| Expand and contract        | No stop             | 2 columns, 3 releases or more |
| A new table and a switch   | The old table stays | Each payment writes 2 tables  |
| A view with the old column | Old code stays      | One more object to remove     |

## old-writer: The cost: old code does not know the new column

The fill is complete: each row has a value in the 2 columns. Version 1 is still in service, and its code does not change. Our customer pays 120.00 EUR through it.

## check-finds: The check finds 1 row

The check finds 1 row: version 1 wrote it with no AMOUNT MINOR. The job fills the row, and the next check finds 0 rows. Do the check before each next step. Put the code that keeps a field into service before the code that needs it.

## costs: What expand and contract costs

Indicative (verify with SME).

| Dimension   | Expand and contract                                             |
| ----------- | --------------------------------------------------------------- |
| Consistency | 2 columns must agree until the contract                         |
| Latency     | Each write has one more column                                  |
| Storage     | 2 columns for days or weeks                                     |
| Operations  | 3 releases or more, a fill job and a check                      |
| Failure     | After the contract, the way back is a new column and a new fill |

## early-contract: A contract that comes too early

The check found 0 rows, and version 2 now uses only AMOUNT MINOR. One instance of version 1 is still in service. The job removes AMOUNT.

## payments-stop: The payments of version 1 stop

Our customer pays 120.00 EUR through version 1. Version 1 sends AMOUNT, and the ledger has no such column. The write gets an error, and the app shows "failed". No money moves: that is safe. But each payment through version 1 fails. To go back, the team must add AMOUNT again and fill it.

## when-not: When expand and contract is the wrong design

The wallet of our customer stays at 500.00 EUR.

- The bank has a maintenance window, and a stop is acceptable: change in place, with the service stopped.
- The change only adds a column: expand is sufficient, and there is no contract.
- You do not know each reader of the column: do not contract. A report can still read AMOUNT.

## audit: What an auditor can check

The check finds 0 rows before the contract. A list names each reader of AMOUNT: reports, the data warehouse and the reconciliation job (lesson G1). A second person approves a change of a ledger (lesson F10). Many banks permit a change only in a change window (verify with SME). Then the job removes AMOUNT.

## decide-first: Decide: which code goes into service first

A new column needs 2 changes of code: one keeps the column in each row, and one reads it. Which goes into service first? The code that keeps it. If the reader comes first, it reads rows that old code wrote with no value.

## decide-contract: Decide: when the contract is safe

The job must remove the old column. When: after the release, after the check finds 0 rows, or when no reader is left? When no reader is left. The check is necessary, but it does not find a report that reads the old column. Make the list of readers first.

## decide-window: Decide: the bank has a maintenance window

Each Sunday the bank stops payments for a maintenance window. Change the column in place in that window, or use expand and contract? In place is acceptable. With the service stopped, only one version runs after the change. The cost is the stop, and a short time to go back.

## decide-posted-rows: Decide: the fill and posted rows

A ledger only adds rows: a posted row does not change (lesson F3). The fill must write old rows. Change AMOUNT in place, or write only the new column? Write only the new column, and never change AMOUNT. Ask the auditor if a new column in a posted row is acceptable (verify with SME).

## Designs

- expand-old-writer: expand, with an old writer
- contract-early: the early contract
- contract-after-check: the contract after the check

## Outcomes

- explain-in-place: Explain how a change in place with 2 versions in service records a wrong amount.
- apply-expand: Add a second column and write the 2 columns before a version reads the new one.
- apply-fill-and-check: Fill the old rows in small groups, and check that the 2 columns agree.
- select-design: Select one of 4 ways to change a column of a ledger.
- explain-old-writer: Explain why old code must go out of service before a version reads the new column.
- explain-contract: Explain what occurs when the job removes a column that a version still uses.
- name-the-limits: Name 3 cases in which expand and contract is the wrong design.

## Predict

- in-place: The column is in cents now, and version 1 sends 120.00. How much does the ledger record?
  - full: 120.00 EUR: the ledger converts the amount.
  - cents: 1.20 EUR: the ledger reads 120 as cents.
  - error: Nothing: the write gets an error.
  - Reason: Version 1 does not know the new unit. The column holds whole numbers, so it stores 120. Each reader reads that as 120 cents.
- old-writer: Version 2 writes the 2 columns, and version 1 writes one. What does the check find?
  - none: 0 rows: the fill is complete.
  - one: 1 row where the 2 columns differ.
  - each-row: Each row: the 2 columns have different units.
  - Reason: Version 1 wrote its row after the fill. That row has AMOUNT and no AMOUNT MINOR, so the check counts it.
- early-contract: The job removes AMOUNT while version 1 is in service. What does the customer of version 1 see?
  - done: Done: the ledger ignores the old column.
  - failed: Failed: the write of version 1 gets an error.
  - wrong-amount: Done, with a wrong amount in the ledger.
  - Reason: Version 1 names a column that the table does not have. The ledger writes no row, so no money moves.

## Fields

- posting.amount: The value for the column AMOUNT. The field does not give its unit. Each version sends the unit that its code knows.
- posting.amount_minor: The value for the column AMOUNT MINOR: whole cents. Only version 2 sends it.
