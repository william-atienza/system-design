# Technology list for the fit lenses

- **Task:** P2-02
- **List date:** 2026-12-01
- **Decision record:** [ADR-006](../adr/ADR-006-technology-list-and-lab-languages.md); [ADR-008](../adr/ADR-008-swift-for-ios-client-labs.md) for the mobile client language; [ADR-015](../adr/ADR-015-cloud-code-for-infrastructure-parts.md) for the category "Object stores"
- **Owner decisions applied:** 3 (naming vendor products) and 16 (lab languages)

Phases 2 and 3 rate designs against technologies and languages. Phase 2 answers "we run this stack, which designs fit?". Phase 3 answers "we chose this design, what should we build it with?". Both read one set of fit edges, and every edge targets an entry on this page. The list is for Banking and Fintech architecture and development teams, so it favours what those teams run and what changes the outcome of a money design.

Each entry has a stable id. The id is the filename of its note in `kb/` (P2-03), for example `kb/technologies/postgresql.md`, and the right-hand half of every fit note name, for example `kb/fits/b1-idempotency-keys--postgresql.md`. Ids are lower-case ASCII with hyphens (ADR-003 rule 7), never contain `--`, and are never renamed or reused.

Contents: [Criteria](#criteria) · [Technologies](#technologies) · [Additions after the first list](#additions-after-the-first-list) · [Lab languages](#lab-languages) · [Main frameworks](#main-frameworks) · [Security categories](#security-categories) · [Targets per downstream task](#targets-per-downstream-task) · [Considered and left out](#considered-and-left-out) · [Changing the list](#changing-the-list)

## Criteria

### Gate: every entry meets all four

| Criterion     | Check                                                                                                                                                                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Banking use   | A public source shows a bank, payment institution or regulated fintech running it in production: a case study, a vendor customer reference or a conference talk by the institution.                                                           |
| Maintenance   | Self-managed software: a release in the 18 months before the list date. Managed service: generally available, with no retirement announced.                                                                                                   |
| Documentation | Versioned, public documentation, readable without an account, describes the behaviour the fit notes rate (isolation, ordering, redelivery, retries, limits). Fit evidence must name a version (plan, "2b Fit rubric"; P2-19 and P2-20 specs). |
| Licence       | An SPDX licence id, a named proprietary licence, or the provider's published service terms.                                                                                                                                                   |

P2-03 records the banking-use source and the latest release in each note. An entry whose banking-use or maintenance source cannot be found is not silently kept: the note author labels the issue `needs:arch`, and the entry leaves the list under [Changing the list](#changing-the-list).

### Selection: what decides between entries that pass the gate

1. **Teaching value.** The entry behaves differently from the others in its category in a way that changes a design's money outcome, for example a different default isolation level, ordering scope or dedup window. Two products that behave the same for every rated behaviour take one slot; the other is named as an alias in the note's `alternatives`.
2. **Deployment spread.** Each category that has managed services holds at least one entry that runs self-managed and one that runs managed ("both" counts for either), so the constraint filters (P3-02) have something on both sides.
3. **Lab reach.** The entry has a client in the five lab languages.
4. **Naming.** Owner decision 3 applies, as adopted by the Program Supervisor on 2026-12-01 (plan, "Owner decisions"); see [ADR-006](../adr/ADR-006-technology-list-and-lab-languages.md) rule 4. Open-source and cloud products are named. Core-banking vendors are never named and appear only as "core banking system". General-purpose commercial infrastructure that passes the gate is named; this list has three such entries, marked "commercial" below. Their notes meet the five conditions in ADR-006 rule 4: version and deployment form stated, factual statements cited to public vendor documentation, plain-text names with no logos, no benchmark figures of our own, and no use in any lab or CI image.

Product names are trademarks of their owners. Inclusion is not endorsement.

## Technologies

28 entries in seven categories. Each entry sits in exactly one category, chosen by its main function. Managed cloud products sit in the category of their function; the "cloud services" category holds managed compute and orchestration services with no self-managed equivalent here. "Deployment" feeds the P3-02 filter: self-managed, managed, or both.

Every entry below is expected to meet all four gate criteria at the list date. P2-03 attaches the sources and retires any entry that fails, under [Changing the list](#changing-the-list). The "Why it is in" column gives the selection reason.

### Relational and distributed SQL databases

| Id                | Product              | Deployment | Licence                                    | Why it is in                                                                                                                                                                                                                                                                                            |
| ----------------- | -------------------- | ---------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `postgresql`      | PostgreSQL           | both       | PostgreSQL                                 | Reference engine: the labs' database (plan, "Phase 4"). Read committed by default; its serializable level detects write skew and aborts, which is the baseline every other engine is compared with.                                                                                                     |
| `mysql`           | MySQL (InnoDB)       | both       | GPL-2.0 (Community), commercial editions   | Repeatable read by default with non-locking consistent reads, so a plain read-modify-write can still lose an update. A different default from PostgreSQL that teams often assume is safer than it is.                                                                                                   |
| `oracle-database` | Oracle Database      | both       | Proprietary (commercial)                   | The most common database under bank systems of record. Its "serializable" level is snapshot-based, so write skew is possible: the clearest case for the plan's "some engines label snapshot isolation serializable".                                                                                    |
| `sql-server`      | Microsoft SQL Server | both       | Proprietary (commercial)                   | Widely run in banks. Lock-based read committed by default, with row-versioning options that change the outcome; deadlocks surface as a distinct error, which the MF-16 notes need.                                                                                                                      |
| `cockroachdb`     | CockroachDB          | both       | CockroachDB Software License (proprietary) | Distributed SQL that is serializable by default and pushes retries to the client. The retry-contract half of the "distributed SQL" row in "Phase 2 to 4 impact".                                                                                                                                        |
| `yugabytedb`      | YugabyteDB           | both       | Apache-2.0 (database core)                 | PostgreSQL-compatible distributed SQL whose default level and retry contract differ from PostgreSQL's. Shows that wire compatibility does not mean the same concurrency outcome. Its database core is Apache-2.0, an open licence with no telemetry or revenue condition, unlike the CockroachDB terms. |

### Key-value, document and in-memory stores and caches

| Id                 | Product          | Deployment   | Licence                                                         | Why it is in                                                                                                                                                                                                                                                                                                                             |
| ------------------ | ---------------- | ------------ | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `redis`            | Redis            | both         | Redis 8 and later: AGPL-3.0, RSALv2 or SSPL-1.0 (user's choice) | Atomic scripts suit counters and rate limits (E2); durability limits make it unfit as a ledger; it is the usual cache behind MF-31. One entry carries all three teaching points. Valkey (BSD-3-Clause) is its alias in `alternatives`: same behaviour for the rated cases, different licence, and the default of several managed caches. |
| `amazon-dynamodb`  | Amazon DynamoDB  | managed      | AWS service terms                                               | Conditional writes on one item and bounded multi-item transactions: the key-value side of the "conditional update" row, with the scope limit stated by the provider.                                                                                                                                                                     |
| `mongodb`          | MongoDB          | both         | SSPL-1.0 (Community Server)                                     | Document store with single-document atomicity and multi-document transactions whose guarantees depend on read and write concern settings. Teaches that durability is a configuration, not a product property.                                                                                                                            |
| `apache-cassandra` | Apache Cassandra | self-managed | Apache-2.0                                                      | Wide-column store with tunable consistency and conditional writes limited to one partition. The contrast case for designs that need cross-key atomicity.                                                                                                                                                                                 |

### Brokers and logs

| Id                  | Product           | Deployment | Licence                  | Why it is in                                                                                                                                                                   |
| ------------------- | ----------------- | ---------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apache-kafka`      | Apache Kafka      | both       | Apache-2.0               | The log most fintech event platforms run, and the labs' broker. Ordering per partition, idempotent producers, and no dead-letter queue in the broker itself.                   |
| `rabbitmq`          | RabbitMQ          | both       | MPL-2.0                  | Queue broker with dead-letter exchanges and per-queue ordering that requeue and competing consumers can break. The main contrast with a log for D1 and D3.                     |
| `ibm-mq`            | IBM MQ            | both       | Proprietary (commercial) | The integration backbone in many banks. Built-in dead-letter and backout queues and transactional messaging: the behaviour set teams compare everything else against.          |
| `amazon-sqs`        | Amazon SQS        | managed    | AWS service terms        | Standard queues give at-least-once delivery with best-effort order; FIFO queues give per-group order and a fixed dedup interval. Shows that a dedup window is not idempotency. |
| `azure-service-bus` | Azure Service Bus | managed    | Microsoft service terms  | Sessions for ordered processing, a configurable duplicate-detection window and a built-in dead-letter queue. The managed broker on the second cloud banks commonly use.        |

### Gateways

| Id                     | Product              | Deployment   | Licence                          | Why it is in                                                                                                                                       |
| ---------------------- | -------------------- | ------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kong-gateway`         | Kong Gateway         | both         | Apache-2.0 (open-source edition) | Rate limiting with a choice of local or shared counters: the E2 question "is the limit shared across instances?" answered by configuration.        |
| `envoy`                | Envoy Proxy          | self-managed | Apache-2.0                       | Circuit breaking, outlier detection, retry policy and local or global rate limits at the proxy. The E1 and A2 reference for what a platform gives. |
| `azure-api-management` | Azure API Management | managed      | Microsoft service terms          | Managed gateway with rate-limit and quota policies whose documented accuracy limits across units are an E2 caveat.                                 |

### Runtimes

Read as deployment runtimes (P2-45 open question). Language runtimes are the `runtime-profile` notes of P2-40 (`jvm`, `go`, `rust`, `node`), not entries here.

| Id           | Product       | Deployment   | Licence                  | Why it is in                                                                                                                                                            |
| ------------ | ------------- | ------------ | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kubernetes` | Kubernetes    | both         | Apache-2.0               | The orchestrator banks standardise on. Restarts, rolling updates and resource limits are the platform side of E1, G8 and crash recovery; P2-18 rates its security fit.  |
| `docker`     | Docker Engine | self-managed | Apache-2.0 (Moby engine) | The container runtime most bank build and run pipelines start from; the labs' Compose files run on it. P2-18 rates its daemon and root-by-default model.                |
| `podman`     | Podman        | self-managed | Apache-2.0               | Daemonless and rootless by default. P2-18 asks to rate rootless Podman separately from Docker, so it is its own target; for R1 designs its cells mostly match `docker`. |

### Cloud services

| Id                   | Product            | Deployment | Licence           | Why it is in                                                                                                                                                                   |
| -------------------- | ------------------ | ---------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `aws-lambda`         | AWS Lambda         | managed    | AWS service terms | Asynchronous invocations are retried by the platform, so a handler runs at least once. The plainest case of "a platform retry without an idempotency key is a caveat" (P2-45). |
| `aws-step-functions` | AWS Step Functions | managed    | AWS service terms | Managed orchestration with per-step retry and catch: a saga (D3) where the platform holds the state, rated against the outbox and process-manager designs.                     |

### Schedulers and job queues

Needed by P2-49 for leader election, run-ledger uniqueness and catch-up after downtime (N3, MF-63 to MF-66).

| Id                   | Product            | Deployment   | Licence    | Why it is in                                                                                                                                                                |
| -------------------- | ------------------ | ------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quartz-scheduler`   | Quartz Scheduler   | self-managed | Apache-2.0 | The common in-process scheduler in Java banking services. Database-backed clustering and explicit misfire rules make catch-up a stated choice.                              |
| `kubernetes-cronjob` | Kubernetes CronJob | both         | Apache-2.0 | Concurrency policy and starting deadline govern overlap and missed runs, and the documentation warns that a run can be created twice or not at all: MF-63 and MF-64 in one. |
| `temporal`           | Temporal           | both         | MIT        | Durable workflows with schedules that state an overlap policy and a catch-up window, and workflow ids that refuse duplicates. The "platform keeps the run ledger" option.   |
| `shedlock`           | ShedLock           | self-managed | Apache-2.0 | Not a scheduler: a database lock that keeps a scheduled task to one node. Its lease can expire while a run is still going, which is how two leaders fire one run (MF-63).   |
| `bullmq`             | BullMQ             | self-managed | MIT        | Redis-backed job queue for Node with job-id dedup and repeatable jobs. The TypeScript lab option, and the contrast to database-backed queues on durability.                 |

## Additions after the first list

The first list keeps its 28 entries in seven categories. Additions are in this section, as "Changing the list" permits.

### Candidates of ADR-015

[ADR-015](../adr/ADR-015-cloud-code-for-infrastructure-parts.md) adds the category "Object stores" and names three candidates for the cloud labs. They are candidates only. P2-63 applies the gate and records each result here.

| Candidate id         | Product            | Category            | Deployment | Selection reason, if it passes                                                                 |
| -------------------- | ------------------ | ------------------- | ---------- | ---------------------------------------------------------------------------------------------- |
| `amazon-s3`          | Amazon S3          | Object stores (new) | managed    | Teaching value: create-if-absent, retention lock and expiry change a file or evidence outcome. |
| `azure-blob-storage` | Azure Blob Storage | Object stores (new) | managed    | The same behaviours on the second cloud, with different names and limits.                      |
| `amazon-api-gateway` | Amazon API Gateway | Gateways            | managed    | Lab reach: its fit notes can cite the AWS cloud lab.                                           |

## Lab languages

Owner decision 16, recorded as decided. The order is binding: it is the order in which labs are built (plan, "Phase 4").

| Order | Id           | Language   | Runtime       | Licence                                    | Use                                                              |
| ----- | ------------ | ---------- | ------------- | ------------------------------------------ | ---------------------------------------------------------------- |
| 1     | `java`       | Java       | JVM           | GPL-2.0 with Classpath Exception (OpenJDK) | Service-side labs. First language for every new lab.             |
| 2     | `kotlin`     | Kotlin     | JVM           | Apache-2.0                                 | Service-side labs on the JVM.                                    |
| 3     | `rust`       | Rust       | native, WASM  | MIT or Apache-2.0                          | Service-side labs; also built as WASM for the in-browser runner. |
| 4     | `go`         | Go         | native        | BSD-3-Clause                               | Service-side labs.                                               |
| 5     | `typescript` | TypeScript | Node, browser | Apache-2.0                                 | Service-side labs on Node; front-end labs with React.            |

### Mobile client language

Added on 2026-12-01 at the owner's request, recorded in [ADR-008](../adr/ADR-008-swift-for-ios-client-labs.md). It is outside the order above: "the five lab languages" still means the five service-side languages.

| Id      | Language | Runtime                          | Licence                                   | Use                                                                                               |
| ------- | -------- | -------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `swift` | Swift    | native (iOS; Linux for lab runs) | Apache-2.0 with Runtime Library Exception | Mobile client labs for iOS only. Android parity uses `kotlin`; there is no second id for Android. |

Gate check for `swift`, as [Changing the list](#changing-the-list) requires:

- Banking use: banks and payment institutions publish iOS apps, and iOS apps are written in Swift or Objective-C. P2-03 records one public source by a named institution in the note, and one public, dated source for Swift's share of iOS development, or labels `needs:arch`.
- Maintenance: the Swift project publishes releases several times a year; a release falls inside the 18 months before the list date.
- Documentation: The Swift Programming Language book and the toolchain documentation are public and versioned.
- Licence: Apache-2.0 with Runtime Library Exception, for the open-source toolchain the labs use.

Selection reason: teaching value. The mobile client decides whether a retry reuses its idempotency key, whether a queued payment is sent late, and whether an amount passes through a binary float. The plan's "Mobile app" actor had no language behind it.

Apple and Google platform services are not list entries. Keychain Services, Secure Enclave, App Attest, Android Keystore and Play Integrity are cited capabilities inside the `swift` fit notes and the mobile stack note (P2-51, P2-52). ADR-006 rule 4 conditions apply to each: version stated, vendor documentation cited, plain text names, no benchmark figures, and no lab or CI image uses them.

Front-end work uses TypeScript with React. C# and Python are out of scope. They come back only through a new owner decision, if the audience asks. Mainframe languages appear as integration context in P2-42, not as lab languages.

## Main frameworks

From "S6. Security by stack", plus the Go standard library named by P2-46 and React named by decision 16. Frameworks are fit targets in their own right, so each gets a note (P2-03). They do not count toward the 28 technologies.

| Id            | Framework                                                   | Language     | Licence           | Why it is in                                                                                         |
| ------------- | ----------------------------------------------------------- | ------------ | ----------------- | ---------------------------------------------------------------------------------------------------- |
| `spring-boot` | Spring Boot                                                 | Java, Kotlin | Apache-2.0        | The default service framework for Java and Kotlin in banks; transaction and retry support are rated. |
| `jakarta-ee`  | Jakarta EE                                                  | Java         | EPL-2.0 (APIs)    | The standard behind long-lived bank application servers; container-managed transactions.             |
| `ktor`        | Ktor                                                        | Kotlin       | Apache-2.0        | Kotlin-native, coroutine-based; S6 names coroutine pitfalls with locks and transactions.             |
| `axum`        | axum                                                        | Rust         | MIT               | The common Rust web framework on Tokio.                                                              |
| `actix-web`   | Actix Web (actix)                                           | Rust         | MIT or Apache-2.0 | The second Rust framework S6 names; actor-derived runtime model.                                     |
| `go-stdlib`   | Go standard library (`net/http`, `database/sql`, `context`) | Go           | BSD-3-Clause      | Go services often use no framework; deadlines through `context` are the rated behaviour.             |
| `react`       | React                                                       | TypeScript   | MIT               | Front-end labs (decision 16). Rated only for designs with a client part (P2-47).                     |
| `nextjs`      | Next.js                                                     | TypeScript   | MIT               | React framework with server routes; S6 names its server-side request forgery risk.                   |
| `vite`        | Vite                                                        | TypeScript   | MIT               | Build tool for client bundles; rated for security (P2-15), mostly not applicable to R1 designs.      |

## Security categories

Security products are extra to the 28 technologies (open-questions default for P2-02). P2-14 owns their notes. Where a product here already fills a security role, such as a gateway, P2-14 reuses its id instead of adding a second note.

- KMS
- HSM
- Secrets managers
- Identity providers
- Policy engines
- Service identity and mesh
- API gateways and WAFs
- Scanners

Security-only target outside the count: `buildah` (Buildah, Apache-2.0), the rootless image build tool P2-18 names beside Docker and Podman. It gets a note (P2-03) and security fit edges only; it has no R1 design cells.

## Targets per downstream task

| Task  | Targets from this list                                                                                                                                                                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2-04 | Relational and distributed SQL: all six.                                                                                                                                                                    |
| P2-05 | `java`, `kotlin`, `spring-boot`, `jakarta-ee`, `ktor`.                                                                                                                                                      |
| P2-19 | Relational and distributed SQL: all six. These are the databases with isolation levels the matrix describes.                                                                                                |
| P2-20 | Brokers and logs: all five.                                                                                                                                                                                 |
| P2-43 | Key-value, document and in-memory stores and caches: all four.                                                                                                                                              |
| P2-44 | Brokers and logs: all five.                                                                                                                                                                                 |
| P2-45 | Gateways, runtimes and cloud services: all seven.                                                                                                                                                           |
| P2-46 | `rust`, `go`, `axum`, `actix-web`, `go-stdlib`.                                                                                                                                                             |
| P2-47 | `typescript` (on Node), `react`.                                                                                                                                                                            |
| P2-49 | Schedulers and job queues: all five; databases: the six relational and distributed SQL entries. Read "listed databases" as these six; P2-49 may add `amazon-dynamodb` (conditional writes) as an extension. |
| P2-50 | "Listed databases" read as the six relational and distributed SQL entries, plus the five lab languages. `mongodb` (`Decimal128`) is a candidate extension.                                                  |
| P2-51 | `swift`, as a mobile client language. Android differences are a line in each cell, against `kotlin`; no second note.                                                                                        |
| P2-52 | `swift`, for security designs with a client part; a parity table covers Kotlin on Android.                                                                                                                  |
| P2-15 | The five lab languages and all nine frameworks.                                                                                                                                                             |
| P2-18 | `kubernetes`, `docker`, `podman`, and the security-only target `buildah`.                                                                                                                                   |
| P2-40 | None directly: runtime profiles `jvm`, `go`, `rust`, `node` link to the language notes.                                                                                                                     |

## Considered and left out

Each line names the reason. "Alias" means the product is named in the kept entry's `alternatives` and becomes its own entry only if a rated behaviour differs.

| Candidate                                    | Category            | Reason left out                                                                                                                                                                                                                                                          |
| -------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MariaDB                                      | SQL                 | Alias of `mysql` for the first list; promote if its isolation behaviour is shown to differ for a rated design.                                                                                                                                                           |
| Amazon Aurora, Azure Database for PostgreSQL | SQL                 | Managed variants of `postgresql` and `mysql`; the engine decides isolation. Recorded as deployment notes on those entries.                                                                                                                                               |
| Google Cloud Spanner                         | SQL                 | Serializable-by-default distributed SQL is already taught by `cockroachdb`; cloud-only. First candidate when the list grows.                                                                                                                                             |
| IBM Db2 and mainframe data stores            | SQL                 | Integration context, owned by P2-42 (legacy technology notes).                                                                                                                                                                                                           |
| Core banking system                          | Legacy              | Named only generically under decision 3; owned by P2-42 and the "legacy core" wizard entry.                                                                                                                                                                              |
| Valkey                                       | In-memory           | Alias of `redis`: same commands and script atomicity for the rated behaviours.                                                                                                                                                                                           |
| Memcached                                    | Cache               | No scripts and no persistence; `redis` already carries the cache lesson (MF-31).                                                                                                                                                                                         |
| Hazelcast, Apache Ignite                     | In-memory grid      | Lower teaching value per slot than the four kept stores; candidates when the list grows.                                                                                                                                                                                 |
| Azure Cosmos DB                              | Document            | Teaches tunable consistency, which `apache-cassandra` and `mongodb` already cover; first managed-store candidate when the list grows.                                                                                                                                    |
| Apache Pulsar, NATS JetStream                | Brokers             | Behaviour set close to `apache-kafka` for the rated designs; less public banking evidence.                                                                                                                                                                               |
| Redpanda                                     | Brokers             | Kafka protocol; alias of `apache-kafka`.                                                                                                                                                                                                                                 |
| Apache ActiveMQ Artemis                      | Brokers             | JMS queue behaviour covered by `ibm-mq` and `rabbitmq`.                                                                                                                                                                                                                  |
| Google Cloud Pub/Sub                         | Brokers             | Ordering keys and dedup are covered by the two managed brokers kept.                                                                                                                                                                                                     |
| NGINX                                        | Gateways            | Per-instance limits only; `envoy` and `kong-gateway` cover the shared-counter question. Remains the site's container web server.                                                                                                                                         |
| Amazon API Gateway, Apigee                   | Gateways            | One managed gateway is enough for E2; Azure API Management keeps the second cloud represented.                                                                                                                                                                           |
| Azure Functions, Google Cloud Run            | Cloud services      | Same retry lesson as `aws-lambda`.                                                                                                                                                                                                                                       |
| Amazon EventBridge Scheduler                 | Schedulers          | Managed cron with platform retries; the run-ledger lesson is covered by `kubernetes-cronjob` and `temporal`.                                                                                                                                                             |
| JobRunr, River, db-scheduler                 | Job queues          | Database-backed job queues; `quartz-scheduler` and `shedlock` carry the database-backed case for the first list.                                                                                                                                                         |
| Apache Airflow                               | Schedulers          | Batch data orchestration, not payment scheduling.                                                                                                                                                                                                                        |
| Buildah                                      | Containers          | Not a technology entry: an image build tool, not a runtime. It is a security-only target for P2-18 (see [Security categories](#security-categories)), outside the count.                                                                                                 |
| Camunda                                      | Workflow engines    | Common BPMN engine in banks, but Camunda 7 Community Edition reached end of life in October 2025 and Camunda 8 self-managed production use needs an enterprise licence; `temporal` and `aws-step-functions` carry the saga lesson. First candidate for workflow engines. |
| Debezium, Kafka Connect                      | Change data capture | The usual log-tailing outbox relay for D1. A connector, not a store or broker: P2-04 states log-tailing support on each database note. First candidate when relay behaviour needs its own target (P3-05).                                                                |
| OpenTelemetry, Prometheus                    | Observability       | Not a fit target for R1 designs: they observe a design rather than change its money outcome. Stuck-saga, relay-lag and reconciliation alarms are taught in lessons.                                                                                                      |
| Security products                            | Security            | Extra to this list; P2-14.                                                                                                                                                                                                                                               |
| Objective-C                                  | Languages           | Legacy iOS language. New banking app code is written in Swift; Objective-C stays as a line of legacy context in the `swift` note, with no id, cells or labs (ADR-008).                                                                                                   |
| SwiftUI, UIKit, Jetpack Compose              | Mobile UI           | View layers do not change a money outcome, and they are proprietary or platform-bound SDKs that no lab or CI image may use. SwiftUI is named in the `swift` note as the current iOS view framework; the labs test the view-model logic it binds to (ADR-008).            |
| Flutter, React Native, Kotlin Multiplatform  | Mobile              | Cross-platform toolkits. React Native is close to `react` for the rated client behaviours; the others would add a language for no new money lesson. Candidates if the audience asks.                                                                                     |
| C# and .NET, Python                          | Languages           | Out by owner decision 16 until the audience asks.                                                                                                                                                                                                                        |

## Changing the list

- Adding an entry: a task updates this page with the gate check and a selection reason, and P2-03's successor writes the note. The count may then exceed 28; the 22 to 28 range applies to this first list only.
- Removing an entry: mark it "retired" here with the date and reason. Its id is never reused, and its fit notes stay until a task retires them. If a retirement leaves a category without its self-managed and managed pair, or the list below 22 entries, the first candidate in "Considered and left out" is promoted.
- A change of more than three entries in one category goes to the Product and Team Lead (`needs:lead`).
- A change to the criteria, the categories or the naming rule needs a new ADR that supersedes [ADR-006](../adr/ADR-006-technology-list-and-lab-languages.md).
