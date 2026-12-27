# Queue and log model (D2)

Model id: `queue-log`. Source: `crates/sim-models/src/queue_log.rs` (P1-100, slice D2). Bundle: `module-d`. The module documentation has the actors, the edges and the full rules.

It reproduces MF-27 (events out of order) and MF-26 (a message that no worker can read).

## Parameters

| Name              | Default       | Values                                                                                          |
| ----------------- | ------------- | ----------------------------------------------------------------------------------------------- |
| `design`          | `log`         | `queue`, `log`                                                                                  |
| `key`             | `account`     | `account`, `event`. What picks the partition. For `log` only                                    |
| `payments`        | 1             | 1 to 3. Each payment is from its own account                                                    |
| `reversal`        | `yes`         | `yes`, `no`. The reversal of payment 1 is the second event                                      |
| `early-reversal`  | `ignore`      | `ignore`, `retry`. What a worker does with the reversal of a payment that is not posted         |
| `poison`          | `none`        | `none`, `first`. With `first`, no worker can read the event of payment 1                        |
| `at-limit`        | `dead-letter` | `dead-letter`, `discard`                                                                        |
| `max-deliveries`  | 3             | 1 to 8                                                                                          |
| `gap`             | 60 ms         | 1 to 60,000. The time between two events                                                        |
| `amount`          | 120.00 EUR    | 1 to 10^12 minor units, in EUR, PHP, JPY or KWD                                                 |
| `latency`         | 20 ms         | 1 to 60,000. One way, on every edge                                                             |
| `work`            | 40 ms         | 1 to 60,000. The time from the receipt of an event to its posting                               |
| `redeliver-after` | 500 ms        | 1 to 60,000. The visibility timeout of the queue, and the session timeout of the consumer group |

The delivery limit is in use only if a worker can refuse an event: `poison` = `first`, or a reversal with `early-reversal` = `retry`. Only such a run with `at-limit` = `dead-letter` declares the actor `dead-letters`.

## Scenarios that teach

The late payment is the fault `delay` on `broker-to-worker-1` with `by` 200 ms.

| Scenario               | Set                                               | Fault            | Result                                                                     |
| ---------------------- | ------------------------------------------------- | ---------------- | -------------------------------------------------------------------------- |
| Order lost             | `queue`                                           | The late payment | Both invariants are violated. The payment posts and its reversal does not  |
| The fix                | `log`                                             | The late payment | Both hold. The reversal waits in partition 0 behind the payment            |
| The wrong key          | `log`, `key` = `event`                            | The late payment | As the queue: the two events are in different partitions                   |
| Try again later        | `queue`, `early-reversal` = `retry`               | The late payment | Both hold. The reversal comes back after the visibility timeout            |
| Dead letter            | `poison` = `first`, `reversal` = `no`, 2 payments | None             | Both hold. The dead-letter store has 120.00 EUR after three deliveries     |
| Discard                | As above, `at-limit` = `discard`                  | None             | `event-money-counted` is violated: 120.00 EUR is missing                   |
| A partition that waits | As "Dead letter", with 3 payments                 | None             | In the log, payment 3 waits for the dead letter. In the queue, it does not |

A `crash-before-commit` on `worker-1` also loses the order in the queue. In the log, the other worker gets the partition and starts at the committed offset.

## Tables

A row has only the fields that a real broker keeps. So no message has a status.

| Actor           | Table          | Key        | Fields                                                         |
| --------------- | -------------- | ---------- | -------------------------------------------------------------- |
| `broker`, queue | `messages`     | `p1`, `r1` | `sent`: the number of deliveries, then `deleted`               |
| `broker`, log   | `messages`     | `p1`, `r1` | `partition`, `offset`. A delivery or a commit changes no field |
| `dead-letters`  | `dead-letters` | `p1`       | `amount`, `sent`                                               |

- A queue deletes a message when a worker confirms it, when it is in the dead-letter store, or when it is discarded. The trace contract has no row delete. So the field `sent` changes to `deleted`, and the player strikes the row through.
- Queues count the deliveries: SQS has [`ApproximateReceiveCount`](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_ReceiveMessage.html), Service Bus has a [delivery count](https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-dead-letter-queues), and Pub/Sub has a [delivery attempt](https://docs.cloud.google.com/pubsub/docs/handling-failures). Service Bus adds 1 when a delivery fails, not when it starts. Pub/Sub counts only if the subscription has a dead-letter topic.
- A log keeps the partition and the offset of each record. The consumer group keeps its own position ([Kafka consumer](https://kafka.apache.org/42/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html)).

## Invariants

- `account-order`: "Postings of one account in the wrong order". The expected count is 0.
- `event-money-counted`: "Each published amount is posted, waiting or in dead letters". An amount in the dead-letter store counts. An ignored reversal and a discarded message do not.

## What is true for real products

- The visibility timeout is the name in Amazon SQS. In RabbitMQ, a message comes back when the consumer rejects it or its connection closes.
- A standard queue gives at-least-once delivery. A queue with message groups (SQS FIFO) keeps the order of each group. It is a queue that does the work of the key.
- In Apache Kafka, one consumer of a group reads a partition. Order is for each partition, not for the topic.
- Kafka itself has no delivery limit for a consumer group and no dead-letter store. The consumer, or its framework, writes the record to another topic.

The model is simpler than a real product:

- The broker sends the events. A real worker asks for them.
- The key of a record is a short name of the account: `w-a` for `wallet-a`. A packet shows four characters of its key.
- The model gives accounts to partitions in turn. A real log uses a hash of the key.
- A real log worker tries a record again by itself. Here the broker sends it again.
- Nothing replays the dead letters. A real team needs an owner, an alert and a replay.

## Markers

A run records each marker at most once.

| Marker             | It is on                                                                           |
| ------------------ | ---------------------------------------------------------------------------------- |
| `published`        | the first event that goes to the broker                                            |
| `delivered`        | the first event that goes to a worker                                              |
| `waits-behind`     | the first log row that must wait for an earlier record of its partition            |
| `payment-posted`   | the first line of the first payment                                                |
| `reversal-posted`  | the first line of the reversal                                                     |
| `reversal-ignored` | a scene marker when a worker drops the reversal of a payment that is not posted    |
| `reversal-early`   | the worker, when it changes to `failed` because the reversal is too early          |
| `read-failed`      | the worker, when it first changes to `failed` because it cannot read the event     |
| `redelivered`      | the first event that the broker delivers again                                     |
| `worker-crashed`   | a scene marker after a worker crashes                                              |
| `partition-moved`  | a scene marker when the other worker gets the partition                            |
| `dead-lettered`    | the first row in the dead-letter store                                             |
| `discarded`        | the first event that is gone at its limit: its row in a queue, the `skip` in a log |
| `done`             | a scene marker after the last event is finished                                    |
