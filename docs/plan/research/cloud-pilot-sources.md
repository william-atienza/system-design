# Cloud pilot sources: A1, B3 and E2 (P1-307)

This note gives the source of each claim in `lessons/clouds.toml` for lessons A1, B3 and E2. Decision: [ADR-017](../../adr/ADR-017-cloud-services-in-lessons.md). Design record: [cloud-provider-view.md](cloud-provider-view.md).

**Review state:** the Fintech SME Reviewer has not reviewed this note. Check date of each source: 2026-12-24.

## How to read this note

- **Quotation:** words of the provider page, 25 words at most. The read tool gives the page text through a summariser. The author asked for exact words each time.
- **Summary:** the tool gave the content, but not the exact words. Do not treat it as a quotation.
- **Inference:** a conclusion of the author. No provider page states it in these words.
- **Stored copy:** the tool read a stored copy of some pages. The date of the copy is given where the tool gave one.
- Some Google Cloud pages were too long for the tool. The author read them through the address with `?partial=1`, which gives the article with no menu. The parts that were not read are named.
- No test ran a service in a cloud account (ADR-017, "Limit").

## Sources

| Id | Page | Stored copy |
| --- | --- | --- |
| A1 | [API Gateway: throttle requests to REST APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html) | 2026-12-24 |
| A2 | [API Gateway: usage plans and API keys](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-usage-plans.html) | 2026-12-21 |
| A3 | [API Gateway API reference: QuotaSettings](https://docs.aws.amazon.com/apigateway/latest/api/API_QuotaSettings.html) | 2026-11-26 |
| A4 | [API Gateway: quotas for a REST API](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-execution-service-limits-table.html) | 2026-12-21 |
| A5 | [SQL Server to Aurora PostgreSQL playbook: transactions](https://docs.aws.amazon.com/dms/latest/sql-server-to-aurora-postgresql-migration-playbook/chap-sql-server-aurora-pg.tsql.transactions.html) | not given |
| A6 | [Oracle to Aurora PostgreSQL playbook: transactions](https://docs.aws.amazon.com/dms/latest/oracle-to-aurora-postgresql-migration-playbook/chap-oracle-aurora-pg.sql.transactions.html) | 2026-12-11 |
| A7 | [Oracle to Aurora PostgreSQL playbook: MVCC](https://docs.aws.amazon.com/dms/latest/oracle-to-aurora-postgresql-migration-playbook/chap-oracle-aurora-pg.sql.mvcc.html) | 2026-12-23 |
| A8 | [Aurora: transaction isolation levels in Babelfish](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/babelfish-transaction.html) | 2026-12-06 |
| A9 | [AWS Database Blog: row lock contention in Aurora PostgreSQL, part 1](https://aws.amazon.com/blogs/database/troubleshooting-row-lock-contention-in-amazon-aurora-postgresql-part-1-understanding-row-lock-contention-in-postgresql/) | 2026-11-28 |
| A10 | [AWS Database Blog: concurrency control in Aurora DSQL](https://aws.amazon.com/blogs/database/concurrency-control-in-amazon-aurora-dsql/) | 2026-12-19 |
| A11 | [AWS Database Blog: PostgreSQL architecture for application developers, part 1](https://aws.amazon.com/blogs/database/postgresql-architecture-considerations-for-application-developers-part-1/) | 2026-10-01 |
| M1 | [API Management: rate-limit-by-key](https://learn.microsoft.com/en-us/azure/api-management/rate-limit-by-key-policy) | 2026-12-06 |
| M2 | [API Management: rate-limit](https://learn.microsoft.com/en-us/azure/api-management/rate-limit-policy) | 2026-10-28 |
| M3 | [API Management: quota-by-key](https://learn.microsoft.com/en-us/azure/api-management/quota-by-key-policy) | 2026-12-02 |
| M4 | [API Management: forward-request](https://learn.microsoft.com/en-us/azure/api-management/forward-request-policy) | 2026-10-29 |
| M5 | [Azure SQL Database: understand and resolve blocking](https://learn.microsoft.com/en-us/azure/azure-sql/database/understand-resolve-blocking?view=azuresql) | 2026-12-23 |
| M6 | [SET TRANSACTION ISOLATION LEVEL (Transact-SQL)](https://learn.microsoft.com/en-us/sql/t-sql/statements/set-transaction-isolation-level-transact-sql?view=sql-server-ver17) | not given |
| M7 | [Transaction locking and row versioning guide](https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-transaction-locking-and-row-versioning-guide?view=sql-server-ver17) | 2026-12-24 |
| M8 | [Snapshot isolation in SQL Server (ADO.NET)](https://learn.microsoft.com/en-us/sql/connect/ado-net/sql/snapshot-isolation-sql-server?view=sql-server-ver17) | 2026-12-12 |
| M9 | [Deadlocks guide](https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-deadlocks-guide?view=sql-server-ver17) | 2026-12-24 |
| G1 | [Apigee: comparing rate-limiting policies](https://docs.cloud.google.com/apigee/docs/api-platform/develop/comparing-quota-and-spike-arrest-policies) | 2026-12-20 |
| G2 | [Apigee: SpikeArrest policy](https://docs.cloud.google.com/apigee/docs/api-platform/reference/policies/spike-arrest-policy) | 2026-12-06 |
| G3 | [Apigee: Quota policy](https://docs.cloud.google.com/apigee/docs/api-platform/reference/policies/quota-policy) | 2026-12-13 |
| G4 | [Apigee: antipattern, a quota that is not distributed](https://docs.cloud.google.com/apigee/docs/api-platform/antipatterns/non-distributed-quota) | 2026-10-21 |
| G5 | [Apigee: endpoint properties reference](https://docs.cloud.google.com/apigee/docs/api-platform/reference/endpoint-properties-reference) | not given |
| G6 | [Cloud SQL for PostgreSQL: configure database flags](https://docs.cloud.google.com/sql/docs/postgres/flags) | 2026-12-23 |
| G7 | [Spanner: isolation levels overview](https://docs.cloud.google.com/spanner/docs/isolation-levels) | 2026-12-19 |
| P1 | [PostgreSQL: transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html) | not given |
| P2 | [PostgreSQL: explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html) | not given |

P1 and P2 are the documentation of PostgreSQL. Aurora PostgreSQL is compatible with this engine, and Cloud SQL for PostgreSQL runs it. The cloud documentation gives the level names and the default, and P1 and P2 say what each level does. ADR-017 has a dated line for this host.

G1, G2, G3 and G5 were read with `?partial=1`. The tool read the first 120 000 characters of each. The end of G2 (the fault codes) and the end of G3 (`Distributed`, `Synchronous`, the fault codes) were not read. M7 was also longer than the tool reads: its parts on the snapshot conflict and on memory-optimized tables were not read.

## Services

| Job | Cloud | Name | Source | Support |
| --- | --- | --- | --- | --- |
| Gateway | AWS | API Gateway, a REST API | A1, A2 | Quotation, A2: "The plan uses API keys to identify API clients and who can access the associated API stages for each key." Inference: usage plans are a feature of REST APIs. The page titles say "REST APIs" |
| Gateway | Azure | API Management | M1 | Quotation, M1: "APPLIES TO: Developer \| Basic \| Basic v2 \| Standard \| Standard v2 \| Premium \| Premium v2". The Consumption tier is not in this list |
| Gateway | Google Cloud | Apigee | G1, G2 | Quotation, G2: "This page applies to Apigee and Apigee hybrid." |
| Records | AWS | Aurora PostgreSQL | A5 | Quotation, A5: "Read-committed is the default isolation level." |
| Records | Azure | Azure SQL Database | M5 | Quotation, M5: "Each new database in Azure SQL Database has the read committed snapshot (RCSI) database setting enabled by default." |
| Records | Google Cloud | Cloud SQL, PostgreSQL edition | G6 | Summary, G6: the flag `default_transaction_isolation` takes serializable, 'repeatable read', 'read committed' and 'read uncommitted'. Its default is 'read committed' |

## A1: names only

One behaviour, "The gateway sends the payment on", holds the 3 runs. In the model, the gateway only sends the request and the reply on. The model has no timer at the gateway. The task asks for proof that each gateway has a timeout setting for a hop.

| Cloud | Claim | Source | Support |
| --- | --- | --- | --- |
| AWS | `same` | A4 | Quotation: "50 milliseconds - 29 seconds for all integration types, including Lambda, Lambda proxy, HTTP, HTTP proxy, and AWS integrations." |
| Azure | `same` | M4 | Quotations: "The `forward-request` policy forwards the incoming request to the backend service specified in the request context." For `timeout`: "The amount of time in seconds to wait for the HTTP response headers to be returned by the backend service". Summary: the default is 300 |
| Google Cloud | `same` | G5 | Summary: `io.timeout.millis` has the default 55000. Quotation: "If a timeout happens while writing the HTTP request or reading the HTTP response, 504 Gateway Timeout is returned." |

Inference for all 3: the default timeout of each gateway is longer than the 2 000 ms that the app waits. So no run changes with the default. The setting text tells the team to set the timeout against the path below it, as the lesson teaches.

The payment records box needs only a table with one row that changes from pending to captured. Inference: each of the 3 databases does this. No source is necessary for this.

## B3: a claim for each run

What the runs do, from `crates/sim-models/src/isolation/` and `docs/models/isolation-matrix.md`:

- `read-committed-*`: a read takes no lock. A write waits for the write lock of another transaction. Then it writes the value that it calculated from its old read.
- `snapshot-pair`: the second writer waits for the row lock. After the first commit, the database aborts it ("write-conflict"). `snapshot-skew`: both commit.
- `row-lock-pair`: each read keeps a shared lock. The 2 writes deadlock. The database aborts one transaction ("deadlock"): in the model, the one that started last. The card says that other databases use other rules.
- `serializable-snapshot-pair`: as `snapshot-pair`. `serializable-snapshot-skew`: the database refuses the commit of one transaction ("serialization-failure").

### Read committed (`read-committed-serial`, `read-committed-pair`)

| Cloud | Claim | Level name | Source | Support |
| --- | --- | --- | --- | --- |
| AWS | `same` | READ COMMITTED (default) | A5, A6, A7 | Quotations. A5: "Read-committed is the default isolation level." A7: "Reads will never block writes and writes never blocks reads." A6, in an example of 2 updates of one row: "Waits because TX2 is blocked by TX1." |
| Azure | `same` | READ COMMITTED with READ_COMMITTED_SNAPSHOT ON (default) | M5, M6 | Quotations. M5: "SELECT statements run under RCSI don't acquire shared (S) locks on the data being read, and therefore don't block transactions that are modifying data." M6: "`READ_COMMITTED_SNAPSHOT` `ON` is the default on Azure SQL Database and SQL database in Microsoft Fabric." |
| Google Cloud | `same` | READ COMMITTED (default) | P1, G6 | Summary, P1: a query sees the data committed before the query began. An UPDATE waits for a transaction that changed the row first. G6: the default is read committed |

Inference for all 3: the second write uses the value from the old read, because the application calculated it. No level changes this. No page states the lost update for this case.

Inference for Azure: a write waits for the write lock of another transaction. The part of M7 that was read says this of readers only.

### Snapshot isolation (`snapshot-pair`, `snapshot-skew`)

| Cloud | Claim | Level name | Source | Support |
| --- | --- | --- | --- | --- |
| AWS | `same` | REPEATABLE READ | P1, A5, A10 | Summary, P1: the level is snapshot isolation. A transaction that changes a row which another transaction changed after its start waits, then fails with "could not serialize access due to concurrent update". P1 says that serialization anomalies are possible at this level. Quotation, A10: "equivalent to repeatable read isolation in PostgreSQL, where a transaction reads data from a snapshot" |
| Azure | `same` | SNAPSHOT | M6, M8, M7 | Quotations. M6: "data read by any statement in a transaction is the transactionally consistent version of the data that existed at the start of the transaction." M8: "Error 3960 is raised, and sqlTransaction1 is rolled back automatically." M7, of ALLOW_SNAPSHOT_ISOLATION: "set to `ON` for databases in Azure SQL Database." |
| Google Cloud | `same` | REPEATABLE READ | P1, G6 | As AWS. G6 lists the level as a value of `default_transaction_isolation` |

Inferences:

- Azure: write skew is possible at this level. No page that was read states it for this product. G7 states it for snapshot isolation in Spanner: "One potential anomaly is known as a write skew".
- Azure: the second writer waits for the row lock before the conflict error. M8 does not say it.
- The error names differ from the model: 3960 on Azure; SQLSTATE 40001 in PostgreSQL (P1, summary).

### A shared row lock for each read (`row-lock-pair`)

| Cloud | Claim | Sentence or level name | Source | Support |
| --- | --- | --- | --- | --- |
| AWS | `differs` | "Aurora PostgreSQL: a read holds a shared row lock only if the query has FOR SHARE." | P2, A9 | Summary, P2: row locks do not change what a query reads, and FOR SHARE takes a shared lock on each row. P2 has an example of 2 transactions that deadlock, and one of them aborts. Quotation, A9: "The FOR SHARE and FOR KEY SHARE modes allow concurrent readers while blocking specific write operations." |
| Azure | `same` | REPEATABLE READ | M6, M9 | Quotations. M6: "Shared locks are placed on all data read by each statement in the transaction and are held until the transaction completes." M9: "It chooses one of the transactions as a deadlock victim and terminates it with an error to break the deadlock." M9: "it terminates the current batch, rolls back the transaction, and returns error 1205 to the application." |
| Google Cloud | `differs` | "Cloud SQL: a read holds a shared row lock only if the query has FOR SHARE." | P2, G6 | As AWS. Summary, G6: the flag `deadlock_timeout` has the default 1000 ms |

Inferences:

- AWS and Google Cloud: with FOR SHARE on each read, the run is the same: 2 shared locks, 2 writes that wait, a deadlock, one abort. The setting is READ COMMITTED. At REPEATABLE READ or above, the second writer can get a serialization error instead.
- Azure: 2 transactions that read one row at REPEATABLE READ and then write it deadlock. M9 has no such example.
- Which transaction aborts. The card says: "Other databases select the transaction to abort by other rules." Azure, M9: "By default, the Database Engine chooses the transaction running the transaction that is the least expensive to roll back as the deadlock victim." This is the Azure note under the table.

### Serializable snapshot isolation (`serializable-snapshot-pair`, `serializable-snapshot-skew`)

| Cloud | Claim | Sentence or level name | Source | Support |
| --- | --- | --- | --- | --- |
| AWS | `same` | SERIALIZABLE | P1, A5 | Summary, P1: the level finds the read and write dependencies between concurrent transactions and aborts one with a serialization failure. P1 names the method Serializable Snapshot Isolation. Quotation, A5: "The Serializable isolation level assures that the result of the concurrent transactions will be the same as if they run serially." |
| Azure | `differs` | "Azure SQL Database: SERIALIZABLE uses key-range locks, so one transaction gets a deadlock error, not a serialization failure." | M6, M9 | Quotations. M6: "Range locks are placed in the range of key values that match the search conditions of each statement executed in a transaction." M6: "The range locks are held until the transaction completes." M9: error 1205, as above |
| Google Cloud | `same` | SERIALIZABLE | P1, G6 | As AWS. G6 lists the level |

Inferences:

- Azure: in both runs, each transaction reads before the other writes, and the read locks stay. So each write waits for the other transaction, and the result is a deadlock. The pages give the locks and the deadlock rule, but not this example. The limit of the 2 wallets holds on Azure too.
- Azure: the sentence is for disk-based tables. Memory-optimized tables use another method. That part of M7 was not read.

### Notes under the B3 table

| Cloud | Text | Source | Support |
| --- | --- | --- | --- |
| Google Cloud | "Spanner, a different Google Cloud database, has serializable isolation as its default level." | G7 | Quotation: "Serializable isolation is the default isolation level in Spanner." |
| Azure | "In a deadlock, Azure SQL Database aborts the transaction that costs least to undo, unless priorities differ." | M9 | Quotations: "least expensive to roll back", as above, and "the transaction on the session with the lower priority is chosen as the deadlock victim." |

## E2: a claim for each run

What the runs do, from `crates/sim-models/src/limiter.rs`:

- `shared-limit-*`: one sliding window for all clients, 4 requests in any second. Each count is exact.
- `token-bucket-*`: a bucket of 2 tokens for each client, with 1 token back each 500 ms.
- `sliding-window-burst`: 2 requests for each client in any second.
- `fixed-quota-burst`: 2 requests for each client in each clock second.
- Each reply carries 4 values: limit, remaining, reset and retry-after.

No claim of E2 is `same`. Each provider says that its limits are not exact, or its periods differ from the run.

### One limit for all clients (`shared-limit-quiet`, `shared-limit-burst`)

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `differs`: "API Gateway: one token bucket holds the limit of all clients, and the limit is a target, not a maximum." | A1 | Quotations: "API Gateway throttles requests to your API using the token bucket algorithm, where a token counts for a request." "Per-API, per-stage throttling limits are applied at the API method level for a stage." "Both throttles and quotas are applied on a best-effort basis and should be thought of as targets rather than guaranteed request ceilings." |
| Azure | `differs`: "API Management: each gateway counts alone, and the count is never completely accurate." | M1 | Quotations: "Because of the distributed nature of throttling architecture, rate limiting is never completely accurate." "This policy tracks calls independently at each gateway where it is applied, including workspace gateways and regional gateways in a multi-region deployment." |
| Google Cloud | `differs`: "Apigee: SpikeArrest counts a sliding window in each region, so 2 regions together can allow more requests." | G2 | Quotations: "If you leave the <Identifier> element empty, one rate limit is enforced for all requests into that API proxy." "In addition, a "sliding window" rate limiting algorithm is employed." Summary: with `UseEffectiveCount` true, the gateways of one region share the count. The value false, which makes the rate smooth, is not supported for any Apigee organization |

Inferences:

- AWS: with a rate of 4 and a burst of 4, the bucket gets tokens back during the second. So API Gateway can allow a later request that the run rejects. The lesson of the run stays: one client can use the limit of all.
- Google Cloud: each region has its own count, so 2 regions can allow up to 2 times the limit. The page gives the count for each region. The author made the sum.
- Azure: with one `counter-key` for all clients, the policy is one limit for all. A classic tier uses a sliding window, as the run does (quotation in the next table).

### A token bucket for each client (`token-bucket-burst`, `token-bucket-app-burst`)

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `differs`: "API Gateway: a usage plan gives each API key a token bucket, but its limits are targets, not maximums." | A1, A2 | Quotations. A2: "Usage plan throttling and quotas are not hard limits, and are applied on a best-effort basis." A1: "Per-client throttling limits are applied to clients that use API keys associated with your usage plan as client identifier." A1: "You can also specify a throttling burst, which is the capacity of the token bucket." |
| Azure | `differs`: "API Management: only the v2 tiers use a token bucket, and no tier counts exactly." | M1 | Quotations: "The v2 tiers use a token bucket algorithm for rate limiting, which differs from the sliding window algorithm in classic tiers." "never completely accurate", as above |
| Google Cloud | `absent`: "Apigee: the rate limit policy uses a sliding window, not a token bucket." | G2 | The sliding window quotation, as above. Inference: no other algorithm is on the page for a supported organization |

Inferences:

- AWS: A1 gives the token bucket for the limits of the account and says that a usage plan sets "throttles". The author concludes that the limit of a usage plan is also a token bucket with a rate and a burst. A1 calls the burst of a usage plan "the capacity of the token bucket".
- Azure: the page does not give the size of the bucket or the refill rule of the v2 tiers. The setting `calls` 2 and `renewal-period` 1 is the nearest setting, not a proof of the same counts.
- Google Cloud: `absent` rests on what the pages do not say.

### A sliding window (`sliding-window-burst`)

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `absent`: "API Gateway: there is no sliding window, because each rate limit is a token bucket." | A1 | Quotation: "Amazon API Gateway provides four basic types of throttling-related settings:". The token bucket quotation, as above. Inference: no other algorithm is on the page |
| Azure | `differs`: "API Management: only the classic tiers use a sliding window, and the count is not exact." | M1 | Quotations: the tier sentence, as above. For `renewal-period`: "The length in seconds of the sliding window during which the number of allowed requests should not exceed the value specified in `calls`." "never completely accurate", as above |
| Google Cloud | `differs`: "Apigee: SpikeArrest counts a sliding window for each client, but each region counts alone." | G2 | The sliding window quotation and the summary of `UseEffectiveCount`, as above. The element `Identifier` gives each client its own count |

### A fixed quota (`fixed-quota-burst`)

| Cloud | Claim and sentence | Source | Support |
| --- | --- | --- | --- |
| AWS | `differs`: "API Gateway: a quota counts for a day, a week or a month, and is not a hard limit." | A3, A2 | Quotations. A3: "The time period in which the limit applies. Valid values are "DAY", "WEEK" or "MONTH"." A3: "The target maximum number of requests that can be made in a given time period." A2: "not hard limits", as above |
| Azure | `differs`: "API Management: a quota counts for 300 seconds or longer, and a rejection has status 403." | M3 | Quotations: "The length in seconds of the fixed window after which the quota resets." "Minimum period: 300 seconds. When `renewal-period` is set to 0, the period is set to infinite." "When the quota is exceeded, the caller receives a `403 Forbidden` response status code," "APPLIES TO: Developer \| Basic \| Standard \| Premium" |
| Google Cloud | `differs`: "Apigee: a quota counts for 1 minute or longer, and an asynchronous count can allow too many requests." | G1, G3 | Quotations. G1: "this may allow calls slightly in excess of the limit." G1: "Only the synchronous Quota or LLMTokenQuota policy offers accurate counting across all regions in a given timeframe." G3, type calendar: "Configures a quota based on an explicit start time." Summary, G3: the time units, as above |

### Notes under the E2 table

| Cloud | Text | Source | Support |
| --- | --- | --- | --- |
| AWS | "API Gateway rejects with status 429. Its throttling page names no reply header for the 4 values." | A1 | Quotation: "Clients may receive `429 Too Many Requests` error responses at this point." Summary: the tool found no Retry-After header on the page |
| Azure | "rate-limit-by-key can send 3 headers: when to send again, the remaining calls and the total calls." | M1 | Quotations. `retry-after-header-name`: "The name of a custom response header whose value is the recommended retry interval in seconds" (the start of the sentence). `total-calls-header-name`: "The name of a response header whose value is the value specified in `calls`." Summary: `remaining-calls-header-name` gives the calls that remain in the period |
| Google Cloud | "Only a synchronous Quota counts accurately across regions. Apigee supports SpikeArrest only with UseEffectiveCount true." | G1, G2 | The quotation of G1 on the synchronous Quota, and the summary of G2 on the value false, as above |

## Claims left out

None. Each run of the 3 lessons has a claim on each cloud.

## Open doubts

For the SME gate (P1-310) and the lead. The SME review of 2026-12-25 closed points 1, 3 and 4 with a ruling. The rulings and the open items are in the [SME pack](../../reviews/m3a/cloud-pilot.md).

1. **Cloud SQL and Aurora PostgreSQL rest on the PostgreSQL documentation.** The Solution Architect and the Application Security Engineer confirm the new source host (dated line in ADR-017). The SME confirms that the 2 products do not change these rules.
2. **Azure, wait before the snapshot conflict.** The pages that were read do not say that a SNAPSHOT writer waits for the row lock before error 3960. The part of M7 that can say it was not read.
3. **`row-lock-pair` on PostgreSQL: `differs` or `same`?** With FOR SHARE on each read, the run is the same. The claim is `differs` because no level of PostgreSQL gives the lock, and the card names "lock-based repeatable read". The SME can change it to `same` with the setting.
4. **Azure, serializable runs.** The deadlock in the 2 runs is an inference from the lock rules. Is one sentence sufficient, or is a run for serializable with locks necessary (ADR-017, "Open points")? The model has the behaviour `serializable-locking` already.
5. **Azure, memory-optimized tables and optimized locking.** The claims are for disk-based tables. The effect of optimized locking on the REPEATABLE READ and SERIALIZABLE runs was not checked.
6. **Error names.** The model says "write-conflict", "serialization-failure" and "deadlock". The products give 3960 and 1205 (Azure) and other texts in PostgreSQL. Only the Azure sentence and the settings name a product error.
7. **API Gateway, sliding window `absent`.** The claim rests on a page that lists 4 types of settings and one algorithm. An absence is not a quotation.
8. **API Management v2 token bucket.** The page gives the name of the algorithm, not the bucket size or the refill rule. The nearest setting can count in another way than the run.
9. **API Management, `quota-by-key` tiers.** Its page lists only the classic tiers. So a v2 tier has the token bucket but possibly no `quota-by-key`. Confirm before rollout.
10. **Apigee, shortest Quota interval.** "1 minute" is from the reset table of G3 (summary), not from the list of valid `TimeUnit` values.
11. **The 4 reply values.** Only API Management documents headers for them. For API Gateway and Apigee the notes say what the pages give. Apigee sets flow variables such as `ratelimit.QuotaPolicy.allowed.count` (G3, summary); the proxy must add headers itself (inference).
12. **A1, message fields.** The Fields notes say that the gateway checks the token, removes `Authorization` and sets `X-Customer-Id`. This task did not verify these 3 steps on a gateway. A1 is names-only, and the 3 runs do not show them.
13. **Stored copies.** The tool read stored copies, some from October 2026. A page can be newer than its copy. Read the pages of each `differs` and `absent` claim in a browser at the gate.
14. **Quotations.** Each quotation came through the summariser of the tool. The author asked for exact words, but could not compare with the page.

## General lesson cards

No error for all clouds was found in a card of A1, B3 or E2. Two remarks, not errors:

- B3, `serializable-aborts`: the card says that the database refuses the commit. A real database can also give this error at an earlier statement.
- B3, `alt-row-lock`: the card names the behaviour "lock-based repeatable read". On 2 of the 3 clouds, the level with the name REPEATABLE READ is snapshot isolation. The card `level-names` says this in general.
