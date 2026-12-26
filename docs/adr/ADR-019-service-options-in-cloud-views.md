# ADR-019: Service options in cloud views

- **Status:** Accepted
- **Date:** 2026-12-25
- **Deciders:** the owner (request of 2026-12-25), Product and Team Lead (author), Solution Architect (architecture gate), Principal Software Engineer (peer review), Application Security Engineer (second key on `docs/adr/`)
- **Task:** P1-331
- **Review date:** 2027-06-25
- **Supersedes / Superseded by:** none. It amends [ADR-017](ADR-017-cloud-services-in-lessons.md) rules 6 and 12.
- **Amendments:** none (dated lines only; see README)

## Context

On 2026-12-25 the owner asked, verbatim: "In Rate Limiting, what is the Client limits counterpart in AWS, Azure and GCP?" Then the owner wrote: "yes pls. if a service has cloud provider counterpart, you can choose he best technology that fits the lesson. if there are multiple, maybe you can add a pros and cons so user can know which to choose if they were to design similar architecture".

We read this as two requests. Each box with a counterpart shows the service that fits the lesson best. Where a cloud has more than one good service, the page helps the reader to select one.

ADR-017 rule 7 says that a service name makes a claim about each run. An alternative makes no such claim, because no run shows it. So it needs its own data and its own rules.

The details below are a ruling of the Product and Team Lead. The owner can change each one.

## Decision

1. **More boxes have a service.** "Client limits" (E2), "Dead letters" (D2) and "Wallet ledger" (D2 and D3) get one.
2. **"Client limits" names a part of the gateway.** A managed gateway keeps its own limits and counts. The box is "Usage plans" on AWS, "rate-limit-by-key" on Azure and "SpikeArrest, Quota" on Google Cloud. It does not name a Redis service, because these gateways do not read one. A store of your own is an option in rule 4.
3. **Own code keeps its name.** The services, workers, pools and circuit breaker are code of the team. Rule 6 says where this code runs.
4. **A cloud page has options.** For each job with a real choice, the page has a table of 2 or 3 services of its cloud. Each one has one pro, one con and when to select it. The service of the lesson is the first row, with the tag "In this lesson".
5. **No group with no choice.** If one service of a cloud fits a job, the page has no group for it.
6. **Where your code runs.** The last group compares the services that run code. It is on each cloud page, also when the design is the same on each cloud. It is closed at first.
7. **An option is not a claim about a run.** The page says that the runs show only the services with the tag. An option never changes a box, a card or a run.
8. **One source for each row.** The host list and the 180 days of ADR-017 rules 9 and 10 apply. A row that is too old removes only its group.
9. **What a source can be.** A page of the provider documentation is the first choice. A product page or a blog of the provider is permitted when the documentation does not compare the two services. The source note names these rows.
10. **No price and no winner.** Prices change and depend on the account. The text says when a service fits, not which one is the best.
11. **Static HTML.** The part has no script and is not in the lesson data. The paper does not show it.
12. **Gates.** The Technical Writer key applies to each text. The Fintech SME Reviewer reviews each pro, con and situation.

## Options considered

| Option                                      | For                            | Against                                                            | Verdict    |
| ------------------------------------------- | ------------------------------ | ------------------------------------------------------------------ | ---------- |
| A part on the page of one cloud, as tables  | Easy to scan; 0 B of script    | A longer page                                                      | **Chosen** |
| The options of the three clouds in one part | Compares the clouds            | Three times the text; the table of ADR-017 compares the clouds now | Rejected   |
| The options in the cells of that table      | No new part                    | The cells become too long; the paper then has more than two pages  | Rejected   |
| A menu on the box                           | The choice is where the box is | Needs script, and A1, A2 and B1 have 33 B free                     | Rejected   |
| A Redis service on the box "Client limits"  | A known form of a rate limiter | False for a managed gateway                                        | Rejected   |
| The name of a compute service on each box   | Each box then has a cloud name | Three or more boxes get one name, and no run needs it              | Rejected   |

## Consequences

- Easier: a reader can go from the lesson to a choice for their own design.
- Harder: 48 more rows need a source and a new check each 180 days.
- Limit: a pro and a con are short. They are a start for a choice, not a full comparison. The source has the details.
- Limit: no test runs a service in a cloud account, as in ADR-017.

## Compatibility

A General page does not change. The compiled cloud file has the new list `cloud.options`. The site and the player come from this repository, so no other reader exists. A cloud file with no `[[options]]` stays valid, and its pages have no new part.

## Open points

- The options of the registry, the lease store and the replicas: no group now, because the choice follows from the broker or the database.
- Prices: not in the site. A link to a price page needs a new decision.
