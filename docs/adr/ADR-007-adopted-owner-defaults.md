# ADR-007: Owner-decision defaults of 2026-12-01

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Program Supervisor (rulings, under the owner's delegation rule), Program Lead (author), Solution Architect (architecture gate, as `docs/adr/README.md` requires when the author is not the Solution Architect)
- **Task:** none; plan, "Owner decisions"
- **Review date:** 2027-06-01
- **Supersedes / Superseded by:** none
- **Amendments:** 2026-12-22, decision 2: the owner changed the name to "System Design". This replaces the brand name in the text below. The domain rules do not change.

## Context

The plan's "Owner decisions" table lists the decisions only the owner can make. The plan's rule for open decisions reads: "Open decisions never block work. When a decision is still open at its "Needed before" milestone, the Program Supervisor adopts the recommended default, records it in an ADR, and lists it in the weekly digest. The owner can override any default later; the change then becomes a normal task."

On 2026-12-01 the owner wrote, verbatim: "for every questions for me, ask Fable to suggest recommendations and pick the one more suited to our purpose and intent". The owner also wrote on 2026-12-01, verbatim: "For all decisions needed, you can ask Fable for recommendations". The plan records both under "Owner delegation rule", with the agents' reading of them.

On 2026-12-01 the Program Supervisor ruled on decisions 2, 5, 6, 7, 9, 12 and 13. The test for every pick: does it help a banking or fintech architecture team learn the pros, cons and alternatives of a design, from a source they can trust and run offline? The signed record is in the plan, under the table ("Rulings of 2026-12-01"). This ADR records the defaults that engineers build against. The delegation does not cover owner-only actions: repository settings, accounts, secrets, releases, spend above the cap, the domain purchase, and the gate App and its key stay with the owner.

## Decision

1. **Decision 2, domain and brand.** Recommended 2026-12-01 (delegated); the purchase is an owner action. The brand is "System-Design Animator". The site uses one registrable domain under `.dev`, used for this course only. The one origin is `https://www.<name>.dev`; the apex redirects to it. No other site and no user content is hosted on that domain or its subdomains. Until the owner buys and verifies the domain, work continues on local and CI builds with no public deploy, including on `github.io`, before P0-76 (ADR-005 rule 2), and P0-76 stays Pending.
2. **Decision 5, budget.** Recommended, owner to confirm: the per-task ceilings in the plan's "Budget control", at most three `max` effort tasks per milestone, and a monthly cap of 600 million tokens, counting input not read from cache plus output. This item is not adopted; the owner confirms or changes the numbers.
3. **Decision 6, analytics.** None. Progress is stored in the browser only.
4. **Decision 7, i18n languages.** English at launch, with the architecture ready (P0-80, P1-124). No second language is named. P1-125 waits for a named language and is deferred, not cancelled, if none is named by M3a entry.
5. **Decision 9, jurisdictions.** Global frameworks, then the Philippines, then the EU. Singapore and the United Kingdom are added on demand.
6. **Decision 12, local rails.** Generic instant and batch rails with Philippine examples first. The second region at M4 is the EU: SEPA Instant and SEPA Credit Transfer.
7. **Decision 13, catalogue in Release 1.** Ship the 55 live entries of MF-01 to MF-57 at M2 (P1-56), with the status "described, lesson planned" where the fix lesson is not built. MF-58 to MF-72 arrive at M3c.

## Options considered

| Option                                            | For                                                                     | Against                                                                                         | Verdict     |
| ------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------- |
| 2: keep the brand, dedicated `.dev` domain        | No rename; one origin for progress; `.dev` is HTTPS-only by preload     | Needs a purchase                                                                                | Recommended |
| 2: a banking-word brand                           | Signals the audience                                                    | Restricted in several jurisdictions; looks like a financial service                             | Rejected    |
| 2: stay on `github.io`                            | Free                                                                    | Shared origin for learner progress                                                              | Rejected    |
| 5: plan ceilings with a 600 million monthly cap   | Covers the worst case in about two months; stops a runaway month        | Numbers rest on an estimate                                                                     | Recommended |
| 5: no cap, or a tight cap of about 300 million    | Simpler, or cheaper                                                     | No guard on spend, or starves the review-heavy `xhigh` tasks                                    | Rejected    |
| 6: the default, no analytics                      | No tracking, no third party, works offline                              | No usage data beyond stars, issues and error reports                                            | Adopted     |
| 6: self-hosted, cookie-free page counts           | Some usage signal                                                       | Blind offline; more to build and secure; stars, issues and "report an error" give the feedback  | Rejected    |
| 6: a third-party analytics service                | Rich data, no hosting                                                   | Calls a third party (R25); bank proxies block it; blind offline                                 | Rejected    |
| 7: the default, English first, i18n-ready         | One language to verify; routing already chosen (ADR-001)                | Learners who need another language wait                                                         | Adopted     |
| 7: name Filipino, or another language, now        | Proves the workflow on a real language                                  | Wrong translated money terms harm the teaching; the first audience works in English             | Rejected    |
| 9: the default, global, Philippines, EU           | Matches the first rails and the planned packs                           | Singapore and United Kingdom learners wait; the scope grows with each pack                      | Adopted     |
| 9: global frameworks only                         | Smallest scope                                                          | Loses the named examples that match the first rails                                             | Rejected    |
| 9: global, then EU, then the Philippines          | The EU rules are widely copied                                          | The Philippine pack (P1-44) is already planned for M2 and matches the first rails               | Rejected    |
| 12: default, with the EU as the second region     | Rails and jurisdictions cover the same two regions, so one set of rules | A large market (UPI, PIX) would wait                                                            | Adopted     |
| 12: generic rails only                            | Fully portable                                                          | No real limits or cut-off times to learn from                                                   | Rejected    |
| 12: a large market's rails first (UPI or PIX)     | A large market                                                          | Rails and jurisdictions would cover different regions, so SME reviewers check two sets of rules | Rejected    |
| 13: the default, with "described, lesson planned" | Shows the cons early; a described failure still teaches                 | Many entries ship at M2 without an animation                                                    | Adopted     |
| 13: ship only entries whose lesson exists         | Every entry has an animation                                            | Hides most of the "cons" until late                                                             | Rejected    |
| 13: hold the catalogue until M3                   | One complete release                                                    | Learners wait for failures that already teach when described                                    | Rejected    |

## Consequences

- P0-76 can plan for one `www` origin on a `.dev` domain, and the threat model's custom-domain rows (R20 domain verification and dangling DNS, R33 shared origin) keep their control.
- The weekly digest reports spend against the recommended cap until the owner confirms or changes it.
- No analytics work is scheduled; any change needs a new owner decision and a threat-model update.
- Region-specific content (P1-44 and the M4 rail work) targets the Philippines first and the EU second.
- Owner actions left: buy and verify the domain; confirm the budget numbers and set the money limit; optionally name a second language before M3a.

## Compatibility

Nothing breaks. The owner can override any item; the change then becomes a normal task and a new ADR.

## Open points

- The domain name itself: chosen by the owner at purchase (P0-76).
- The budget numbers: confirmed or changed by the owner.
- The second language, if any: named by the owner before M3a.
