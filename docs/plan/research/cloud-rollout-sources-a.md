# Cloud rollout sources, part A: A2, B1, D7, G1, C1 and C2 (P1-312, P1-313)

This note gives the source of each claim in `lessons/clouds.toml` for lessons A2, B1, D7, G1, C1 and C2. It also has the written check of B2, B7 and E1. Decision: [ADR-017](../../adr/ADR-017-cloud-services-in-lessons.md). Design record: [cloud-provider-view.md](cloud-provider-view.md). The note of the pilot is [cloud-pilot-sources.md](cloud-pilot-sources.md).

**Review state:** the Fintech SME Reviewer has not reviewed this note. Check date of each source: 2026-12-25.

## How to read this note

- **Quotation:** words of the provider page, 25 words at most. The read tool gives the page text through a summariser. The author asked for exact words each time.
- **Summary:** the tool gave the content, but not the exact words. Do not treat it as a quotation.
- **Inference:** a conclusion of the author. No provider page states it in these words.
- **Stored copy:** the tool read a stored copy of some pages. The date of the copy is given where the tool gave one.
- The Google Cloud pages were read through the address with `?partial=1`. The tool read the first 100 000 characters of each. The author read the rest of G2 and G7: it was the menu. The rest of the other pages was not read.
- No test ran a service in a cloud account (ADR-017, "Limit").
- The source ids of this note are its own. They are not the ids of the pilot note.

## Sources

| Id | Page | Stored copy |
| --- | --- | --- |
| A1 | [API Gateway: quotas for a REST API](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html) | 2026-12-21 |
| A2 | [Aurora: replication](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Replication.html) | 2026-12-23 |
| A3 | [Aurora: high availability](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.AuroraHighAvailability.html) | 2026-12-19 |
| A4 | [Aurora: storage](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Overview.StorageReliability.html) | 2026-12-20 |
| A5 | [Aurora PostgreSQL: configure local write forwarding](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-postgresql-write-forwarding-configuring.html) | 2026-11-30 |
| A6 | [Aurora PostgreSQL: local write forwarding](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-postgresql-write-forwarding.html) | 2026-12-05 |
| A7 | [AWS Glue Schema Registry](https://docs.aws.amazon.com/glue/latest/dg/schema-registry.html) | 2026-12-22 |
| A8 | [AWS Glue: how the schema registry works](https://docs.aws.amazon.com/glue/latest/dg/schema-registry-works.html) | 2026-11-01 |
| A9 | [AWS Glue Schema Registry: integrations](https://docs.aws.amazon.com/glue/latest/dg/schema-registry-integrations.html) | 2026-12-10 |
| A10 | [Kinesis Data Streams: terms and concepts](https://docs.aws.amazon.com/streams/latest/dev/key-concepts.html) | 2026-12-19 |
| A11 | [Kinesis Data Streams: Kinesis Client Library](https://docs.aws.amazon.com/streams/latest/dev/kcl.html) | 2026-12-08 |
| M1 | [API Management: forward-request](https://learn.microsoft.com/en-us/azure/api-management/forward-request-policy) | 2026-10-29 |
| M2 | [Azure SQL Database: availability through local and zone redundancy](https://learn.microsoft.com/en-us/azure/azure-sql/database/high-availability-sla-local-zone-redundancy?view=azuresql) | 2026-12-24 |
| M3 | [Azure SQL Database: read scale-out](https://learn.microsoft.com/en-us/azure/azure-sql/database/read-scale-out?view=azuresql) | 2026-12-24 |
| M4 | [Azure SQL Database: active geo-replication](https://learn.microsoft.com/en-us/azure/azure-sql/database/active-geo-replication-overview?view=azuresql) | 2026-12-24 |
| M5 | [Unique constraints and check constraints](https://learn.microsoft.com/en-us/sql/relational-databases/tables/unique-constraints-and-check-constraints?view=sql-server-ver17) | 2026-12-25 |
| M6 | [Transactions (Transact-SQL)](https://learn.microsoft.com/en-us/sql/t-sql/language-elements/transactions-transact-sql?view=sql-server-ver17) | 2026-12-24 |
| M7 | [Azure SQL Database: understand and resolve blocking](https://learn.microsoft.com/en-us/azure/azure-sql/database/understand-resolve-blocking?view=azuresql) | 2026-12-23 |
| M8 | [Event Hubs: Schema Registry concepts](https://learn.microsoft.com/en-us/azure/event-hubs/schema-registry-concepts) | 2026-11-22 |
| M9 | [Event Hubs: Schema Registry overview](https://learn.microsoft.com/en-us/azure/event-hubs/schema-registry-overview) | 2026-10-30 |
| M10 | [Event Hubs: features and terms](https://learn.microsoft.com/en-us/azure/event-hubs/event-hubs-features) | 2026-11-23 |
| G1 | [Apigee: endpoint properties reference](https://docs.cloud.google.com/apigee/docs/api-platform/reference/endpoint-properties-reference) | not given |
| G2 | [Cloud SQL for PostgreSQL: high availability](https://docs.cloud.google.com/sql/docs/postgres/high-availability) | not given |
| G3 | [Cloud SQL for PostgreSQL: replication](https://docs.cloud.google.com/sql/docs/postgres/replication) | not given |
| G4 | [Cloud SQL for PostgreSQL: replication lag](https://docs.cloud.google.com/sql/docs/postgres/replication/replication-lag) | not given |
| G5 | [Cloud SQL for PostgreSQL: manage read replicas](https://docs.cloud.google.com/sql/docs/postgres/replication/manage-replicas) | not given |
| G6 | [Compute Engine: synchronous disk replication](https://docs.cloud.google.com/compute/docs/disks/about-regional-persistent-disk) | not given |
| G7 | [Pub/Sub: schema overview](https://docs.cloud.google.com/pubsub/docs/schemas) | 2026-11-24 |
| G8 | [Pub/Sub: commit a schema revision](https://docs.cloud.google.com/pubsub/docs/commit-schema-revision) | not given |
| G9 | [Pub/Sub: publish to a topic with a schema](https://docs.cloud.google.com/pubsub/docs/publish-topics-schema) | not given |
| G10 | [Pub/Sub: subscription overview](https://docs.cloud.google.com/pubsub/docs/subscription-overview) | 2026-11-24 |
| P1 | [PostgreSQL 17: constraints](https://www.postgresql.org/docs/17/ddl-constraints.html) | 2026-12-24 |
| P2 | [PostgreSQL 17: INSERT](https://www.postgresql.org/docs/17/sql-insert.html) | 2026-12-24 |
| P3 | [PostgreSQL 17: transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html) | 2026-12-24 |
| P4 | [PostgreSQL 17: index uniqueness checks](https://www.postgresql.org/docs/17/index-unique-checks.html) | 2026-12-16 |
| P5 | [PostgreSQL 17: transactions](https://www.postgresql.org/docs/17/tutorial-transactions.html) | 2026-12-23 |

P1 to P5 are the documentation of PostgreSQL, version 17. Each address has the version, so the text does not change with a new release. Ruling 3 of the [SME pack](../../reviews/m3a/cloud-pilot.md) accepts this host for Aurora PostgreSQL and Cloud SQL for PostgreSQL.

G5 is long. The tool read it from character 40 000, where the part on promotion is. G6 is not the source of a row. It is here because doubt 9 names it.

## Services

The jobs `gateway` and `records` are the rows of the pilot. This part adds 4 jobs.

| Job | Cloud | Name | Source | Support |
| --- | --- | --- | --- | --- |
| `event-log` | AWS | Kinesis Data Streams | A10, A7 | Quotations. A10: "Kinesis Data Streams does not inspect, interpret, or change the data in the blob in any way." A7 names "Amazon Kinesis Data Streams" in its list of integrations |
| `event-log` | Azure | Event Hubs | M10, M9 | Quotations. M10: "Events are automatically removed based on a time-based retention policy." M9: "The feature is available in the **Standard**, **Premium**, and **Dedicated** tiers." |
| `event-log` | Google Cloud | Pub/Sub | G10 | Quotation: "By default, Pub/Sub offers at-least-once delivery with no ordering guarantees on all subscription types." |
| `schema-registry` | AWS | Glue Schema Registry | A7 | Quotation: "There are 8 compatibility modes: NONE, DISABLED, BACKWARD, BACKWARD_ALL, FORWARD, FORWARD_ALL, FULL, FULL_ALL." Summary: the formats are Avro, JSON with JSON Schema, and Protobuf |
| `schema-registry` | Azure | Schema Registry | M8 | Quotations: "The schema registry is part of the Event Hubs namespace". "Schema Registry supports schema evolution by introducing compatibility modes at the schema group level." |
| `schema-registry` | Google Cloud | Pub/Sub schema | G7 | Quotations: "A Pub/Sub schema is an optional feature that you can use to enforce the format of the data field in a Pub/Sub message." "You can also create additional revisions for a schema." |
| `failover-replica` | AWS | Aurora Replica | A2 | Quotation: "if the primary instance fails, an Aurora Replica is promoted to the primary instance." |
| `failover-replica` | Azure | Azure SQL Database | M2, M4 | Quotations. M2: "a single primary replica that is accessible for read-write customer workloads, and up to three secondary replicas". M4: "The readable secondary database might be in the same Azure region as the primary" |
| `failover-replica` | Google Cloud | Cloud SQL | G2, G5 | Quotations. G2: "the configuration is made up of a primary instance and a standby instance." G5: "Promoting a read replica stops replication and converts the instance to a standalone Cloud SQL primary instance" |
| `read-replica` | AWS | Aurora Replica | A2 | Quotation: "This lag is usually much less than 100 milliseconds after the primary instance has written an update." The number is not in a row |
| `read-replica` | Azure | Azure SQL Database | M3 | Quotation: "automatically provisioned with a primary read-write replica and one or more secondary read-only replicas." |
| `read-replica` | Google Cloud | Cloud SQL | G3 | Quotation: "Data and other changes on the primary instance are asynchronously replicated and applied to the read replica." |

Three decisions on the jobs:

- **The key table of B1 has the job `records`.** It is a table of the same database as the payment records. A second job with the same 3 names adds nothing.
- **The broker of D7 has the job `event-log`, not `broker`.** The cards of D7 say that the event waits in the log. The task of D1 and D3 can use the job `broker` for a queue service. The 2 jobs do not collide.
- **C1 and C2 have 2 replica jobs.** On Google Cloud, the standby instance takes the failover, and a read replica takes the reads. They are different things, so one row cannot have the 2 settings.

## A2: names only

One behaviour, "The gateway sends the payment on", holds the 5 runs. The model is `payment-path`, as in A1. The timer of 200 ms and the retry rule are in the payments service, which is own code. The gateway only sends the request and the reply on.

| Cloud | Claim | Source | Support |
| --- | --- | --- | --- |
| AWS | `same` | A1 | Quotation: "50 milliseconds - 29 seconds for all integration types, including Lambda, Lambda proxy, HTTP, HTTP proxy, and AWS integrations." Summary: the page has no word on a retry to the integration |
| Azure | `same` | M1 | Quotations: "The `forward-request` policy forwards the incoming request to the backend service specified in the request context." For `timeout`: "Values greater than 240 seconds may not be honored". Summary: the default is 300. The page names a retry only as a different policy |
| Google Cloud | `same` | G1 | Summary: `io.timeout.millis` has the default 55000. Quotation: "Standard `<URL>` targets without a LoadBalancer do not automatically retry." |

Inferences:

- The default timeout of each gateway is longer than each timer of the runs. The longest is the 1 000 ms of `long-timeout-answer-lost`. So no run changes with the default.
- A gateway that sends a request again by itself changes the lesson. On AWS and on Azure, no page that was read says that the gateway does this. That is an absence, not a quotation. The Azure setting says: no `retry` policy on this API.

The note under the A2 table, for Google Cloud: "With a LoadBalancer and RetryEnabled true, Apigee tries a failed connection again, up to three times." Quotation, G1: "When a `<LoadBalancer>` is configured and `<RetryEnabled>` is true, Apigee automatically retries the connection up to three times." The number is a limit that the source states.

## B1: names only

What the runs do, from `crates/sim-models/src/idempotency.rs`:

- `naive-*`: each `pay` is a new payment. The payments table accepts a second row.
- `keyed-reply-lost`: the service inserts the key first, under a unique rule on client and key. The retry finds the completed row and gets the stored reply.
- `unique-reference-reply-lost`: the reference of the app is unique in the payments table. The second `pay` gets `duplicate`.
- `dedupe-window-reply-lost`: no key. The service refuses a `pay` that matches one of the last 5 minutes: customer, payee and amount.

The task asks for proof that a unique key gives the behaviour of each run on each database.

| Behaviour | Cloud | Claim | Source | Support |
| --- | --- | --- | --- | --- |
| No key and no unique rule | AWS, Google Cloud | `same` | P1 | Quotation: "Unique constraints ensure that the data contained in a column, or a group of columns, is unique among all the rows in the table." Inference: with no such constraint, the table accepts the second row |
| No key and no unique rule | Azure | `same` | M5 | Quotation: "you can use `UNIQUE` constraints to make sure that no duplicate values are entered in specific columns". The same inference |
| A unique rule on customer and key | AWS, Google Cloud | `same` | P2, P1 | Quotations. P2: "`ON CONFLICT DO NOTHING` simply avoids inserting a row as its alternative action." P1 has the example `UNIQUE (a, c)` for a group of columns |
| A unique rule on customer and key | Azure | `same` | M5 | Quotation: "the Database Engine returns an error message that states the `UNIQUE` constraint was violated, and doesn't add the row to the table." The page applies to Azure SQL Database |
| A unique payment reference | AWS, Google Cloud | `same` | P1, P4 | Quotation, P4: "If it commits without deleting the conflicting row again, there is a uniqueness violation." |
| A unique payment reference | Azure | `same` | M5 | The quotation of M5, as above |
| A duplicate window in the service | AWS, Google Cloud | `same` | P3 | Quotation: "sees only data committed before the query began" (a part of the sentence on `SELECT` at Read Committed) |
| A duplicate window in the service | Azure | `same` | M7 | Quotation: "Each new database in Azure SQL Database has the read committed snapshot (RCSI) database setting enabled by default." |

Inferences:

- **The duplicate window is own code.** The task says: check it against the database, not against a queue. The service queries the payments table for a row of the last minutes. Each of the 3 databases can do this query. No page names a database rule for a time window, so the setting says "own code".
- **The window has the race of the card `decide-race`.** At the default level, 2 requests at one moment can each find no row. The model says the same of this design. The run has one retry after the first payment, so the query finds the row.
- **Azure and the stored reply.** With a unique constraint, the second insert gets an error. The service then reads the row. On PostgreSQL, `ON CONFLICT DO NOTHING` gives no error. The result of the run is the same.

The 2 notes under the B1 table, for AWS and Google Cloud: "If 2 transactions insert one key at the same time, the second waits for the first to end." Quotation, P4: "the would-be inserter must wait to see if that transaction commits." No page with this rule was read for Azure SQL Database, so Azure has no note.

## D7: a claim for each run

D7 was "names only" in the first reading. It is now "existing runs", because 7 claims are not `same`. See "Decisions of the lead".

What the runs do, from `crates/sim-models/src/formats.rs` and `docs/models/formats.md`:

- The registry keeps each version of a schema. Its check has 2 directions and compares with each kept version.
- An Avro event has a prefix of 5 bytes that names the schema of its writer. The card says that a common registry adds them.
- The reader gets a schema from the registry one time for each version.
- The broker keeps the event in a log. If the reader cannot read the event, the broker sends it again.

### JSON with no schema (`json-good`, `json-rename`, `json-long-id`)

| Cloud | Claim | Source | Support |
| --- | --- | --- | --- |
| AWS | `same` | A10 | Quotation: "does not inspect, interpret, or change the data in the blob", as above |
| Azure | `same` | M9 | Quotation: "Event consumers read the event payload from the broker and deserialize it by using the same schema definition." Inference: Event Hubs does not check the body |
| Google Cloud | `same` | G7 | Quotation: "A Pub/Sub schema is an optional feature", as above |

### Avro with a check of each change (`avro-rename-checked`, `avro-old-events`)

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `differs`: "Glue Schema Registry: the check is the same, but the serializer adds the schema version ID in its own form." | A7, A8 | Quotations. A7, FULL_ALL: "You can use this choice to check compatibility against all previous schema versions when you add or remove optional fields." A8: "the serializer decorates each record with the schema version ID" |
| Azure | `differs`: "Schema Registry: a schema group has one compatibility mode for its Avro schemas: backward, forward or none." | M8 | Quotations: "Schema evolution is supported for Avro schema format only." "Forward compatibility allows the consumer code to use an old schema version and read messages with the new schema." Summary: the modes are Backward, Forward and None |
| Google Cloud | `differs`: "Pub/Sub schema: the topic also refuses each message that matches no permitted revision, and an attribute names the revision." | G8, G9, G7 | Quotations. G8: "A new revision must follow the rules as though it is both the reader schema and the writer schema." G7: "If a specific message does not conform to the schema, the message is not published." G9: "googclient_schemarevisionid: The revision ID of the schema used to parse and validate the message." |

Inferences:

- **The rename is refused on each cloud.** The rename removes `fee`, a field with no default, and adds `fee_amount`. AWS: FULL_ALL permits only a change of optional fields. Azure: the mode Forward permits "Add fields" and "Delete optional fields", and `fee` is not optional. Google Cloud: a reader with the old schema cannot read the new one. No page has this example.
- **AWS is `differs` only for the prefix.** A8 does not give the form or the size of the Glue header. So the 31 bytes of the card are not proved for Glue. The lead can make the claim `same` (see "Decisions of the lead").
- **Azure, old events.** The mode Forward does not check that a new reader can read an old event. The run `avro-old-events` adds a field with a default, which the mode Backward permits. One group has one mode. So one group cannot check the 2 runs.
- **Google Cloud, each kept version.** G8 does not say if the rules compare with each revision or only with the last one.

### JSON with a schema and a check (`json-rename-checked`)

The sentence shows on the card `fee-right`, which says that JSON Schema can have the same check. The run is only in Compare mode.

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `same` | A7 | Summary: the registry supports JSON with JSON Schema, drafts 04, 06 and 07. The 8 modes are not limited to one format on the page |
| Azure | `absent`: "Schema Registry: it keeps JSON schemas, but it checks the changes of Avro schemas only." | M8 | Quotation: "Schema evolution is supported for Avro schema format only." The page has a part "JSON schema" in its schema formats |
| Google Cloud | `absent`: "Pub/Sub schema: a schema is Avro or Protocol Buffers, so no check reads a JSON Schema." | G7 | Quotation: "Avro version 1.11 is supported. For Protocol Buffers, proto2 and proto3 are supported." Summary: the page names no JSON Schema |

### Protobuf with no check (`protobuf-rename`, `protobuf-reused-number`)

No registry checks in these runs. The broker carries the bytes.

| Cloud | Claim | Source | Support |
| --- | --- | --- | --- |
| AWS | `same` | A7 | Quotation, NONE: "Any new version added will be accepted without undergoing a compatibility check." |
| Azure | `same` | M8 | Quotation: "Schema evolution is supported for Avro schema format only." So a Protobuf schema has no check |
| Google Cloud | `same` | G8 | The run is a topic with no schema. Quotation for the setting: "You cannot add or delete other fields. You also cannot edit any existing field." |

Inference for Google Cloud: with a Protocol Buffers schema on the topic, Pub/Sub can refuse the change of `protobuf-reused-number`. The page does not have this example.

### The registry is down (`avro-registry-down`)

The run plays only in the part "Trade-offs". `sdc check` accepts a sentence only on a step of the parts from "Stakes" to "Alternatives" (SDC118). So the sentence shows on the card `writer-schema`, where the reader asks the registry for the schema.

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `differs`: "Kinesis Data Streams: a reader keeps its own position. A reader that cannot read continues from its last checkpoint." | A11, A10, A8 | Quotations. A11: "KCL manages checkpointing of processed records, enabling applications to resume processing from their last successfully processed position." A10: "*Consumers* get records from Amazon Kinesis Data Streams and process them." A8: the deserializer will "cache the schema locally on the consumer." |
| Azure | `differs`: "Event Hubs: a reader keeps its own position. A reader that cannot read continues from its stored checkpoint." | M10 | Quotations: "In AMQP, checkpointing is the consumer's responsibility." "If a consumer disconnects, it resumes from the last checkpoint" |
| Google Cloud | `same` | G10 | Quotation: "After the deadline passes, the message is no longer considered outstanding, and Pub/Sub attempts to redeliver the message." |

Inferences:

- AWS and Azure: the sentences say only what the pages say: the reader keeps its position. No page says that the service sends no event again, so the sentences do not say it.
- Each cloud: the reader needs the registry for a schema that it does not have. A8 says it for Glue. For Azure and for Google Cloud, no page that was read says where the reader gets the schema.
- Google Cloud: the schema service is a part of Pub/Sub. The pages do not say if it can be down while the topic is up.

### Notes under the D7 table

| Cloud | Text | Source | Support |
| --- | --- | --- | --- |
| AWS | "The Glue serializer does not send a record if the schema of the record is not registered." | A8 | Quotation: "the serializer will return an exception and the application will fail to deliver the record to the destination." |
| Azure | "Schema Registry is in the Standard, Premium and Dedicated tiers of Event Hubs." | M9 | The quotation of M9, as above |
| Google Cloud | "A Pub/Sub schema can have 20 revisions at most." | G7 | Quotation: "A single schema cannot have more than 20 revisions." The number is a limit that the source states |

## G1: names only

One behaviour, "The ledger and the breaks are tables", holds the 5 runs. The model is `reconciliation`. The payments service and the reconciler post to the ledger, and the reconciler records each break. The reconciler and the payment processor keep their names.

| Cloud | Claim | Source | Support |
| --- | --- | --- | --- |
| AWS, Google Cloud | `same` | P5 | Quotation: "it bundles multiple steps into a single, all-or-nothing operation." |
| Azure | `same` | M6 | Quotation: "If a transaction is successful, all of the data modifications made during the transaction are committed and become a permanent part of the database." |

Inference: the runs need 2 tables and writes that stay. Each of the 3 databases gives this. The statement file of the processor is not in the scene, so no storage service has a row.

## C1: a claim for each run

What the runs do, from `crates/sim-models/src/replication.rs` and `docs/models/replication.md`:

- `async-good`, `async-crash`: the primary replies after its own commit. It sends the copy 150 ms later. After a crash, the replica becomes the primary and does not have the last paid payment.
- `sync-crash`: the primary replies after the replica has the row. The failover loses no paid payment.
- `sync-replica-down`: the replica is down, so the primary sends no reply. Writes wait.

All claims are for one region. A copy in a second region is lesson G3. Each setting names the deployment form.

### Asynchronous replication (`async-good`, `async-crash`)

The sentence shows on the card `two-databases`, not on the card `stakes`.

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `absent`: "Aurora PostgreSQL: the primary and the replica share one storage volume, so the replica needs no copy of a payment." | A2, A3 | Quotations. A2: "The primary instance and the Aurora Replicas in the DB cluster all see the data in the cluster volume as a single logical volume." A3: the cluster "can tolerate a failure of an Availability Zone without any loss of data and only a brief interruption of service." |
| Azure | `same`. Setting: active geo-replication with the secondary in the same region, and a forced failover | M4 | Quotations: "Asynchronous replication means that transactions are committed on the primary database before they're replicated." "Any transactions committed on the primary but not yet replicated to the secondary are lost." |
| Google Cloud | `same`. Setting: a read replica in the same region, which a person promotes | G3, G5 | Quotations. G3: "Read replicas don't provide automatic failover capabilities." G5: "a newly promoted instance may be missing some transactions that were committed to the primary instance." |

Inferences:

- AWS: no page that was read says "a failover to an Aurora Replica loses no committed transaction". The author concludes it from the shared volume and from the sentence of A3.
- Azure and Google Cloud: in the run, the payments service makes the replica the primary. On Azure, a person or a script forces the failover. On Google Cloud, a person promotes the replica. The loss is the same.

### Synchronous replication (`sync-crash`)

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `differs`: "Aurora PostgreSQL: each write goes synchronously to storage nodes in other Availability Zones, not to the replica." | A3 | Quotation: "Aurora synchronously replicates the data across Availability Zones to six storage nodes associated with your cluster volume." |
| Azure | `same`. Setting: Premium or Business Critical tier | M2 | Quotations: "ensures that the data is persisted on a sufficient number of secondary replicas before committing each transaction." "there's always a fully synchronized replica to fail over to." |
| Google Cloud | `differs`: "Cloud SQL: an HA instance copies each write to disks in both zones before the commit, not to a replica." | G2 | Quotations: "all writes made to the primary instance are replicated to disks in both zones" and "the standby instance becomes the new primary instance." |

The setting that gives a synchronous copy:

- AWS: none is necessary. The storage of Aurora always does this.
- Azure: the Premium or the Business Critical tier.
- Google Cloud: the HA configuration (a regional instance).

Inference for Azure: in the run, the primary waits for its one replica. On Azure it waits for "a sufficient number" of up to 3. With one replica in the count, the run is the same.

### The replica is down (`sync-replica-down`)

The run plays only in the part "Trade-offs". The sentence shows on the card `alt-one-of-two`, which says that writes continue when 1 of 2 replicas is down.

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `absent`: "Aurora PostgreSQL: a write does not wait for an Aurora Replica, so a replica that is down stops no write." | A4, A3 | Quotations. A4: "The amount of replication is independent of the number of DB instances in your cluster." A3: "The data remains safe even if some or all of the DB instances in the cluster become unavailable." |
| Azure | `differs`: "Azure SQL Database: a commit waits for a quorum of the replicas, not for each replica." | M2 | Quotations: "a sufficient number of secondary replicas", as above. "The local storage model relies on the fact that there's always a quorum of available database engine nodes." |
| Google Cloud | `differs`: "Cloud SQL: an HA instance cannot fail over while its standby does not respond." | G2 | Quotation: "When the standby instance is unresponsive, failover operations are blocked." |

Inferences:

- AWS: the claim is about a replica that is down. It says nothing of storage nodes that are down. No page that was read says when Aurora stops writes.
- Azure: M2 does not say what the primary does when too few replicas are up. The sentence gives only what the page states.
- Google Cloud: G6 says of a regional disk in the state "Degraded": "One of the zonal replicas has a status of out of sync due to a failure or an outage." That suggests that the disk still takes writes. G2 does not say it for Cloud SQL, so the sentence does not say it.

### Notes under the C1 table

| Cloud | Text | Source | Support |
| --- | --- | --- | --- |
| AWS | "With no Aurora Replica, Aurora recovers the primary in the same Availability Zone. Requests fail until then." | A3 | Quotation: "the primary database host is automatically recovered in the same AZ during a failure event." |
| Azure | "After a commit, sp_wait_for_database_copy_sync waits until the geo-secondary has the transaction." | M4 | Quotation: "blocks the calling thread until the last committed transaction has been transmitted and hardened in the transaction log of the secondary database." |
| Google Cloud | "A Cloud SQL primary can fail over to a replica only if that replica is a DR replica." | G3 | Quotation: "A primary instance can failover to a replica only if the replica is a DR replica." |

## C2: a claim for each run

What the runs do, from `crates/sim-models/src/consistency.rs` and `docs/models/consistency.md`:

- `replica-good`, `replica-late`: the service reads the replica. The replica gives the balance that it has.
- `own-write-late`: the read names a version. A replica that does not have it replies "LATE", and the service reads the primary.
- `primary-late`: each read goes to the primary.
- `primary-down`: each read goes to the primary, and the primary stops. The model has no failover, so the app gets no balance.

### A read from the replica (`replica-good`, `replica-late`)

| Cloud | Claim | Source | Support |
| --- | --- | --- | --- |
| AWS | `same` | A2 | Quotations: "all Aurora Replicas return the same data for query results with minimal replica lag." "This lag is usually much less than 100 milliseconds", as above |
| Azure | `same` | M3 | Quotations: "reads from a read-only replica are always asynchronous with respect to the primary." "it is possible that the latest changes aren't immediately visible." |
| Google Cloud | `same` | G3 | Quotation: "asynchronously replicated and applied to the read replica", as above |

The lag of the run is 600 ms. It is a value of the lesson, not of a provider. No row has a number of a provider for the lag.

### A read that names a version (`own-write-late`)

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `differs`: "Aurora Replica: with local write forwarding, a session on the replica waits for its own writes and sends no LATE." | A5, A6 | Quotations, A5, for SESSION: "If necessary, the query waits for the results of forwarded write operations to be replicated to the current reader DB instance." "The default value is `SESSION`." A6: "The write commands are then forwarded to the writer DB instance to be committed." |
| Azure | `absent`: "Azure SQL Database: no setting makes a replica reply LATE, so the service must compare the version of the row." | M3 | Quotation: "Applications that require guaranteed data consistency across sessions, or require committed data to be readable immediately should use the primary replica." |
| Google Cloud | `absent`: "Cloud SQL: no setting makes a replica reply LATE, so the service must compare the version of the row." | G3 | The quotation of G3, as above. The page names no read that waits for a write |

The setting that lets a reader see its own write:

- AWS: local write forwarding with `apg_write_forward.consistency_mode` at SESSION. The service must write and read in one session on the replica. The replica waits. It does not send the read to the primary.
- Azure: none found. The page sends such a read to the primary replica.
- Google Cloud: none found.

Inferences:

- **The run can be own code on each cloud.** The table of the run has a version (SEQ) in each row. A service can read the row from the replica and compare the version. If the version is old, it reads the primary. Each of the 3 databases permits this. So the lead can make the 3 claims `same` with the setting "own code" (see "Decisions of the lead").
- **`absent` rests on what the pages do not say.** For Azure and Google Cloud, no setting was found on the pages that were read.
- AWS: the wait of SESSION covers only the writes of that session. A5: "It doesn't wait for updated results from write operations performed in other sessions". So a phone and a laptop (card `decide-two-devices`) get no help from it.

### Each read from the primary (`primary-late`)

| Cloud | Claim | Source | Support |
| --- | --- | --- | --- |
| AWS | `same` | A2 | Summary: the primary instance takes the writes, and a read on it has no replica lag. Inference: the page does not say the second part in these words |
| Azure | `same` | M3 | Quotation: "if the `ApplicationIntent` value is `ReadWrite` (the default value), the connection is directed to the read-write replica." |
| Google Cloud | `same` | G3 | Quotation: "The read replica is an exact copy of the primary instance." Inference: a read on the primary instance has each commit |

### The primary is down (`primary-down`)

The run plays only in the part "Trade-offs". The sentence shows on the card `alt-primary`.

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `differs`: "Aurora PostgreSQL: Aurora promotes an Aurora Replica to primary, and requests to the primary fail only during this failover." | A3 | Quotation: "A failure event results in a brief interruption, during which read and write operations fail with an exception." |
| Azure | `differs`: "Azure SQL Database: a synchronized replica becomes the primary, and connections then go to the new primary." | M2 | Quotation: "Once a failover is complete, Azure SQL connections are automatically redirected to the new primary replica or readable secondary replica." |
| Google Cloud | `differs`: "Cloud SQL: in an HA instance, the standby becomes the primary, and connections then go to the new primary." | G2 | Quotations: "the standby instance becomes the new primary instance." "Users are then rerouted to the new primary instance." |

Each page gives a time for the failover. A3 says "typically", and G2 says "approximately". They are not limits, so no sentence has them.

### Notes under the C2 table

| Cloud | Text | Source | Support |
| --- | --- | --- | --- |
| AWS | "Replica lag increases when the database has a large number of writes." | A2 | Quotation: "during periods where a large amount of write operations occur for the database, you might see an increase in replica lag." |
| Azure | "A read from a read-only replica is always asynchronous. The delay has no fixed upper limit." | M3 | Quotations: "always asynchronous", as above. "However, there is no fixed upper bound on data propagation latency." |
| Google Cloud | "A Cloud SQL metric gives the number of seconds that a read replica is late." | G4 | Quotation: "The number of seconds that the replica's state is lagging behind the" state of the primary instance (the tool gave the end as a summary) |

## Check of B2, B7 and E1

The task says: check that no box is a cloud service. The result has one finding for the lead.

| Lesson | Boxes | Result |
| --- | --- | --- |
| B2 | Mobile app, Transfers service, Wallet accounts | Wallet accounts is a table of a database. It is the only box that a cloud service can hold. The runs need only commits that are atomic. Each of the 3 databases gives this (P5, M6) |
| B7 | Reconciler, Fee ledger, Payments service, Fee service | Fee ledger is a ledger table. The rounding is in the Fee service and in the reconciler, which are own code. No run tests a database behaviour |
| E1 | Mobile app, Wallet ledger, Payments service, 3 pools, Circuit breaker, Core banking ledger | The pools and the breaker are parts of the payments service. Wallet ledger is a called system. No box is a gateway, a broker or a managed database of the lesson |

**Finding.** The statement "no box is a cloud service" is not exact for B2 and B7. Each has one data box that a managed database can hold. The treatment `same` is still honest: no run changes between the clouds, and the page says "This design is the same on each cloud." The other choice is `names-only` with the job `records` on that box. See "Decisions of the lead".

E1 and a service mesh: a mesh or a gateway of a cloud can have a circuit breaker. The lesson puts the breaker in the payments service. No page was read for this, so no row names a service.

## Claims left out

None. Each run of the 6 lessons is in one behaviour, and each behaviour has a claim on each cloud. No row has `plays`: the data file and the build do not have this field, and no lesson is false without it.

## Decisions of the lead

The lead accepted points 1 to 5, 7 and 8 on 2026-12-25. Point 6 changed: B2 and B7 are `names-only`, with the job `records` on their data box.

1. **D7 moves to the treatment "existing runs".** The 3 registries check in 3 different ways, and 2 of the 3 brokers send no event again. The spec of P1-312 says to stop for this case. The lead's delegate accepted the move before the work.
2. **D7 names a log service, not a queue service.** The first reading had Amazon SQS and Service Bus as the broker. The cards say that the event waits in the log, and the registries work with Kinesis Data Streams and Event Hubs. The job is `event-log`.
3. **D7 on AWS, the claim for Avro.** It is `differs` only because the Glue serializer has its own header. The lead can make it `same`, with the header in the setting.
4. **C2, `own-write-late`.** The claims are `differs`, `absent`, `absent`, as the spec of P1-313 asks ("the setting, or the claim `absent`"). The other reading is `same` 3 times with the setting "own code".
5. **Three sentences are not on the first step of their run.** `sync-replica-down` (C1), `primary-down` (C2) and `avro-registry-down` (D7) play only in "Trade-offs". SDC118 permits a sentence only up to "Alternatives". The steps are `alt-one-of-two`, `alt-primary` and `writer-schema`. The first 2 fit well. The third fits less well.
6. **B2 and B7.** The author proposed `same`. The lead selected `names-only`. B2 uses P5 and M6. B7 uses two more pages. [PostgreSQL, numeric types](https://www.postgresql.org/docs/17/datatype-numeric.html): "It is especially recommended for storing monetary amounts and other quantities where exactness is required." [Azure SQL, decimal](https://learn.microsoft.com/en-us/sql/t-sql/data-types/decimal-and-numeric-transact-sql?view=sql-server-ver17): "decimal and numeric are numeric data types that have a fixed precision and scale."
7. **Two jobs for a replica, and no job for the key table.** See "Services".
8. **C1 on Azure and Google Cloud uses 2 deployment forms.** The asynchronous runs are active geo-replication and a read replica. The synchronous runs are the Business Critical tier and the HA configuration. Each setting says which.

## Open doubts

For the SME gate (P1-319) and the lead.

1. **Aurora, no loss at a failover.** The claim rests on the shared volume and on one sentence about an Availability Zone. No page that was read says it for a failover to an Aurora Replica.
2. **Aurora, when writes stop.** No page that was read gives the number of storage copies that a write needs. The claim for `sync-replica-down` is only about the replica.
3. **Aurora local write forwarding.** The versions are 14.13, 15.8 and 16.4 or later (A6). The tool found no timeout for the wait of SESSION on A5.
4. **Azure SQL Database, the quorum.** M2 says "a sufficient number" and "quorum". It does not give the number, or what the primary does with too few replicas.
5. **Azure SQL Database, the General Purpose tier.** It has no replica. Its data is in remote storage. No row is for this tier. Zone redundancy was read, but no claim uses it.
6. **Azure, geo-secondary in the same region.** M4 permits it, and says that a different region is more common. Confirm that a forced failover works the same in one region.
7. **Azure, no setting for an own write.** The redo queue size is on M3 as a sign of the delay. A service can read it. That is own code too.
8. **Cloud SQL, loss at a failover of an HA instance.** G2 does not say "no data loss" for a failover. The claim uses the sentence on the disks in both zones.
9. **Cloud SQL, writes with the standby down.** Not found. G6 is about the disk of Compute Engine, not about Cloud SQL.
10. **Cloud SQL, the editions.** The part of G2 that was read does not compare Enterprise and Enterprise Plus. The DR replica of the note is on G3. Its edition was not checked.
11. **Cloud SQL, synchronous read replica.** Not looked for. PostgreSQL has `synchronous_standby_names` (card `alt-one-of-two`). No page was read on this flag in Cloud SQL.
12. **Glue Schema Registry, the header.** A8 does not give the bytes. Also, the default compatibility mode is not on A7. BACKWARD is "recommended".
13. **Glue Schema Registry, JSON Schema rules.** A7 has one example for JSON. The claim that FULL_ALL refuses the rename of a required property is an inference.
14. **Glue and Kinesis Data Streams.** A9 says that the libraries are for Java, and "Multi-language support is not provided."
15. **Azure Schema Registry, where the schema ID is.** M8 and M9 do not say how the event names its schema. Also, M8 was a stored copy of 2026-11-22: check that no mode for both directions is new.
16. **Pub/Sub, the check of a revision.** G8 gives the rules. One sentence of G8 says that the Validate step of the console does not check the older revisions. Confirm that a commit applies the rules.
17. **Pub/Sub, an old revision.** A schema has 20 revisions at most. The lesson says to keep each version as long as its events. What a team does at 20 was not read.
18. **Brokers, a second delivery. Closed on 2026-12-25.** The words "sends no event again" were an inference, and they are not in the sentences now. A Lambda function that reads a stream does retry, but that is a different service.
19. **API Gateway and API Management, no retry.** No page that was read says that the gateway retries, and none says that it does not.
20. **B1, the gateway and the key.** No page was read on how each gateway sends the `Idempotency-Key` header on. A gateway sends a header on by default (not verified).
21. **B1, Azure error number.** M5 gives no number for the unique violation. No row has one.
22. **Stored copies.** Some copies are from October and November 2026. Read the page of each `differs` and `absent` claim in a browser at the gate.
23. **Quotations.** Each quotation came through the summariser of the tool. The author asked for exact words, but could not compare with the page.

## General lesson cards

No error for all clouds was found in a card of the 6 lessons. Three remarks, not errors:

- C1, `alt-one-of-two`: the card names PostgreSQL. The 3 managed services of this note do not use this mode for their own failover.
- C1: in the 3 clouds, the managed form in one region is synchronous at the storage or with a quorum. The asynchronous design of the card `two-databases` is what a team gets with a read replica or with geo-replication.
- D7, `writer-schema`: the 5 bytes are the form of one common registry, as the card says. None of the 3 cloud registries is documented with this form on the pages that were read.
