# Changelog: merged.md to full-plan.md

## 2026-12-27: Security sub-lessons in module F (owner request)

- Source: the owner message of 2026-12-27, quoted under "Owner decisions"; `docs/plan/research/security-lessons.md` (the design record). The Fable lead decided the details under delegation.
- Module F gets one main lesson, F14 "The security map", and 4 groups: Applications, Infrastructure, Data, and Govern and respond. F1 and F3 to F13 keep their IDs and go into the groups.
- New lessons (10): F14 to F23. A coverage table in the design record shows that no planned lesson teaches these subjects. F14 is in M3b. F15 to F23 are batch 11b of M3c.
- Each lesson of module F, old and new, says how to use the control, when to use it, its pros and cons, and its alternatives. The nine anatomy parts hold these answers. There is no tenth part.
- New catalogue entries (13): MF-152 to MF-164.
- New tasks (27, all Pending): P0-98 (E0.4), P1-350 to P1-371 (E1.7), P2-65 (E2.5), and P4-100 to P4-102 (E4.6). All IDs were unused. No existing ID changes.
- New dependencies: P1-37 and P1-52 on P1-350; P1-52 also on P0-98; P1-54, P1-71 and P1-121 on P1-354; P1-42 on P1-354 and P1-366. These six and P1-46, P1-47, P2-18, P4-18, P4-21, P4-23 and P4-25 get one line or more. Their estimates stay the same.
- P1-37 can finish before P0-98 adds the field `group`. Then P0-98 adds it to F1 and F3 to F6. P1-246 and P4-78 get the new counts.
- F9 gets one build row on patches for running systems. F19 has the sign-in of staff.
- P1-42 ends on day 12.3 (it was 12.1). No other existing task moves. M3c ends on day 13.3 (it was 12.4).
- The names of most cloud services and some requirement numbers are from memory. The design record lists them. P1-355 and P1-361 to P1-363 give each one a source before a lesson uses it.
- No new task starts until the owner says continue.
- Counts are now 118 lessons, 162 live entries, 608 tasks (Phase 0: 90, Phase 1: 349, Phase 2: 47, Phase 4: 84; M3a: 58, M3b: 48, M3c: 85, M4: 62, M5: 78) and 5,131 agent-hours (4,903.4375 + 227.8125: Phase 0 4.3125, Phase 1 195.5625, Phase 2 4.3125, Phase 4 23.625). Effort split: 48 xhigh, 345 high, 206 medium. Models: 153 Fable 5.2, 169 Opus 5.5, 279 Sonnet 5.5.

## 2026-12-27: Setup instruction for the idempotency check in an interceptor and a gateway (owner request)

- Source: the owner message of 2026-12-26 (23:05 UTC) about lesson C4, quoted under "Owner decisions"; `docs/plan/research/idempotency-gateway-setup.md` (the design record). The Fable lead decided the details under delegation.
- The owner asked for an API gateway in C4 that checks the idempotency key in a cache, and for an instruction on how to set up the interceptor and the gateway. The lesson change is a slice of P1-103. This entry is the plan of the instruction.
- New tasks (4, all Pending, M5): P4-96 (the check in a Spring Boot service), P4-97 (the check in Spring Cloud Gateway), P4-98 (the setup instruction) and P4-99 (expert and security review). All IDs were unused. No existing ID changes.
- The labs are in Java and Kotlin only. They use the key store of the idempotency labs again (P4-05, P4-14). They are not a second idempotency lab.
- Rulings: a key that is done gets the stored reply, as the draft of the IETF says. The cache is a fast filter, and the unique constraint in the database is the guarantee. The check fails open when the cache is down.
- ADR-015 does not change. The check does not pass the demand test, because no setting of a managed gateway decides it. P4-78, P4-80 and P4-81 get one line each.
- P1-103 gets one line: the cache of C4 can hold a copy of the key as a filter, and the ledger database decides.
- Status notes of 2026-12-27, with no change of status: P1-103 (the gateway in C4), P1-14 (a new scene in B3), P1-39 (the account ledger of B5) and P1-151 (full words on the packets, #443). Each is a change on request of the owner.
- Some product facts are not verified. The design record lists them, and the tasks read the official pages again.
- No estimate of an existing task changes, and no planned day of an existing task moves. No new task starts until the owner says continue.
- Counts are now 581 tasks (Phase 4: 81; M5: 75) and 4,903 agent-hours (4,872.3125 + 31.125). Effort split: 329 high. Models: 163 Opus 5.5, 269 Sonnet 5.5.

## 2026-12-26: Status of batch 27

- Source: the merged pull requests #432 to #439 and #442, #441 (C2 phone view) and the plan of batch 27. Agents did all the reviews. No person has reviewed a lesson, so no task is Done.
- In progress: P1-38 (it was Pending). P0-41, P1-100, P1-102, P1-103, P1-104, P1-106, P1-107 and P1-110 stay In progress. Lessons C4 and D4 are published: 10 of 29 lessons.
- Under testing, with a new note: P0-24, P0-83, P0-84, P1-144, P1-148 and P1-255.
- `module-d4` is the second bundle of module D, for the inbox model (ADR-001).
- The pages, the transcript and the alert now name only the invariants that the lesson declares (#437).
- The full plays of C4 and D4 gate at 1x, on their first records. #250 and #234 stay open.
- No estimate changes, and no task is new.

## 2026-12-26: Lessons N5 and N6, credit risk rating (owner request)

- Source: the two owner messages of 2026-12-26, quoted under "Owner decisions"; `docs/plan/research/credit-risk-rating-lesson.md` and `docs/plan/research/ai-credit-rating-lesson.md` (the design records). The Fable lead decided the details under delegation.
- New lesson N5 "Credit risk rating: the decision, its record, and the grade for the life of a loan" in module N, milestone M3c, after N4. N4 is the loan system design lesson, and it did not teach how the bank decides.
- New lesson N6 "AI for credit risk rating: build, compare, select and watch the model" in module N, milestone M3d, after Q12. It uses the scorers and the trainer of module Q.
- Eight new catalogue entries, MF-144 to MF-151.
- New tasks (22, all Pending): P1-332 to P1-339 (M3c), P1-340 to P1-349 (M3d), P4-92 to P4-95 (M5). All IDs were unused. No existing ID changes.
- ADR-011 gets a dated line: N6 is an AI lesson and has Python. The trainer stays the only one, and no package is added.
- "Risk rating" in the text of module Q is now "customer risk rating of due diligence". It stays out of module Q (ADR-012). The credit risk rating is a different rating.
- P1-42 gains the dependency P1-335, and P4-73 gains P1-343. Other tasks get one line each. Their estimates stay the same, and no planned day of an existing task moves.
- No new task starts until the owner says continue.
- Counts are now 108 lessons, 149 live entries, 577 tasks (Phase 1: 327, Phase 4: 77; M3c: 69, M3d: 37, M5: 71) and 4,872 agent-hours (4,722.875 + 149.4375: Phase 1 117.1875, Phase 4 32.25). Effort split: 325 high, 196 medium. Models: 142 Fable 5.2, 162 Opus 5.5, 266 Sonnet 5.5.

## 2026-12-26: Status of batch 26

- Source: the merged pull requests #416 to #419, #421 to #423, #425, #427 (which carries #430) and #429; the plan of batch 26. Agents did all the reviews. No human expert has reviewed a lesson, so no task is Done.
- In progress: P1-39, P1-101 and P1-102 (they were Pending). P0-41, P1-104, P1-106, P1-107 and P1-110 stay In progress. Lessons B5 and E5 are published: 8 of 29 lessons.
- Under testing, with a new note: P0-24, P0-84, P1-24, P1-143, P1-144 and P1-258.
- Two owner requests of 2026-12-25 are in #416 (the marks of an answer) and in #423 (the customer view in six more lessons).
- `module-b5` is the second bundle of module B. The Solution Architect accepted it as an amendment of ADR-001.
- Speed. #426, five plays for each row, is closed: its figures did not prove the gain. Slice 10: the full plays of B5, D2, E5, G3 and G4 have their first record at 1x, from six machines, and they gate now. Their baselines are 16.13 to 18.42 ms, so each is over the limit of 8 ms. No limit and no baseline went up. #250 stays open.
- No estimate changes, and no task is new.

## 2026-12-26: The place of the primary and the replica in C1 and C2 (owner request)

- Source: the owner's question of 2026-12-25, verbatim: "In Consistency for balances (and other lessons with replication), should services like the database show the region, etc?" The owner answered "yes, add it" to the offer.
- The boxes are now "Primary, zone A" and "Replica, zone B", on the General page and on each cloud page. One card of each lesson says that the 2 zones are in one region.
- The place agrees with the models: each message takes 20 ms, and C1 says that a replica in a different region costs more time. The cloud rows of C1 and C2 are also about one region.
- No real region name, such as eu-west-1, is on a box. G3 and G4 keep "Region A" and "Region B". A lesson with one database shows no place.
- The authoring guide has the rule for new lessons. No new task, no new estimate, no change of a count, no change of a trace.

## 2026-12-25: Service options in the cloud views (owner request)

- Source: the owner's words of 2026-12-25, verbatim in ADR-019: "if there are multiple, maybe you can add a pros and cons so user can know which to choose". The Fable lead decided the form and the rows under delegation.
- Each cloud page has a new part, "Options on AWS", "Options on Azure" or "Options on Google Cloud". It has one table for each job with a real choice: one pro, one con and when to select each service. The last group is "Where your code runs".
- "Client limits" (E2) now names the part of the gateway that holds the limits. "Dead letters" (D2) and "Wallet ledger" (D2, D3) also have a service.
- New task (1, Under testing): P1-331 (M3b, Senior Front-End Developer, Opus 5.5, high, 8.6 h, after P1-330). The ID was unused. No existing ID changes.
- ADR-019 is new. ADR-017 rules 6 and 12 have dated lines. Design language: **CLD-30** to **CLD-35** are new. `sdc check` has the new code SDC121.
- The options take 0 B of script. The paper does not show them.
- Sources: `docs/plan/research/cloud-options-sources.md`. No person verified them.
- Counts are now 555 tasks (Phase 1: 309; M3b: 42) and 4,723 agent-hours (4,714.25 + 8.625). M3b is 455 h. Effort split: 312 high. Models: 155 Opus 5.5.
- No planned day of an existing task moves. P1-331 finishes on day 11.8, before the end of M3b on day 12.2.

## 2026-12-25: The nearest service on a "Your code" box (owner request)

- Source: the owner's question of 2026-12-25 on the forwarder and the failover controller, verbatim in ADR-018, and the owner's "ok" to the offer.
- The box still says "Your code", because no service does the full job. Line 2 adds the nearest service and its icon: "Your code + Route 53", "Your code + Traffic Manager", "Your code + Load Balancing" and "Your code + ARC".
- On Azure and Google Cloud, the failover controller of G3 names no service: the database that it calls is already on the page.
- P1-330 gets this deliverable. No new task, no new estimate, no change of a count.
- Google Cloud gets the name of the nearest service and no icon (ADR-018).
- Design language: **CLD-29** is new. **CLD-5**, **CLD-6**, **CLD-16** and **CLD-25** name it.

## 2026-12-25: Provider icons on the boxes of the cloud views (owner request)

- Source: the owner's request of 2026-12-25, verbatim in ADR-018: "also, since we have AWS, Azure, GCP, maybe we use the logo/icon of their cloud services in the lesson." The Fable lead decided the details under delegation.
- In a cloud view, a service box shows the icon of its provider. The icon is not changed, so a dimmed box keeps it in full colour. A "Your code" box keeps the neutral icon.
- No icon is in the timeline, the transcript, the hop list, a home card, the table or the control. A General page does not change.
- New task (1, Under testing): P1-330 (M3b, Senior Front-End Developer, Opus 5.5, high, 8.6 h, after P1-318). The ID was unused. No existing ID changes.
- ADR-018 is new. It amends ADR-017 rule 14 (the logo part) and rule 18 (one token). It amends ADR-006 rule 4 for this icon only. Each of the two has a dated amendment line.
- Design language: **CLD-23** changes; **CLD-25** to **CLD-28** are new; **PAL-12**, **ICO-3** and **ICO-4** name the exception. One new token: `--ls-color-logo-tile`.
- The player change takes 71 B of row 1. A1, A2 and B1 are at 59,730 B of 60,000 B.
- The owner chose "Drop the Google icons for now" after the first review. A Google Cloud box shows its name and the neutral icon. Google must give its permission first.
- Risk in ADR-018: the licence of the AWS files is an inference. The fallback removes the `icon` rows and the files. No lawyer read the terms.
- Counts are now 554 tasks (Phase 1: 308; M3b: 41) and 4,714 agent-hours (4,705.625 + 8.625). M3b is 446 h (438 + 8.6). Effort split: 311 high. Models: 154 Opus 5.5.
- No planned day of an existing task moves. P1-330 finishes on day 11.4, before the end of M3b on day 12.2.

## 2026-12-25: Lesson G8, run a payment service on Kubernetes (owner request)

- Source: the owner request of 2026-12-25, quoted under "Owner decisions"; `docs/plan/research/kubernetes-lesson.md` (the design record). The Fable lead decided the details under delegation.
- New lesson G8 "Run a payment service on Kubernetes: probes, updates, scale and a pod that stops" in module G, milestone M3c, after G7. A4 keeps load balancing, B1 the key, and G6 the canary. Five new catalogue entries, MF-139 to MF-143. MF-18 gets G8 as a third lesson.
- New tasks (11, all Pending): P1-321 to P1-329 (E1.5, M3c), P4-90 and P4-91 (E4.5, M5). All IDs were unused. No existing ID changes.
- The cloud rows of G8 have their own task, P1-323, because 2 jobs are new. The wiring task waits for it, so G8 is not published before its AWS, Azure and Google Cloud views.
- P1-42 gains the dependency P1-325, and P4-26 gains P4-90. P1-102, P1-105, P2-18, P2-45, P4-25 and P4-26 get one line each. Their estimates stay the same, and no planned day of an existing task moves.
- M3c now ends on day 12.4 (it was 12.1), because of the last two gates of G8.
- No new task starts until the owner says continue.
- Counts are now 106 lessons, 141 live entries, 553 tasks (Phase 1: 307, Phase 4: 73; M3c: 61, M5: 67) and 4,706 agent-hours (4,637.1875 + 68.4375: Phase 1 52.3125, Phase 4 16.125). Effort split: 310 high, 187 medium. Models: 135 Fable 5.2, 153 Opus 5.5, 258 Sonnet 5.5.

## 2026-12-25: Tests and review packs of the cloud views

- P1-318 and P1-319 are Under testing. The packs are `docs/reviews/a11y/m3b/cloud-rollout.md` and `docs/reviews/m3b/cloud-rollout.md`. A person has not signed them.
- A new browser test opens the cloud pages of a lesson whose check dates are too old.
- Issue #409 has the open follow-ups. It also has the check of the sources before 2027-05-23.

## 2026-12-25: Cloud views of the other lessons

- Source: the owner's answer of 2026-12-25, "Yes, all other lessons", on the question of the cloud pilot. The answer is in `docs/reviews/m3a/cloud-pilot-owner.md`.
- 14 more lessons have cloud rows or a written check: A2, B1, B2, B7, C1, C2, D1, D2, D3, D7, E1, G1, G3 and G4. Each published lesson is then done.
- Lesson D2 is now in P1-315, P1-318 and P1-319. No task is new, and no estimate changes: the hours of D2 come from P1-314 and P1-316.
- P1-314 and P1-316 need no model code. No run of today is false on a cloud, so no golden trace changes. The rulings are in the specs of P1-312 and P1-314 to P1-317.
- Under testing: P1-312 to P1-317 and P1-320. In progress: P1-318 and P1-319, until the accessibility check and the SME gate have a result.
- P1-311 is Done: the owner's answer is recorded.
- The head of a page with a "Your code" box says what the words mean (CLD-5, from the review of the Technical Writer).
- 20 open script tasks have a new deliverable: the cloud rows of each new lesson (ADR-017 rule 17, P1-320).

## 2026-12-25: Review packs of the cloud pilot

- Source: #406 (P1-302 to P1-308) and the agent reviews of its 8 keys; the packs in `docs/reviews/`.
- Under testing: P1-309 (no screen reader ran), P1-310 (no person verified the claims) and P1-311 (the owner has not answered).
- P1-312 to P1-320 stay Pending until the owner answers.
- Lesson D2 is not in a rollout task. The owner pack asks for a decision. No task is new, and no estimate changes.

## 2026-12-24: Status of batches 24 and 25

- Source: the merged pull requests #387, #395 (carries #391), #398, #401 (carries #390, #392 and #400) and #405; the plans of batches 24 and 25. Agents did all the reviews. No human expert has reviewed a lesson, so no task is Done.
- Under testing: P1-279 and P1-282 to P1-286. P1-289 to P1-293 have this status from #398.
- In progress: P1-100, P1-104, P1-107 and P1-110 (lesson D2 is published: 6 of 29 lessons), P1-287, P1-288 and P0-41.
- Payload inspector, slice 2. The planning lead decided the slice and its scope (ADR-016), under the delegation rule of ADR-007. The lead cut the Raw view with Copy, the search, the History and the route strip. #402 has the open parts, with the hostile fixtures of P1-288.
- Two size rulings of the lead (**INS-36**): the panel script has a ceiling of 6,000 B (it was 4,200 B), and its hook has a ceiling of 600 B (it was 500 B). The limits of ADR-014, 60,000 B and 75,000 B, do not change.
- Speed. Two attempts to remove the long frame did not help, and no player code changed. P1-32 stays Pending, and #250 stays open with the facts. #387 gives each published lesson a row for its full play. 14 of 16 lessons are over 8 ms at 1x.
- Compare mode (P1-24): the count of violated invariants was wrong, because it left out the quantity invariants. #405 corrects it, with a browser test for each published lesson.
- The frame rows run in ten shards (they ran in eight), because lesson D2 made the longest shard come near its limit of 25 minutes.
- New issues for follow-ups: #402 (payload inspector), #403 (lesson D2) and #404 (small points of batches 21 to 25).
- No estimate changes, and no task is new. The plan still has 542 tasks and 4,637 agent-hours.

## 2026-12-24: Status of batches 21 to 23

- Source: the merged pull requests #372, #374 to #376, #378, #379, #381 to #383, #385, #386 and #388; the plans of batches 21 to 23. Merged work is Under testing, because no human expert has reviewed a lesson. A task with an open part is In progress, with a note on that part.
- Under testing: P1-36, P1-270 to P1-273, P1-278, P1-280 and P1-281. P0-84 and P0-96 do not change.
- In progress: P1-105, P1-107, P1-110 (5 of 29 lessons), P1-274, P1-279, P0-41 and P0-97. P0-97 was Under testing, but its job is not in `ci-ok` yet.
- P1-22 does not change. #382 adds rule K-31: a row with the value `failed` or `wrong` has a cross.
- Correction of the frame figures. The entries of batches 14 to 20 below, and `docs/budgets.md`, say that the collector sweep of A2 at 1x is gone. That is not correct. The frame check stopped at the first predict question, so the rows of A1, A2 and B1 measured 2 to 4 of 16 to 18 step changes. #387 found this, and #250 is open again. The rows of the toy lesson and of B1 in compare mode were full plays.
- The frame rows of batch 23 came in batch 25 (#387), with the correction of `docs/budgets.md`. See the entry of batches 24 and 25.
- The parser of the field notes (lesson schema 1.4) is slice 2 of P1-279, as in the plan of batch 24. It needs no new task.
- Hours of two milestones: M1 is 114 h (it was 103 h) and M3a is 589 h (it was 590 h, from 524 h plus 66 h). Each is the sum of the estimates in `tasks.json`. No estimate changes. The plan still has 542 tasks and 4,637 agent-hours.

## 2026-12-24: Cloud view of the lessons (owner request)

- Source: three owner requests of 2026-12-24 and the owner's choice "Add it, and build the pilot", verbatim in ADR-017; `docs/plan/research/cloud-provider-view.md` (the design record). The Fable lead decided the details under delegation.
- Each lesson gets four views: General, AWS, Azure and Google Cloud. Each view is a static page. The boxes show the service name and its job. Each run has a claim with a provider source.
- New tasks (19, all Pending): P1-302 to P1-311 (M3a: base and pilot) and P1-312 to P1-320 (M3b: rollout, only after the owner's word). All IDs were unused. No existing ID changes.
- ADR-017 is new. ADR-016 belongs to pull request #390. ADR-006, ADR-014 and ADR-015 do not change. Google Cloud is in lessons only, not in the cloud labs.
- The pilot starts after batch 25. The running batches do not change. No planned day of an existing task moves.
- Counts are now 542 tasks (Phase 1: 298; M3a: 57, M3b: 40) and 4,637 agent-hours (4,500.6875 + 136.5). M3a is 590 h (524 + 66) and M3b is 438 h (367 + 71). Effort split: 305 high, 181 medium. Models: 131 Fable 5.2, 150 Opus 5.5, 254 Sonnet 5.5.

## 2026-12-24: Lesson G7, review notes of #396

- Source: the non-blocking notes of the four reviews of #396. No lesson, task, ID, dependency, estimate or status changes.
- The design record and the specs P1-294, P1-295 and P4-88 now say: the calendar is that of the bank and of the currency; the age of a break starts at the booking date; a statement number can start again each year; a corrected payment file has a new id; a match by hand needs 2 persons; the hash and the signature check come first.
- The overlap rule and P1-186 say "control totals of a statement file". I5 is responsible for those of a payment file.
- Correction to the entry below: #396 also changed two counts, in P1-246 (136 live entries) and P4-78 (105 lessons).

## 2026-12-24: Lesson G7, how to design reconciliation (owner request)

- Source: the owner request of 2026-12-24, quoted under "Owner decisions"; `docs/plan/research/reconciliation-lesson.md` (the design record). The Fable lead decided the details under delegation.
- New lesson G7 "How to design reconciliation: runs, files, breaks and routing" in module G, milestone M3c, after module N. G1 keeps the match and the break classes. G7 teaches the calendar, the scheduler, the file intake, the break queue and the file out. Four new catalogue entries, MF-135 to MF-138. MF-06 and MF-40 get G7 as a second lesson.
- New tasks (10, all Pending): P1-294 to P1-301 (E1.5, M3c), P4-88 and P4-89 (E4.5, M5). All IDs were unused. P4-87 stays free. No existing ID changes.
- P1-42 gains the dependency P1-297. P1-104, P1-131, P1-186 and P4-15 get one line each. Their estimates stay the same, and no planned day of an existing task moves.
- The sub-phase 1f purpose line in the Phase 1 specs had an old count (78 lessons, 70 entries). It now agrees with the M3c gate (80 lessons, 77 entries).
- Release 1, M3a, M3b and the running batches do not change. No new task starts until the owner says continue.
- Counts are now 105 lessons, 136 live entries, 523 tasks (Phase 1: 279, Phase 4: 71; M3c: 52, M5: 65) and 4,501 agent-hours (4,441.625 + 59.0625: Phase 1 42.9375, Phase 4 16.125). Effort split: 292 high, 175 medium. Models: 122 Fable 5.2, 147 Opus 5.5, 247 Sonnet 5.5.

## 2026-12-24: The thundering herd in lesson C4 (owner request)

- Source: the owner request of 2026-12-24 to add this topic to the plan.
- `docs/plan/research/book-insights.md` has a new section "Thundering herd" with four causes and their fixes. BK-28 points to it.
- P1-38 gets one model scenario and P1-103 gets one script note. The main failure of C4 stays MF-31.
- The record also has the review notes of #342: BK-01, BK-16, BK-39, BK-49, BK-50 and two rows of the money table.
- No lesson, task, ID, dependency, estimate or status changes. Counts stay the same. No new task starts.

## 2026-12-24: The payment router as its parts (owner request)

- Source: the owner requests of 2026-12-24, quoted under "Owner decisions"; `docs/plan/research/payment-router-parts.md` (the design record). The Fable lead decided the details under delegation.
- Lessons G3 and G4 show the payment router as its parts: a forwarder with its route table, a failover controller and a lease store. A region shows its fence. G3 gets a build table with one test for each part. A separate view of the inside of a box is not in the plan, because the owner rejected it.
- New tasks (7, all Pending): P1-289 to P1-293 (E1.5, M3a), P4-85 and P4-86 (E4.5, M5). All IDs were unused. P1-259 to P1-269 stay free. No existing ID changes.
- The breakdown test says when a scene draws a box as its parts. Seven specs get one line about it: P1-41, P1-64, P1-66, P1-104, P1-107, P1-131 and P1-132. Their estimates and dependencies stay the same.
- No planned day of an existing task moves. The running batches do not change. No new task starts until the owner says continue.
- Counts are now 513 tasks (Phase 1: 271, Phase 4: 69; M3a: 47, M5: 63) and 4,442 agent-hours (4,391.5625 + 50.0625: Phase 1 33.9375, Phase 4 16.125). M3a is 524 h (490 + 34) and M5 is 539 h (523 + 16). Effort split: 288 high, 169 medium. Models: 119 Fable 5.2, 144 Opus 5.5, 243 Sonnet 5.5.

## 2026-12-24: Lighthouse check in CI

- Source: the plan of batch 23. New task P0-97 (E0.8, M2). The ID was unused. No existing ID changes.
- Sonnet 5.6 uses the estimate factor of Sonnet 5.5, so P0-97 is 7.5 h.
- Counts are now 506 tasks and 4,392 agent-hours. M2 is 527 h, and Phase 0 is 617 h.

## 2026-12-24: Script budget with two rows (ADR-014)

- Source: the plan of batch 22 and ADR-014. The owner has a standing rule that Fable's recommendation decides such questions. The planning lead recommended this. The owner can change it.
- New task P0-96 (E0.5, M2), Under testing. The ID was unused. No existing ID changes.
- Row 1, the scripts of the first load: 60,000 B, no change. Row 2, with the scripts that the page loads when the reader opens a feature: 75,000 B, new. The page limit stays 300,000 B and counts row 2.
- The open "two-row budget" of the Detection bench (P1-175) is a different point. It stays open.
- Counts are now 505 tasks (Phase 0: 88; M2: 68) and 4,384 agent-hours (4,379.75 + 4.3125, all in Phase 0). M2 is 520 h (516 + 4). Effort split: 167 medium. Models: 142 Opus 5.5.

## 2026-12-24: Status of the screen fit, lessons C1 and C2, and the screenshot baselines

- Source: the owner request of 2026-12-23 (each page and compare mode must fit the screen); pull requests #351, #365, #366, #369, #370 and #371. #365 carries #361 and #364, and the three merge as one squash.
- New records (3) for tasks that were built with no record: P1-256 to P1-258, all Under testing. All IDs were unused. No existing ID changes.
- In progress: P1-103 and P1-106 (C1 and C2 are done), P1-110 (3 of 29 lessons), P0-43 (slice 2 is done) and P0-41 (most rows are above the absolute 16 ms at 4x, #234, and the frame rows of the later lessons are open).
- `docs/budgets.md`: A2 at 1x is not a known failure now. No limit and no baseline changes.
- B1 in compare mode failed its frame ratchet on `main` after #365: 9.20 ms at 1x (548282a), then 41.74 ms at 4x (86c9b9e). #370 corrects the cause. Its two hosted runs gave 6.09 and 5.11 ms at 1x, and 33.42 and 21.66 ms at 4x. The first run of #351 on the corrected code then failed with 10.58 ms at 1x (98e6c14). Local traces show that such frames come from time off the CPU. #371 counts CPU time plus 1 ms at most, and still prints the wall-clock figure. No baseline or limit changed.
- #369 corrects picture faults of the lesson pages. The other faults are in #368. C1, C2 and D3 now have stages, which is a part of #307. D1 still has none.
- Counts are now 504 tasks (Phase 1: 266; M2: 67, M3a: 42) and 4,380 agent-hours (4,355 + 24.75, all in Phase 1). M2 is 516 h (500 + 16) and M3a is 490 h (481 + 9). Effort split: 282 high. Models: 141 Opus 5.5, 240 Sonnet 5.5.

## 2026-12-24: Status of batches 14 to 20

- Source: the merged pull requests #280 to #360; the plans of batches 14 to 20. Merged work is Under testing, because no human expert has reviewed a lesson. A task with open slices stays In progress.
- New records (6) for tasks that were built with no record: P0-94, P0-95 and P1-252 to P1-255. All IDs were unused. The record of each task names its pull request. No existing ID changes.
- Under testing: P0-94, P0-95, P1-05 to P1-17, P1-26, P1-73, P1-74, P1-115, P1-139, P1-148, P1-149, P1-151 to P1-153 and P1-252 to P1-255.
- In progress: P1-04, P1-18, P1-20, P1-21, P1-27, P1-36, P1-110 and P1-147. A status note in each spec names the open part.
- P1-06: the spec has the two rulings on #340. Retries stop after two days in one state, and `needs-repair` counts as open.
- P1-147: the ceiling of the camera script is 3,900 B, as in PERF-8. It was 3,000 B.
- ADR-001 names one exception, the bundle `module-b3`. ADR-003 has two lines, for money run values and for table columns. `AGENTS.md` has the prefix `BK-`.
- Counts are now 501 tasks (Phase 0: 87, Phase 1: 263; M2: 65) and 4,355 agent-hours (4,327.0625 + 27.9375: Phase 0 8.0625, Phase 1 19.875). M2 is 500 h (472 + 28). Effort split: 279 high, 166 medium. Models: 139 Opus 5.5, 239 Sonnet 5.5.

## 2026-12-24: Payload inspector (owner request)

- Source: the owner requests of 2026-12-23, quoted under "Owner decisions"; `docs/plan/research/payload-inspector.md` (the design record). The Fable lead decided the details under delegation.
- New player feature: a reader inspects the request and response of a message, sees what each hop added, changed or removed, and inspects each value. It is off by default. An author turns it on for a step only when the payload teaches something.
- New tasks (11, all Pending, all M3a, E1.3): P1-278 to P1-288. The IDs P1-252 to P1-269 stay free here, because the running batches use IDs from P1-252 up. No existing ID changes.
- Two additive format changes are planned, not made: trace contract 1.3 (P1-282, with a new decision record) and lesson schema 1.3 (P1-279). No file of the contract or the schema changes in this pull request.
- First lessons: A1, A2 and B1. D1, E2 and D7 are candidates, with no task here. The D7 tasks P1-272 and P1-273 already say how D7 uses the inspector.
- No planned day of an existing task moves. The new tasks finish between day 4.8 and day 8.4, inside the M3a days.
- Release 1 and the running batches 17 to 20 do not change. No new task starts until the owner says continue.
- Counts are now 495 tasks (Phase 1: 259; M3a: 41) and 4,327 agent-hours (4,235 + 92.0625, all in Phase 1). M3a is 481 h (389 + 92). Effort split: 47 xhigh, 278 high, 161 medium. Models: 117 Fable 5.2, 137 Opus 5.5, 235 Sonnet 5.5.

## 2026-12-23: Lesson D7, data formats (owner request)

- Source: the owner request of 2026-12-23, quoted under "Owner decisions"; `docs/plan/research/data-formats-lesson.md` (the design record). The Product and Team Lead decided the details under delegation.
- New lesson D7 "Data formats: JSON, Protobuf and Avro" in module D, milestone M3c, before module J. Three new catalogue entries, MF-132 to MF-134.
- New tasks (8, all Pending, all M3c, E1.5): P1-270 to P1-277. The IDs P1-252 to P1-269 stay free here, because the running batches use IDs from P1-252 up. No existing ID changes.
- J3 now shows a change of meaning with no schema change. Before, it showed a field change, which is now the story of D7. P1-87 has the new text; its estimate and its dependencies stay the same.
- P1-42 gains the dependency P1-273. No planned day of an existing task moves.
- D7 does not depend on the payload inspector, which is not in the plan. P1-272 and P1-273 say how D7 uses it if it is built first.
- Release 1, M3a, M3b and the running batches 17 to 20 do not change. No new task starts until the owner says continue.
- Counts are now 104 lessons, 132 live entries, 484 tasks (Phase 1: 248; M3c: 44) and 4,235 agent-hours (4,192.0625 + 42.9375, all in Phase 1). Effort split: 270 high, 159 medium. Models: 115 Fable 5.2, 132 Opus 5.5, 231 Sonnet 5.5.

## 2026-12-23: Book insights for the lessons (owner request)

- Source: the owner request of 2026-12-23 to use a set of architecture books as reference.
- New design record `docs/plan/research/book-insights.md` with 50 findings, BK-01 to BK-50, and a new section "Book insights" in Phase 1.
- One implementation note added to each of 13 task specs: P1-37, P1-41, P1-58, P1-59, P1-60, P1-65, P1-74, P1-88, P1-96, P1-102, P1-103, P1-104, P1-105.
- No lesson, task, catalogue entry, dependency, estimate or status changes. Counts stay the same. No new task starts.

## 2026-12-22: Cloud code for infrastructure parts (owner request)

- Source: the owner request of 2026-12-22, quoted under "Owner decisions"; `docs/plan/research/cloud-code-sources.md` (the design record). The Product and Team Lead decided the details under delegation.
- New section "Cloud code for infrastructure parts" in Phase 4: a demand test, four parts (object store, API gateway, key service, managed queue), the test method with no cloud account, and the safety rules CS-1 to CS-14.
- New ADR-015, Accepted when this change merges with the architecture gate passed. It adds the category "Object stores" and three candidates to the technology list. ADR-006 has a dated amendment line. ADR-014 stays reserved for batch 16.
- New tasks (9, all Pending): P2-63 and P2-64 (M4); P4-78 to P4-84 (M5). All new IDs are unused on `main`. No existing ID changes.
- Changed dependencies: P2-06 gains P2-64. P4-16 gains P4-83 and P2-64. No planned day of an existing task moves. P4-84 waits for the security review P4-83.
- No lesson, catalogue entry, icon, epic or sub-phase is new. Release 1, all M3 batches and the running batches 14 to 16 do not change. No new task starts until the owner says continue.
- Counts are now 476 tasks (Phase 2: 46, Phase 4: 67; M4: 61, M5: 61) and 4,192.0625 agent-hours (4,128.125 + 63.9375: Phase 2 12.9375, Phase 4 51.0). Effort split: 268 high, 153 medium. Models: 130 Opus 5.5, 228 Sonnet 5.5.

## 2026-12-22: Product name "System Design" (owner request)

- Source: on 2026-12-22 the owner asked to change the product name in all text to "System Design".
- Decision 2 records the new name. ADR-013 records it and supersedes the brand name in ADR-007.
- Unchanged: the repository name, URLs, package names, container image names and custom element names. No task, estimate, dependency or status changes.
- Also two wording fixes from pull request 292: the risk row on invented names and the "Selfie at onboarding" row.

## 2026-12-22: Module Q, financial crime detection (owner requests)

- Source: the owner requests of 2026-12-21 and 2026-12-22, quoted under "Owner decisions" (decision 18); `plan/fraud/fraud-detection-plan.md` in the project files, approved by the owner on 2026-12-22 for the main plan; `docs/plan/research/financial-crime-sources.md` (research notes with five addenda; no SME has checked them). The Product and Team Lead decided the scope under delegation.
- New module Q, "Financial crime detection: fraud, sanctions and anti-money laundering": 25 lessons (Q1 to Q25), the Detection bench, 59 catalogue entries (MF-73 to MF-131), Design Lab challenge DL7 and 50 content-safety rules. New section "Financial crime detection (module Q)". M3 now ships in six parts: M3d (fraud), M3e (sanctions and monitoring) and M3f (identity checks and deepfake defence) are new.
- New tasks (128, all Pending): P0-85 to P0-93; P1-160 to P1-251 in the new epic E1.14 (sub-phases 1g, 1h and 1i); P2-53 to P2-62; P3-29; P4-64 to P4-77; P5-18 and P5-19. IDs P1-154 to P1-159 stay free. All new IDs are unused on `main` (9ad51d7). No existing ID changes.
- New ADRs, both Accepted when this change merges with the architecture gate passed: ADR-011 (Python for AI lessons; extends ADR-006 rule 3) and ADR-012 (decision 18, scope of module Q). ADR-006 has a dated amendment line that refers to ADR-011.
- After the first reviews: eight tasks now depend on the safety lint of their part. Module Q lessons stay `draft` until the content-safety review and the Red-Team co-sign are recorded. No real name, hash of a real name or result per name variant is committed. The first slice has the lint and a Red-Team read, and is about 53 h. P0-87 extends the existing language rules and does not add a second set. The M3c exit gate names its 78 lessons and 70 entries again.
- Owner decisions: decision 16 gains Python for the AI lessons of module Q only. Decision 18 is new and decided. "The five lab languages" still means the five service-side languages.
- Overlap rules: F11 keeps authentication and account-takeover defences; module Q teaches fraud and its detection. P1-42 keeps its dependencies: its generator builds the module Q sheet when the lessons are connected. The P4-12 row states that the runner loads no Python. No existing estimate, dependency or status changes.
- No new task starts. The running batches do not change. Module Q waits until the owner says continue.
- Counts are now 467 tasks (Phase 0: 85, Phase 1: 240, Phase 2: 44, Phase 3: 19, Phase 4: 60, Phase 5: 19; M3d: 27, M3e: 14, M3f: 60, M4: 59, M5: 54, M6: 17), 47 epics and 4,128.125 agent-hours (3,051.5 + 1,076.625: Phase 0 51.5625, Phase 1 807.75, Phase 2 67.875, Phase 3 3.75, Phase 4 127.6875, Phase 5 18.0). Effort split: 46 xhigh, 261 high, 151 medium. Models: 112 Fable 5.2, 126 Opus 5.5, 223 Sonnet 5.5.

## 2026-12-21: Technical Writer gate and Simplified Technical English (owner request)

- The owner asked for Simplified Technical English in all texts, and for a Technical Writer review of all lesson texts.
- New row in "Review gates": the Technical Writer key, for each pull request that adds or changes learner text. The Product and Team Lead holds it when the Technical Writer wrote the text.
- The sentence limit for learner text is 20 words, not 24. The coding standards row and the P1-20 spec now say so. Older task specs that say "under 25 words" stay as they are; the lower limit satisfies them.
- Open: the Technical Writer and the Content Author share `sda-content-bot`. P0-75 must separate them for this gate.

## 2026-12-21: Batch 14, the Live Rails redesign (lane S, P1-150)

- Source: the owner's request of batch 14 for a more appealing and more animated product; `batch14/design/redesign-spec.md` in the project files (rules LR-1 to LR-92); `plan/batch14-plan.md`, `plan/batch14-plan-v2.md` and `plan/batch14-plan-v3.md`, where the later file wins.
- New tasks, all M2, E1.3: P1-150 (Live Rails design language and build specs; Motion and Visual Designer, Fable 5.2, medium, 4.7 h), P1-151 (scene skin; Senior Front-End Developer, Opus 5.5, high, 8.6 h), P1-152 (lesson bench; Senior Front-End Developer, Sonnet 5.5, high, 7.5 h) and P1-153 (hop list and run meters; Product Engineer, Sonnet 5.5, medium, 3.8 h). All four IDs were unused on `main` (ebc8917, where the highest Phase 1 ID was P1-149). No existing ID changes.
- Re-scoped, IDs kept: P1-149 from "Paper tokens and CSS view transitions" to "Live Rails tokens, page chrome and CSS view transitions"; P1-148 from "Motion accents" to "Rail motion" (medium to high, 3.8 h to 7.5 h); P1-147 to the trimmed camera with Follow on by default (Sonnet 5.5 to Opus 5.5, 7.5 h to 8.6 h; ruling 7 of the first batch 14 plan); P1-139 from "Home page polish" to "Home page in Live Rails" (medium to high, 3.8 h to 7.5 h). Each estimate follows the plan formula.
- Dependencies. P1-147, P1-148 and P1-149 no longer depend on P0-43: the screenshot baselines are recorded after the look has landed (plan version 3). The chain is P1-150, then P1-149, P1-151 and P1-152; P1-148 after P1-151; P1-147 after P1-148; P1-153 after P1-152; P1-139 after P1-140, P1-149 and P1-151. P1-139 no longer depends on P1-18 and P1-34: the hero plays a golden trace that is on `main`, the planned list empties by itself as lessons publish, and P1-34 applies its own copy when it lands. P1-35 still depends on P1-34 and P1-139.
- Size plan, written into the P1-147 and P1-148 specs and into PERF-8 to PERF-10 of the design language: ruling 1 of the first batch 14 plan (per-page scripts inside the unchanged 60,000 B limit) with the redesign's figures: accents 1,800 B and a 200 B hook, camera 3,000 B and a 200 B hook, hop list 900 B, skin 600 B in the core, lesson pages at or under 59,800 B, home at or under 56,000 B. The timeline leaves the player core in P1-152. No budget file changes.
- Planned days were set for the new chain and `schedule.py` re-run. M2 still ends on day 7.8.
- After the reviews of pull request 286: the changes to loops, the plate and the themes are recorded in the new ADR-010, which supersedes ADR-009 in part; the P1-148 and P1-150 rows name it. P1-147 also builds the "Whole scene" entry (RSP-8). P1-152 lowers `APP_AMOUNT_MAX` to 13. The P0-43 spec takes the reference widths 1280, 768 and 375 px (RSP-10). No estimate, dependency or status changes.
- Counts are now 339 tasks (Phase 0: 76, Phase 1: 148, M2: 59) and 3,051.5 agent-hours (3,018.4 + 24.6 for the four new tasks + 8.5 for the three re-estimates; Phase 1 1,518.4, M2 472.0). Effort split: 197 high, 97 medium. Models: 63 Fable 5.2, 93 Opus 5.5, 177 Sonnet 5.5.

## 2026-12-12: Batch 13 new tasks (lane A)

- New tasks, all M2, from `plan/batch13-plan.md` with its two lead amendments, `plan/batch13-size-ruling.md` and ADR-009: P0-83 (lesson schema 1.2), P0-84 (player JavaScript split by page and feature), P1-141 (design of the lesson companions, with the ADR-009 relaxations), P1-142 (stage tag, `R` and `P` keys, simplified-model label), P1-143 (predict before advance: site script plus a player hold hook of at most 0.5 KB), P1-144 (customer-app pane, 1.5 KB), P1-145 (threat and compliance lens, text form), P1-146 (companion content for A1, A2 and B1), P1-147 (scene camera), P1-148 (motion accents) and P1-149 (paper tokens and CSS view transitions). All IDs were unused on `main` (b77f86f). No existing ID changes.
- P1-142 to P1-144 also depend on P0-84, which must merge before them. P1-146 does not depend on P1-145 (first reserve lane): lens notes follow only if P1-145 is Done.
- P1-147 and P1-148 name the open size plan: ADR-009 adds about 4 KB that does not fit on B1 or toy after P0-84, so a per-page script with its own allowance, offsetting savings or a reviewed budget edit must be chosen (`needs:lead`) before build.
- P0-32 gains the concept-search (S8) scope note. P1-49 notes that P1-145 is its text precursor.
- Counts are now 335 tasks (Phase 0: 76, Phase 1: 144, M2: 55). Effort hours are recomputed from `tasks.csv`: 3,018.4 agent-hours (the earlier 2,939.2 had drifted from the registry; Phase 0 545.9, Phase 1 1,485.3, M2 438.9). Effort split: 193 high, 97 medium. Models: 62 Fable 5.2, 91 Opus 5.5, 176 Sonnet 5.5.
- P1-141 is estimated at 9.4 h by the estimate rule (Fable 5.2, high); batch 13 lane B budgets 11.3 h for the ADR-009 amendments.

## 2026-12-02: Batch 7 close (P0-82 spec aligned with the architecture ruling)

- P0-82 spec, the full-plan row and `tasks.json` now match the Solution Architect's [ruling on #103](https://github.com/william-atienza/system-design/issues/103#issuecomment-7330239730), which #137 implemented: no `steps[].body` (the body stays in `prose.<lang>.<step-id>`); card titles come from `steps.<lang>.md` as `titles.<lang>.<step-id>`; `[[outcomes]]` holds only `id` and `step`, with the text in `steps.<lang>.md` as `outcome_texts.<lang>.<outcome-id>`; at most 8 outcomes, text at most 160 characters. The earlier "25 words or fewer" outcome rule is kept as authoring guidance, not a check. No estimate, owner or dependency changes.
- Statuses set for the merged batch 7 work: P0-40, P0-42, P0-82 and P1-140 move to Under testing; P0-43 moves to In progress (slice 1, the axe suite, merged in #134; the player journeys follow).

## 2026-12-02: Home page now, lesson schema 1.1 (Product and Team Lead rulings under delegation)

Batch 7 found that the site does not load the player yet, the home hero is a still drawing, and the site loader cannot read what `sdc build` writes (#117). Rulings made under delegation:

- Ruling 1 (Product and Team Lead). P1-139 is split. New task P1-140, "Home page on the walking skeleton" (M0, E1.4, Senior Front-End Developer with design sign-off by the Motion and Visual Designer, Sonnet 5.5, high, 7.5 h), depends on P0-30, P0-29, P0-20 and P0-42. P1-139 stays in M2, narrowed to 3.8 h (effort medium, to match the estimate formula), and now depends on P1-140, P1-18 and P1-34. Its scope is: re-point the hero to the B1 golden trace, apply the P1-34 copy, drop the "Planned" rows and hold the Lighthouse budgets. The home page is the window of the project and must not wait for ten lessons.
- Ruling 2 (Product and Team Lead). The hero plays the toy `fixed-reply-lost` trace, labelled as the sample flow. It is a real engine trace of the exact story the P1-139 spec names: 120.00 EUR, reply lost, one retry, charged once.
- Ruling 3 (Product and Team Lead). P1-34 is not pulled in. P1-140 only cuts and reuses the existing P0-30 strings, plus one badge string ("Planned"), so it makes no new claim. P1-34 keeps copy ownership, and a Technical Writer style review covers the string diff.
- Ruling 4 (Product and Team Lead). "Planned" is a site badge, not a new review state. The content status rules and the lesson schema are unchanged.
- Ruling 5 (Product and Team Lead). Planned rows come from one data file, checked by a test against the R1 ids in `tasks.json`. A hand-kept list in the page would drift from the plan.
- Ruling 6 (Solution Architect). Issue #103 becomes new task P0-82, "Lesson schema 1.1: step card text and checklist outcomes" (M0, E0.4, Solution Architect, Opus 5.5, high, 8.6 h), depends on P0-18 and P0-20. It also closes #117, because the emitted shape and the loader must change together. The change is additive; ADR-003 gains a dated amendment note, as P0-18 and P0-70 did. No new ADR: no contract, dependency or architecture choice changes.
- Counts are now 324 tasks (Phase 0: 74, Phase 1: 135, M0: 62) and 2,939 agent-hours (2,926.8 + 7.5 + 8.6 - 3.7 = 2,939.2). Effort split: 187 high, 92 medium. Models: 90 Opus 5.5, 168 Sonnet 5.5. Each new estimate follows the plan formula: P1-140 is 6 x 1.0 x 1.25 = 7.5; P0-82 is 6 x 1.15 x 1.25 = 8.6; P1-139 is 3 x 1.0 x 1.25 = 3.8.

## 2026-12-01: Home page polish task (owner request)

- New task: P1-139, home page polish (animated hero, lessons grid, one clear call to action), M2, 7.5 h. Depends on P0-30, P1-18 and P1-34. Counts are now 322 tasks and 2,927 agent-hours.

## 2026-12-01: Swift for iOS mobile client labs (owner request)

- Owner decision 16 gains Swift as the mobile client lab language for iOS, with Kotlin parity for Android. Record: ADR-008. "The five lab languages" still means the five service-side languages.
- New tasks: P2-51 and P2-52 (fit and security fit notes, M4), P4-60 to P4-63 (template and CI cell, client labs, security lab, Android parity; after M5, gating nothing). Six tasks, 47.2 h. Counts are now 321 tasks and 2,919 agent-hours.
- Plan text: Swift rows in the Phase 4 language table, the toolchain pins, the coding standards and "S6. Security by stack". The labs are Swift packages tested on Linux, with platform services behind protocols; no lab or CI image uses a proprietary SDK.
- After review: P4-60 also adds a Swift job to the lab security workflow (advisory scan, SBOM, licence policy, secret scan) and a Dependabot entry, and now depends on P4-19. P2-06 depends on P2-51 and P2-17 on P2-52, so the audit and the security review cover the Swift cells; P2-07 and P2-03 name them in scope. No date moves.
- Also after review: ADR-006 rule 3 gains one sentence pointing to ADR-008 (ADR-006 is still Proposed). The P0-03 spec in `phase-0.md` no longer states an issue count. P4-60 also extends `check-dependency-issue.sh` and CODEOWNERS to lab Swift lockfiles.

## 2026-11-30: local container install (owner request)

- New section "Running the app locally in Docker or Podman" under the technology stack: multi-stage `Containerfile`, non-root read-only run image, Docker, Podman and Compose commands, a `labs` profile, a signed GHCR image from the first release, air-gapped install, an optional Kubernetes manifest.
- New task P0-81 (Platform Engineer, Sonnet 5.5, high, 7.5 h, M0). After review: headers generated from the site's `_headers`, no COEP, `frame-ancestors` per the embed contract, `alpine-slim`, `apache/kafka` for the labs broker, hardened Kubernetes pod and default-deny NetworkPolicy; GHCR publishing moved into P0-52 (M2), which now depends on P0-81. Counts are now 315 tasks and 2,872 agent-hours.

## 2026-11-30: time estimates (owner request)

- Every task carries an estimate in agent-hours; new section "Time estimates" gives the method, totals and schedules for 4 to 16 parallel agents.

## 2026-11-30: autonomous governance (owner request)

The owner asked that no human maintainer take part in the remaining development tasks. Agents finish their own tasks and ask lead or supervisor agents when something is unclear.

- New section "Autonomous governance": chain of clarity (worker, lead, Program Supervisor, owner informed only), a table of each former human role and the agent that replaces it, and the safeguards.
- New personas: Program Supervisor (Fable 5.2), Maintainer agent (Opus 5.5), SME Verifier (Opus 5.5), Security Red-Team Reviewer (Fable 5.2), Payments Operations Reviewer (Opus 5.5). New bot accounts `sda-verify-bot`, `sda-maint-bot`, `sda-super-bot`.
- Owner decisions 4, 11, 14 and 15 are now Decided (agent roles). Open decisions no longer block: the Program Supervisor adopts the recommended default at the milestone and records it.
- Human approval on sensitive paths became two-key approval (Maintainer agent and Application Security Engineer). Repository settings, rulesets and secrets settings are code applied by an `apply-settings` workflow; releases come from the release workflow.
- `human-signed` content state became `verified`; pages carry an "AI-verified, not professional advice" note and a "report an error" link.
- Manual screen-reader and reference-laptop runs became Guidepup runs and a CPU-throttled benchmark profile.
- `needs:owner` became `needs:supervisor` in every spec. Every human step in the 314 specs was rewritten.
- P0-00 Owner bootstrap added as a one-time owner checklist (not counted as a task): repository, GitHub App, domain, initial secrets, token cap.

Counts after all changes: 314 tasks (Phase 0: 72, Phase 1: 133, Phase 2: 32, Phase 3: 18, Phase 4: 42, Phase 5: 17); 78 lessons in 12 modules; 10 guides in 2 sets; 70 live catalogue entries; 46 epics; 17 owner decisions.

## Review errors

| # | Result |
|---|---|
| 1 | Applied, variant. Security subsections renamed S1 to S13 (not SEC-A1); all cross-references updated, including P4-18 and the money section. |
| 2 | Applied, variant. Toolkit guides are TK1 to TK6 (not T1 to T6); napkin guides are NM1 to NM4. M0 to M6 now mean milestones only. |
| 3 | Applied in substance; relabel declined. P5-01 and P5-02 keep their IDs (the brief forbids renumbering) but are tagged M3a. P1-41 now depends on P5-02 and P1-67. |
| 4 | Applied. P1-53 is M2. New P1-118 (SME) and P1-119 (accessibility) gate the catalogue and break-it mode at M2; P1-70 and P1-71 keep the M3b parts. All added to P1-35. |
| 5 | Applied. Merge authority, protected merge queue, eight bot accounts and Issues read/write scope are in the Agent implementation guide and S9; P0-75 builds them. |
| 6 | Applied. Counts recomputed by script: 314 tasks. The 60 to 90 target sentence is dropped. |
| 7 | Applied. Module table rewritten: 12 modules, 78 lessons, guide sets NM and TK (10 guides). |
| 8 | Applied. S4 states the final module F and Phase 1 counts. |
| 9 | Applied. P1-56 covers MF-01 to MF-57; entries removed from P1-74; counts updated (70 live entries after module N). |
| 10 | Applied. M6 row added to the milestone table; tracking mirrors M0 to M6. |
| 11 | Applied, variant. phase:5 and needs:security added. Every task has an epic; 46 epics E0.1 to E5.4 (numbering differs from the reviewer's list because epics now nest under sub-phases). |
| 12 | Applied. All sizes re-estimated; M3 split into M3a, M3b, M3c with task counts. |
| 13 | Applied. Milestone column on every task; M0 wording changed to 'Phase 0 tasks tagged M0'. |
| 14 | Applied. One consolidated table of 17 decisions in the Summary; custom domain merged into decision 2; old decision 11 deleted and later ones renumbered. |
| 15 | Applied, with renumbered decisions and decision 4 moved to M1 (the M1 gate needs the human SME). |
| 16 | Applied. P1-69 is the M2 part; new P1-120 is the M3b part. |
| 17 | Applied in P0-58 and the catalogue rules. |
| 18 | Applied. New P1-108 builds the F1, F3 to F6 models; P1-37 depends on it. |
| 19 | Applied. Batches split into P1-36, P1-38 to P1-40 and P1-99 to P1-111; B6, C6, D5 models and the B4 model (P1-63) are Principal Software Engineer, Opus, xhigh. |
| 20 | Applied. Persona row, gate row and supply-chain wording fixed. |
| 21 | Applied. New Fintech SME Reviewer persona holds the SME gate (P1-30, P1-91, P1-112, P1-118, P1-121, P1-123, P1-137). P1-70 and P1-98 are compliance only. P5-09 is built by the front-end developer; P5-17 is the accessibility pass. B7 scene is P1-115. |
| 22 | Applied in substance; order overridden by the owner. Lab order is Java, Kotlin, Rust, Go, TypeScript (owner decision 16). Rust and Kotlin are in P4-02 and P4-03 from the start, so no lab precedes its language support. C# and Python removed. |
| 23 | Applied. B4 is now 'Balance race controls'; I10 retired; module I has nine lessons. |
| 24 | Applied. I5, I8, I9 are `application` lessons that link back to D6, C3, A2. |
| 25 | Applied. F2 retired and merged into F12; E2 scoped to mechanisms; F6 and F11 boundaries stated in the overlap rules. |
| 26 | Applied. MF-32 to MF-35 point to B7; B2 removed from P1-60; MF-49 merged into MF-33 and MF-56 into MF-34 (both retired). |
| 27 | Applied. K6 retitled and its failure rewritten. |
| 28 | Applied. |
| 29 | Applied. |
| 30 | Applied. Terminal states defined; PENDING removed as a transfer state; flagged negative balances allowed. |
| 31 | Applied in P1-04; engine mappings are Phase 2 fit data (P2-19 engine-behaviour matrix). |
| 32 | Applied. |
| 33 | Applied. |
| 34 | Applied. P4-32 reworded, effort high, dependencies added; MF-47 scoped to Java and Kotlin. |
| 35 | Applied in P0-10, P0-18, the trace contract and the repo layout. |
| 36 | Applied. Motion rule reworded; marching dashes replaced by static chevrons; counters crossfade without timers. |
| 37 | Applied in S8 and P0-51. |
| 38 | Applied. One renderer, run in Node for prerender; P0-21 depends on P0-24. |
| 39 | Applied. Budget is per lesson bundle; per-module bundles in P0-16. |
| 40 | Applied. CI gates main-thread work per frame; fps is a manual release check. |
| 41 | Applied. Use 3 advises authors only; output renamed graphify-graph.json; audit gate advisory. |
| 42 | Applied in owner decisions 8 and 15, S8, S9 and P0-02. |
| 43 | Applied in S2, S4 and F13. |
| 44 | Applied. B7 fixed in M3a batch 1; rounding and allocation moved into P0-12. P0-61 keeps its ID, reshaped as Money property tests at M0. |
| 45 | Applied. P2-11 added as a dependency; P2-01, P2-11, P2-12, P2-13 tagged M3b. |
| 46 | Applied. P2-04, P2-05 narrowed and P2-43 to P2-47 added; with P2-15, P2-18, P2-19, P2-20 that is eleven fit-authoring tasks. |
| 47 | Applied. |
| 48 | Applied. One persona name everywhere; every lab task names its language or languages. |
| 49 | Applied in the identifier scheme and the epics intro. |
| 50 | Declined. Swapping P2-17 and P2-18 would renumber existing tasks, which the brief forbids. ID order is not a dependency rule; the dependency is recorded. |
| 51 | Applied. |
| 52 | Applied. |
| 53 | Applied. Dependencies added; per-lesson sub-issue rule (P1-18.B1). |
| 54 | Applied. |
| 55 | Applied. |
| 56 | Applied. |
| 57 | Applied. The Rust dependency of P4-12 is the new P4-55. |
| 58 | Applied. P0-09, P0-31, P1-26, P1-27 raised to medium; P0-47, P0-53 moved to Sonnet 5.5 medium. |
| 59 | Applied. One accountable persona per epic. |
| 60 | Applied. |
| 61 | Applied. |
| 62 | Applied. |
| 63 | Applied. |
| 64 | Applied. Icon table and P0-07 extended to 21 icons. |
| 65 | Applied. |
| 66 | Applied. |
| 67 | Applied. inject-message, replica-lag and policy-bypass added to P0-13. |
| 68 | Applied. |
| 69 | Applied. |
| 70 | Applied. |
| 71 | Applied. |
| 72 | Applied. |
| 73 | Applied. |
| 74 | Applied. |
| 75 | Applied. |
| 76 | Applied. |
| 77 | Applied. |
| 78 | Applied. |
| 79 | Applied. |
| 80 | Applied. |
| 81 | Applied. |
| 82 | Applied. |
| 83 | Applied. |
| 84 | Applied. |
| 85 | Applied. |
| 86 | Applied. |
| 87 | Applied. |
| 88 | Applied. |
| 89 | Applied. Five Philippine rows added, each tagged (verify with SME). |
| 90 | Applied. |
| 91 | Applied. |
| 92 | Applied. |
| 93 | Applied. Lesson kinds design, concept, application. |
| 94 | Applied. Sites named generically; counts and paywall claims removed. |
| 95 | Applied. Term deleted. |
| 96 | Applied. New P0-77. |
| 97 | Applied. |

## Review gaps

| # | Gap | Result |
|---|---|---|
| G1 | Definition of done per phase | Applied. Table in the Agent implementation guide. |
| G2 | Status workflow | Applied. Four statuses with entry and exit criteria, movers, labels and board columns. |
| G3 | Acceptance check commands | Applied. Standard command table. |
| G4 | Environment setup | Applied. Pins table; dev container in P0-01. |
| G5 | Coding standards | Applied. Per-language table; P0-74. |
| G6 | Branching and merging | Applied. |
| G7 | Agent identities | Applied. Eight bot accounts; P0-75. |
| G8 | Agent session context | Applied. P0-73 (AGENTS.md). |
| G9 | Human throughput | Applied. Batch sign-off rule and a risk row. |
| G10 | Graphify operation | Applied in Tooling. |
| G11 | Golden trace policy | Applied. |
| G12 | Parity check definition | Applied. |
| G13 | Translation | Applied. P0-80, P1-124, P1-125. |
| G14 | Custom domain | Applied. P0-76; owner decision 2. |
| G15 | Embed contract | Applied. |
| G16 | Recurring threat-model review | Applied. P0-79. |
| G17 | Content tooling setup | Applied in P0-39. |
| G18 | Budget control | Applied. Recommended ceilings; cap value stays owner decision 5. |
| G19 | Rollback | Applied. P0-78. |
| G20 | Lesson and note status | Applied. Content status table. |

## Review suggestions

| # | Result |
|---|---|
| S1 | Applied. P1-127 publishes the chart of accounts; sdc checks postings balance. |
| S2 | Applied. Transition table in P1-127. |
| S3 | Applied. Symptom index and incident checklist on the catalogue page (P1-57). |
| S4 | Applied. Engine-behaviour matrix in P2-19. |
| S5 | Declined. The owner asked that all five extensions stay (owner decision 17). |
| S6 | Applied. Labs that move money export and reconcile a statement. |
| S7 | Applied. Regulatory change-log page in P1-43. |
| S8 | Applied. Owner sees the design language at the M0 gate. |
| S9 | Declined. A vendor-question block would add a tenth anatomy part to 78 lessons; not cheap. Can be raised as a later owner decision. |
| S10 | Applied through items 35, 37 and the quality principles. |

## Declined or varied items

| Item | Decision | Reason |
|---|---|---|
| Error 50 | Declined | Would renumber existing tasks. |
| Error 3 | Relabel declined, substance applied | IDs P5-01 and P5-02 kept; milestone and dependency fixed. |
| Error 22 | Order overridden | Owner set the order Java, Kotlin, Rust, Go, TypeScript; Rust support moved into the harness instead. |
| Errors 1, 2, 11 | Applied with different names | S1 to S13, TK and NM prefixes, and a 46-epic scheme, as the brief asked. |
| Suggestion 5 | Declined | Owner keeps all five extensions. |
| Suggestion 9 | Declined | Not cheap; adds a part to every lesson. |

## Owner notes applied

| Owner note | Change |
|---|---|
| Lab languages are Java, Kotlin, Rust, Go, TypeScript | Owner decision 16. Phase 4 table, P4-02, P4-03, runner text, S6 (Kotlin row added), P2-02, P2-05, P2-15, P2-40, fit data (5 languages). |
| C# and Python removed entirely | Removed from every lab and fit list. P4-14 reshaped to Kotlin first labs; new P4-55 Rust first labs; P4-22 reshaped to Kotlin secure-coding labs. A note says they may be added if the audience asks. |
| TypeScript with React for front-end labs | P4-23 (BFF token handling, kept), new P4-56 (idempotent submit, optimistic UI versus server truth, decimal display), new P4-59 (product forms). |
| Five extensions stay | Owner decision 17; all extension tasks kept. |
| Add deposit, withdrawal, recurring payment and loan (relayed mid-task) | New module N (N1 to N4) with postings, state machines, fix patterns and compliance notes; new entries MF-58 to MF-72; product module template; tasks P1-128 to P1-138 (E1.13, M3c), P2-49, P2-50 (M4), P4-57 to P4-59 (M5). Letter N chosen because P clashes with task IDs, M with milestones and L was the old napkin prefix. |

## Structural changes

- All task tables moved into 'Epics and tasks per phase', grouped Phase, Sub-phase, Epic, with Milestone and Status columns. Other sections carry a one-line pointer.
- New H2 'Agent implementation guide' after the personas section.
- New H2 'Core banking products (module N)'.
- 63 new tasks: P0-73 to P0-80, P1-99 to P1-138, P2-43 to P2-50, P3-28, P4-55 to P4-59, P5-17. No existing task was renumbered. P0-61 was reshaped in place.
- Retired IDs: lessons F2 and I10; entries MF-49 and MF-56.
