# Cloud rollout sources, part B: D1, D2, D3, G3 and G4 (P1-314 to P1-317)

This note gives the source of each claim in `lessons/clouds.toml` for lessons D1, D2, D3, G3 and G4. Decision: [ADR-017](../../adr/ADR-017-cloud-services-in-lessons.md). Design record: [cloud-provider-view.md](cloud-provider-view.md). Form: [cloud-pilot-sources.md](cloud-pilot-sources.md).

**Review state:** the Fintech SME Reviewer has not reviewed this note. Check date of each source: 2026-12-25.

**Result in one line:** no lesson needs a new run or a new model parameter. Each run of today has a claim, and 23 claims have a sentence.

## How to read this note

- **Quotation:** words of the provider page, 25 words at most. The read tool gives the page text through a summariser. The author asked for exact words each time.
- **Summary:** the tool gave the content, but not the exact words. Do not treat it as a quotation.
- **Inference:** a conclusion of the author. No provider page states it in these words.
- **Stored copy:** the tool read a stored copy of most pages. The table gives the date of the copy where the tool gave one.
- The tool read only the first 100 000 characters of RG3 and RG13. The body of RG9 was not read.
- No test ran a service in a cloud account (ADR-017, "Limit").

## Sources

| Id | Page | Stored copy |
| --- | --- | --- |
| RA1 | [SQS: the message deduplication ID](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/using-messagededuplicationid-property.html) | 2026-12-19 |
| RA2 | [SQS: queue types](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-queue-types.html) | 2026-12-23 |
| RA3 | [SQS: dead-letter queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html) | 2026-12-25 |
| RA4 | [SQS: FIFO queue delivery logic](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-understanding-logic.html) | 2026-12-20 |
| RA5 | [SQS: visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html) | 2026-12-23 |
| RA6 | [SQS: message quotas](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html) | 2026-12-22 |
| RA7 | [Kinesis Data Streams: terminology and concepts](https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html) | 2026-12-19 |
| RA8 | [AWS Prescriptive Guidance: transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) | 2026-12-23 |
| RA9 | [Aurora PostgreSQL: set up logical replication](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraPostgreSQL.Replication.Logical.Configure.html) | 2026-12-19 |
| RA10 | [Step Functions: choose the workflow type](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html) | 2026-12-24 |
| RA11 | [Step Functions: handling errors](https://docs.aws.amazon.com/step-functions/latest/dg/concepts-error-handling.html) | 2026-12-24 |
| RA12 | [Aurora Global Database: switchover and failover](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html) | 2026-12-20 |
| RA13 | [Aurora Global Database: overview](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html) | not given |
| RA14 | [Aurora DSQL: what it is](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/what-is-aurora-dsql.html) | 2026-12-23 |
| RA15 | [Aurora DSQL: resilience](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/disaster-recovery-resiliency.html) | 2026-12-12 |
| RA16 | [AWS Database Blog: concurrency control in Aurora DSQL](https://aws.amazon.com/blogs/database/concurrency-control-in-amazon-aurora-dsql/) | 2026-12-19 |
| RA17 | [DynamoDB: optimistic locking with a version number](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_OptimisticLocking.html) | 2026-12-17 |
| RA18 | [DynamoDB: how global tables work](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html) | 2026-12-24 |
| RA19 | [DynamoDB: using global tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-global-table-design.html) | 2026-12-21 |
| RA20 | [DynamoDB: request routing with global tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-global-table-design.prescriptive-guidance.request-routing.html) | 2026-12-10 |
| RA21 | [ARC: about Region switch](https://docs.aws.amazon.com/r53recovery/latest/dg/region-switch-plans.html) | 2026-12-15 |
| RA22 | [ARC: Aurora Global Database execution block](https://docs.aws.amazon.com/r53recovery/latest/dg/aurora-global-database-block.html) | 2026-12-11 |
| RA23 | [Route 53: choose a routing policy](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html) | 2026-12-19 |
| RM1 | [Service Bus: enable duplicate detection](https://learn.microsoft.com/en-us/azure/service-bus-messaging/enable-duplicate-detection) | 2026-10-31 |
| RM2 | [Service Bus: message sessions](https://learn.microsoft.com/en-us/azure/service-bus-messaging/message-sessions) | 2026-10-31 |
| RM3 | [Service Bus: dead-letter queues](https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-dead-letter-queues) | 2026-11-25 |
| RM4 | [Service Bus: message expiration](https://learn.microsoft.com/en-us/azure/service-bus-messaging/message-expiration) | 2026-10-30 |
| RM5 | [Service Bus: prevent message loss and duplicate processing](https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-message-loss-and-duplicates) | 2026-12-24 |
| RM6 | [Event Hubs: features and terminology](https://learn.microsoft.com/en-us/azure/event-hubs/event-hubs-features) | 2026-11-23 |
| RM7 | [Azure SQL Database: change data capture](https://learn.microsoft.com/en-us/azure/azure-sql/database/change-data-capture-overview?view=azuresql) | 2026-12-24 |
| RM8 | [Durable Functions: programming model](https://learn.microsoft.com/en-us/azure/azure-functions/durable/programming-model-overview) | 2026-12-06 |
| RM9 | [Durable Functions: errors and retries](https://learn.microsoft.com/en-us/azure/azure-functions/durable/durable-functions-error-handling) | 2026-11-02 |
| RM10 | [Azure SQL Database: failover groups](https://learn.microsoft.com/en-us/azure/azure-sql/database/failover-group-sql-db?view=azuresql) | 2026-12-25 |
| RM11 | [Cosmos DB: consistency levels](https://learn.microsoft.com/en-us/azure/cosmos-db/consistency-levels) | 2026-12-19 |
| RM12 | [Cosmos DB: conflict resolution policies](https://learn.microsoft.com/en-us/azure/cosmos-db/conflict-resolution-policies) | 2026-11-19 |
| RM13 | [Cosmos DB: manage conflicts](https://learn.microsoft.com/en-us/azure/cosmos-db/how-to-manage-conflicts) | 2026-11-20 |
| RM14 | [Blob Storage: manage concurrency](https://learn.microsoft.com/en-us/azure/storage/blobs/concurrency-manage) | 2026-12-23 |
| RM15 | [Blob Storage REST API: Lease Blob](https://learn.microsoft.com/en-us/rest/api/storageservices/lease-blob) | 2026-10-31 |
| RM16 | [Azure Architecture Center: load balancing options](https://learn.microsoft.com/en-us/azure/architecture/guide/technology-choices/load-balancing-overview) | 2026-12-09 |
| RM17 | [Azure Storage: redundancy](https://learn.microsoft.com/en-us/azure/storage/common/storage-redundancy) | 2026-12-20 |
| RM18 | [Azure Storage: disaster recovery and failover](https://learn.microsoft.com/en-us/azure/storage/common/storage-disaster-recovery-guidance) | 2026-12-05 |
| RG1 | [Pub/Sub: exactly-once delivery](https://docs.cloud.google.com/pubsub/docs/exactly-once-delivery) | 2026-12-23 |
| RG2 | [Pub/Sub: order messages](https://docs.cloud.google.com/pubsub/docs/ordering) | 2026-12-22 |
| RG3 | [Pub/Sub: dead-letter topics](https://docs.cloud.google.com/pubsub/docs/dead-letter-topics) | 2026-12-22 |
| RG4 | [Pub/Sub: subscription properties](https://docs.cloud.google.com/pubsub/docs/subscription-properties) | 2026-12-16 |
| RG5 | [Pub/Sub: subscription overview](https://docs.cloud.google.com/pubsub/docs/subscription-overview) | 2026-12-15 |
| RG6 | [Pub/Sub or Managed Service for Apache Kafka](https://docs.cloud.google.com/pubsub/docs/choose-pubsub-kafka) | 2026-12-07 |
| RG7 | [Cloud SQL for PostgreSQL: logical replication and decoding](https://docs.cloud.google.com/sql/docs/postgres/replication/configure-logical-replication) | 2026-12-19 |
| RG8 | [Workflows: understand idempotency](https://docs.cloud.google.com/workflows/docs/understand-idempotency) | 2026-12-17 |
| RG9 | [Workflows: catch errors](https://docs.cloud.google.com/workflows/docs/reference/syntax/catching-errors) | 2026-12-12, body not read |
| RG10 | [Google Cloud Blog: the saga pattern in Workflows](https://cloud.google.com/blog/topics/developers-practitioners/implementing-saga-pattern-workflows) | not given |
| RG11 | [Cloud SQL for PostgreSQL: promote replicas](https://docs.cloud.google.com/sql/docs/postgres/replication/cross-region-replicas) | not given |
| RG12 | [Cloud SQL for PostgreSQL: about disaster recovery](https://docs.cloud.google.com/sql/docs/postgres/intro-to-cloud-sql-disaster-recovery) | not given |
| RG13 | [Spanner: instance configurations](https://docs.cloud.google.com/spanner/docs/instance-configurations) | 2026-12-22 |
| RG14 | [Spanner: replication](https://docs.cloud.google.com/spanner/docs/replication) | 2026-12-10 |
| RG15 | [Cloud Storage: request preconditions](https://docs.cloud.google.com/storage/docs/request-preconditions) | 2026-12-22 |
| RG16 | [Cloud Storage: consistency](https://docs.cloud.google.com/storage/docs/consistency) | 2026-12-22 |
| RG17 | [Cloud Load Balancing: failover for global external Application Load Balancers](https://docs.cloud.google.com/load-balancing/docs/https/global-applb-failover-overview) | 2026-12-04 |
| RG18 | [Cloud Storage: availability and durability](https://docs.cloud.google.com/storage/docs/availability-durability) | 2026-12-20 |

RA16 and RG10 are blog posts of the providers. RG10 is from 2022 and supports no claim alone. No page of `www.postgresql.org` is a source here.

## First readings of P1-314 and P1-316

| First reading | Result | Support |
| --- | --- | --- |
| SQS FIFO removes a duplicate for 5 minutes | Confirmed | Quotations, RA1: "within a 5-minute deduplication window"; "acknowledged but not delivered to consumers" |
| Service Bus has a window of 10 minutes by default | Confirmed | Quotation, RM1: "The default value is 10 minutes and the maximum allowed value is seven days." |
| Pub/Sub gives exactly-once only to a pull in one region | Confirmed, with a limit | Quotations, RG1: "Only the pull subscription type supports exactly-once delivery"; "within a cloud region". It does not remove a second publish |
| Step Functions Standard runs a step once | Confirmed, with a limit | Quotation, RA10: "tasks and states are never run more than once", then "unless you have specified `Retry` behavior in ASL" |
| Durable Functions runs an activity at least once | Confirmed | Quotation, RM8: "The runtime guarantees that each activity runs *at least once* during an orchestration." |
| Workflows makes an HTTP call at most once by default | Confirmed | Quotation, RG8: "at-most-once without automatic retries unless you configure a `try/retry` policy" |
| Aurora Global Database has one write region, and its fence is best effort | Confirmed | Quotations, RA13 and RA12, in the G3 section |
| A forced failover of an Azure SQL failover group can lose data | Confirmed | Quotation, RM10: "can result in potential data loss" |
| Aurora DSQL refuses a conflict at commit | Confirmed | Summary, RA16: contention is handled "at commit time on the server side" |
| Cosmos DB has no strong consistency with more than one write region | Confirmed | Quotation, RM11: "accounts with multiple write regions can't use strong consistency" |
| Spanner uses a quorum | Confirmed | Quotation, RG14: "The write is committed when a majority of voting replicas (or *write quorum*) agree to commit the write." |
| A blob lease gives no epoch number | Confirmed | Quotation, RM15: "When you request a lease, Blob Storage returns a unique lease ID." Summary: the page names no counter |

## D1: dual writes, the outbox and CDC

Boxes: Wallet ledger and Outbox get the database of the pilot (job `records`). Relay is "Your code". Message broker gets the queue service (job `event-queue`).

**Deviation from P1-315:** the task says that the outbox is "Your code". The proposal gives it the database name, because the outbox is a table in the database of the ledger. That is the point of the fix. The lead accepted this on 2026-12-25.

| Behaviour, runs | Cloud | Claim | Source | Support |
| --- | --- | --- | --- | --- |
| A dual write: `dual-write-good`, `dual-write-crash`, `publish-first-crash` | AWS | `same` | RA2 | Quotation: "Guaranteed at-least-once delivery, meaning that every message is delivered at least once" |
| | Azure | `same` | RM5 | Quotation: "Peek lock provides at-least-once delivery, and receive and delete provides at-most-once delivery." |
| | Google Cloud | `same` | RG5 | Quotation: "By default, Pub/Sub offers at-least-once delivery with no ordering guarantees on all subscription types." |
| A relay that reads the database log: `outbox-crash`, `outbox-publish-lost` | AWS | `same` | RA9 | Summary: the parameter `rds.logical_replication` is 0 by default, and 1 turns the feature on. Inference: a relay can read a logical replication slot |
| | Azure | `differs` | RM7 | Quotations: "The CDC capture job runs every 20 seconds, and the cleanup job runs every hour."; "the individual change tables serve as a repository for change data" |
| | Google Cloud | `same` | RG7 | Quotation: "you enable this feature by setting the `cloudsql.logical_decoding` flag to `on`." |
| A polling relay: `polling-relay-crash` | all | `same` | RA8, RM7, RG7 | Inference: each of the 3 databases answers a query on a table. RA8 names this design: "A separate service is in charge of regularly scanning the outbox table for new events." |
| The relay publishes one event 2 times: `outbox-relay-crash` | AWS | `same` | RA2 | Quotation: "a message may be delivered more than once due to retries or network delays". Setting: a standard queue |
| | Azure | `same` | RM1 | Setting: a queue with no duplicate detection. Quotation: "You can't enable or disable duplicate detection after the queue or topic is created." |
| | Google Cloud | `same` | RG1 | Quotation: "A subscription might receive multiple copies of the same message due to publish side duplicates" |

**Why no new run.** The run `outbox-relay-crash` shows a broker that delivers the 2 copies. That is true for a standard SQS queue, for a Service Bus queue with no duplicate detection and for each Pub/Sub subscription. A queue with deduplication removes the second copy only in a window. One note for each cloud says this, and the message of the lesson stays: the consumer must accept a duplicate.

- Quotation, RA8: "the same message or event might be delivered more than once, so you should ensure that the event notification service is idempotent."
- Quotation, RM5: "It doesn't replace idempotent processing on the receive side."
- Inference: with a FIFO queue and the event ID as the deduplication ID, the run would show 1 message, because the relay starts again after 100 ms. The proposal selects the standard queue, so the claim is `same`.

**Relay.** No provider page names a managed service that reads the log of these databases and sends each change to the queue of this lesson. RA8 uses DynamoDB Streams and a Lambda function for a DynamoDB table, which is a different database. So the relay is "Your code". Open doubt 2 is about this.

## D2: queues and logs

**Ruling, accepted by the lead on 2026-12-25.** The lesson has one box, Message broker, for the queue and for the log. One box has one service name on a page (SDC119: one job for one actor). The proposal gives the box the queue service of each cloud, because each queue service has a setting that keeps the order of one account. The log service of each cloud is in a note.

| Behaviour, runs | Cloud | Claim | Source | Support |
| --- | --- | --- | --- | --- |
| A queue with 2 workers: `queue-good`, `queue-late` | AWS | `same` | RA2 | Quotation: "Provides best-effort ordering" |
| | Azure | `same` | RM2 | Inference: a queue with no sessions gives a message to one receiver that is free. RM5 gives the peek-lock mode |
| | Google Cloud | `same` | RG5 | Quotation: "Pub/Sub tries not to deliver an outstanding message to any other subscriber on the same subscription." |
| A log with the account as its key: `log-late`, `log-poison` | AWS | `differs` | RA4, RA3 | Quotations: "No additional messages from the same message group ID are returned until the first message is deleted"; "FIFO queues allow parallel processing of messages across different message group IDs." |
| | Azure | `differs` | RM2 | Quotations: "Only one receiver can have a lock on a session."; "the message is moved to the dead-letter queue (DLQ), and the receiver continues receiving subsequent messages from the session" |
| | Google Cloud | `differs` | RG2 | Quotations: "Messages published with the same ordering key are expected to be received in order."; "order might not be preserved when messages are written to a dead-letter topic" |
| The event ID as the key: `log-event-key-late`, `log-retry-late` | AWS | `same` | RA5 | Quotation: "the message becomes visible again in the queue and can be retrieved by another consumer" |
| | Azure | `same` | RM2 | Quotation: "it becomes available again for the receiver until the MaxDeliveryCount for the queue or subscription is exceeded" |
| | Google Cloud | `same` | RG5 | Quotation: "After the deadline passes, the message is no longer considered outstanding, and Pub/Sub attempts to redeliver the message." |
| A limit with no dead-letter store: `queue-discard` | AWS | `differs` | RA3, RA6 | Quotation, RA6: "By default, a message is retained for 4 days." Inference: `maxReceiveCount` is a part of the redrive policy, so a queue with no dead-letter queue has no delivery limit |
| | Azure | `absent` | RM3, RM4 | Quotations: "The dead-letter queue doesn't need to be explicitly created and can't be deleted"; RM4: "expired messages are dropped" |
| | Google Cloud | `differs` | RG3, RG4 | Quotations: RG3, "retries delivery until the acknowledgment deadline is met or the message expires"; RG4, "Pub/Sub might discard the message independent of the acknowledgment state of the message." |

**What differs in the fix.** In the run `log-poison`, payment 3 of a different account waits, because it is in the same partition. In a FIFO queue, a session or an ordering key, only the messages of the same account wait. The sentence says this. Inference for Azure: the page does not say that other sessions continue. It says that one receiver locks one session.

**Why no new run.** The queue runs are true for each queue service. The log runs show the order of one account, which each queue service gives with a setting. A sentence states the 2 differences: no partition, and no log that keeps a confirmed event.

Notes, one for each cloud, name the log service:

- Quotation, RA7: "Each shard is read by one stream consumer instance at a time, which preserves the order of the records in that shard."
- Quotations, RM6: "Ordered sequence of events within an event hub."; "Multiple consumer groups can read the same event hub simultaneously, each tracking their own position."
- Quotations, RG6: Pub/Sub "Offers ordering within keys." Managed Service for Apache Kafka "Offers ordering within partitions."

Amazon MSK was not read. The retention time of Kinesis Data Streams is not on RA7.

## D3: saga for transfers

Box: Saga log gets the workflow service (job `saga-log`). On each cloud, the service is the coordinator and its log together. Transfers service keeps its name: it starts the workflow.

| Behaviour, runs | Cloud | Claim | Source | Support |
| --- | --- | --- | --- | --- |
| No saga: `no-saga-good`, `no-saga-crash` | all | `same` | RA10, RM8, RG8 | Inference: these runs have no saga log, so the service does nothing in them |
| The coordinator continues after a crash: `saga-crash` | AWS | `differs` | RA10 | Quotations: "Standard Workflows follow an *exactly-once* model, where your tasks and states are never run more than once"; "unless you have specified `Retry` behavior in ASL." |
| | Azure | `differs` | RM8 | Quotations: "The Durable Task runtime uses event sourcing and replay to rebuild orchestrator state"; "If a failure occurs after the activity completes but before the result is recorded, the runtime might rerun it." |
| | Google Cloud | `differs` | RG8 | Quotations: "at-most-once without automatic retries unless you configure a `try/retry` policy"; "make the downstream service idempotent before relying on any retry policy" |
| Compensation, a late step and a repair: `saga-refused`, `saga-late-credit`, `saga-repair` | AWS | `same` | RA11 | Quotations: "When a state reports an error, Step Functions defaults to failing the **entire** state machine execution."; "(`3` by default)" for `MaxAttempts`. Summary: `Catch` names a fallback state, and `States.Timeout` is the error of a task that is too slow |
| | Azure | `same` | RM9 | Quotations: "the orchestrator function compensates by crediting the funds back to the source account"; "Create a durable timer with an `any` task selector." |
| | Google Cloud | `same` | RG8, RG10 | Quotation, RG10: "This is the saga pattern, in which a failed call down the chain triggers a compensation call up the chain." RG9 was not read |

**Why no new run.** The run `saga-crash` is true on each cloud: the saga continues after the crash, and no step runs 2 times in it. The 3 step rules (once, at least once, at most once) differ only in what occurs when a result is unknown. A sentence states the rule of each service. The later runs need a retry, which each service has as a setting.

**A run that needs no model code.** The model of today already makes the at-least-once case. The author ran it in a copy of the repository: the fault `crash-before-commit` on `transfers`, `nth` 2, `restart-after` 500 ms, with `variant` = `orchestrated`. The coordinator gets the reply to the debit and crashes before it records it. After the restart it sends the debit again (marker `step-retried`), and the sender wallet replies `ok` and posts nothing. The run has the markers `start` and `coordinator-crashed` of the fix part. This run is not necessary. If the lead wants it, P1-314 needs no change of the saga model.

- Quotation, RM9, for the Azure note: "This mechanism doesn't end activity function execution that's already in progress."
- Quotation, RA10, for the AWS note: "The at-least-once model makes Express Workflows better suited for orchestrating idempotent actions".
- Summary, RG8, for the Google Cloud note: `http.default_retry` also retries timeouts, and 502 and 504 replies.

## G3: active-passive disaster recovery

Boxes: Region A and Region B get the database (job `region-copy`), with the region on line 2. Lease store gets a store with a conditional write. Forwarder and Failover controller are "Your code" on each cloud.

| Behaviour, runs | Cloud | Claim | Source | Support |
| --- | --- | --- | --- | --- |
| The copy to region B comes later: `good` | AWS | `same` | RA13, RA12 | Quotations: "one *primary* AWS Region where your data is written"; "with latency typically under a second"; RA12: data loss "is usually due to asynchronous replication lag" |
| | Azure | `same` | RM10 | Quotation: "data is replicated to the secondary using asynchronous replication" |
| | Google Cloud | `same` | RG11 | Quotation: "Because replication is asynchronous" |
| A failover and the fence: `slow-unfenced`, `slow-fenced` | AWS | `differs` | RA12 | Quotations: "Aurora also attempts to halt write traffic through the highly-available Aurora storage layer."; "Because fencing writes is a best-effort attempt, it's possible that writes might be momentarily accepted in the old primary Region" |
| | Azure | `absent` | RM10 | Quotation: "Forced failover immediately switches the secondary to the primary role without waiting for recent changes to propagate from the primary." Summary: the page states no fence and no stop of writes in the old primary |
| | Google Cloud | `absent` | RG12 | Quotations: "a split-brain situation can develop"; "make the original primary inaccessible before clients start using the new primary instance" |
| A longer wait before the failover: `long-wait-slow`, `long-wait-one`, `long-wait` | AWS | `same` | RA12 | Quotation: "you can work quickly to perform a cross-Region failover". Inference: Aurora starts no failover between Regions by itself |
| | Azure | `same` | RM10 | Summary: the policy "Customer managed (recommended)" lets you select the time. Quotation, for the other policy: "the grace period can't be set below one hour" |
| | Google Cloud | `same` | RG11 | Quotation: "Promoting a replica is done manually and intentionally." |
| Region A is up again: `region-back` | AWS | `differs` | RA12 | Quotations: "Aurora automatically adds it back to the global cluster as a secondary Region."; "can result in a loss of write transaction data that wasn't replicated to the chosen secondary" |
| | Azure | `differs` | RM10 | Quotation: "When the outage is mitigated, the old primary will automatically reconnect and become a new secondary." |
| | Google Cloud | `differs` | RG12 | Quotation: "then delete the original primary right after you make it inaccessible". Summary: with advanced disaster recovery, Cloud SQL makes the old primary a replica |

**Why no new run.** The fence of the lesson is an epoch check in the write path of the region, which is your code. It works on each cloud. A fence of the provider that fails gives the result of the break run, `slow-unfenced`, which the page already plays. So a parameter "fence: sure or best effort" adds no new picture. The copy is asynchronous on the 3 clouds, as in the model.

**The lost payment.** In `region-back`, region A sends its last row to region B. No provider does this: the old primary comes back as a secondary, or the team deletes it. So the claim is `differs`, and the sentence states the loss. Inference: a row with no copy is not in the new secondary, because the secondary takes the data of the new primary. For AWS the note adds the snapshot. Quotation, RA12: "Aurora attempts to take a snapshot of the old storage volume at the point of failure."

**No recovery time is in a sentence.** RA12 gives the loss as "typically measured in seconds". RM10 gives a listener name with a TTL of 30 seconds. These are not limits, so no sentence has them.

### Ruling on the three box names (P1-316)

| Part | AWS | Azure | Google Cloud | Reason |
| --- | --- | --- | --- | --- |
| Forwarder | Your code | Your code | Your code | It sends a payment by account and epoch, and it reports a timeout. No service does this |
| Failover controller | Your code | Your code | Your code | The team decides when to start. The database service only does the change of role |
| Lease store | DynamoDB | Blob Storage | Cloud Storage | One category: a store with a conditional write, which gives one winner for one epoch |

- **Forwarder.** The row has one category on each cloud, and no DNS service or proxy is in it.
  - Quotation, RA23: a routing policy determines "how Amazon Route 53 responds to queries."
  - Quotation, RA20: "This compute layer code must be aware of data topology and routing rules, and enforce them reliably."
  - Quotation, RM16: "Unlike Load Balancer, Traffic Manager doesn't handle the traffic directly."
  - Summary, RG17: the global load balancer routes by health and by distance. The page names no route by application data.
- **Failover controller.** The category is your code that calls the database service.
  - Quotation, RA22: "Region switch calls `FailoverGlobalCluster` with `AllowDataLoss` set to `true`."
  - Quotation, RA21: "you can orchestrate the specific steps to switch the AWS Region".
  - Inference: an ARC Region switch plan can run the steps, but it keeps no epoch in your lease store and fences no region. So it is in the setting, not on the box.
  - A SQL failover group is a property of the database, so it is on the region boxes.
- **Lease store.**
  - Quotation, RA17: "the condition fails and DynamoDB returns a `ConditionalCheckFailedException`."
  - Quotations, RA19: "Conditional write operations always evaluate the condition expression against the latest version of an item."; "A MRSC global table must be deployed in exactly three Regions."
  - Quotation, RM14: "Azure Storage returns HTTP status code 412 (Precondition Failed)."
  - Quotations, RG15 and RG16: "Request proceeds if the `generation` of the target resource matches the value used in the precondition."; "strong global consistency".
  - Google Cloud: Cloud Storage replaces Spanner of the first reading. Then the 3 clouds have one category, and the generation number is a number that only goes up.

## G4: active-active regions

Boxes: Region A and Region B get the database with more than one write region (job `region-write`). Forwarder is "Your code".

| Behaviour, runs | Cloud | Claim | Source | Support |
| --- | --- | --- | --- | --- |
| Each region posts by itself: `good`, `two-debits` | AWS | `absent` | RA15 | Quotations: "Aurora DSQL commits writes synchronously across the active Regions of a multi-Region cluster."; "with zero replication lag on commit" |
| | Azure | `differs` | RM11, RM12, RM13 | Quotations: "with asynchronous replication to all other regions"; "Last Write Wins is the default conflict resolution policy"; "Conflicts resolved with this policy don't show up in the conflict feed." |
| | Google Cloud | `absent` | RG14 | Quotation: "globally synchronous replication lets you read the most up-to-date data from any Spanner read-write or read-only replica" |
| Debits go to the home region: `home-region` | AWS | `differs` | RA16 | Quotation: "the earliest transaction to commit will succeed, and any remaining transactions will need to be retried." |
| | Azure | `same` | RM11 | Inference: the forwarder is your code, and it sends each debit to one region |
| | Google Cloud | `differs` | RG14 | Quotation: "Client write requests are always processed at the leader replica first." |
| The home region is down: `home-down` | AWS | `absent` | RA15 | Quotations: "strongly consistent database availability, even in cases in which AWS Region is inaccessible"; "eliminates the need for traditional primary-secondary failover operations" |
| | Azure | `same` | RM11 | Inference: your forwarder waits. If it does not wait, the other region does not have the last writes, and the break can occur |
| | Google Cloud | `absent` | RG13 | Quotation: "Maintain write availability across read-write regions with automatic leader failover during regional disruptions." |

**Why no new run.** Aurora DSQL and Spanner commit in the regions together. So the break and the cost of the lesson do not occur on them, and a sentence says so on the first step of each. A true run for them needs a third region, the witness: the scene has 2 regions, and a new actor is out of scope for P1-316. Azure Cosmos DB does what the runs show, if each payment is a new item.

- **Azure, last write wins.** The model adds the 2 debits, so each region shows -100.00 EUR. If the 2 regions change one balance item, Cosmos DB keeps one write. Inference: the other write is lost, and the balance looks correct. Quotation, RM12: "the item with the highest value for the conflict resolution path becomes the winner." The setting "Each payment is a new item" makes the run true.
- **AWS, write skew.** Quotation, RA16: "SELECT FOR UPDATE changes this behavior and flags the read rows for concurrency checks." The setting and the note say this.
- **Inference for AWS and Google Cloud:** "region B refuses the second debit" is the check of your service on the balance that it reads. The database gives it the committed balance.

## Open doubts

1. **Azure SQL, old primary.** RM10 states no fence for a forced failover. It also does not say that the old primary accepts writes. The claim `absent` rests on a page that says nothing. The SME must confirm.
2. **Relay as a service.** DynamoDB Streams with a Lambda function, a Functions trigger and Datastream were not read as relays for these databases. If the lead wants a service name on the relay, a new check is necessary.
3. **Lease store in a third place. Closed on 2026-12-25 (SME review of pull request 408).** The lease store must accept epoch 2 when region A is down.
   - **Azure.** The setting is now a zone-redundant account in a third region, not A and not B. With geo-redundancy, a failover can lose a write. Quotation, RM18: "any data written to the primary that doesn't yet exist within the secondary region is lost permanently." Then a second controller could write the same epoch. The cost is one more dependency: if the third region is down, region A cannot renew its lease, so its writes stop.
   - **AWS.** 3 Regions. Quotation, RA19: a Region accepts writes "as long as there is a second Region that hosts a replica or witness to establish quorum."
   - **Google Cloud.** Summary, RG18: the bucket accepts writes in the available regions during an outage. Quotation, RG18: "stale versions of the object won't be served."
4. **Lease time.** The lesson's lease ends 150 ms after region A goes down. No store page gives a lease with a time and an epoch together. The time is a field that your code writes. Not verified against a provider pattern.
5. **Aurora DSQL, one region down. Closed on 2026-12-25.** RA15 states availability but not what each region does. The sentence now says only that the database stays available.
6. **Spanner leader.** RG13 states the automatic change of the leader, with no time for a multi-region configuration. For a dual-region configuration it says "might take up to 45 minutes". The proposal uses the multi-region configuration.
7. **Cloud SQL, old primary.** RG11 and RG12 do not say in plain words that the old primary still accepts writes after a promotion. The claim rests on the instruction to make it inaccessible. The sentence now has the same form as the Azure one: "the documentation of a promotion states no fence".
8. **Pub/Sub ordering.** RG2 says "expected to be received in order". It does not say that the next message waits for the confirmation of the first one.
9. **Step Functions.** No page that was read says what the service does when the service itself fails in the middle of a step.
10. **D2 box name.** The queue name is on the box in the log runs. The lead can select the log service for the box as an alternative. Then the queue runs need `absent` sentences.
11. **Not read:** Amazon MSK, Kinesis retention, Workflows "Catch errors" (RG9), Firestore, the end of RG3 and RG13.
