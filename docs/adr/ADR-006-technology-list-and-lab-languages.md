# ADR-006: Initial technology list and lab languages

- **Status:** Proposed
- **Date:** 2026-12-01
- **Deciders:** Solution Architect (author), Fintech Domain SME and Content Author, Knowledge Curator, Product and Team Lead (architecture gate)
- **Task:** P2-02
- **Review date:** 2027-06-01
- **Supersedes / Superseded by:** none
- **Amendments:** 2026-12-22, rule 3: [ADR-011](ADR-011-python-for-ai-lessons.md) adds Python for the AI lessons of module Q only, on an owner request of 2026-12-21. It extends rule 3 and reverses no part of it. "The five lab languages" keeps its meaning, and C# stays out. 2026-12-22, rule 1: [ADR-015](ADR-015-cloud-code-for-infrastructure-parts.md) adds the category "Object stores" and names three candidates, on an owner request of 2026-12-22. It supersedes only the category list of rule 1. The first list keeps 28 entries, and P2-63 applies the gate of rule 2. 2026-12-25, rule 4: [ADR-018](ADR-018-provider-icons-in-cloud-views.md) permits the icon of a cloud service on a box of a cloud view. The owner asked for it on 2026-12-25. It supersedes "with no logos" only for that icon. Each other place keeps plain text, and no wording implies endorsement.

## Context

Phases 2 and 3 are two views over one set of fit edges (ADR-004). Phase 2 answers "we run this stack, which designs fit?"; Phase 3 answers "we chose this design, what should we build it with?". Every fit edge targets a technology, language or framework note in `kb/`, so the list of targets must be fixed before P2-03 writes the notes and P2-04 to P2-50 write the edges. The plan sets the size at "roughly 25 technologies and the 5 lab languages" (plan, "Phase 2: design to technology fit", sub-phase 2c).

The readers are Banking and Fintech architecture and development teams. A list built for them must hold what they run, including commercial databases and brokers and the main clouds, and it must hold products whose behaviour differs in ways that change a money outcome: default isolation, write-skew handling, ordering scope, dedup windows, retries and catch-up after downtime ("Phase 2 to 4 impact"; N3).

Two owner decisions bound the choice (plan, "Owner decisions"):

- **Decision 3, naming vendor products.** Recommended default: allow open-source and cloud products by name; describe core-banking vendors generically as "core banking system". The plan's rule for open decisions reads: "Open decisions never block work. When a decision is still open at its "Needed before" milestone, the Program Supervisor adopts the recommended default, records it in an ADR, and lists it in the weekly digest. The owner can override any default later; the change then becomes a normal task." The Program Supervisor adopted decision 3's default on 2026-12-01 under the owner's delegation rule (plan, "Owner delegation rule"), ahead of M2, and ruled on commercial self-managed products. The adoption record is under the table in the plan's "Owner decisions" section; this ADR records it in rule 4.
- **Decision 16, lab languages.** Decided: Java, Kotlin, Rust, Go and TypeScript, in that order. Front-end labs use TypeScript with React. C# and Python are out; add them only if the audience asks.

The full list, with ids, licences and a reason per entry, is in [`docs/fit/technology-list.md`](../fit/technology-list.md).

## Decision

1. **The first list holds 28 technologies in seven categories.** Each entry sits in exactly one category, by its main function. Managed cloud products sit in the category of their function; "cloud services" holds managed compute and orchestration with no self-managed equivalent in the list.

   | Category                                            | Ids                                                                                 |
   | --------------------------------------------------- | ----------------------------------------------------------------------------------- |
   | Relational and distributed SQL databases            | `postgresql`, `mysql`, `oracle-database`, `sql-server`, `cockroachdb`, `yugabytedb` |
   | Key-value, document and in-memory stores and caches | `redis`, `amazon-dynamodb`, `mongodb`, `apache-cassandra`                           |
   | Brokers and logs                                    | `apache-kafka`, `rabbitmq`, `ibm-mq`, `amazon-sqs`, `azure-service-bus`             |
   | Gateways                                            | `kong-gateway`, `envoy`, `azure-api-management`                                     |
   | Runtimes (deployment)                               | `kubernetes`, `docker`, `podman`                                                    |
   | Cloud services                                      | `aws-lambda`, `aws-step-functions`                                                  |
   | Schedulers and job queues                           | `quartz-scheduler`, `kubernetes-cronjob`, `temporal`, `shedlock`, `bullmq`          |

2. **Every entry passes a four-part gate**, each part checkable from public sources:
   - banking use: a public source shows a bank, payment institution or regulated fintech running it in production;
   - maintenance: a release in the 18 months before the list date, or, for a managed service, generally available with no retirement announced;
   - documentation: versioned public documentation, readable without an account, describes the rated behaviour;
   - licence: an SPDX id, a named proprietary licence, or published service terms.

   Among entries that pass, selection prefers teaching value (behaviour that changes a money outcome), then deployment spread (self-managed and managed options for the P3-02 filters), then lab reach (clients in the five lab languages). Two products that behave the same for every rated behaviour share one entry; the other is an alias in the note's `alternatives`. P2-03 records the banking-use and maintenance sources in each note. If one cannot be found, the note author labels `needs:arch` and the entry is retired under rule 7.

3. **The lab languages are decision 16, unchanged.** In order: `java`, `kotlin`, `rust`, `go`, `typescript` (on Node). Front-end work uses TypeScript with React. C# and Python are out until a new owner decision adds them. Languages and frameworks do not count toward the 28. [ADR-008](ADR-008-swift-for-ios-client-labs.md) proposes Swift as a mobile client lab language outside this order, on a later owner request.

4. **Naming follows owner decision 3, adopted on 2026-12-01.** The Program Supervisor adopted the recommended default under the owner's delegation rule; the record is in the plan's "Owner decisions" section. Open-source and cloud products are named. Core-banking vendors are never named: they appear only as "core banking system", owned by P2-42. General-purpose commercial infrastructure is named when it passes the gate, by the Supervisor's ruling in that record. The first list has three such entries: `oracle-database`, `sql-server` and `ibm-mq`.

   Named commercial entries meet five conditions. The note states the version and the deployment form it describes. Every statement is factual and cites the vendor's public, versioned documentation. Names appear in plain text, with no logos and no wording that implies endorsement. The project publishes no benchmark figures of its own for these products. No lab or CI image uses them. The technology list carries, and the site footer will carry (issue #62), the line "Product names are trademarks of their owners. Inclusion is not endorsement."

   **Fallback.** If the owner later narrows decision 3, a superseding ADR retires the affected ids under rule 7, with the date and reason. Ids are not renamed or reused, and no generic entry replaces them, because a generic target cannot cite a version (plan, 2b Fit rubric; P2-19 and P2-20). Where the narrower ruling still allows cloud products, a named cloud-managed form joins the list under a new id as an ordinary addition, with its own gate check. Otherwise the entry is dropped and "Considered and left out" records the gap. If a retirement leaves a category without its self-managed and managed pair, or the list below 22 entries, the first candidate in "Considered and left out" is promoted. Fit notes for a retired id stay until a task retires them. Generic wording such as "a proprietary relational database" may appear in lesson prose, but it is never a fit target.

5. **Main frameworks are fit targets with their own notes:** `spring-boot`, `jakarta-ee`, `ktor`, `axum`, `actix-web`, `go-stdlib`, `react`, `nextjs`, `vite`. These are the frameworks in "S6. Security by stack", plus the Go standard library (P2-46) and React (decision 16).

6. **Security products and security-only targets are extra to the 28.** P2-14 owns security products under eight headings: KMS, HSM, secrets managers, identity providers, policy engines, service identity and mesh, API gateways and WAFs, scanners. Where a product on this list already fills a security role, P2-14 reuses its id. `buildah`, an image build tool, is a security-only target for P2-18: it gets a note but no R1 design fit cells.

7. **Ids are stable.** An id is the filename of its note (`kb/technologies/<id>.md`, `kb/languages/<id>.md`) and the target half of every fit note name (ADR-003 rule 2). Ids are lower-case ASCII with hyphens, never contain `--`, and are never renamed or reused. A removed entry is marked "retired" in the list with a date and reason. Adding entries is an ordinary change to `docs/fit/technology-list.md` that states the gate check and a selection reason. Changing the gate, the categories or the naming rule needs a superseding ADR.

## Options considered

| Option                                                       | For                                                                                    | Against                                                                                                                                                | Verdict    |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| About 25 named products, a checkable gate, one category each | Matches the plan's size; every fit cell has a versioned source; reviewable in one pass | Leaves out products some teams run; growth needs follow-up tasks                                                                                       | **Chosen** |
| A broad list of about 50 products                            | Covers more teams' stacks on day one                                                   | Ten R1 designs per target doubles the fit-note and SME review load before the lenses ship; many cells would repeat each other                          | Rejected   |
| Open-source and cloud products only                          | Simplest reading of decision 3; no commercial naming question                          | Drops the databases and broker that most bank systems of record run, and the clearest snapshot-labelled-serializable case                              | Rejected   |
| Generic categories only ("a relational database", "a log")   | No naming risk; fewer notes                                                            | Fit behaviour is engine-specific and evidence must name a version (plan, "2b Fit rubric"; P2-19 and P2-20 specs); a generic target cannot be evidenced | Rejected   |
| Security products inside the 25                              | One list to maintain                                                                   | Crowds out the data and messaging targets R1 needs; P2-14 already owns security notes                                                                  | Rejected   |

## Consequences

- Easier: P2-03 has a fixed set of filenames; each fit task (P2-04, P2-05, P2-19, P2-20, P2-43 to P2-47, P2-49, P2-50) has a named target set, mapped in the list's "Targets per downstream task"; P2-18 has separate `docker`, `podman` and `buildah` targets, so rootless Podman is rated apart from Docker; the constraint filters have self-managed and managed entries in every category that has both.
- Harder: three commercial entries are retired if the owner narrows decision 3 (rule 4); teams whose main product is left out see it only as an alias until the list grows.
- Follow-up: P2-03 (notes, with banking-use and maintenance sources), P2-14 (security products), P2-40 (runtime profiles link to the language notes), P2-42 (core banking system and mainframe context).

## Compatibility

New list; nothing exists to migrate. Later additions keep existing ids and fit notes valid. A retired entry keeps its id reserved.

## Open points

- The banking-use and maintenance source per entry: P2-03.
- Which entries join first when the list grows, starting with the "first candidate" lines in the list's "Considered and left out": the Solution Architect, when coverage of the first list is reviewed (P2-07).
