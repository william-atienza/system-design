# ADR-015: Cloud code for infrastructure parts

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** Product and Team Lead (author, under the [ADR-007](ADR-007-adopted-owner-defaults.md) delegation), Solution Architect (architecture gate), Principal Software Engineer (peer review), Application Security Engineer (second key on `docs/adr/`)
- **Task:** none; owner request of 2026-12-22
- **Review date:** 2027-06-22
- **Supersedes / Superseded by:** supersedes only the category list in [ADR-006](ADR-006-technology-list-and-lab-languages.md) rule 1, by one added category. All other ADR-006 rules stay. Reverses nothing in [ADR-011](ADR-011-python-for-ai-lessons.md).
- **Amendments:** none (dated lines only; see README)

## Context

On 2026-12-22 the owner wrote, verbatim: "Add AWS/Azure programming/scripting in the plan if the infrastructure part like gateway, bucket, etc.. is demanding it".

The owner asked for cloud code. The details below are a ruling of the Product and Team Lead under the delegation rule.

The plan had no cloud code. The labs use PostgreSQL and a Kafka-compatible broker in containers. The infrastructure labs stop at containers and Kubernetes (P4-24, P4-25). The technology list has no object store and left Amazon API Gateway out.

Four forces set the limits:

- **The condition in the request.** The owner wrote "if the infrastructure part ... is demanding it". Cloud code for each lesson does not follow the request.
- **No account.** Agents hold no cloud credential, and the project pays for no cloud service. CI must test with no account.
- **Honesty.** Code that no test ran in a real account must say so to the learner.
- **Supply chain.** Each new tool and SDK needs pins, scans and reviews.

Facts at the decision date, with their sources in the [design record](../plan/research/cloud-code-sources.md):

- LocalStack for AWS needs an account and a token since 2026-03-23. Its free plan is for non-commercial use.
- Azurite needs no account and has an MIT licence. It has no immutability policy. Blob versions are opt-in since version 3.38.0.
- OpenTofu can mock a provider in a plan test. A plan test then calls no cloud.
- Amazon API Gateway states that usage-plan limits are not hard limits.

## Decision

1. **The demand test decides.** A design gets cloud code only when four statements are true. The design has a part that a cloud provider operates. One setting or one API call of that part decides a named failure. No lab in the five lab languages on PostgreSQL and the broker can show it. A test with no cloud account can make the bad setting fail.
2. **Four parts pass, and the list is closed.** The parts are the object store, the API gateway, the key service and the managed queue. A fifth part needs a dated amendment here, after a ruling by the Product and Team Lead.
3. **Infrastructure code is OpenTofu configuration for AWS and for Azure.** It is a configuration format, like a Containerfile. It is not a lab language. Versions are exact, the repository holds the lock file, and modules are local only.
4. **SDK code is in the five lab languages, for the object store only.** Kotlin uses the Java clients. Python and Swift get no cloud code. "The five lab languages" keeps its meaning.
5. **CI never deploys.** No workflow holds a cloud credential, uses a cloud login action or runs an apply step. No agent creates or holds a cloud account. A test in a real account is an owner action. The plan has no such test.
6. **An emulator passes only on five statements.** It needs no account and no token. Its licence is on the allow-list or has an exception. Its image has a digest pin. It answers correctly for the operation under test. No lab build calls an interpreter to start it.
7. **Each tool and SDK comes through a dependency issue.** OpenTofu and its providers are tools. The project never changes them and never ships them. The pinned CI image holds a mirror of the providers.
8. **Each cloud lab says what CI did not test.** It shows a fixed label, a cost table, a "not tested" list and tear-down steps. The site shows the label before the code, and only after the security review (P4-83) passes the lab.
9. **The technology list gains the category "Object stores".** The candidates are `amazon-s3` and `azure-blob-storage`. `amazon-api-gateway` is a candidate for the category "Gateways".
10. **P2-63 applies the ADR-006 gate to each candidate.** No text says that a candidate passed before that check. ADR-006 rule 4 permits cloud products by name. Its five conditions are for the commercial self-managed entries, so they do not prevent a cloud lab. The first list keeps 28 entries in seven categories.
11. **The safety rules CS-1 to CS-14 of the plan are binding.** They are in "Cloud code for infrastructure parts".
12. **Nothing else changes.** The plan gets no new lesson, no new catalogue entry and no new actor icon. No cloud SDK enters the site, the engine or the in-browser runner.

## Options considered

| Option                                            | For                                                               | Against                                                                       | Verdict    |
| ------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------- |
| Cloud code for four parts that pass a demand test | Follows the condition in the request; small; each file has a test | A learner cannot see the code run in a real account                           | **Chosen** |
| Cloud code in each lesson                         | The widest reading of the request                                 | Most lessons have no cloud part that decides a failure; large cost for copies | Rejected   |
| Text only, no code                                | No new tool                                                       | Does not answer the request                                                   | Rejected   |
| One cloud only                                    | Half the work                                                     | The request names two clouds; the comparison teaches                          | Rejected   |
| A real sandbox account in CI                      | Tests the real service                                            | Needs money, an account and a credential in CI; breaks the security policy    | Rejected   |
| Terraform as the pinned tool                      | Many teams use it                                                 | Its licence is not an open-source licence                                     | Rejected   |
| A native tool for each cloud                      | The tool that each provider documents first                       | Two languages and two toolchains; no offline plan for one of them             | Rejected   |
| SDK code in Python                                | Common in cloud scripts                                           | ADR-011 limits Python to the AI lessons                                       | Rejected   |

## Consequences

- Easier: a team sees the settings that decide a failure on the two clouds, next to each other. Fit notes for three cloud products can cite a lab.
- Harder: one more tool, two providers and the storage clients of the lab languages to pin and scan. Provider and service changes make the labs go out of date.
- Limit: CI proves the plan and the rules. It does not prove behaviour in a real account. The label says this.
- Fallback: if no S3 emulator passes, the AWS adapter keeps its port tests and its signer test. The "not tested" list gains one line.
- Follow-up: P2-63, P2-64 and P4-78 to P4-84.

## Compatibility

Nothing existing changes meaning. No id gets a new name or a second use. Lab paths gain one `<language>` value, `tofu`, under the `cloud-*` designs only. ADR-006 keeps its gate, its naming rule and its count of 28. ADR-011 keeps all eight rules.

## Open points

- The exact versions of OpenTofu, the two providers and the SDK clients: P4-79 and P4-82, through dependency issues.
- The S3 emulator: P4-79.
- The rule list of each part, with one source for each rule: P4-78.
- Whether the lab files also pass the checks of Terraform: P4-78 records the answer; no task depends on it.
- The category list of the P2-53 ADR: P2-53 keeps "Object stores" when it adds the financial-crime categories.
