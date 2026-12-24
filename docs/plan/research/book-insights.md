# Book insights for the lessons: design record (2026-12-23)

The owner asked on 2026-12-23 to use a set of architecture books as reference for the lessons. This page lists 50 findings that the lessons or their specs do not have, or say less clearly. Each finding has a lesson and a task.

No SME has checked this page. The books are general. They are not evidence for a banking rule or for the behaviour of a current product version.

## How to use a finding

1. The author of a lesson reads its rows before the script or the scenario.
2. A finding is an offer, not an order. Use it only if it helps the learner to decide. Lessons stay short: replace a weaker sentence before you add a card.
3. Write your own words in Simplified Technical English. Do not copy text, tables, code or figures from a book. The words on this page are also our own.
4. A lesson that uses a finding names the book and the chapter in its sources.
5. Check each product claim in the current product documentation. Check each banking claim with the SME gate. Tag it "(verify with SME)" until then.
6. Some findings need a model change. If the task does not permit it, follow its "Escalate if" line.
7. No book file enters the repository.

## Findings for the Release 1 lessons

These lessons are published or in work. The extra-scenario tasks P1-58 to P1-60 use these rows. E1 and E2 have no such task: use their rows at the next text change.

| ID | Lesson | Finding | Source | Task |
|---|---|---|---|---|
| BK-01 | A2 | Two cases look the same to the caller. The debit failed, or it is complete and only its reply was lost. A database transaction does not solve this. The reference must go from the app to the database. | DDIA ch. 7, 12 | P1-60 |
| BK-02 | A2 | Retry only an error that can go away, such as a timeout or a deadlock. A retry after a definite reject, such as "account closed", changes nothing. Set a maximum number of retries. | DDIA ch. 7; SDP ch. 6; CAP ch. 9 | P1-60 |
| BK-03 | B1 | A key protects only the part of the path that knows it. TCP, a transaction and a broker each remove some duplicates in their own part. The same key must go through every hop. | DDIA ch. 12 | P1-58 |
| BK-04 | B1 | A second alternative: the server first gives a unique address for one payment, and the app sends every retry there. It costs one more round trip. A reply of "already processed" does not give the first result. | SDP ch. 6 | P1-58 |
| BK-05 | B3 | A row lock cannot lock a row that does not exist. Two transactions sum the debits of today, and each adds a new debit. The fix is a row to lock, such as one counter row for each customer and day. | DDIA ch. 7 | P1-59 |
| BK-06 | B3 | The name of a level does not tell its behaviour. Test the two anomalies on your own database. Do not use the level name as evidence. | DDIA ch. 7 | P1-59 |
| BK-07 | B3 | A conditional update must check the latest committed row, not an old snapshot. Check the number of changed rows: zero means that the debit did not occur. | DDIA ch. 7; PEAA ch. 16 | P1-59 |
| BK-08 | B3 | Serializable snapshot isolation aborts more when transactions are long or when many transactions change one row. Keep the debit transaction short, and do not call another service in it. | DDIA ch. 7 | P1-59 |
| BK-09 | D1 | Do not publish the internal tables. The outbox row is a public contract: a change of a table must not change the event. | EDM ch. 4 | P1-60 |
| BK-10 | D1 | The order of an automatic number is the order of the inserts, not of the commits. A polling relay that reads "all rows after 41" can miss row 40 if row 40 commits later. A pending status or a log reader prevents this. (Our analysis; the book recommends the automatic number.) | EDM ch. 4 | P1-60 |
| BK-11 | D3 | With choreography, success comes from the last service and failure comes from the first. No one place shows a transfer that stopped. An orchestrator gives one state to read. Use choreography only for two or three services with a stable order. | EDM ch. 8 | P1-60 |
| BK-12 | D3 | A deadline that the saga checks only when a reply arrives does not work when no reply arrives. Use a timer. A late reply can come at the same moment. Thus the timer must read the state again before it starts a compensation. | IDDD ch. 4 | P1-60 |
| BK-13 | E1 | Not all errors must count for the breaker. A "too busy" reply and a timeout count. A definite business reject, such as "no funds", does not. | CAP ch. 9 (our conclusion) | next text change |
| BK-14 | E2 | "Read the counter, check it, then write it" is a race: two API servers both allow the last request. The check and the count must be one atomic step in the shared store. | SDI ch. 4 | next text change |
| BK-15 | E2 | Clients that wait the same time all come back together. Add a small random part to the wait. | CAP ch. 9; BA24 "How do we retry on failures?" | next text change |
| BK-16 | G1 | One purchase through a payment provider makes at least two pairs of entries. The first is the payment. The second is the payout to the bank, often days later (verify with SME). The payout can hold many payments in one amount. Match the two stages separately. | BA22 "Reconciliation" | P1-60 |
| BK-17 | G1 | Two copies of one wrong number match. Reconcile with a record that a different system made. Do it all the time, not only after a fault, because software defects also break data. | DDIA ch. 12 | P1-60 |

## Findings for planned lessons

| ID | Lesson | Finding | Source | Task |
|---|---|---|---|---|
| BK-18 | A3 | One payment that calls many services waits for the slowest call. With 5 parallel calls that are each slow 1 time in 100, about 5 payments in 100 are slow. Use percentiles, not the average. | DDIA ch. 1 | P1-102 |
| BK-19 | A3 | A load test that waits for each reply before it sends the next request hides the queue. Send at a fixed rate. | DDIA ch. 1 | P1-102 |
| BK-20 | B4 | Optimistic checks find the conflict at the end, so the work of the loser is lost. For one hot account, most attempts fail in each round. For work that takes a person some minutes, use a lock that has an owner and an end time. | PEAA ch. 16; BA22 "Optimistic locking" | P1-65 |
| BK-21 | B4 | A paused process can continue after its lock ended and write to the balance. Give each lock a number that increases. The store rejects a write with a lower number (a fencing token). | DDIA ch. 8 | P1-65 |
| BK-22 | B6 | "At least once" plus "at most once" gives one effect, not one delivery. Retry gives the first. The duplicate check gives the second. The learner builds the two halves separately. | BA22 "Avoid double charge"; DDIA ch. 12 | P1-102 |
| BK-23 | B7 | Multiply to calculate a charge, such as a tax. Allocate to divide an amount between accounts. 0.05 EUR divided 70/30 gives 0.04 and 0.01, or 0.03 and 0.02, but never 0.06 in total. State who gets the last cent. | PEAA ch. 18 | P1-74 |
| BK-24 | C1 | After a failover, a replica that was behind can give a used ID again. Then two payments have one reference in other systems. Do not use a database counter as an external payment reference. | DDIA ch. 5 | P1-103 |
| BK-25 | C2 | Three guarantees, not two. The customer sees their own payment. The balance does not go back in time between two reads. An effect never shows before its cause. Reads from one fixed replica give the second. | DDIA ch. 5 | P1-103 |
| BK-26 | C2 | Divide "consistency" into two questions. Is the data late? Waiting repairs it. Is the data wrong? Waiting never repairs it. A statement can be a day late. Its sum must never be wrong. | DDIA ch. 12 | P1-103 |
| BK-27 | C3 | A better hash does not divide one hot key. Divide the key itself into sub-accounts, for the few hot accounts only. The cost: each balance read must sum all parts. | DDIA ch. 6 | P1-103 |
| BK-28 | C4 | Show the **thundering herd**: many requests read the ledger database at one time, because the cache has no value. See "Thundering herd" below. | BA24 "How can Cache Systems go wrong?" | P1-103 |
| BK-29 | C6 | Do not compact an event-sourced log to the last event for each key. Compaction is correct for "new state" records. For "120.00 debited" events, it removes money history. | DDIA ch. 11 | P1-103 |
| BK-30 | C6 | Replay needs the rules and rates of that time. Store the version of the fee table and the rate in the event. If not, a replay posts new fees on old payments. | DDIA ch. 11 | P1-103 |
| BK-31 | D2 | Keep three cases separate. The broker cannot deliver the message. The receiver cannot read it. The business rejects a valid request. Only the first two go to an error queue. The third needs a reply to the customer. | EIP ch. 4 | P1-104 |
| BK-32 | D2 | An error queue is not free storage. In one bond-pricing system, slow receivers made price messages expire. The error queue filled and stopped the full messaging server. Alert on its size and its oldest message. | EIP ch. 13 | P1-104 |
| BK-33 | D2 | To put events in order again, a receiver waits for the missing number. If that event never comes, all later events wait. Set a maximum wait and an owner for the gap. | EIP ch. 7 | P1-104 |
| BK-34 | D4 | Keep received IDs longer than the longest time in which a sender can send again. A broker replay can be days old. The same rule as key retention in B1. | EIP ch. 10 | P1-104 |
| BK-35 | D5 | In two-phase commit, a coordinator that stops leaves locks on the accounts. A restart of the database does not remove them. An operator who decides by hand can break the "all or nothing" rule. | DDIA ch. 9 | P1-104 |
| BK-36 | D5 | A third way with no shared commit: write one transfer request to a log. Derive the debit and the credit from it, each with the request ID. Each account side removes duplicates. The funds check comes before the log. | DDIA ch. 12 | P1-104 |
| BK-37 | D6 | You never know that all events of a day arrived. The business chooses: wait, or close the day and post a correction. For money, never drop a late event. | EDM ch. 6; DDIA ch. 11 | P1-104 |
| BK-38 | E3 | An API can accept a payment order, put it in a queue and return an ID at once. "Accepted" is not "paid": the app must show "pending" and have a way to ask. | SDP ch. 3 | P1-104 |
| BK-39 | E5 | A strict rule is not always necessary at that moment. If the bank can correct a wrong approval later, a limit bounds the loss. State if the limit is for each payment or for the total. Ask two questions: what does the correction cost, and can you get the money back? Cash from an ATM: no. | DDIA ch. 12 | P1-104 |
| BK-40 | F5 | "Append only" and "delete personal data" are in conflict, and backups and copies keep the data. Keep personal data out of the ledger events. Store a reference, and delete the data that it points to. | DDIA ch. 11 (our conclusion) | P1-37 |
| BK-41 | G2 | A health check shows that a service runs, not that its result is correct. Send a marked test payment through the path and compare the result. Mark it in a separate field, never with a special amount, and keep it out of the real ledger. | EIP ch. 11 | P1-105 |
| BK-42 | G3 | A short failover timeout can start a failover because of load, and that makes the load worse. If the old primary returns and accepts writes, two primaries debit one balance. The old one must be stopped first. | DDIA ch. 5 | P1-105 |
| BK-43 | G5 | During a rollout, old code reads a new row and does not know the new field. It writes the row back without it. A fee or a flag disappears with no error. Deploy the code that keeps the field before the code that writes it. | DDIA ch. 4 | P1-105 |
| BK-44 | H1 | Show two flows in one scene: the information flow (instructions and netting) and the money flow (settlement between reserve accounts). The app shows "paid" when only the first is complete. | BA22 "Money movement" | P1-41 |
| BK-45 | I9 | A deadline on a message says when to stop processing it. It does not say that the payment did not occur. An expired payment message goes to "unknown", then to an inquiry. | EIP ch. 5 (our conclusion) | P1-65 |
| BK-46 | J1 | Write the events first. Then mark each problem on the board and give it an owner. The missed "reversal received" event is such a mark. | DDDD ch. 7 | P1-88 |
| BK-47 | J2 | Do not try to agree on one bank-wide meaning of "account" or "balance". Give each context its own meaning and write the translation between them. | IDDD ch. 2 | P1-88 |
| BK-48 | J3 | Changes that break a reader: remove or rename a field, change its type, or make an optional field mandatory. A reader that takes only the fields it needs survives an added field. A break needs a new stream, and the owner of the data converts the old events. | SDP ch. 7; EDM ch. 3 | P1-88 |
| BK-49 | J4 | To find the boundary, ask the business one question. Must these two facts be correct together at the commit, or can one follow later? "Later" needs a time limit and an owner. A combined limit is usually "together". | IDDD ch. 10; DDDD ch. 5 | P1-88 |
| BK-50 | K4 | Record real inputs of the old system and run them on the new one. Mask the customer data, or use synthetic data. Compare each step, not only the final balance: two errors can cancel. Some old defects are now part of how people work, so a person must decide on each difference. | CAAP ch. 10 | P1-96 |

## Thundering herd

The owner asked for this topic on 2026-12-24. C4 must use the name, because engineers search for it. Other names are "cache stampede" and "thunder herd".

The case for C4: the app shows a cached balance with its age. Many keys expire at one time, for example after a restart on payday morning. All the requests go to the ledger database, and payments become slow too.

| Cause | Fix | Limit of the fix | Source |
|---|---|---|---|
| Many keys expire at one time | Add a small random part to each expiry time | It does not help one hot key | BA24 "How can Cache Systems go wrong?" |
| One hot key expires | Let one request fill the key. The other requests wait or get the old value with its age | The one request needs a timeout | Our analysis |
| A key never exists | Cache the "not found" reply for a short time | A new account can stay hidden for that time | BA24, same article |
| The cache is down | Limit the reads that go to the database. Payments go first | Some customers do not see a balance for some minutes | BA24, same article |

- These fixes are for display values only. A debit decision never uses the cache (MF-31).
- The book gives a hot key no expiry time. Do not do that for a balance: it hides an old value.
- Clients can make the same herd with retries. E2 teaches that case (BK-15). C4 links to it.
- A slow node that is declared dead moves its load to the other nodes (DDIA ch. 5, 6, 8). That is a cascading failure, not this case. G3 has it (BK-42).

## Where a book's advice does not fit money

These are good "decide" questions: the advice is common, and it fails for payments. The last column is our conclusion.

| Advice | Source | Why it fails for money |
|---|---|---|
| Make a duplicate ID from a hash of the payer, payee, amount and date. | DDIA ch. 12; EDM ch. 7 | A customer can make two real payments with the same data on one day. The hash removes the second. Use a key that the app creates (B1). |
| Replace "add 10" with "set the balance to 110", so that a repeat is safe. | EIP ch. 10 | A repeat is safe, but a different payment between the two writes disappears (MF-09). Post an entry with an ID. |
| Let old messages expire, or delete unimportant bad messages. | EIP ch. 5; CAP ch. 3 | Correct for a price. Never correct for a money event (MF-26). |
| Put requests over the rate limit in a queue and do them later. | SDI ch. 4 | The customer starts a new payment with a new key, and then the queue pays too. Reject with a time to send again (E2). |
| After a failed rollback, discard the event or stop the application. | EDM ch. 8 | Money stays in the clearing account. Keep the saga open, start an alarm and give it an owner (MF-22). |
| Delete outbox rows after the relay publishes them. | EDM ch. 4 | D1 uses the rows as evidence. Archive them, then delete by policy (verify with SME). |
| Send a second confirmation email if in doubt: the harm is small. | CAP ch. 3 | A second "you paid 120.00 EUR" makes customers think that they paid twice (D1, D4). |

## Books

| Key | Title | Author | Used for |
|---|---|---|---|
| DDIA | Designing Data-Intensive Applications | Martin Kleppmann | The main source: isolation, replication, streams, correctness |
| EIP | Enterprise Integration Patterns | Gregor Hohpe, Bobby Woolf | Messaging: error queues, order, duplicates, tests |
| EDM | Building Event-Driven Microservices | Adam Bellemare | Outbox, late events, sagas, event contracts |
| PEAA | Patterns of Enterprise Application Architecture | Martin Fowler | Money allocation, offline locks |
| SDP | Service Design Patterns | Robert Daigneau | Retries, accept-then-process, breaking changes |
| CAP | Cloud Architecture Patterns | Bill Wilder | Queues, busy replies. The cloud product details are old |
| CAAP | Cloud Application Architecture Patterns | Kyle Brown, Bobby Woolf, Joseph Yoder | Replacement of old systems, playback tests |
| IDDD | Implementing Domain-Driven Design | Vaughn Vernon | Contexts, aggregates, long processes |
| DDDD | Domain-Driven Design Distilled | Vaughn Vernon | Event storming, aggregate rules |
| SDI | System Design Interview: An Insider's Guide (2nd edition) | Alex Xu | Rate limiter |
| BA22 | System Design: The Big Archive (2022) | Alex Xu | Short articles: money movement, reconciliation, double charge |
| BA24 | System Design: The Big Archive (2024) | Alex Xu | Short articles: cache faults, retries |

Read, with no finding used:

- **Head First Design Patterns.** The labs already select their patterns (State, Strategy, Decorator).
- **Grokking the System Design Interview.** Its rate limiter chapter adds nothing to E2 and to the row from `SDI`.
- **A file with the title "Clean Architecture".** A different author made this compilation. It is not the book by Robert C. Martin. Do not cite it.

The reader searched each book for the lesson topics and read those parts, not each book from start to end.
