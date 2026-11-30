# Review of merged.md

Independent review. Covers the whole file, including the late-added "Decimal and rounding problems in ledgers" section (MF-46 to MF-57, B7, P0-61, P1-73, P1-74, P4-32).

Measured facts used below (counted from the task tables):

- 251 task rows, all IDs unique. P0: 64. P1: 93. P2: 24. P3: 17. P4: 37. P5: 16.
- Effort: 3 max, 31 xhigh, 135 high, 69 medium, 13 low.
- Every "Depends on" ID exists. No dependency cycle found.
- Lessons: A5, B7, C6, D6, E5, F13, G6, H6, I10, J6, K6 = 76 in 11 modules. Guides: L4 + M6 = 10.
- Catalogue: 57 entries (MF-01 to MF-57).
- Palette contrast recomputed: every named colour is 4.83:1 or better on its canvas. The 4.8:1 claim holds, except Ghost.

## 1. Verdict

The core idea is sound: one deterministic trace, invariants as the teaching device, and a reviewed graph. The base plan (phases 0 to 4) is internally consistent, but the four later sections were bolted on without updating it. Counts, milestones, labels, personas, gates and owner decisions are stale, and two ID schemes now collide with lesson and milestone IDs. Several reviews land one milestone after the feature they gate ships publicly. Fix the four critical items and the ledger and decimal errors before any agent starts; the rest can be applied as one editing pass.

## 2. Errors

Location format: section heading, then task ID or table.

| # | Severity | Location | Problem | Fix |
|---|---|---|---|---|
| 1 | critical | Design and application security: headings A1-A6, B1-B3, C1-C4 | Section IDs collide with lesson IDs A1-A5, B1-B7, C1-C6. "Rules in A4", "patterns in A5" (P4-18), "owns B1 to B3" are ambiguous to an agent. | Rename the headings SEC-A1 to SEC-A6, SEC-B1 to SEC-B3, SEC-C1 to SEC-C4. Update every cross-reference, including the money section and P4-18. |
| 2 | critical | Extensions: Decision toolkit, guides M1-M6 | Guide IDs M1-M6 collide with milestones M0-M6. "M5 embeds the player" and "guides M1 to M4 and M6, lands in M4" are unreadable. | Rename the guide set to module T (T1-T6). Update P3-20, P4-50 and the extension milestone table. |
| 3 | critical | Extensions: Milestones and sequencing; P1-41, P5-02 | Text says P5-02 lands before P1-41. P5-02 is Phase 5 and M6; P1-41 is M3. The dependency is not recorded. | Move P5-01 and P5-02 into M3 and relabel them P1-99 and P1-100. Add P5-02 (new ID) and P1-67 to P1-41 "Depends on". |
| 4 | critical | Security SEC-C2; Money: Milestones; P1-53, P1-70, P1-71 | M2 publishes the embeddable player, URL state, catalogue and break-it mode. Their security, SME and accessibility reviews land in M3. | Move P1-53 to M2. Split P1-70 and P1-71 into M2 parts (catalogue, break-it) and M3 parts (module I, race explorer). Add all to P1-35 "Depends on". |
| 5 | critical | Operating model; Security SEC-B3 | Agents cannot merge and no one is named to merge. Tokens allow contents and pull requests only, yet escalation needs issue labels and comments. | State who merges (a merge bot after gates, or the owner). Add issues read and write to the token scope. Give author and reviewer separate bot accounts. |
| 6 | major | Epics and tasks: "Total: 124 tasks" paragraph | Stale. Actual is 251: P0 64, P1 93, P2 24, P3 17, P4 37, P5 16. "60 to 90 target" is no longer credible. | Replace the paragraph with the measured counts above. Drop the target sentence or restate it. |
| 7 | major | Curriculum: Phase 1 intro and module table | "Eight modules, 53 lessons" is stale. Row F lists only F1-F6. B7 and modules I, J, K are absent. | State "Eleven modules, 76 lessons, plus guide sets L and T (10 guides)". Add F7-F13, B7 and rows I, J, K. |
| 8 | major | Security SEC-A4: "Phase 1 grows from 46 to 53" | Superseded by later sections. | Change to "46 to 53 here; 76 after modules I, J, K and B7". |
| 9 | major | Money: P1-56; Milestones "All 45 entries" | Catalogue now has 57 entries. P1-56 covers MF-01 to MF-45; P1-74 covers MF-46 to MF-57 only if B7 lands. | Change P1-56 to MF-01 to MF-57. Remove the entries from P1-74. Change "45" to "57". |
| 10 | major | Quality: Milestones table; Tracking | M6 is defined only in the extensions prose. Table and "mirror M0 to M5" omit it. | Add an M6 row with the stated exit gate and size. Change tracking to "M0 to M6". |
| 11 | major | Operating model: Tracking, labels | `phase:5` is missing. Added tasks have no epic, so `epic:*` cannot be applied. | Change to `phase:0` to `phase:5`. Add epics E0.9 security, E1.6 to E1.11, E2.5, E3.4, E4.5 to E4.7, E5.1. |
| 12 | major | Quality: Milestones table, sizes | Sizes predate the merges. M0 now holds 54 or more tasks. M3 holds 66 lessons, the calculator and the map. | Re-estimate every milestone. Split M3 into M3a (A-H remainder), M3b (F7-F13, I), M3c (J, K, L). |
| 13 | major | Whole plan: phase versus milestone | M0 says "Phase 0 complete", but P0-52, P0-53, P0-57 to P0-61 and P0-70 to P0-72 land in M2 or M3. | Add a "Milestone" column to every task table. Change M0 to "Phase 0 tasks tagged M0 complete". |
| 14 | major | Summary: owner decisions; SEC-C4; Money: New owner decisions | Decision 2 defaults to `github.io`. Decision 11 says custom domain before M2. They conflict. | Merge all 15 decisions into one table. Make decision 2 "custom domain, chosen before M0" and delete 11. |
| 15 | major | Quality: Milestones, M2 exit gate | "Decisions 1 to 4 and 6 closed" ignores 5, 8, 10, 12 and 14, which M0 to M2 tasks need. | State: 1, 2, 5, 8, 10, 12 closed before M0; 3, 4, 6, 14 before M2; 7, 9, 13, 15 before M3. |
| 16 | major | Money: Milestones; P1-69 | M2 text says P1-69 runs for R1 entries. P1-69 depends on P1-62 and P1-63, which are M3. | Split into P1-69a (R1 entries, M2, depends on P1-56, P1-10) and P1-69b (module I, M3). |
| 17 | major | Money: P0-58 versus catalogue rules | P0-58 fails any entry not bound to a lesson, scenario, fault and seed. M2 ships entries as "lesson planned". | Change P0-58: binding is required only when `status: reproducible`; `planned` needs a target lesson ID. |
| 18 | major | Phase 1: P1-37 | F1-F6 get "scripts and scenes" only. No task builds their models. | Add P1-37m "Models for F1 to F6" (Principal Software Engineer, Opus 5.5, high). Make P1-37 depend on it. |
| 19 | major | Phase 1: P1-39, P1-38 | Sixteen lessons in one Sonnet `high` task, including B4, B6 and D5 concurrency models. The effort guide puts concurrency models at xhigh. | Split per module. Assign B4, B6, D5, C6 models to Principal Software Engineer, Opus 5.5, xhigh. |
| 20 | major | Personas table; SEC-C1 | Application Security Engineer owns 12 tasks but is absent from the personas table. Security Reviewer row still lists supply chain. | Add the persona row. Remove "supply chain" from the Security and Compliance Reviewer row. Add a "Product security" row to the gates table. |
| 21 | major | P1-30, P1-70, P1-91, P1-98, P5-09, P1-74 | Gate holders are wrong or self-reviewing. SME reviews own scripts. Compliance reviewer holds the SME gate. Accessibility Reviewer builds then passes P5-09. SME designs the B7 scene. | Give each gate to its table holder. Move P5-09 build to Senior Front-End Developer. Split B7 scene to the Motion Designer. |
| 22 | major | Phase 4 language order; SEC-A6; P4-18, P4-29, P4-32 | Rust labs are scheduled in the first slice. Rust lab support arrives last, in P4-14. SEC-A6 says the owner's teams use Rust. | Change the order to Java, Go, TypeScript, Rust, then C#, Kotlin, Python. Add Rust to P4-02 and P4-03. |
| 23 | major | Curriculum versus Money: I10, B3, B4 | I10 "Seven ways to stop a balance race" contains B4 "Optimistic versus pessimistic locking" in full. | Delete B4. Move I10 into module B as B4 "Balance race controls". Renumber I to nine lessons. |
| 24 | major | Curriculum: I9 versus A2; I8 versus C3; I5 versus D6 | Unknown outcome, hot accounts and batch versus real time are each taught twice. | Keep A2, C3 and D6 as concept lessons. Make I9, I8 and I5 flow applications that link back, with no repeated naive design. |
| 25 | major | Security SEC-A4: F2 versus F12; E2 versus F12; F6 versus F11 | F2 and F12 both teach open-banking OAuth and mTLS. E2 and F12 both teach per-client quotas. | Merge F2 into F12 as "FAPI 2.0 access and consent". Scope E2 to mechanisms; F12 links to it. |
| 26 | major | Decimal section: B7 versus B2; MF-56 versus MF-34; MF-46 versus MF-32 | B7's naive design repeats B2's extra scenarios (P1-60: MF-32, MF-33, MF-34). MF-56 duplicates MF-34. | Point MF-32 to MF-35 at B7. Remove B2 from P1-60. Merge MF-56 into MF-34 and MF-49 into MF-33. |
| 27 | major | Extensions: K6 "ISO 8583 to ISO 20022" | ISO 8583 card messages carry no remittance data. Truncation occurs going from ISO 20022 to MT or ISO 8583. | Retitle "SWIFT MT and ISO 20022 coexistence". Failure: pacs.008 down-converted to MT103 truncates remittance and party data. |
| 28 | major | Money: Bank to wallet, pull postings | Return posts Dr Wallet, Cr Receivable. After settlement the receivable is already zero, so it goes negative. | Add: "Return after settlement: Dr Wallet, Cr Settlement bank account (or Cr Payable to bank)". |
| 29 | major | Money: Card top-up postings | Chargeback credits Acquirer receivable after it was cleared at settlement. Same defect as row 28. | Change to "Chargeback after settlement: Dr Wallet or Dr Chargeback loss, Cr Settlement bank account". |
| 30 | major | Money: Transfer flows, invariants | "Exactly one terminal state" conflicts with SETTLED then RETURNED. "Available never negative" conflicts with chargebacks. `PENDING` is not a state. | Define terminal states as REJECTED, REVERSED, RETURNED, and SETTLED after the return window. Replace `PENDING` with `SENT` or `UNKNOWN`. Allow flagged negative balances. |
| 31 | major | Phase 1: P1-04; MF-11 | "Four isolation levels" cannot show write skew. Snapshot isolation is not an ANSI level. Lost-update behaviour differs per engine. | Model five behaviours: read committed, lock-based repeatable read, snapshot, lock-based serializable, SSI. Label engine mappings as Phase 2 fit data. |
| 32 | major | Decimal section: MF-54 | Half-up is symmetric in Java, .NET and Python decimal. Asymmetry comes from half-toward-positive-infinity or floor division. | Change cause to "JavaScript `Math.round`, `HALF_CEILING` or floor division applied to negatives". Keep the fix. |
| 33 | major | Decimal section: MF-46 | Parsing 19.99 to a double still prints 19.99. The shown value needs arithmetic. | Change symptom to "19.99 x 100 gives 1998.9999999999998; truncation yields 1998 minor units". |
| 34 | major | Decimal section: P4-32 | Go, Rust and JavaScript have no standard decimal type. MF-47 is Java-specific. Effort is medium; other labs are high. P4-02, P4-03 are missing dependencies. | Reword to "the chosen library or integer minor units per language". Scope MF-47 to Java. Set effort high. Add P4-02, P4-03. |
| 35 | major | Trace contract; P0-10, P0-16; Repo layout `lesson.toml` | JSON number amounts become doubles in the player. `amount = 120.00` in TOML is a float. Both break the plan's own MF-46 rule. | In P0-10 and P0-18: money is an integer minor-unit string plus currency code. Schema rejects numeric money in JSON and TOML. |
| 36 | major | Design language: Motion principles; Performance budget | Browsers do not composite animations on inner SVG elements. Marching dashes and counting numbers are not transform or opacity. | Reword to "transform and opacity where possible; main-thread paint budgeted". Replace marching dashes. Specify how counters animate without timers. |
| 37 | major | Security SEC-B2: meta CSP; P0-51 | Astro emits inline scripts and styles for islands. `'wasm-unsafe-eval'` is page-wide, not "only for the engine". Pagefind also needs WASM. | Use Astro's CSP hashing or external-only assets. Reword to "wasm-unsafe-eval on pages that load WASM". Ban `style=` attributes in prerendered SVG. |
| 38 | major | Stack: components 5 and 6; P0-21 | The Rust compiler prerenders the first SVG frame; the TypeScript player draws the same scene. Two renderers will drift. | Prerender by running the player's renderer in Node at build time. Make P0-21 depend on P0-24. |
| 39 | major | Performance budget: "Simulation WASM 150 KB" | One `sim-wasm` holds all models. The budget was set for nine models, not 76 lessons plus enumerator and state machine. | Budget per lesson bundle: 150 KB for the WASM a single lesson loads. Add per-module splitting to P0-16. |
| 40 | major | Performance budget: frame rate row | Shared CI runners have no GPU and variable CPU. A 60 fps gate will flake. | Gate on main-thread work per frame from a trace. Keep fps as a manual release check on reference hardware. |
| 41 | major | Tooling: Graphify use 3; components 5 and 8 | "See also" links from AI clustering reach the map view. Both `sdc` and Graphify emit `graph.json`. M3 gates on a non-deterministic tool. | Use 3 feeds author suggestions only. Rename Graphify output `graphify-graph.json`. Make the M3 Graphify gate advisory. |
| 42 | major | Summary decision 8; SEC-B2 "DCO for all" | A DCO sign-off certifies a human's right to contribute. Agents cannot certify. AI-authored content has uncertain copyright. | Add an owner decision: the human operator signs off agent commits. Add an AI-authorship notice to the licence files. |
| 43 | major | Security SEC-A1, SEC-A2, F13: NIST SP 800-61 | Revision 3 (2025) dropped the four-phase lifecycle and aligns to CSF 2.0 functions. | Cite "SP 800-61 Rev. 3". Teach F13 against CSF functions; name the old phases as legacy. |
| 44 | major | Decimal section: milestone sentence; Risks "fixed R1 slice of ten" | "B7 lands in M2 if capacity allows" is not a plan. It also changes `Money` (P0-61) after M0. | Fix B7 in M3, first batch. Move P0-61 scope into P0-12 so `Money` is final at M0. |
| 45 | major | Phase 2: P2-08 to P2-13; M3 "Explore the map" | P2-08, P2-09, P2-10 do not depend on the design task P2-11. The map ships in M3 but its tasks are Phase 2. | Add P2-11 to P2-08, P2-09, P2-10. Tag P2-01, P2-11, P2-12, P2-13 as M3. |
| 46 | major | Phase 2: P2-04, P2-05 | Roughly 320 fit notes with evidence sit in two tasks. No agent can finish or review that in one pull request. | Split per technology category and per language, about ten tasks. Keep P2-06 and P2-07 as gates. |
| 47 | minor | Operating model: effort guide; decision 5; extensions note | Guide says three max tasks "in this plan". Decision 5 and the extensions say "three per milestone". | Use one phrase: "at most three per milestone; three exist today (P0-05, P0-10, P1-04)". Cap holds: M0 two, M2 one. |
| 48 | minor | Task tables: persona names | "Fintech Domain SME and Content Author" and "Fintech SME and Content Author" are both used. "Lab Engineer (per language)" hides the owner. | Use the personas-table name everywhere. Name the language on each lab task. |
| 49 | minor | Task ID ranges | Gaps: P0-62 to 69, P1-75 to 79, P2-22 to 39, P3-10 to 19, P4-33 to 49. No collisions. | Add one line: "ID gaps are intentional; IDs are never renumbered". |
| 50 | minor | SEC-C2: P2-17, P2-18 | P2-17 depends on P2-18, which has a later ID. Not a cycle, but breaks ID ordering. | Swap the two IDs. |
| 51 | minor | P0-02 | Depends on owner decision 1 only. It also needs decision 8 (DCO, code of conduct, disclaimer). | Set "Depends on" to "Owner decisions 1 and 8". |
| 52 | minor | P1-10 | Covers P1-02 to P1-09. P1-01 is left without property tests. | Change to "P1-01 to P1-09". |
| 53 | minor | P1-18 | Wiring needs the invariant bar, fault deck and glyphs. Those dependencies are missing. | Add P1-22, P1-23, P1-25 and P0-42. Split into one issue per lesson. |
| 54 | minor | P1-35 | Go or no-go omits M2 security and catalogue work. | Add P0-52, P0-53, P1-43 to P1-45, P1-53, P1-56 to P1-61 and the split review tasks. |
| 55 | minor | P0-45 | M0 review omits budgets, golden traces, audit tool and M0 security tasks. | Add P0-41, P0-42, P0-38, P0-46 to P0-51, P0-54 to P0-56. |
| 56 | minor | P1-89, P1-97 | Scene and wiring tasks do not depend on the scripts (P1-88, P1-96). | Add P1-88 to P1-89. Add P1-96 to P1-97. |
| 57 | minor | P3-02, P3-07, P4-09, P4-12, P5-05, P1-42, P2-18 | Missing dependencies. | Add P3-03 to P3-02; P0-72 to P3-07; P4-17 to P4-09; P4-14 to P4-12 (Rust part); P1-80 to P5-05; all module batches to P1-42; P1-37, P1-52 to P2-18. |
| 58 | minor | Effort guide versus P0-09, P0-31, P1-26, P1-27, P0-47, P0-53 | `low` means mechanical. Font fallback metrics, untrusted import, quiz logic, disclosure policy and triage are not. | Raise each to medium. Move P0-47 and P0-53 triage to Sonnet 5.5. |
| 59 | minor | Personas table: "Owns" column | E0.3 and E0.8 each have two owners. E0.4 is owned by the Architect but built by the Product Engineer. | One accountable owner per epic. List others as contributors. |
| 60 | minor | Design language: Palette "all values meet AA" | Ghost is Muted at 60%, about 2.6:1. Non-focal nodes dim to 45% opacity and stay informative. | Exempt Ghost from the claim and require its dashed outline at 3:1. Raise dimming to a level that keeps 4.5:1 text. |
| 61 | minor | Design language: keys | Single-character shortcuts (F, C, T, /, ?, 1-9) fail WCAG 2.1.4 when always active, and clash in embeds. | Activate only while the player has focus. Add a setting to turn them off. |
| 62 | minor | Design language: packets and labels; responsive | A four-character 12 px mono label does not fit a 28 px pill. ViewBox scaling shrinks 12 px text on phones. | Make pill width fit its label. State that text is rendered at device size, not scaled by viewBox. |
| 63 | minor | Design language: card network icon | "Two linked rings" resembles a real card-brand mark. | Use a neutral glyph, for example a hub with four spokes. |
| 64 | minor | Design language: icon table; P0-07 | Thirteen icons. Flows and the Design Lab also need rail switch, settlement bank, merchant device, acquirer, issuer, cache, worker, HSM. | Extend the table and P0-07 to 21 icons, or add the icons to P1-66 and P5-07. |
| 65 | minor | Design language: scale limit; Design Lab budgets; Risks | Scenes cap at 9 nodes and 12 edges. The lab allows 14 blocks and 24 edges. The stutter risk cites the nine-node limit. | State the lab exception in the grammar and add a lab frame-work budget. |
| 66 | minor | Lesson anatomy part 5; Compare mode; I10 | Anatomy asks for two or three alternatives side by side. Compare mode shows two. I10 compares seven. | State "pairwise compare with a selector". |
| 67 | minor | Scenarios and fault injection; catalogue rules; SEC-A4 | Forged callback is not a duplicate or delay. Stale read, fail-open, dependency compromise and API faults are not in P0-13. | Add faults `inject-message`, `replica-lag` and `policy-bypass` to P0-13 or P0-60. |
| 68 | minor | Stack: `sim-models` list | Lists eight modules. P1-01 to P1-09 build nine models; the payment path is missing. | Add "payment path" to the list. |
| 69 | minor | Stack: component 5 versus Tooling (Pagefind) | `sdc` emits "the search index" and Pagefind also builds one. | State that Pagefind builds the index from site output; remove it from `sdc`. |
| 70 | minor | Security SEC-B1: WASM imports sentence | A pure `run` export needs no imports. Memory is exported, not imported. The ABI (wasm-bindgen or raw) is unstated. | Reword to "no imports; memory exported; raw C ABI with pointer and length". Record in ADR-002. |
| 71 | minor | Stack: `no_std` plus `alloc` | The claim is feasible but unjustified. `proptest` and `insta` need std; hash maps need a seeded hasher. | Add: "`no_std` in library builds; std in tests; ordered maps only, for determinism". |
| 72 | minor | Security SEC-B2: SRI | SRI on same-origin files adds little and does not cover WASM fetches, dynamic imports or workers. | Reword to "SRI on static tags; hashed filenames and a build manifest check for the rest". |
| 73 | minor | SEC-B1 lab runner; Code-lab runner | An opaque-origin iframe cannot start a same-origin Worker or use the service worker. Editable code needs blob or eval. | Specify: precompiled lab bundles, worker from a blob URL, `worker-src blob:`, read-only code in release 1. |
| 74 | minor | Security SEC-B2: Scorecard 8 or higher at M2 | New repos score zero on Maintained for 90 days. Agent-only review weakens other checks. | Set the target to 7 at M2 and 8 at M4, excluding age-based checks. |
| 75 | minor | Summary decision 6; SEC-B2 | "Revisit analytics with a cookieless option" conflicts with no network calls and no third-party origins. | Change to "None. Any future change needs a new owner decision and threat-model update". |
| 76 | minor | URL state: lessons versus Design Lab | Lessons put state "in the URL". The lab uses the fragment. Query strings leak to hosts and referrers. | State "URL fragment" for all shared state. |
| 77 | minor | Money: Bank to bank, batch return posting | "Dr Returns clearing, Cr Customer deposit" has no second leg. Returns clearing never reaches zero. | Add "Dr Central-bank settlement account, Cr Returns clearing". |
| 78 | minor | Money: MF-34 | "Hard to see: No" contradicts "silent for zero- or three-decimal ones". | Change to "Partly". |
| 79 | minor | Decimal section: table schema | The table lacks the "Why hard to see" column used by MF-01 to MF-45. P0-58 will reject it. | Add the column for MF-46 to MF-57. |
| 80 | minor | Decimal section: MF-51 | Excess scale is rounded, not truncated, in most engines. Strict mode does not stop scale rounding. | Reword: "extra scale is rounded silently; overflow errors or clamps by mode". Add a check constraint or domain type. |
| 81 | minor | Decimal section: MF-53 | "Compute fees on the original amount" does not stop splitting. | Replace with "minimum fee, or fee on cumulative volume per customer and period". |
| 82 | minor | Decimal section: intro; P1-73 | "Most common silent ledger defect" is unsourced. Float drift needs floats in an engine that forbids them. | Change to "a common". State that the naive model uses a sandboxed `f64`, allowed only in that module. |
| 83 | minor | Security SEC-A4: fail closed; E5 | Stand-in processing is a deliberate, limited fail-open. The principle as worded contradicts E5. | Reword to "fail to a defined safe state; stand-in only within pre-agreed limits". |
| 84 | minor | Curriculum: E2 "a regulatory duty" | Overconfident. Open-banking rules also require parity with the customer channel. Throttling third parties can itself breach them. | Reword to "an availability duty and an abuse vector; limits must not disadvantage third parties". |
| 85 | minor | Security SEC-A4: F6; Phase 4 webhook lab | Shared-key HMAC signing does not give non-repudiation. | State that non-repudiation needs asymmetric signatures; HMAC gives integrity and origin only. |
| 86 | minor | Money: Phase 2 fit notes, Distributed SQL | "Serializable by default in several engines" is too broad; defaults vary. | Change to "in some engines; each note states the default and the retry contract". |
| 87 | minor | Security SEC-A1: CIS Controls v8; OWASP MASVS; PSD2 | CIS is at v8.1. MASVS has profiles, not levels. PSD3 and the PSR will replace PSD2 rules. | Update to v8.1. Say "MAS profiles". Add a note field `superseded_by` for PSD2. |
| 88 | minor | Security SEC-A3 table 2: ASVS L3 rows | Blanket L3 for ledgers and instant payments is presented as fact. Few teams adopt L3 in full. | Head the column "Suggested starting level". |
| 89 | minor | Security SEC-A1: Philippine rows | Payment-system rules are absent: RA 11127, the NRPS framework, the QR Ph circular, incident reporting, RA 11765. | Add these rows, each tagged "(verify with SME)". |
| 90 | minor | Extensions: DL4 | Resolving every unknown inside ten seconds is unrealistic. Inquiries often outlast the scheme limit. | Change SLO to "customer answered within the limit; every unknown resolved by inquiry within a stated window". |
| 91 | minor | Extensions: Design Lab budgets | "Bulk run 250 ms" does not say per seed or for all twenty seeds. | State "per seed; score card total 5 s or less, with progress shown". |
| 92 | minor | Money: Race explorer | 924 schedules have no time budget. At 50 ms each that is 46 s. | Add a budget: all schedules in 1 s or less, run in a Worker. |
| 93 | minor | Lesson anatomy | The compiler enforces nine parts. A1, A3 and A5 have no natural naive design, break and fix. | Allow a `concept` lesson kind with parts 2 to 4 optional, or restate those lessons. |
| 94 | minor | Reference research table | Counts and paywall claims about third-party sites are unverified and will go stale in a public repo. | Keep the comparison private, or remove numbers and name the sites generically. |
| 95 | minor | Operating model: "Ultracode-style" | Undefined term. | Define it in one sentence or delete it. |
| 96 | minor | Extensions: guide rendering | P0-70 adds the `guide` schema. No task builds the guide page template for L and T guides. | Add a task: guide route and template (Product Engineer, Sonnet 5.5, medium, depends on P0-70, P0-30). |
| 97 | minor | Summary | The summary omits security, the catalogue, extensions and Phase 5. | Add one sentence per added section and the final counts. |

## 3. Gaps

- **Definition of done per phase.** Only tasks and milestones have one. Add a five-line exit checklist per phase.
- **Status workflow.** Board columns do not match Pending, In progress, Under testing, Done. Add a mapping table, the trigger for each move, and who moves it.
- **Acceptance check commands.** The issue template demands commands but none are defined. Add a table: `cargo test`, `sdc check`, `sdc build`, `pnpm test`, `pnpm e2e`, budget script.
- **Environment setup.** No toolchain pins or dev container. Add `rust-toolchain.toml`, Node and pnpm versions, `wasm-opt` version and a devcontainer task to P0-01.
- **Coding standards.** None stated. Add `docs/standards.md`: rustfmt, clippy deny list, `unsafe` policy, TypeScript strict, ESLint, naming, error handling.
- **Branching and merging.** Not defined. Add trunk-based flow, branch name `task/<ID>-slug`, squash merge, commit format, who merges.
- **Agent identities.** Add one bot account per role group, so reviews and branch protection work.
- **Agent session context.** Add a root `CLAUDE.md` or `AGENTS.md` task: repo map, commands, gates, escalation labels, forbidden paths.
- **Human throughput.** One human SME signs 76 lessons, 57 entries and all fit notes. Add a risk row and a batch sign-off rule.
- **Graphify operation.** Add where it runs, which API key it needs, and that vault content may leave the machine.
- **Golden trace policy.** Add when a golden may change, who approves, and how trace schema versions migrate.
- **Parity check definition.** "Compare shape" is undefined. Add the compared fields and the tolerance.
- **Translation.** Decision 7 adds a language at M3. Add tasks for the translation workflow and pseudo-localisation test.
- **Custom domain.** Add a task for domain, base path, service-worker scope and progress migration.
- **Embed contract.** Add how hosts embed: iframe or script, required host CSP, and versioned URLs.
- **Recurring threat-model review.** SEC-B2 requires one per milestone. Add a recurring task per milestone.
- **Content tooling setup.** Vale, lychee and Pagefind have no setup task. Add them to P0-39.
- **Budget control.** Add the token cap value, per-task ceilings, and what an agent does at the ceiling.
- **Rollback.** Add how a bad Pages deploy or service-worker release is reverted.
- **Lesson and note status.** Add the state list for lessons, entries and notes: draft, unreviewed, SME-reviewed, human-signed.

## 4. Suggestions

1. **Publish the ledger chart of accounts once.** One note defines every account, its type and normal side. All flows and labs post against it, and `sdc` checks each posting balances.
2. **Make the transfer state machine a single reviewed artefact.** A transition table with guards, postings and terminal rules, reused by module I, the labs and the catalogue.
3. **Ship the failure catalogue as the entry point.** Teams search by symptom during incidents. Add a "symptom to entry" index and a printable incident checklist.
4. **Add an engine-behaviour matrix for isolation.** Per database: default level, lost-update and write-skew outcome, retry error code. Architects ask this first.
5. **Cut scope before starting.** Deliver R1, the catalogue, B-module and module I first. Defer J, K, the toolkit and the Design Lab behind an owner decision.
6. **Add reconciliation as a recurring lab artefact.** Every lab that moves money exports a statement and reconciles it, mirroring G1.
7. **Add a regulatory change log.** One page lists each regulation note, its version, review date and what changed. It supports the six-month staleness rule.
8. **Show the owner the design language at M0, not M1.** The look is a max-effort task; late rejection reworks every scene.
9. **Add a "what to ask your vendor" block per lesson.** Core-banking and rail teams buy more than they build; questions transfer the lesson to procurement.
10. **Use the plan's own rules on itself.** Apply MF-46, the meta-CSP limits and the supply-chain controls to the trace, lesson files and build before teaching them.
