# ADR-012: Financial crime detection module (module Q)

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** Product and Team Lead (author; decided the scope under the [ADR-007](ADR-007-adopted-owner-defaults.md) delegation), Solution Architect (architecture gate), Principal Software Engineer (peer review), Application Security Engineer (second key on `docs/adr/`)
- **Task:** none; owner requests of 2026-12-21 and 2026-12-22, owner decision 18
- **Review date:** 2027-06-22
- **Supersedes / Superseded by:** none
- **Amendments:** none (dated lines only; see README)

## Context

On 2026-12-21 and 2026-12-22 the owner asked for new lessons. The topics are fraud and its detection, sanctions and anti-money laundering, and document and face checks. They are also deepfake defence and the sign-up for a wallet or bank account. The plan quotes the owner under "Owner decisions" (decision 18). On 2026-12-22 the owner approved the addition for the main plan.

The requests name topics. They do not set the lessons, the limits or the safety rules. The Product and Team Lead decided these points under the owner delegation rule of 2026-12-01. The owner can overrule each point. An override becomes a normal task.

The design is in the plan section "Financial crime detection (module Q)". Python has its own record, [ADR-011](ADR-011-python-for-ai-lessons.md).

## Decision

1. **Scope: module Q, twenty-five lessons in four parts.** The name is "Financial crime detection: fraud, sanctions and anti-money laundering".
   - Fraud has twelve lessons (Q1 to Q12). Sanctions and monitoring have four (Q13 to Q16). Identity checks have seven (Q17 to Q22 and Q25). Deepfake defence on calls and requests has two (Q23, Q24).
   - A lesson is included only where a naive design fails an honest invariant under an injected fault.
   - Identity checks cover documents, faces and the sign-up only. Wider customer due diligence, beneficial ownership and risk rating stay out.
   - Part 4 teaches two system designs only. It teaches no authentication factor and no staff training.
   - Q20 teaches the session only. Q21 teaches liveness, and Q22 teaches AI selfie detection. Q25 joins Q17 to Q22 through links and repeats none of them.
2. **Invariants are not detection rates.** An invariant covers the system around the detector. Four outcome meters show detection and matching quality, always with the label simulated.
3. **Milestones.** Part 1 is M3d, part 2 is M3e, and parts 3 and 4 are M3f. The lessons of M3f need only M3d. The first slice is Q4, because rules are the simplest detector and the slice needs no Python. The learner sees Q25 after Q22 and before Q23.
4. **AI lessons.** Q6, Q7, Q8, Q11 and Q12 are AI lessons, with one part each of Q5, Q19, Q22 and Q24. No other Q lesson has Python. No LLM and no Python run in the product. Q12 uses a scripted actor.
5. **No detector decides alone.** A liveness result or a detector score starts a review, friction or another route. It never refuses a person alone. Content analysis, capture origin and provenance stay apart, and missing provenance data is not evidence of a fake. On calls, prevention comes first, and detection never replaces it.
6. **Content safety.**
   - The plan section "Content safety rules" holds 50 rules. Lint and independent reviews enforce them.
   - The attack deck and the name test set are fixed. A learner never edits an attack and never types a name.
   - Attacks are opaque markers. There is no real face, voice, document, camera, microphone, upload or generator. Groups, devices, generators, channels, people and firms are invented.
   - The lessons use no finding on which image or audio changes make a detector worse.
   - "Never reveal an investigation" is a design property with an invariant. The legal rule behind it is flagged "(verify with SME)".
7. **The engine does not change.** There is no new fault kind, decision state or trace-contract change. Attacks and list changes are presets on `inject-message`. No cryptography, face model or detector runs. A signature is an integer tag, and a score is a fixture value.
8. **Links and graded trust are rules on records.** Links between sign-ups use exact references only: device, document, capture and payout account. No 1:N face search runs, and no face template is a link reference. Each reference has a purpose and a retention end. A new account starts with low limits and a waiting time. All limits are invented.
9. **Products.** Identity verification and case-management products appear by name only in fit notes, after the gate (P2-53, P2-58). LLM products get no fit target in the first pass.
10. **Bench and bundles.** The Detection bench compares fraud techniques only. Sanctions, monitoring and identity checks have their own meters and compare views. Three bundles are proposed, for Q1 to Q12, Q13 to Q16 and Q17 to Q25. This is an exception to [ADR-001](ADR-001-stack.md) rule 2, "one bundle per curriculum module", for module Q only. It applies only when P0-85 confirms it for the first two bundles and P0-89 for the third. The ADR of P0-85 then supersedes that part of ADR-001 rule 2. Until then, ADR-001 stands.
11. **Labs.** Serving, screening and monitoring labs are in the five lab languages. Two Python labs teach training and evaluation. Parts 3 and 4 share one five-language lab with four sub-issues. The first pass has no Swift lab, no five-language graph lab, no React lab for part 2 and no Python lab for parts 3 and 4.
12. **Facts keep their caveats.** Trade-press, draft, inferred, partly read, abstract-only and author-opinion items keep their caveat in every lesson, note and table. Stakes amounts are invented. Real figures appear only with a source. The real Hong Kong case is one sourced line with no firm name.

## Options considered

| Option                                                        | For                                                                                     | Against                                                                          | Verdict    |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------- |
| One module, 25 lessons, three separate milestones             | Shared stream, holds, queues, safety rules and reviewers. Each milestone can be removed | 1,076.625 hours                                                                  | **Chosen** |
| Separate module letters for sanctions and for identity checks | Smaller modules                                                                         | Repeats the shared parts and the reviews                                         | Rejected   |
| The core of eight lessons (Q1 to Q5, Q7, Q8, Q10) only        | Lowest cost                                                                             | Does not answer the requests after the first two. It stays as the smallest scope | Rejected   |
| Extend F11 and H5 only                                        | No new module                                                                           | F11 teaches authentication, and H5 teaches where the scoring call is             | Rejected   |
| Detection rates as invariants                                 | A simple message                                                                        | Detection is probabilistic, so the invariant would be false                      | Rejected   |

## Consequences

- Easier: a team can compare detection techniques on the same inputs, and see which guarantees a design can give.
- Harder: 128 tasks and 1,076.625 agent-hours, which make 467 tasks and 4,128 agent-hours in total. The module needs a content-safety review and a Red-Team co-sign at each of its three milestones.
- Follow-up: the tasks of epic E1.14 and the module Q tasks in E0.4, E0.9, E2.1, E2.4, E3.3, E4.4, E4.5, E5.1 and E5.3. The plan section "Order and cuts" defines the scope reductions.
- The M5 labs of M3f need P4-64, which uses the M3e fixtures (P1-183). Cut 14 in "Order and cuts" says how to remove that link.
- No task starts before the owner says continue.

## Compatibility

All existing IDs keep their numbers. M3 has six parts, and M3a to M3c keep their scope. The new catalogue entries are MF-73 to MF-131. F5, F8, F10, F11, H5 and N1 keep their topics. The plan list "Overlap rules, so no topic is taught twice" holds the borders. Schema changes are additive (P0-86).

## Open points

- Integer scores, table format and bundle split: P0-85 and P0-89.
- New categories in the technology list: P2-53 writes that ADR, and P2-58 adds identity verification.
- The flagged facts: the research packs P1-160, P1-182, P1-197, P1-213, P1-227 and P1-241. The starting point is the [research notes](../plan/research/financial-crime-sources.md).
