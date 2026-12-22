# Open questions from the task specs

Each spec writer recorded a default for these and continued. The Fable or Opus lead should confirm or change each before the related task moves to In progress.

## Phase 0 part 1
- P0-01: until the merge queue (P0-48, P0-75) exists, the Maintainer agent merges bootstrap PRs directly after a second-bot peer review.
- P0-75: Maintainer agent creates bot accounts, tokens and merge queue from the agent's runbook.
- P0-10: trace JSON Schema hand-authored at docs/contracts/trace-v1.schema.json; new commands pnpm contracts:check / contracts:types.
- P0-10: fault effects (duplicate, crash, injected) are payload fields on existing event kinds.
- P0-59: enumerator is an additive second WASM export, recorded in ADR-002.
- P0-60: assumes P0-57 Done first (hidden dependency).
- P0-20/22: walking-skeleton lesson lessons/toy-request-response/, non-curriculum.
- P0-08: style guide is a static page in packages/tokens/styleguide/.
- P0-12: integer width, rounding-mode list and Rate precision decided by the task and recorded.
- Self-held gates: countersigner named (Fable lead or Solution Architect).
## Phase 1 part 2
- P1-41: module H has no separate model/scene/wiring/test tasks; treat P1-41 as covering all, leads split per lesson.
- P1-117: no 1,000-seed property-test task for F7-F13 models; default unit tests both directions in P1-50/51.
- P1-46: needs a "scenario" note type (schema issue under architecture gate).
- Self-gating: designer-authored tasks signed off by Fable lead; QA-authored P1-111 co-signed by Solution Architect; P1-45 co-signed by AppSec Engineer.
- P1-48: attacker actor icon added beyond fixed icon set (Fable lead to approve).
- P1-50: dependency-compromise is a scenario parameter, not a new fault kind.
- P1-74: sub-minor-unit values as scaled integers with explicit scale.
- P1-44: SME flags "cleared or visibly badged" acceptable.
- P1-113: screen-reader passes = accessibility-tree inspection plus an automated screen-reader run (Guidepup on the accessibility runner).
- Gate labels assumed: gate:qa, gate:a11y, gate:sme, gate:security-content, gate:security-product, gate:design, gate:arch.
## Phase 1 part 3
- Missing dependencies to add: P1-68 needs P1-63; P1-81 needs P1-80; P1-135 needs P1-127; P1-128 needs P1-130 (overdraft interest); P1-130 may need P1-06 and P1-62.
- P1-84: format for declaring worked figures in guide Markdown (Solution Architect to confirm vs P0-70 schema).
- P1-90: map filter front-end work may need a Senior Front-End sub-issue.
- P1-132/133: module N renderers (calendar strip, amortisation table, allocation waterfall) have no owning task; may exceed P1-133's medium effort.
- P1-125: right-to-left language would need a new task.
- Paths assumed: kb/designs/ for chart of accounts; docs/design/scenes/ for motion specs.
## Phases 2 and 3
- P2-01: fit level direction (default 0 = avoid, 4 = native); explicit not-applicable records; wizard ranking uses lowest required-target level.
- P2-02: security products are extra to the ~25 technologies (under P2-14).
- P2-16: security profiles stored as typed data notes in kb/.
- P2-48/P2-13: map ships M3b with automated a11y checks; full a11y pass at M4.
- P3-04/P3-02/P3-22: Svelte island rule needs a ruling for comparator, filters and toolkit forms (default: comparator/filters = matrix views; forms progressive enhancement).
- P3-06: three technology pairs to be chosen by Fable lead.
- P3-08: add P3-27 and P3-09 to dependencies.
- P3-25: schedule first within E3.5.
- P3-26: Security and Compliance Reviewer co-signs compliance wording.
## Phase 0 part 2
- Resolved 2026-11-30: settings formerly applied by a human (P0-48 rulesets and push protection, P0-47 private vulnerability reporting, P0-40 Pages environment) are code applied by the `apply-settings` workflow after two-key approval. The P0-37 Graphify secret comes from the owner bootstrap (P0-00).
- Self-gating: Solution Architect passes QA gate for QA-authored tasks; Security Red-Team Reviewer stands in for product-security gate on AppSec-authored tasks.
- P0-33 implements kill-switch read; P0-78 adds runbook and rehearsal.
- P0-40 previews are downloadable build artefacts, not live URLs.
- P0-45 uses the custom domain (depends on P0-76).
- P0-56: cargo-fuzz needs nightly; default property-based fuzzing on stable.
- Tool defaults: Dependabot, CodeQL, Rust for graph-audit.
## Phase 1 part 1
- P1-18: M1 needs B1 complete and A1/A2 playable but wiring is M2; schedule sub-issues P1-18.B1/.A1/.A2 first (Fable lead).
- P1-56: M2 ships MF-01..MF-57 (55 live); MF-58..72 belong to module N (M3c). Owner decision 13 wording to align.
- P1-69: race entries: fix holds for all 1,000 seeds; naive must violate at the bound seed.
- P1-29/P1-119/P1-32: resolved: Guidepup drives NVDA and VoiceOver on the accessibility runner, and a CPU-throttled profile replaces the 2019 reference laptop.
- P1-04: write-skew check modelled as both row read and predicate read; expected matrix verify with SME.
- P1-58: may need P0-57 (concurrent-pair fault) as a dependency.
- P1-33: supported browsers = three Playwright engines plus emulated phones (no real-device list yet).
## Phases 4 and 5
- Paths to confirm: labs/_shared/, labs/_template/, docs/labs/, lessons/design-lab/.
- P4-12: runner is an opaque-origin iframe hosting a blob-URL worker (plan section wins over task wording).
- P4-51: add Application Security Engineer countersign.
- P4-15: enumerate "remaining R1 designs" before creating sub-issues (Fable lead).
- P4-32: one dependency issue per language for the decimal library, decided by the Solution Architect.
- P4-52: benchmarks run on the maintainer runner, manually.
- P4-25: pick one of Kyverno or OPA Gatekeeper.
- P4-11: consider region markers instead of line ranges in lab.toml.
- P5-08: framework-free TypeScript editor within 45 KB.
- Missing dependencies: P5-15 needs P5-06 and P5-13; P5-06 re-run after P5-05; P4-09 relies on P4-19.
## Module Q (financial crime detection)
- P0-84/P1-175: size allowance for the Detection bench script (Solution Architect, with the two-row budget).
- P0-85/P0-89: bundle split for module Q (default: three bundles, for Q1 to Q12, Q13 to Q16 and Q17 to Q25).
- P1-160: whether the MITRE F3 terms allow the tactic names as tags (fallback: the stage names of the project).
- P0-88: exact Python version, lock tool and package set.
- P1-166: whether the trainer reproduces its table hash across image updates (fallback: hand-set tables).
- P1-182/P2-53: licences of the OpenSanctions matcher.
- P1-198: source of the drawn faces.
- P1-197/P1-209: biometric data law per jurisdiction.
- P1-197: final text of the BSP draft of August 2026 on the National ID Authentication Services.
- P1-213/P1-223: classification of liveness methods in three families (now a classification of the project).
- P1-213: a source on accessibility and liveness.
- P1-213: current version of Content Credentials (the notes read version 1.4).
- P1-227: final text of the BSP draft of March 2026.
- P1-227: the annex of the HKMA circular of 25 August 2025 (not opened).
- P1-227: a primary source for the Hong Kong case.
- P1-227/P1-237: time cost of a call-back (now an estimate by the authors of one article).
- P1-228: which staff calls go through a system of the bank.
- P1-241: text of the FinCEN alert FIN-2024-Alert004 (the notes read a law-firm summary).
- P1-241: a primary source for each press item on sign-up.
- P1-241/P1-248: privacy rule for link references between sign-ups, per jurisdiction.
## Cloud code (ADR-015)
- P4-79: exact versions of OpenTofu and the AWS and Azure providers; the licence exception for these tools.
- P4-79: which S3 emulator passes the five statements (default order: Floci, then Adobe S3Mock; fallback: port tests only).
- P4-79: `LANG=tofu` as the Makefile argument (P4-02 conventions may name it differently).
- P4-78: whether the lab files also pass the checks of Terraform.
- P4-82: the spec assumes that the object store lab is exempt from the parity rule (QA and QE Lead to confirm).
- P2-63: a fallback if an object store fails the gate (default: the lab stays, with no fit target).
- The plan has no smoke test in a real cloud account. Such a test is an owner action.
