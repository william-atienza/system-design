# Cloud options sources (P1-331)

This note gives the source of each `[[options]]` row in `lessons/clouds.toml`, and of the service rows `client-limits` and `dead-letters`. Decision: [ADR-019](../../adr/ADR-019-service-options-in-cloud-views.md).

**Review state:** no person has reviewed this note. Check date of each source: 2026-12-25. The forms of a quotation, a summary and an inference are in [cloud-pilot-sources.md](cloud-pilot-sources.md#how-to-read-this-note). The read tool gave stored copies of some pages, from 2026-10-01 to 2026-12-22.

## Sources

| Id | Row | Page | Words of the page |
| --- | --- | --- | --- |
| O1 | AWS usage plans | <https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-usage-plans.html> | "Usage plan throttling and quotas are not hard limits, and are applied on a best-effort basis. In some cases, clients can exceed the quotas" |
| O2 | ElastiCache | <https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/BestPractices.Clients.Redis.LuaScripts.html> | "Lua scripts can run multiple commands atomically"; "A long-running Lua script that is mutating can cause the … server to be unresponsive" |
| O3 | APIM policy, managed and self-hosted gateway | <https://learn.microsoft.com/en-us/azure/api-management/rate-limit-by-key-policy> | "a single counter for each `counter-key` value"; "rate limiting is never completely accurate"; "tracks calls independently at each gateway"; "synchronize locally (among gateway instances across cluster nodes)"; "don't synchronize with … the managed gateway in the cloud" |
| O4 | Azure Managed Redis | <https://learn.microsoft.com/en-us/azure/redis/overview> | "in-memory data store"; "executing a batch of commands as a single transaction"; "Disabling high availability … results in data loss" |
| O5 | Redis retirement | <https://learn.microsoft.com/en-us/azure/azure-cache-for-redis/retirement-faq> | "will be retired on September 30, 2028"; "Enterprise … retired on March 31, 2027" |
| O6 | Apigee Quota | <https://docs.cloud.google.com/apigee/docs/api-platform/antipatterns/non-distributed-quota> | "each Message Processor keeps it's own"; "a total of 200 requests are processed instead of 100"; "a common counter … across all Message Processors" |
| O7 | Apigee service row | <https://docs.cloud.google.com/architecture/best-practices-securing-applications-and-apis-using-apigee> | Quota: "enforce quotas (the number of API calls made) for each consumer"; SpikeArrest: "Applies rate limiting" |
| O8 | Memorystore | <https://cloud.google.com/memorystore> | "in-memory … sub millisecond data access"; "fully managed Valkey service" |
| O9 | AWS REST, HTTP API | <https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html> | "Choose REST APIs if you need features such as API keys, per-client throttling"; "HTTP APIs are designed with minimal features" |
| O10 | Apigee, API Gateway | <https://cloud.google.com/blog/products/application-modernization/choosing-between-apigee-api-gateway-and-cloud-endpoints> | "APIs exposed to third parties or partners"; "a lightweight product designed for exposing APIs at the project level"; "don't require a developer portal" |
| O11 | AWS databases | <https://docs.aws.amazon.com/decision-guides/latest/decision-guides/databases-on-aws-how-to-choose.html> | Aurora: "depends on PostgreSQL or MySQL extensions"; DSQL: "active-active multi-Region replication with strong consistency", "New OLTP workloads", "write throughput beyond the limits of a single instance"; DynamoDB: "looks up items by key and doesn't need joins" |
| O12 | Azure SQL Database | <https://learn.microsoft.com/en-us/azure/azure-sql/database/understand-resolve-blocking?view=azuresql> | "don't acquire shared (S) locks … don't block transactions that are modifying data"; "Queries that modify data might block one another" |
| O13 | Azure PostgreSQL | <https://learn.microsoft.com/en-us/azure/postgresql/overview> | "runs the community version of PostgreSQL"; zone-redundant HA is unavailable in a number of regions (table) |
| O14 | Cloud SQL | <https://docs.cloud.google.com/sql/docs/postgres/high-availability> | Paraphrase of the reply: 2 zones in one region; a commit is in both zones before it is reported |
| O15 | Spanner | <https://docs.cloud.google.com/spanner/docs/isolation-levels> | "Serializable isolation is the default"; "might abort transactions if a workload has high read-write contention" |
| O16 | SQS | <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-queue-types.html> | "nearly unlimited number of API calls per second"; "may be delivered more than once"; "Best-effort ordering" |
| O17 | Amazon MQ | <https://aws.amazon.com/compare/mq-and-sqs/> | "JMS/AMQP/MQTT/STOMP"; use when "Application migration", "Hybrid messaging"; SQS: "Work queues" |
| O18 | Service Bus, Queue Storage | <https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-azure-and-service-bus-queues-compared-contrasted> | "Your queue size doesn't grow larger than 80 GB"; "must store over 80 gigabytes"; table: ordering No / Yes, dead lettering No / Yes, duplicate detection No / Yes |
| O19 | Pub/Sub, Cloud Tasks | <https://docs.cloud.google.com/tasks/docs/comp-pub-sub> | "implicit or explicit invocation"; ordered delivery "best-effort" / "Yes, with ordering keys"; deduplication "Yes" / "No"; scheduled delivery "Yes" / "No" |
| O20 | Pub/Sub, Kafka | <https://docs.cloud.google.com/managed-service-for-apache-kafka/docs/choose-kafka-pubsub> | "31 days" / "Indefinite retention"; "you must manage the cluster size"; "Portability across multiple cloud providers" |
| O21 | Step Functions | <https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html> | "One year" / "Five minutes"; "Exactly-once workflow execution"; "At-least-once"; "non-idempotent actions, such as … processing payments" |
| O22 | Durable Functions, Logic Apps | <https://learn.microsoft.com/en-us/azure/azure-functions/functions-compare-logic-apps-ms-flow-webjobs> | "Code-first (imperative)" / "Designer-first (declarative)"; "A dozen built-in binding types"; C# "currently in preview" |
| O23 | Workflows, Airflow | <https://docs.cloud.google.com/workflows/docs/choose-orchestration> | "great for chaining microservices together"; "Milliseconds." / "Seconds."; "YAML or JSON" / "Python"; "best for batch workloads" |
| O24 | Fargate, Lambda | <https://docs.aws.amazon.com/decision-guides/latest/decision-guides/fargate-or-lambda.html> | "No hard limit" / "15 minutes per invocation"; "maintain in-memory state across requests"; "For each concurrent request, Lambda provisions a separate instance" |
| O25 | Container Apps, AKS, Functions | <https://learn.microsoft.com/en-us/azure/container-apps/compare-options> | "doesn't provide direct access to the underlying Kubernetes APIs"; "you manage cluster configuration and operations"; "optimized for ephemeral functions" |
| O26 | Cloud Run, GKE | <https://docs.cloud.google.com/kubernetes-engine/docs/concepts/gke-and-cloud-run> | "stateless, request or event-driven services"; "can't customize the underlying infrastructure"; "Supports both stateless and stateful applications"; "Manage the Kubernetes clusters" |
| O27 | SQS dead letters | <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html> | "the number of times a consumer can receive a message … before it is moved"; "You must first create a new queue" |
| O28 | Service Bus dead letters | <https://learn.microsoft.com/en-us/azure/service-bus-messaging/service-bus-dead-letter-queues> | "a secondary subqueue … doesn't need to be explicitly created"; "When the delivery count exceeds the limit, the message is moved to the DLQ" |
| O29 | Pub/Sub dead letters | <https://docs.cloud.google.com/pubsub/docs/dead-letter-topics> | "Pub/Sub can forward them to a dead-letter topic"; "Minimum value = 5", "Maximum value = 100" |
| O30 | App Mesh | <https://docs.aws.amazon.com/app-mesh/latest/userguide/what-is-app-mesh.html> | "On September 30, 2026, AWS will discontinue support for AWS App Mesh." |
| O31 | Kinesis Data Streams, Amazon MSK | <https://docs.aws.amazon.com/decision-guides/latest/decision-guides/analytics-on-aws-how-to-choose.html> | "Amazon Kinesis Data Streams on-demand mode scales automatically with no capacity planning"; "existing Kafka applications, tools, and plugins work without changes"; "A provisioned option fits when you need specific instance types or framework versions" |
| O32 | Aurora Global Database | <https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html> | "latency typically under a second"; "little performance impact on the primary DB cluster"; "where your data is written" |
| O33 | Aurora DSQL, multi-Region | <https://docs.aws.amazon.com/aurora-dsql/latest/userguide/disaster-recovery-resiliency.html> | "commits writes synchronously across the active Regions"; "Write latency depends on the geographic distance between those Regions"; "two strongly consistent Regional endpoints" |
| O34 | DynamoDB global tables | <https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-global-table-design.html> | "Strongly consistent read operations on any MRSC replica always return the latest version of an item"; "do not support the transaction APIs"; "must be deployed in exactly three Regions" |
| O35 | Cloud SQL, cross-region replica | <https://docs.cloud.google.com/sql/docs/postgres/replication/cross-region-replicas> | "Promoting a replica is done manually and intentionally"; "Because replication is asynchronous". Summary: a failover can lose recent transactions |
| O36 | Spanner, multi-region | <https://docs.cloud.google.com/spanner/docs/instance-configurations> | "automatic leader failover during regional disruptions"; "additional network latency when these replicas communicate with each other to form a write quorum" |

## Inferences

- **Aurora PostgreSQL, "A standard cluster has one instance for all writes".** The guide says that Aurora DSQL is for "write throughput beyond the limits of a single instance". Aurora PostgreSQL Limitless Database divides the writes, so the text says "a standard cluster".
- **"You write the limiter"** (ElastiCache, Azure Managed Redis, Memorystore). No page shows a complete limiter in these stores. It is a fact of the design.
- **Kinesis Data Streams, "A Kafka application needs changes".** The guide says this about Amazon MSK in the opposite form: with it, a Kafka application needs no changes.
- **Aurora DSQL, "a failover loses no write".** The page says that there is "no risk of data loss due to replication lag".
- **Each text in "When to select it"** is advice of the author, from the pro and the con of the row.

## The first review of the Fintech SME key

An AI agent with the SME key opened each source on 2026-12-25 (review of pull request 420). One row was wrong and 11 were weak. The changes:

- **Step Functions, Standard.** The first text said that a workflow runs exactly one time, and that it is for steps that are not idempotent. The page has the condition "unless you have specified `Retry`", and the saga of D3 uses retries. The row now says "Make each step idempotent".
- **"2 times"** is now "more than once" for a standard SQS queue and for an Express workflow.
- **Memorystore.** The con about a part of the Redis commands is out: that note of the page is not about Valkey.
- **Apigee and API Gateway** have the year of the source in their text.
- **Service Bus dead letters.** A worker can also move a message: "applications can use the DLQ to explicitly reject unacceptable messages".
- **Logic Apps.** The page names a designer, a JSON definition and a preview of C# workflows. The row now names all three, with the year.
- The texts of Azure Managed Redis, DynamoDB global tables, Lambda, Cloud Run and Aurora PostgreSQL are more exact.

## Sources that are not documentation

Three rows use a product page, a comparison page or a blog of the provider (ADR-019 rule 9): Memorystore, Amazon MQ, and Apigee with API Gateway. The blog on Apigee is from 2022.

## Not used

- **Azure Cache for Redis.** Microsoft retires it. The row is Azure Managed Redis.
- **AWS App Mesh.** AWS ended its support on 2026-09-30. No row names it.
- **Azure Application Gateway** as an option for the gateway. It is a load balancer in front of API Management, not an alternative.
- **A second service on Azure for the event log and for the regions.** No good alternative has a source.
- **A mesh for the circuit breaker of E1.** The breaker of the lesson is in the process of the payments service. No page of a mesh was read.
- **AlloyDB, Amazon RDS for PostgreSQL and Lambda durable functions.** Not read.

## Open points

1. **Dead letters (D2).** In the run, worker 1 moves the event after 3 deliveries. On each cloud, the service moves it. Pub/Sub needs 5 deliveries or more. The `setting` of each row says this.
2. **Wallet ledger (D3).** One box has the ledger of 2 wallet services. The row gives one database product for the two.
3. **Apigee.** The pages of the two policies gave no text in this read. The rows use the anti-pattern page and an architecture page. The claims of E2 have their own sources from the pilot.
