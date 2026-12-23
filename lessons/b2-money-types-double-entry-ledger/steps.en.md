# Money types and the double-entry ledger

## stakes: A crash between two writes loses 120.00 EUR

If a service crashes between a debit and its credit, 120.00 EUR can disappear with no error (MF-20).

Wallet A starts with 500.00 EUR.

## money-type: Money is a whole number with a currency

The app asks to move 120.00 EUR from wallet A to wallet B, as transfer tr-1. The amount is the whole number 12000 with the currency EUR. The unit is the minor unit: here, the cent. Do not use a float. You cannot add amounts in two currencies.

## two-writes: The naive design: one balance per wallet

The transfers service makes two writes. The first lowers wallet A from 500.00 EUR to 380.00 EUR and commits. The service logs one line: wallet A debited 120.00 EUR.

## good-day: On a good day, the second write follows

The second write raises wallet B to 120.00 EUR and commits. The wallets still hold 500.00 EUR. Nothing links the two commits.

## debit-commits: The debit commits, then the service crashes

In a second run, the debit commits and then the service crashes.

## money-gone: The credit does not come

No write credits wallet B. The wallets hold 380.00 EUR, not 500.00 EUR: a transfer must not change the total. The app gets no reply and no error.

## no-trail: The log line names no receiver

The one log line names no receiver. Debits total 620.00 EUR and credits 500.00 EUR: they must be equal.

## accounts: Each account type has a side that raises it

The provider's bank account is an asset: a debit (Dr) raises it. A wallet is a liability: the provider owes it to the customer. A credit (Cr) raises it, and a debit lowers it. The opening entry: Dr settlement bank 500.00 EUR, Cr wallet A 500.00 EUR.

## posting-set: A transfer is one balanced posting set

The service builds a posting set: Dr wallet A 120.00 EUR, Cr wallet B 120.00 EUR. Each line is one leg. The ledger first checks that debits equal credits in each currency.

## one-entry: Both legs commit as one entry, or neither does

The set balances, so the ledger commits both legs as one journal entry. Postings are append-only: a correction is a new entry. The ledger stores no balance: wallet A is 500.00 EUR of credits less 120.00 EUR of debits. Then the service crashes.

## crash-holds: The same crash, and the books balance

As before, the crash comes after the first commit. Here that commit is the whole entry. Debits and credits each total 620.00 EUR. The app still gets no reply: the outcome is unknown (lesson A2). A safe retry needs an idempotency key (lesson B1).

## alt-one-transaction: Alternative: one atomic commit, no journal

Keep the stored balances, but write both in one atomic commit. This design keeps no journal. So "debits equal credits" shows 0.00 EUR against 0.00 EUR: the check has nothing to sum. The app sends the same transfer.

## alt-no-journal: Both balances commit, but no row names the transfer

Both balances commit, and then the service crashes. The wallets hold 500.00 EUR. But no row names a transfer, so there is no audit trail. The app gets no reply.

## alt-reconcile: Alternative: reconcile later

The second alternative keeps the naive design. The scene does not change: it still shows the first alternative. Open Compare to see the naive run beside the fix.

In the naive run, the crash loses 120.00 EUR. A reconciliation with the bank's statement finds the difference. It runs hours later and prevents nothing.

## fee-leg: A defect leaves out one leg

This run has no crash. The app sends the same transfer. The service adds a 1.00 EUR fee. A defect in the posting code leaves out the credit of the fee. The set is Dr wallet A 121.00 EUR, Cr wallet B 120.00 EUR.

## refused: The ledger refuses an unbalanced set

Debits are 1.00 EUR more than credits. The ledger refuses the set and posts nothing. The service sends "rejected" to the app.

## fails-closed: The first cost: the ledger fails closed

The app gets "rejected": the transfer does not occur. A defect in the posting code now stops each transfer that it touches. Stored balances write the same set: 1.00 EUR disappears with no error. Alert on each refused set.

## costs: What the double-entry ledger costs

Indicative, against stored balances (verify with SME).

| Dimension   | Double-entry ledger                                             |
| ----------- | --------------------------------------------------------------- |
| Consistency | Every entry balances: all legs or none                          |
| Latency     | One commit per entry; a read sums the postings of an account    |
| Storage     | Every posting kept; none updated or deleted                     |
| Operations  | A list of accounts and their types; corrections are new entries |
| Failure     | Refuses bad sets; ledger down, transfers stop                   |

## when-not: When not to use a double-entry ledger

- The data is not money or value, such as a counter.
- A book of record, such as core banking, already keeps these books. Reconcile a second ledger with it.
- You need a copy for reports: derive it, and do not post to it.

## not-covered: What a balanced ledger does not prevent

A balanced entry can still be wrong. Double entry does not stop two transfers that change one balance at the same time (lessons B3 and B4). It does not stop an overdraft. It does not stop a duplicate posting (lesson B1). It cannot make two systems commit together: use a clearing account (lesson D3).

## audit: What an auditor can check

The journal keeps each posting with its entry and transfer reference, such as tr-1. An auditor can sum the postings of an account to get its balance, and confirm that debits equal credits. This evidence is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME). This is teaching material, not legal advice.

## customer-funds: The ledger shows what the provider owes customers

Wallets are liabilities: their total is what the provider owes its customers. The settlement bank account is the asset behind them. A ledger cannot check itself against the outside: it cannot prove that the bank holds the money. Reconcile it with the bank's statement. For e-money and payment firms, this is commonly mapped to safeguarding rules (verify with SME).

## decide-correction: Decide: a posting went to the wrong wallet

An entry credited 120.00 EUR to wallet C, but wallet B was the correct wallet. Edit the posting, post a new entry, or delete the posting? Post a new entry: Dr wallet C 120.00 EUR, Cr wallet B 120.00 EUR. An edit or a delete breaks the audit trail.

## decide-fee: Decide: a transfer with a fee

A transfer of 120.00 EUR has a 1.00 EUR fee. One entry with three legs, or two entries? One entry: Dr wallet A 121.00 EUR, Cr wallet B 120.00 EUR, Cr fee income 1.00 EUR. A crash between two entries loses the fee.

## decide-two-systems: Decide: the credit is at another bank

Wallet A pays 120.00 EUR to an account at a different bank. Your ledger cannot commit that bank's credit. Debit wallet A alone, post nothing, or credit a clearing account in the same entry? Credit a clearing account: the entry balances (lesson D3). The ledger refuses a debit alone. With no posting, the journal does not show the payment.

## decide-report-copy: Decide: a balance table for reports

The finance team wants a table of wallet balances for its daily reports. Post each transfer to a second ledger also, or derive the table from the journal? Do not use a second ledger: derive the copy. Two ledgers can disagree, and then you must reconcile them.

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
- posting-set: The service crashes after the ledger's first commit. What does the journal hold?
  - debit-only: Only the debit: 120.00 EUR is gone again.
  - neither-leg: Neither leg: the crash undoes the entry.
  - whole-entry: Both legs: wallet A 380.00 EUR, wallet B 120.00 EUR.
  - Reason: The entry is one commit, so both legs stay. A crash before the commit leaves neither leg.
- alt-one-transaction: The service crashes after the one commit. What do the wallets hold?
  - debit-only: 380.00 EUR: the debit stays and no credit comes.
  - both-written: 500.00 EUR: wallet A 380.00 EUR, wallet B 120.00 EUR.
  - rolled-back: 500.00 EUR: the crash undoes both writes.
  - Reason: Both writes are in one commit, so a crash cannot divide them. A crash before the commit undoes both.
