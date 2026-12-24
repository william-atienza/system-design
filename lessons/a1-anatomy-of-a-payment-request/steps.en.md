# Anatomy of a payment request

## stakes: Five systems, and one moves the money

A payment of 120.00 EUR crosses five systems. Only one of them moves the money.

If you cannot name it, you cannot tell a slow payment from a lost one. In the next lesson, that error costs 120.00 EUR.

## front-door: The gateway sends the payment on

A real gateway checks the caller and limits the request rate. Here it only sends the payment on. No money has moved yet.

## recorded: The payments service writes a row first

Row p-1 is pending, 120.00 EUR. It is working data, not the customer's balance or the book of record.

## debit-sent: The service requests a debit

Core banking holds the customer's account and is the book of record. Only core banking can move the money. The service requests a 120.00 EUR debit with its own reference, p-1.

## money-moves: Core banking moves the money

Core banking posts one journal entry 55 ms after the tap: customer debit 120.00 EUR, merchant credit 120.00 EUR. Both accounts are at this bank, so the credit is on-us. If the reply is lost now, the money has still moved.

## captured: The row changes after the reply

The service marks row p-1 captured. In this model, captured means a completed debit. The row said pending for 30 ms after the money moved.

## budget: The app shows "paid" after 110 ms

Each way takes 20 ms to the gateway, 5 ms to the service and 30 ms to core banking. The sum of the hops, there and back, is 110 ms. The 500 ms budget is how long the customer should wait. A timeout is how long one caller waits (verify with SME).

## alt-nested-timeouts: Alternative: the app waits longest

Core banking replies 100 ms late, inside the service's 200 ms timeout. The app waits up to 2,000 ms, longer than the path below it. It shows "paid" after 210 ms, inside the 500 ms budget.

## alt-flat-timeouts: Alternative: the same timeout for every hop

Core banking is 100 ms late again, but the app also waits only 200 ms. It tells the customer that the payment timed out. The 120.00 EUR left the account at 55 ms. "Paid" arrives 10 ms too late. The scene still shows the run with no delay.

## costs: What one synchronous path costs

Indicative. Verify with SME before you size a system.

| Dimension   | One synchronous path                  |
| ----------- | ------------------------------------- |
| Consistency | Outcome known in the same call        |
| Latency     | Sum of every hop: 110 ms, assumed     |
| Cost        | A service per hop to run and secure   |
| Operations  | A timeout per hop, below its caller's |
| Failure     | Less available than any one hop       |

## when-not: When not to use one synchronous path

- The slowest system replies in minutes or hours, such as a batch rail. Accept the payment and tell the customer later (verify with SME).
- The customer does not wait, such as for a scheduled payment.
- A step can safely run after the reply, such as a receipt. Move it off the path.

## audit: What an auditor can follow

The app, the gateway and the payments service log tr-1. Core banking logs p-1. The service must store the link between tr-1 and p-1. Without it, nobody can trace the payment to the journal entry. This evidence is commonly mapped to audit trail controls (verify with SME).

## book-of-record: Which record proves the charge

Core banking's journal proves the charge. If Payment records disagrees, trust the journal. Reconciliation finds the difference. Keep card numbers out of the row and the logs. Otherwise both may come into PCI DSS scope (verify with SME).

## decide-source: Decide: which record do you trust?

A customer disputes a charge. Row p-1 says pending, but core banking's journal shows a 120.00 EUR debit for p-1. Trust Payment records, or core banking? Core banking: its journal is the book of record. The row is working data. If you trust it, you tell a charged customer that no money moved.

## decide-timeouts: Decide: who waits longest?

Core banking can take 800 ms, and the payments service waits for it. Which waits longer, the app or the payments service? The app. If it stops first, it shows a timeout while the money can still move.

## decide-new-hop: Decide: a new hop in the path

A fraud check adds 80 ms each way. The budget stays 500 ms. Keep the old timeouts, or set every timeout again? Set every timeout again: all hops share one budget. With the old timeouts, a caller can stop before a reply that is on time.

## decide-batch-rail: Decide: a rail that replies in hours

A new rail takes payments in a batch file and replies after 2 hours. Keep the synchronous path, accept and tell the customer later, or set each timeout to 2 hours? Do not use one synchronous path: tell the customer later. On the path, the app times out first. A 2-hour timeout breaks the 500 ms budget.

## Outcomes

- name-the-actors: Name the five systems and what each one does.
- find-the-money: Find the step where money moves, and the record that proves it.
- add-up-the-budget: Add the hop times and compare the total with the budget.
- nest-the-timeouts: Set each caller's timeout longer than the path below it.
- name-the-evidence: Name the records that trace a payment to the journal entry.

## Predict

- recorded: Row p-1 says pending, and no money has moved. What does the payments service do next?
  - own-table: It lowers the customer's balance in its own table.
  - ask-core: It requests a debit from core banking.
  - reply-paid: It replies "paid" to the gateway.
  - Reason: Only core banking holds the account. The service can only request a debit, then wait.
- money-moves: The journal entry is posted. When does the service mark row p-1 captured?
  - with-entry: When the entry posts.
  - on-app: When the app shows "paid".
  - on-answer: When core banking's reply arrives.
  - Reason: The row is the service's own record. It changes only when the reply arrives.

## Fields

- Authorization: The app sends this token to prove who the customer is. The gateway checks it and does not send it on.
- X-Customer-Id: The gateway sets this after it checks the token. It must remove a value that comes from outside. The payments service trusts this header and never sees the token.
- amount: The wire form is a whole number of minor units, such as cents, with a currency. Lesson B2 gives the reason.
- debtor.account: The payments service adds this account. The app does not send it, so the app cannot choose whose money moves.
- reference: The app sets one reference for the payment. The payments service sends core banking a different one, and must store the link between the two.
- state: Core banking says debited after it posts the journal entry. The payments service updates its row first, then says paid.
