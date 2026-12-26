# Lessons on AWS, Azure and Google Cloud: design record (2026-12-24)

The owner asked on 2026-12-24: "I was thinking how we can present all lessons using AWS, Azure and GCP using their own technologies/services instead of general services/termonologies and to show the audience of distinctions of each cloud provider in relation to payment". Two more requests named the boxes and the control. They are verbatim in ADR-017. The owner chose "Add it, and build the pilot". Decision: [ADR-017](../../adr/ADR-017-cloud-services-in-lessons.md).

## In short

| Item | Value |
|---|---|
| Control | General (default, the content of today), AWS, Azure, Google Cloud, in this order |
| Where | Beside the group name on the home page, and beside the lesson title |
| How | Each view is a static page. The control is 4 links |
| Lessons | 16 published. 13 change. B2, B7 and E1 show "This design is the same on each cloud." |
| Pilot | The control, A1, B3 and E2. Then a stop for the owner's review |
| Tasks | P1-302 to P1-320: about 137 agent-hours. Base 35.8, pilot 30.1, rollout 70.8 |
| Options | Added on 2026-12-25: the services to compare for each job, with one pro and one con (ADR-019, P1-331: 8.6 agent-hours) |
| Icons | Added on 2026-12-25: the icon of the provider on each service box (ADR-018, P1-330: 8.6 agent-hours) |

Build work starts after batch 25. Rollout waits for the owner's word.

## What the code permits

Measured on the site build of `c7f20f6`, 2026-12-24 (`node tools/budget/size.mjs`).

| Page | First-load script (limit 60,000 B) | Free | Lesson data (limit 20,000 B) |
|---|---|---|---|
| A1 (also A2, B1) | 59,828 B | 172 B | 4,719 B |
| E2 (also B2, D1) | 59,334 B | 666 B | 5,958 B |
| B3 (and 9 others) | 58,716 B | 1,284 B | 7,465 B |
| Home | 53,050 B | 6,950 B | 1,490 B |

Rule 3b (P1-290) takes 27 B more. A1 then has 145 B free.

The limit is budget row 1 of ADR-014: the scripts of the first load.

1. **A switch in the page does not fit.** Its code costs more than 172 B. A cloud from the URL applies at load, so ADR-014 does not permit a feature script.
2. **Thus each view is a page.** `sdc build` writes one compiled lesson for each cloud. The site builds `/en/lessons/<lesson>/<cloud>/` and `/en/cloud/<cloud>/`. Cloud ids: `aws`, `azure`, `gcp`. Names and table are HTML, so they work with no JavaScript and in print.
3. **Names are lesson data.** They cost 0 B of script.
4. **The second line fits the box.** The name row is 64 px high (`NODE_HEIGHT`). It holds a 14 px name and a 12 px job. At scale 0.72, 20 characters fit (NEP-4). Script ceiling: 120 B on each lesson page.
5. **A name is for the page, not for a step.** The scene, the transcript and the timeline use one actor name. So a claim about a run is in the data file and on the card.
6. **"Keeps the step" needs script.** The link gets `#at-step-<id>`, and the player goes to that step at load. Ceiling: 150 B. With the box line and rule 3b, A1 needs 297 B and has 172 B. P1-305 must leave 200 B free or more on A1, A2 and B1, after all of these costs.

**Result of the build (P1-305).** A1, A2 and B1 have 341 B free, more than the goal of 200 B. The box line costs 46 B. Three small scripts of the lesson page are now one, `lesson-page.ts`, because one script is smaller after gzip than three.

## Words

| Word | Meaning |
|---|---|
| Forwarder | The part of the payment router that sends each payment to the region that owns the account |
| Failover controller | The part that selects a new region when a region is down |
| Lease store | The place that holds which region leads, and until when |
| Fence | The check that refuses a write from a region that no longer leads |

These are the parts of the router in G3 and G4 ([payment-router-parts.md](payment-router-parts.md)).

## Rules of the view

- **URL and storage.** A lesson URL always names its view. No cloud in the path means General. The control stores the selection. Only the home page `/en/` reads it and goes to the stored cloud home. A shared link thus shows one view.
- **Each lesson has each cloud page.** B2, B7 and E1 get pages equal to General, with the fixed sentence. The reader keeps the cloud.
- **Home cards.** A card shows one line of service names, 3 at most. The preview does not change.
- **Box.** Line 1: the service name. Line 2: the job, smaller. Own code, core banking, the card network, the processor and the mobile app keep their names. A job with no service shows the job name, then "Your code". The internal state of a named service keeps its name.
- **Names are plain text.** No logo. The trademark line of ADR-006 rule 4 applies.
  - Changed on 2026-12-25: a service box now shows the icon of its provider, on an owner request (ADR-018, P1-330). Names stay plain text. The control gets no company logo.
- **Card text.** One text for all views. A cloud adds one sentence, 20 words at most, on the first step of each run that differs.
- **Table.** Each cloud page ends with a table of the three clouds: job, service, setting, difference, source, check date.

## The claim rule

A service name on a box makes two claims. The service does this job. In each run of the page, it behaves as the run shows, unless a card sentence says how it differs.

| Claim for a run | Meaning | The page shows |
|---|---|---|
| `same` | The documentation agrees with the run | The name only |
| `differs` | Same job, other behaviour | The name and one sentence |
| `absent` | The service has no such behaviour | The name and one sentence that says so |
| No verified row, or a check older than 180 days | Not known | The General name. The build does not fail |

## Three treatments

| Treatment | Lessons | Work |
|---|---|---|
| Names only | A1, A2, B1, D7, G1 | Data rows, all `same` |
| Existing runs | B3, C1, C2, E2 | A claim for each run. `plays`, another run for a part, waits for the first lesson that needs it (P1-312 or later) |
| New run for each cloud | D1, D3, G3, G4 | Model parameters, scenarios, goldens, then data rows |

Each task confirms this first reading.

## The data file

`lessons/clouds.toml`, with its types in `lesson-schema`. No `lesson.toml` changes.

| Field | Content |
|---|---|
| `job`, `label` | The job name and the name on the box, 20 characters each at most |
| `official`, `setting` | The full product name, and the setting that the claim needs |
| `source`, `checked` | A URL of the provider, and the check date |
| `boxes` | For each lesson: actor id to job |
| `behaviours` | For each lesson: a name, its runs, and for each cloud the claim, its sentence, its setting, its source and its check date |
| `notes` | For each lesson, 3 lines at most under the table |
| `plays` | Not built in the pilot |

Lint: label length; source; date; a sentence for each claim that is not `same`; only `same` in a names-only lesson. The Technical Writer key applies to names and sentences. The Fintech SME Reviewer reviews each difference.

## Services, first reading

"Open" in a cell: the task that adds the lesson selects the service.

| Job | AWS | Azure | Google Cloud |
|---|---|---|---|
| Gateway | API Gateway | API Management | Apigee |
| Records, ledger, key table | Aurora PostgreSQL | Azure SQL Database | Cloud SQL |
| Broker | Amazon SQS | Service Bus | Pub/Sub |
| Saga log | Step Functions | Durable Functions | Workflows |
| Forwarder (G3) | Open: one category for the three clouds | Open | Open |
| Failover controller | ARC Region switch | SQL failover group | Your code |
| Lease store | DynamoDB | Blob Storage lease | Spanner |
| Regions, G3 | Aurora Global DB | Azure SQL Database | Cloud SQL |
| Regions, G4 | Aurora DSQL | Cosmos DB | Spanner |
| Payment HSM (F4, not built) | Payment Cryptography | Payment HSM | No own service found. The Cloud HSM page of Google does not name a payment operation, such as a PIN or a card code [S23] |

## Pilot content

This is the first reading, kept as a record. The current claims are in `lessons/clouds.toml`. In each cell, "not verified" means that no source was read at that time.

### A1: names only

| Box | AWS | Azure | Google Cloud |
|---|---|---|---|
| API gateway | API Gateway | API Management | Apigee |
| Payment records | Aurora PostgreSQL | Azure SQL Database | Cloud SQL |

The 3 other boxes keep their names. The card says that the gateway only sends the payment on. The runs need one behaviour: a timeout for each hop. The task confirms this setting on each gateway.

### B3: claims for each run

Wallet database and Wallet ledger get the database name, with their job on line 2. No cloud needs another run order.

| Run | AWS: Aurora PostgreSQL | Azure: Azure SQL Database | Google Cloud: Cloud SQL (PostgreSQL) |
|---|---|---|---|
| `read-committed-*` | `same`: the default level [S14] | `same`: the default is read committed snapshot [S15]. No read waits in the run | `same` (not verified) |
| `snapshot-*` | `same`: REPEATABLE READ (not verified) | `same`: SNAPSHOT (not verified) | As AWS |
| `row-lock-pair` | `same` (not verified) | `same`: a lock hint (not verified) | As AWS |
| `serializable-snapshot-*` | `same` (not verified) | `differs`: SERIALIZABLE uses locks (not verified) | As AWS |

**Gap.** The lesson has no run for serializable with locks. Decision: no new run in the pilot; one sentence on Azure. The SME gate (P1-310) says if a run is necessary. The table adds one line: Spanner is serializable by default [S16].

### E2: claims for each run

Open banking API gets the gateway name. Client limits keeps its name. Changed on 2026-12-25: it names the part of the gateway that holds the limits (ADR-019).

| Run | AWS: API Gateway | Azure: API Management | Google Cloud: Apigee |
|---|---|---|---|
| `shared-limit-*` | `same` (not verified) | `same` (not verified) | `same` (not verified) |
| `token-bucket-*` | `differs`: a usage plan limit is a target, not a hard limit [S20] | `differs`: counts are not exact, and each gateway counts alone [S21]. Algorithm not verified | `absent` (not verified) |
| `sliding-window-burst` | `absent` (not verified) | Not verified | Not verified |
| `fixed-quota-burst` | `differs`: a quota is a target [S20] | Not verified | `differs`: each processor counts alone, unless Distributed is true [S22] |

No page says that a gateway is an exact token bucket. With no source for a run, the page shows the General name.

## Open points

1. **Forwarder.** The router record says that the team builds the forwarder. A DNS service sends no payment and knows no account. In G4 the forwarder is "Your code" on each cloud. In G3 the table names are `differs` at best. P1-316 decides. It uses one category in the row: DNS steering or a layer 7 proxy, not the two together. It names the region settings of G3, and the replica promotion of Cloud SQL.
   For the fence, AWS says that its own can fail [S8]. No document of a fence was found for SQL failover groups.
2. **Lease store on Azure.** A blob lease gives no epoch number. P1-316 confirms or changes the row.
3. **Row 1.** If P1-305 cannot free 200 B, the control opens the first step.
4. **Future lessons.** P1-320 adds the rule. The lead adds one line to each open script task.

## Changes in the rollout

The owner answered "Yes, all other lessons" on 2026-12-25. The sources are in [part A](cloud-rollout-sources-a.md) and [part B](cloud-rollout-sources-b.md). The tables above stay as a record of the first reading.

| Treatment | Lessons |
|---|---|
| Names only | A1, A2, B1, B2, B7, G1 |
| Existing runs | B3, C1, C2, D1, D2, D3, D7, E2, G3, G4 |
| New run for each cloud | None |
| Same | E1 |

- **No new run.** The outbox, the idempotent step and the fence are your code, so they work on each cloud. A sentence is enough where a provider differs. `plays` is not built.
- **B2 and B7** show the database name on their one data box. The runs do not change.
- **D7 is not names only.** The three registries check in three different ways. The box shows a log service, because the cards say that the event waits in the log.
- **D2 is new.** Its box shows the queue service. The notes name the log service of each cloud.
- **Router parts (P1-316).** The forwarder and the failover controller are "Your code" on each cloud. No DNS service or proxy sends a payment by its account and epoch.
- **Lease store.** DynamoDB, Blob Storage and Cloud Storage. Each has a conditional write. A blob lease gives no epoch, so the setting is the ETag.
- **G4.** Aurora DSQL and Spanner commit in more than one region, so the break of the lesson does not occur there. The card says so. The two need a third region, which the scene does not have.
- **Print.** The largest tables (D7 and G3) print on one page, because each printed cell is one paragraph.

## Changes in the build

The pilot differs from the first design in these points. The first readings above stay as a record. The current claims are in `lessons/clouds.toml`, and their sources are in [cloud-pilot-sources.md](cloud-pilot-sources.md).

- **Runs in groups.** A behaviour is a group of runs with one claim for each cloud. A group is one row of the table.
- **Lessons that are not done.** A lesson with no row in the data file shows the General names and one sentence that says so. B2, B7 and E1 do so too, until P1-312.
- **One bad row changes the whole lesson.** If one claim or service is missing or too old, each box of that lesson on that cloud shows its General name. `sdc check` gives a warning 30 days before.
- **Sentences start with the service.** Example: "API Gateway: ...". The card text stays one text, so the reader sees what the cloud adds.
- **PostgreSQL documentation.** It is a permitted source, because two of the services run this engine.
- **E2 on Google Cloud.** Apigee supports SpikeArrest only as a sliding window for each region. The first reading said that it makes the rate smooth.
- **Link to a step.** The fragment is `#at-step-<id>`. With `#step-<id>`, the browser scrolls to the text of the step and the scene goes out of view.

- **General lesson pages.** The control moves them down a little. So 25 test pictures of the General pages changed. The differences are only at the edges of letters and lines.
- **Rulings of the SME review.** One sentence is enough for B3 on Azure. No page of E2 says that a gateway counts exactly. The rulings are in the [SME pack](../../reviews/m3a/cloud-pilot.md).
- **Next check.** Check each row again before 2027-05-23. After 2027-06-22 the pages show the General names.
- **D2, queues and logs.** This lesson was published after the plan of the rollout. No rollout task has it. The [owner pack](../../reviews/m3a/cloud-pilot-owner.md) asks for a decision.

## Decisions

The Fable lead made these decisions. The owner can change each one.

| Decision | Selected | Reason |
|---|---|---|
| Switch | A static page for each view | A1 has 172 B free |
| Stored selection | Home page only | A shared link shows one view |
| Same-design lessons | They get cloud pages | The reader keeps the cloud |
| B3 on Azure | A sentence, no new run | A small pilot |
| Google Cloud | In lessons only | ADR-015 labs stay AWS and Azure |

## Sources

Read on 2026-12-24 through a tool that gives summaries. Each other claim has "(not verified)".

- [S1] [SQS FIFO deduplication, 5 minutes](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/using-messagededuplicationid-property.html)
- [S2] [Service Bus duplicate detection, default 10 minutes](https://learn.microsoft.com/en-us/azure/service-bus-messaging/enable-duplicate-detection)
- [S3] [Pub/Sub exactly-once delivery, pull only](https://docs.cloud.google.com/pubsub/docs/exactly-once-delivery)
- [S4] [AWS Payment Cryptography](https://docs.aws.amazon.com/payment-cryptography/latest/userguide/what-is.html)
- [S5] [Azure Payment HSM](https://learn.microsoft.com/en-us/azure/payment-hsm/overview), [version 2](https://learn.microsoft.com/en-us/azure/payment-hsm-v2/overview)
- [S6] Patronusec, [PIN processing in the cloud](https://patronusec.com/en/pin-processing-in-the-cloud-aws-vs-azure/): third party, verify
- [S7] [Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html)
- [S8] [Aurora Global Database failover: fencing is best effort](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database-disaster-recovery.html)
- [S9] [Aurora DSQL](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/what-is-aurora-dsql.html)
- [S10] [Aurora DSQL: snapshot isolation, conflict at commit](https://aws.amazon.com/blogs/database/concurrency-control-in-amazon-aurora-dsql/)
- [S11] [Azure SQL failover groups: a forced failover can lose data](https://learn.microsoft.com/en-us/azure/azure-sql/database/failover-group-sql-db?view=azuresql)
- [S12] [Cosmos DB: no strong consistency with many write regions](https://learn.microsoft.com/en-us/azure/cosmos-db/consistency-levels)
- [S13] [Spanner instance configurations](https://docs.cloud.google.com/spanner/docs/instance-configurations)
- [S14] [Aurora PostgreSQL transactions](https://docs.aws.amazon.com/dms/latest/sql-server-to-aurora-postgresql-migration-playbook/chap-sql-server-aurora-pg.tsql.transactions.html)
- [S15] [Azure SQL Database blocking](https://learn.microsoft.com/en-us/azure/azure-sql/database/understand-resolve-blocking?view=azuresql)
- [S16] [Spanner isolation levels](https://docs.cloud.google.com/spanner/docs/isolation-levels)
- [S17] [Step Functions: a Standard workflow runs exactly once, but a task can retry](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html)
- [S18] [Durable Functions: activities run at least once](https://learn.microsoft.com/en-us/azure/azure-functions/durable/programming-model-overview)
- [S19] [Workflows: an HTTP call runs at most once by default](https://docs.cloud.google.com/workflows/docs/understand-idempotency)
- [S20] [API Gateway usage plans](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-usage-plans.html)
- [S21] [API Management rate limit by key](https://learn.microsoft.com/en-us/azure/api-management/rate-limit-by-key-policy)
- [S22] [Apigee quota that is not distributed](https://docs.cloud.google.com/apigee/docs/api-platform/antipatterns/non-distributed-quota)
- [S23] [Cloud HSM](https://docs.cloud.google.com/kms/docs/hsm), read on 2026-12-25 from a stored copy of 2026-12-18
