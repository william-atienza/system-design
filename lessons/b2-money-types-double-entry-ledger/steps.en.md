# Money types and the double-entry ledger

## stakes: A crash between two writes loses 120.00 EUR

A crash between a debit and its credit can make 120.00 EUR vanish, with no error anywhere (MF-20).

Nobody stole it. One wallet paid, the other never received, and no record says where the money should be. Here wallet A opens with 500.00 EUR, and wallet B with nothing.

## money-type: Money is a whole number with a currency

The app asks to move 120.00 EUR from wallet A to wallet B, as transfer tr-1. The amount travels as a money type: the whole number 12000, in minor units, with the currency EUR. It is never a float, and never a number without its currency. Adding EUR to another currency is an error, not a sum.

## two-writes: The naive design keeps one balance per wallet

The ledger store keeps one stored balance for each wallet. The transfers service applies the transfer as two writes. First it lowers wallet A from 500.00 EUR to 380.00 EUR, and that write commits. It logs one line for the write: wallet A debited 120.00 EUR. The line names no other account.

## good-day: On a good day, the second write follows

Then the service raises wallet B from 0.00 EUR to 120.00 EUR, and that write commits too. It answers "done", and the app shows success. The wallets still hold 500.00 EUR between them. Two separate commits made one transfer, and nothing ties the first to the second.

## debit-commits: The debit commits on its own

The same transfer, on a bad day. The service lowers wallet A from 500.00 EUR to 380.00 EUR, and the write commits. One write of two is done, and it cannot be undone by what happens next. Wallet B still shows 0.00 EUR.

## money-gone: The service crashes, and the credit never comes

The service crashes between its two commits. Wallet B is never credited. The wallets hold 380.00 EUR where 500.00 EUR went in, so 120.00 EUR is gone. No error reaches anyone, and the app waits with no answer. "Total money in the system is unchanged by a transfer" is broken (MF-20).

## no-trail: The record cannot say where the money belongs

The only record of the transfer is one line: wallet A debited 120.00 EUR. It names no receiver, so a repair has nothing to work from. Across every line, debits total 620.00 EUR and credits 500.00 EUR. "Sum of debits equals sum of credits" is broken by the same 120.00 EUR. The fix explains that rule.

## accounts: Every account has a type and a normal side

The fix starts with the accounts. The provider's bank account is an asset: a debit (Dr) raises it. A wallet is a liability, money the provider owes its customer: a credit (Cr) raises it, and a debit lowers it. The opening entry shows both sides: Dr settlement bank 500.00 EUR, Cr wallet A 500.00 EUR.

## posting-set: A transfer is one posting set that must balance

The app asks for the same transfer. This service writes no balance. It builds a posting set: Dr wallet A 120.00 EUR, Cr wallet B 120.00 EUR. The debit lowers what the provider owes A, and the credit raises what it owes B. Before anything is written, the ledger checks that debits equal credits in each currency.

## one-entry: Both legs commit as one entry, or neither does

The set balances, so the ledger commits both legs as one journal entry, in one commit. At no moment does the debit exist alone. Postings are append-only: a correction is a new entry, never an edit. No balance is stored. Wallet A is its credits of 500.00 EUR less its debits of 120.00 EUR: 380.00 EUR.

## crash-holds: The same crash, and the books are whole

The service crashes at the same point, after its first commit. Here that commit is the whole entry. Debits and credits both total 620.00 EUR, and the wallets hold 500.00 EUR, so both invariants hold. The app still gets no answer. That outcome is unknown, not failed (lesson A2), and a safe resend needs a key (lesson B1).

## alt-one-transaction: Alternative: both balance writes in one transaction

Keep the stored balances, but commit both writes in one database transaction. Like the fix, the crash then loses nothing. Unlike it, nothing checks what is written. In this run no crash strikes. A 1.00 EUR fee is due, and a defect drops the fee's credit. The service lowers wallet A by 121.00 EUR, to 379.00 EUR.

## alt-reconcile: Alternative: keep single entry and reconcile later

Wallet B gains 120.00 EUR, and the app shows "done". The wallets hold 499.00 EUR: 1.00 EUR is gone, with no error. A scheduled reconciliation with the bank's record finds it, and the crash's 120.00 EUR, hours later. Like the fix, it leaves no loss hidden. Unlike it, it only detects, and a one-line record makes repair guesswork.

## refused: The ledger refuses a set that does not balance

The same defect meets the double-entry ledger. The posting set is Dr wallet A 121.00 EUR, Cr wallet B 120.00 EUR. Debits exceed credits by 1.00 EUR, so the check refuses the whole set. Nothing is posted. Wallet A still holds 500.00 EUR, and both invariants hold.

## fails-closed: The first cost: the ledger fails closed

The app is told "rejected", and the customer's transfer does not happen. That is the price of the check. A defect in the posting code now stops every transfer it touches, at once and in plain sight. Stored balances kept serving and lost 1.00 EUR each time. Plan for that incident: alert on every refused set.

## costs: What the double-entry ledger costs

Indicative, against stored balances. Verify with SME before you size a system.

| Dimension   | Double-entry ledger                              |
| ----------- | ------------------------------------------------ |
| Consistency | Every entry balances: all legs or none           |
| Latency     | One commit per entry; balance reads sum postings |
| Storage     | Every posting kept; none updated or deleted      |
| Operations  | A chart of accounts; corrections are new entries |
| Failure     | Refuses bad sets; ledger down, transfers stop    |

## when-not: When a double-entry ledger is the wrong tool

- The data is not money or value, such as a status or a counter.
- A system of record, such as core banking, keeps these books. A second ledger must be reconciled with it.
- You need a copy for reports. Derive it; never post to it.
- The two legs sit in systems that cannot share one commit (lesson D3).

## not-covered: What a balanced ledger does not prevent

A balanced entry can still be the wrong entry. Double entry does not stop two transfers racing on one balance (lessons B3 and B4). It does not stop an overdraft: this ledger would take wallet A below zero. It does not stop one transfer posting twice (lesson B1). It proves that the books agree with themselves, not with the bank.

## audit: What an auditor can check

Every posting stays in the journal, with its entry and transfer reference, such as tr-1. An auditor can add up any balance from its postings, and confirm that debits equal credits. A correction shows as a new entry. This is commonly mapped to the processing integrity criteria of SOC 2 (verify with SME). This is teaching material, not legal advice.

## customer-funds: The ledger says what customers are owed

Wallets are liabilities, so their total is what the provider owes its customers. The settlement bank account is the asset that backs them. Reconcile the ledger with the bank's own statement, because a ledger cannot check itself against the outside. For e-money and payment firms, this record is commonly mapped to safeguarding rules (verify with SME).

## decide-correction: Decide: a posting went to the wrong wallet

An entry credited 120.00 EUR to wallet C, not to wallet B. Edit the posting, delete the entry, or post a new entry? Post a new entry: Dr wallet C 120.00 EUR, Cr wallet B 120.00 EUR. An edit or a delete breaks the trail, and no auditor can add up the old balances again.

## decide-fee: Decide: a transfer with a fee

A transfer of 120.00 EUR carries a 1.00 EUR fee. Post two entries, one for the transfer and one for the fee, or one entry with three legs? One entry: Dr wallet A 121.00 EUR, Cr wallet B 120.00 EUR, Cr fee income 1.00 EUR. A crash between two entries leaves a transfer without its fee.

## decide-two-systems: Decide: the credit is at another bank

Wallet A pays 120.00 EUR to an account at another bank. Your ledger cannot commit that bank's credit. Debit wallet A alone, post nothing until the bank confirms, or credit a clearing account in the same entry? Credit a clearing account. The entry balances, and the open amount stays visible until the bank confirms (lesson D3).

## Outcomes

- write-money-as-a-type: Represent an amount as whole minor units with a currency, and refuse arithmetic across currencies.
- explain-vanished-money: Explain how a crash between two balance writes makes money vanish without an error.
- state-debit-and-credit: State which side raises an asset and which raises a liability, and why a customer wallet is a liability.
- post-one-entry: Describe why every leg of a transfer commits as one balanced, append-only entry.
- compare-alternatives: Compare a double-entry ledger with stored balances in one transaction and with reconciliation after the fact.
- weigh-costs: Name what a double-entry ledger costs in latency, storage, operations and failure behaviour.
- name-the-limits: Name three failures a balanced ledger does not prevent: races, overdrafts and duplicate postings.
- name-the-evidence: Name the evidence a journal gives an auditor, and why the ledger still needs reconciling with the bank.

## Predict

- debit-commits: The service crashes now, before its second write. What do the wallets hold afterwards?
  - rolled-back: 500.00 EUR: the crash undoes the debit.
  - money-gone: 380.00 EUR: the debit stays and no credit comes.
  - credit-later: 500.00 EUR: the restarted service writes the credit.
  - Reason: The debit committed on its own, so a crash cannot undo it. Nothing recorded that a credit was still owed, so nothing writes it after a restart.
- one-entry: The same crash strikes right after this commit. What do the books hold?
  - debit-only: Only the debit: 120.00 EUR is missing again.
  - neither-leg: Neither leg: the crash rolls the entry back.
  - whole-entry: Both legs: wallet A 380.00 EUR, wallet B 120.00 EUR.
  - Reason: The entry is one commit, and the crash comes after it, so both legs stay. Had the crash come before the commit, neither leg would exist. No state between the two is ever stored.
- alt-one-transaction: Only 120.00 EUR of credits follow that 121.00 EUR debit. What does this design do?
  - refuses: It refuses the transfer and restores wallet A.
  - writes-it: It writes the credit and answers "done".
  - adds-fee: It adds the missing fee credit itself.
  - Reason: Stored balances carry no rule that the writes of one transfer must net to zero. Each write is valid alone, so the design applies what it is given, and 1.00 EUR goes missing with no error.
