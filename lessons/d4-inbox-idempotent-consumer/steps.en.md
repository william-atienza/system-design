# Inbox: the idempotent consumer

## stakes: A deposit that the wallet gets 2 times

A broker can deliver one deposit event 2 times. Then a wallet gets 200.00 EUR for a deposit of 100.00 EUR (MF-03).

The wallet has 20.00 EUR. A deposit of 100.00 EUR waits in the broker: event `evt-41`.

## good-day: The naive design: credit each event

The broker delivers `evt-41` to the wallet service. The service posts a credit of 100.00 EUR. The balance is 120.00 EUR.

## one-message: One message, then the confirmation

The service sends 1 message for the customer. Then it confirms the event to the broker (an acknowledgement). With no confirmation, the broker delivers the event again: at least once (lesson D1).

## ack-lost: The confirmation is lost

The service posts the credit: 120.00 EUR. It sends the message and the confirmation. The confirmation does not arrive, so the broker cannot know of the posting.

## created: 120.00 EUR becomes 220.00 EUR

After 300 ms with no confirmation, the broker delivers `evt-41` again. The service keeps no record of the events that it posted, so it posts a second credit. The balance is 220.00 EUR. No sender paid the second 100.00 EUR: the ledger created it (MF-03).

## two-messages: The customer sees 220.00 EUR

The customer gets a second message for one deposit (MF-05). The app shows 220.00 EUR, and the customer can spend it. The broker gets its confirmation, and no error shows.

## one-transaction: The fix: an inbox row in the same transaction

The inbox is a table with one row for each event. The event ID is its unique key. One transaction inserts the row of `evt-41` and posts the credit. Both commit, or neither commits.

## after-commit: After the commit: the message and the confirmation

The service sends the message after the commit, with the event ID (lesson D1). Then the confirmation is lost, as before.

## second-copy: The broker delivers the event again

The broker has no confirmation, so it delivers `evt-41` again. The inbox has a row with this key.

## key-rejects: The unique key rejects the duplicate

The insert fails on the unique key, so the service posts nothing. It confirms the event, and the broker stops. The balance stays 120.00 EUR, with 1 message. Such a service is an idempotent consumer: a duplicate changes nothing.

## two-transactions: Alternative: 2 transactions

Here the service commits the inbox row first. A second transaction posts the credit. The service stops between the 2 commits. The inbox has the row, and the ledger has no credit.

## short: The customer does not get 100.00 EUR

The broker delivers `evt-41` again. The service finds the inbox row, posts nothing and confirms. The balance stays 20.00 EUR. This breaks "Each confirmed deposit is in the ledger". With one transaction, the same stop leaves no inbox row: the second delivery posts, and the balance is 120.00 EUR.

## options: 4 places for the duplicate check

| Check                           | Pro                            | Con                    |
| ------------------------------- | ------------------------------ | ---------------------- |
| Inbox row in the transaction    | Row and credit commit together | One more table         |
| Unique reference on the posting | No second table (lesson B2)    | For postings only      |
| Cache of seen IDs               | Fast                           | Not in the same commit |
| "Exactly-once" in the broker    | No second table                | Covers the broker only |

## keep-time: The cost: the inbox grows

The deposit posts one time: the balance is 120.00 EUR. The inbox gets one row for each event.

## row-removed: A job removes old rows

A job removes each row after its keep time: here 300 ms. The row of `evt-41` is removed, and the service has no record of the event now.

## late-replay: A late replay: 220.00 EUR again

Later, a replay of the log (lesson D2) delivers `evt-41` again. No row rejects it, so the service posts a second credit: 220.00 EUR.

## keep-longer: The rule: keep the row longer than a replay

The customer gets a second message, and the app shows 220.00 EUR. The inbox worked, but its keep time was too short. Keep a row for as long as a sender or a replay can deliver its event again.

## costs: What an inbox costs

Indicative (verify with SME).

| Dimension  | Inbox row in the transaction              |
| ---------- | ----------------------------------------- |
| Storage    | One row for each event, for the keep time |
| Latency    | One more insert in each transaction       |
| Operations | A job that removes old rows               |
| Limit      | The ledger must be in the same database   |

## when-not: When an inbox table is not sufficient

- The ledger is a different system, such as core banking: no transaction covers both. Then the ledger must reject a second posting with the same reference (lessons B1, B2).
- The event has no stable ID. Do not use the amount and the date: 2 real deposits can be equal.
- Events arrive in the wrong order (lesson D2).

## sender: The inbox does not prove the sender

An attacker can send a false deposit notice with a new ID (MF-45), and the inbox accepts it. Check the signature and the time of each notice first. If a sender can make 2 events for one deposit, the deposit reference and the message type are the key. A return has the reference of its payment (verify with SME).

## audit: What an auditor can check

Each inbox row shows which event the service got, and when. So the rows are evidence, and policy sets how long they stay (verify with SME). Reconciliation stays necessary (lesson G1): it finds a deposit that the inbox did not get.

## decide-key: Decide: the key of the inbox

The inbox key: the delivery ID of the broker, the event ID of the sender, or amount and date? The event ID of the sender. A second delivery can have a new delivery ID, and 2 real deposits can be equal. Stripe says that an endpoint can get one event more than once (verify with SME).

## decide-keep: Decide: how long to keep the rows

Your broker keeps events for 7 days, and a team can replay them. Keep the inbox rows for 1 day, 7 days or longer? Longer. A replay on day 7 can deliver an event of day 1. Policy can demand more time (verify with SME).

## decide-message: Decide: where the message starts

Customers get 2 messages for one deposit. Send the message before the commit, or after it with the event ID? After it. Before the commit, a message can go out for a credit that does not commit. With the event ID, the notifications service can reject a duplicate. An outbox keeps the message if the service stops (lesson D1).

## decide-exactly-once: Decide: the broker has "exactly-once"

Your broker has an "exactly-once" setting. Remove the inbox, or keep it? Keep it. The setting covers the broker only. A sender can publish one deposit 2 times, and a lost confirmation still gives a second delivery.

## Designs

- inbox-split-stop: the inbox with 2 transactions
- inbox-one-tx-stop: the inbox with one transaction
- inbox-late-replay: the inbox that removes rows

## Outcomes

- explain-duplicate-credit: Explain how a lost confirmation makes a wallet service credit one deposit 2 times.
- describe-inbox: Describe how an inbox row with a unique key makes a duplicate event safe.
- explain-one-transaction: Explain why the inbox row and the posting need one transaction.
- select-duplicate-check: Select a place for the duplicate check, and the key of an inbox.
- explain-keep-time: Explain how long an inbox must keep its rows.
- name-the-limits: Name 3 checks that an inbox does not replace.

## Predict

- ack-lost: The broker delivers evt-41 again, and the service has no inbox. What is the balance?
  - one-credit: 120.00 EUR: the service ignores the second delivery.
  - second-credit: 220.00 EUR: the service posts a second credit.
  - Reason: The service keeps no record of evt-41. For the service, the second delivery is a new deposit.
- second-copy: The inbox has a row for evt-41. What does the service do with the second delivery?
  - posts-again: It posts the credit again.
  - confirms-only: It posts nothing and confirms the event.
  - stays-silent: It posts nothing and does not confirm.
  - Reason: The insert fails on the unique key, so nothing posts. With no confirmation, the broker delivers the event again and again.
- two-transactions: The service starts again, and the broker delivers the event again. What is the balance?
  - twenty: 20.00 EUR: the service posts nothing.
  - one-twenty: 120.00 EUR: the service posts the credit.
  - two-twenty: 220.00 EUR: the service posts 2 credits.
  - Reason: The inbox has the row of evt-41, so the second delivery is a duplicate for the service.
