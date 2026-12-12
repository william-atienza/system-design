# Anatomy of a payment request

## stakes: One tap, five systems, one place the money moves

One tap on "Pay 120.00 EUR" crosses five systems before the customer sees "paid", and only one of them moves the money.

A team that cannot name that system cannot tell a slow payment from a lost one. The next lesson shows that guess costing 120.00 EUR.

## front-door: The gateway passes the payment in

The API gateway receives the payment, transfer tr-1, from the app. It is the front door for app traffic: in a real system it checks who is calling and limits the rate. Here it passes the payment on to the payments service. No money has moved yet.

## recorded: The payments service writes it down first

The payments service writes the payment into its own table, Payment records: row p-1, pending, 120.00 EUR. This row is the service's working memory of the payment. It is not the customer's balance, and it is not the book of record.

## debit-sent: The service asks core banking to debit

The service sends a debit for 120.00 EUR to core banking, with its own reference, p-1. Core banking holds the customer's account and is the book of record. Only it can move the money. Every other system in the path can only ask, and wait.

## money-moves: The money moves here, and only here

Core banking posts one journal entry: debit the customer 120.00 EUR, credit the merchant 120.00 EUR. Both accounts are at this bank, so the credit is on-us. This is the moment the money moves, 55 ms after the tap. Everything after it is news travelling back. If that news is lost, the money has still moved.

## captured: The answer comes back, and the row catches up

Core banking answers that the debit is done. The payments service marks row p-1 captured, this model's word for a completed debit, and answers "paid" to the gateway. The row now agrees with the journal. For 30 ms it said pending, although the money had already moved.

## budget: The app shows "paid" after 110 ms

The gateway passes "paid" back, and the app shows success 110 ms after the tap. That time is the sum of the hops: 20 ms each way to the gateway, 5 to the service, 30 to core banking. The 500 ms budget is how long the customer should wait. A timeout is when one caller stops waiting (verify with SME).

## alt-nested-timeouts: Alternative: each caller waits longer than the path below

Core banking now answers 100 ms late. The payments service waits up to 200 ms, so the answer still arrives in time. The app waits 2,000 ms, longer than everything below it. It shows "paid" after 210 ms, inside the 500 ms budget. A slow hop costs time, not a wrong answer.

## alt-flat-timeouts: Alternative: one timeout for every hop

The same slow core banking, but the app waits only 200 ms, as long as the service waits for core banking. At 200 ms the app gives up and tells the customer the payment timed out. The 120.00 EUR left the account at 55 ms, and "paid" arrives 10 ms too late. The next lesson starts here.

## costs: What one synchronous path costs

Indicative. Verify with SME before you size a system.

| Dimension   | One synchronous path                  |
| ----------- | ------------------------------------- |
| Consistency | Outcome known in the same call        |
| Latency     | Sum of every hop: 110 ms, assumed     |
| Cost        | A service per hop to run and secure   |
| Operations  | A timeout per hop, below its caller's |
| Failure     | Less available than any one hop       |

## when-not: When one synchronous path is the wrong shape

- The slowest system answers in minutes or hours, such as a batch rail. Accept the payment, then tell the customer later (verify with SME).
- The customer does not wait for the answer, such as a scheduled payment.
- A step can safely run after the reply, such as a receipt. Move it off the path.

## audit: What an auditor can follow

The app, the gateway and the payments service log transfer tr-1. Core banking logs reference p-1. The service must store the link between tr-1 and p-1, or nobody can follow one payment from the tap to the journal entry. This evidence is commonly mapped to audit trail controls (verify with SME). This is teaching material, not legal advice.

## book-of-record: Which record proves the charge

Payment records is the service's working table. The customer's balance, and the proof of a charge, live in core banking's journal. When the two disagree, the journal wins, and reconciliation finds the gap. Keep card numbers out of the row and the logs, or they may come into PCI DSS scope (verify with SME).

## decide-source: Decide: which record do you trust?

Row p-1 says pending, but core banking's journal shows a 120.00 EUR debit for p-1. A support agent must answer the customer. Trust Payment records, or core banking? Core banking. Its journal is the book of record. The row is pending because the answer is late or lost.

## decide-timeouts: Decide: who waits longest?

On a busy day core banking takes up to 800 ms, and the payments service waits for it. The app waits for the payments service. Which should wait longer, the app or the payments service? The app. A caller that gives up first tells the customer "failed" while money may still move.

## decide-new-hop: Decide: a new hop in the path

A fraud check joins the path between the gateway and the payments service, adding 80 ms each way. The budget stays 500 ms. Add it as it is, or fit the budget first? Fit the budget first. Every hop spends from one budget, so set every timeout again with the new hop counted.

## Outcomes

- name-the-actors: Name the five systems a mobile payment crosses and what each one does with it.
- find-the-money: Point to the one step where money moves, and explain why the status row is not the book of record.
- add-up-the-budget: Add up the hop times of a payment path and compare the total with its latency budget.
- nest-the-timeouts: Set each caller's timeout longer than everything it calls, and explain what a flat timeout costs.
- name-the-evidence: Name the records an auditor uses to follow one payment from the tap to the journal entry.

## Predict

- recorded: Row p-1 says pending, and no money has moved. What does the payments service do next?
  - own-table: It lowers the customer's balance in its own table.
  - ask-core: It asks core banking to debit the account.
  - reply-paid: It answers "paid" to the gateway.
  - Reason: The service's table is working memory, not the book of record. Core banking holds the account, so the service can only ask it to debit, and wait.
- money-moves: The journal entry is posted, and row p-1 still says pending. When does the service mark it captured?
  - with-entry: At once: the journal entry updates the row as it posts.
  - on-app: When the app shows "paid".
  - on-answer: When core banking's answer reaches the service.
  - Reason: The row is the service's own record. It changes only when the service hears the news, so it trails the journal by the time the answer takes to travel.
