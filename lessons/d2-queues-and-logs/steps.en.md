# Queues and logs

## stakes: A reversal that arrives before its payment

A queue with 2 workers can deliver a reversal before its payment. Then the customer pays 120.00 EUR and gets nothing back (MF-27).

The payments service publishes a payment of 120.00 EUR, then its reversal.

## queue: The naive design: a queue with 2 workers

A queue gives each event to one free worker. The worker posts the event and confirms it. A real queue then deletes it. Worker 1 posts the payment at 80 ms, and worker 2 the reversal at 140 ms.

## late: The payment is late on its way to worker 1

The payment is 200 ms late. Worker 2 is free, so the queue gives it the reversal.

## ignored: Worker 2 ignores the reversal

Worker 2 finds no payment to reverse. At 140 ms, it posts nothing and confirms the event. This breaks "No account has postings out of order". The reversal is not counted: this also breaks "Each published amount is counted" (MF-27).

## not-reversed: The customer does not get 120.00 EUR back

Worker 1 posts the payment at 280 ms. The counted amount stays at 120.00 EUR of 240.00 EUR.

## account-key: The fix: a log with the account as its key

A log keeps events in partitions, in the order of arrival. The key of an event selects its partition. Here the key is the account, so the 2 events go to partition 0. Each partition has one worker. The payment is 200 ms late.

## waits: The reversal waits behind the payment

In partition 0, the reversal is behind the payment. The offset is the place of an event: 0, then 1. Worker 2 is free, but only worker 1 reads partition 0.

## in-order: Worker 1 posts the payment, then the reversal

Worker 1 posts the payment at 280 ms. Then it posts the reversal at 360 ms. It confirms each event with a commit. The customer has the 120.00 EUR back. The log keeps events for a limited time. In that time, a new service can read them all.

## event-key: Alternative: the event ID as the key

Each partition gets the same load. But the reversal is in partition 1, and worker 2 gets it first. If worker 2 ignores the reversal, the result is that of the queue. Here it does not confirm the reversal. A log keeps the order only between events with one key.

## retry: Alternative: deliver the early reversal again

After 500 ms, the log delivers the reversal again. Worker 2 posts it at 640 ms, not at 360 ms. A queue can do the same. If the payment never comes, the reversal goes to the dead-letter store. The ledger must ignore a duplicate: lesson D4 shows how.

## cannot-read: The cost: one event that no worker can read

Here 3 customers each pay 120.00 EUR. Worker 1 cannot read the event of payment 1: a poison message. It does not confirm it. Worker 2 posts payment 2, which is in partition 1. Payment 3 is in partition 0, behind payment 1.

## blocked: Payment 3 waits behind payment 1

The log delivers payment 1 again 2 times, 500 ms apart, and worker 1 cannot read it. Worker 2 is free, but it does not read partition 0.

## dead-letter: After 3 deliveries: the dead-letter store

After delivery 3, worker 1 moves the event to the dead-letter store, with its amount. The 120.00 EUR stays counted, and a person must correct the event. Then worker 1 posts payment 3, at 1 180 ms. In a Kafka consumer group, the worker reads the event again and writes the dead letter.

## costs: Pros and cons of a queue and of a log

| Design | Pros                                                           | Cons                                                                                            |
| ------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Queue  | Add workers at any time. A poison message stops no other event | No order with 2 workers, unless it has message groups. A confirmed event is gone                |
| Log    | Order for each key. Events stay for new services               | A poison message stops its partition. One worker for each partition. The log deletes old events |

## which: When to use a queue, and when a log

| Work                                | First choice, and why                               |
| ----------------------------------- | --------------------------------------------------- |
| Tasks with no order, such as emails | Queue: add workers for a high load                  |
| Events of one account, in order     | Log, with the account as its key                    |
| 2 or more services read each event  | Log: each service keeps its own position in the log |

## when-not: When not to use a log with the account as its key

- The order must hold between 2 accounts: partitions have no common order.
- One account has most of the events: more workers do not help.
- You plan to add partitions: a key can then move to a different partition.

## no-store: A queue with a limit and no dead-letter store

Here a queue has the 3 payments and a limit of 3 deliveries. Worker 1 cannot read payment 1. Worker 2 posts payments 2 and 3: they do not wait.

## deleted: The queue discards a payment of 120.00 EUR

After delivery 3, the queue discards the event. Payment 1 never posts, and no error stays. Only 240.00 EUR of 360.00 EUR is counted (MF-26).

## audit: What an auditor can check

Sum the published events: each amount is posted, waiting or in the dead-letter store. Each dead letter needs an owner, an alert and a way to send it again. The store must keep it until a person corrects it.

## decide-refunds: Decide: refunds post before their payments

Your queue has 4 workers, and some refunds post before their payments. More workers, one worker, or a log with the account as its key? The log. More workers change nothing, and one worker limits the speed of all accounts.

## decide-emails: Decide: one email for each payment

A service sends one email for each payment. The order has no effect, and the load is high at noon. A queue or a log? A queue. You add workers at noon, and one email that fails stops no other email.

## decide-stopped: Decide: one event stops a partition

One event that no worker can read stops a partition with 2 000 accounts. Deliver it with no limit, go past the event, or move it to a dead-letter store? Move it, after a limit of deliveries. Then hold the later events of that account until a person corrects this one. The simulation does not hold them.

## decide-dead-letters: Decide: 12 events in the dead-letter store

The dead-letter store has 12 payment events, and the oldest is 3 days old. Delete them, send them again now, or find the cause first? Find the cause first, then send them again in order.

## Designs

- log-event-key-late: the log with the event as key
- log-retry-late: the log that delivers again
- queue-discard: the queue with no dead letters

## Outcomes

- explain-order-lost: Explain how a queue with 2 workers loses the order of a payment and its reversal.
- describe-log-key: Describe how a log with the account as its key keeps the order of one account.
- weigh-queue-log: Name one advantage and one disadvantage of a queue and of a log.
- select-design: Select a queue or a log for a type of work, and select the key of a log.
- explain-dead-letters: Explain why a dead-letter store keeps an amount counted, and what the store needs.

## Predict

- late: Worker 2 has a reversal, and the ledger has no payment for it. What does worker 2 do?
  - ignores: It posts nothing and confirms the event.
  - waits: It waits for the payment.
  - Reason: The worker cannot know that the payment is late. It finds nothing to reverse.
- cannot-read: Payment 3 is in partition 0, behind payment 1. Worker 2 is free. Which worker posts payment 3?
  - worker-2-now: Worker 2, immediately.
  - worker-1-later: Worker 1, after payment 1 leaves the partition.
  - nobody: No worker: the event is lost.
  - Reason: A partition has one worker, which reads it in order.
