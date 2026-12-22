# Money types and the double-entry ledger

## stakes: A crash between two writes loses 120.00 EUR

If a service crashes between a debit and its credit, 120.00 EUR can disappear with no error (MF-20).

Wallet A starts with 500.00 EUR.

## money-type: Money is a whole number with a currency

The app asks to move 120.00 EUR from wallet A to wallet B, as transfer tr-1. The amount is the whole number 12000 in minor units, with the currency EUR. Do not use a float. To add two currencies is an error.

## two-writes: The naive design: one balance per wallet

The transfers service makes two writes. The first lowers wallet A from 500.00 EUR to 380.00 EUR and commits. The service logs one line: wallet A debited 120.00 EUR.

## good-day: On a good day, the second write follows

The second write raises wallet B to 120.00 EUR and commits. The wallets still hold 500.00 EUR. Nothing links the two commits.

## debit-commits: The debit commits, then the service crashes

In a second run, the debit commits and then the service crashes.

## money-gone: The credit does not come

No write credits wallet B. The wallets hold 380.00 EUR, not 500.00 EUR: a transfer must not change the total. The app gets no reply and no error.

## no-trail: The record names no receiver

The one log line names no receiver. Debits total 620.00 EUR and credits 500.00 EUR: they must be equal.

## accounts: Every account has a type and a normal side

The provider's bank account is an asset: a debit (Dr) raises it. A wallet is a liability: the provider owes it to the customer. A credit (Cr) raises it, and a debit lowers it. The opening entry: Dr settlement bank 500.00 EUR, Cr wallet A 500.00 EUR.

## posting-set: A transfer is one balanced posting set

The service builds a posting set: Dr wallet A 120.00 EUR, Cr wallet B 120.00 EUR. The ledger first checks that debits equal credits in each currency.

## one-entry: Both legs commit as one entry, or neither does

The set balances, so the ledger commits both legs as one journal entry. Postings are append-only: a correction is a new entry. It stores no balance: wallet A is 500.00 EUR of credits less 120.00 EUR of debits. Then the service crashes.

## crash-holds: The same crash, and the books are whole

As before, the crash comes after the first commit. Here that commit is the whole entry. Debits and credits each total 620.00 EUR. The app still gets no reply: the outcome is unknown (lesson A2). A safe retry needs an idempotency key (lesson B1).

## alt-one-transaction: Alternative: one atomic commit, no journal

Keep the stored balances, but write both in one atomic commit. A crash cannot divide the transfer. But no journal exists, so there is no audit trail. This run has no crash. A defect drops the credit of a 1.00 EUR fee: the service lowers wallet A by 121.00 EUR.

## alt-reconcile: Alternative: reconcile later

Wallet B gets 120.00 EUR. No account holds the 1.00 EUR fee, and without a journal nobody can trace it. The naive design logs each write: a scheduled sum of its lines finds the 1.00 EUR. A reconciliation with the bank's record finds the crash's 120.00 EUR. Both come hours later and prevent nothing.

## refused: The ledger refuses an unbalanced set

The same defect occurs with the double-entry ledger. The set is Dr wallet A 121.00 EUR, Cr wallet B 120.00 EUR. Debits are 1.00 EUR more than credits, so the ledger refuses the set and posts nothing.

## fails-closed: The first cost: the ledger fails closed

The app gets "rejected": the transfer does not occur. A defect in the posting code now stops each transfer that it touches. Stored balances completed each transfer and recorded no fee. Alert on each refused set.

## costs: What the double-entry ledger costs

Indicative, against stored balances (verify with SME).

| Dimension   | Double-entry ledger                                                  |
| ----------- | -------------------------------------------------------------------- |
| Consistency | Every entry balances: all legs or none                               |
| Latency     | One commit per entry; a read sums postings or uses a derived balance |
| Storage     | Every posting kept; none updated or deleted                          |
| Operations  | A chart of accounts; corrections are new entries                     |
| Failure     | Refuses bad sets; ledger down, transfers stop                        |

## when-not: When not to use a double-entry ledger

- The data is not money or value, such as a counter.
- A book of record, such as core banking, keeps these books: reconcile a second ledger with it.
- You need a copy for reports: derive it, and do not post to it.

## not-covered: What a balanced ledger does not prevent

A balanced entry can still be wrong. Double entry does not stop two transfers that race on one balance (lessons B3 and B4). It does not stop an overdraft or a duplicate posting (lesson B1). It cannot make two systems commit together: use a clearing account (lesson D3).

## audit: What an auditor can check

The journal keeps each posting with its entry and transfer reference, such as tr-1. An auditor can sum any balance and confirm that debits equal credits. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME). This is teaching material, not legal advice.

## customer-funds: The ledger says what customers are owed

Wallets are liabilities: their total is what the provider owes its customers. The settlement bank account is the asset behind them. A ledger cannot check itself, so reconcile it with the bank's statement. For e-money and payment firms, this is commonly mapped to safeguarding rules (verify with SME).

## decide-correction: Decide: a posting went to the wrong wallet

An entry credited 120.00 EUR to wallet C, but wallet B is correct. Edit it, delete it, or post a new entry? Post a new entry: Dr wallet C 120.00 EUR, Cr wallet B 120.00 EUR. An edit or a delete breaks the audit trail.

## decide-fee: Decide: a transfer with a fee

A transfer of 120.00 EUR has a 1.00 EUR fee. Two entries, or one entry with three legs? One entry: Dr wallet A 121.00 EUR, Cr wallet B 120.00 EUR, Cr fee income 1.00 EUR. A crash between two entries loses the fee.

## decide-two-systems: Decide: the credit is at another bank

Wallet A pays 120.00 EUR to an account at a different bank. Your ledger cannot commit that bank's credit. Debit wallet A alone, post nothing, or credit a clearing account in the same entry? Credit a clearing account. The entry balances, and the account shows the amount until the bank confirms (lesson D3).

## Outcomes

- write-money-as-a-type: Write an amount as whole minor units with a currency.
- explain-vanished-money: Explain how a crash between two writes loses money with no error.
- state-debit-and-credit: State why a wallet is a liability, and which side raises it.
- post-one-entry: Explain why all legs of a transfer commit as one balanced entry.
- compare-alternatives: Compare a double-entry ledger with one atomic commit of balances, and with later reconciliation.
- weigh-costs: Name the costs of a double-entry ledger.
- name-the-limits: Name three failures that a balanced ledger does not prevent.
- name-the-evidence: Name the evidence that a journal gives an auditor, and why you still reconcile with the bank.

## Predict

- debit-commits: The service crashed before its second write. What do the wallets hold now?
  - rolled-back: 500.00 EUR: the crash undoes the debit.
  - money-gone: 380.00 EUR: the debit stays and no credit comes.
  - credit-later: 500.00 EUR: the service restarts and writes the credit.
  - Reason: The debit committed alone, so a crash cannot undo it. No record says that a credit is owed.
- one-entry: The service crashed after this commit. What does the journal hold?
  - debit-only: Only the debit: 120.00 EUR is gone again.
  - neither-leg: Neither leg: the crash undoes the entry.
  - whole-entry: Both legs: wallet A 380.00 EUR, wallet B 120.00 EUR.
  - Reason: The entry is one commit, so both legs stay. A crash before the commit leaves neither leg.
- alt-one-transaction: The credits that follow total only 120.00 EUR. What does this design do?
  - refuses: It refuses the transfer and restores wallet A.
  - writes-it: It writes the credit and replies "done".
  - adds-fee: It adds the missing fee credit itself.
  - Reason: Stored balances have no rule that the writes of one transfer must balance. The design writes what it gets.
