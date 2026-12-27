# Task tracker

Every task starts as **Pending**. Statuses move Pending → In progress → Under testing → Done, as defined in the Agent implementation guide. Estimates are agent-hours with 25% contingency; "Finish by" is the day the task should finish when eight agents work in parallel around the clock (see "Time estimates" in the full plan). Whole plan: 4,442 agent-hours, about 22 days elapsed. Agents update the Status line in their spec, this table and the GitHub `status:*` label together.


## Phase 0: foundation


### Sub-phase 0a Governance and repository

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P0-01 | Monorepo skeleton and toolchain pins | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 0.2 | Under testing |
| P0-02 | Licences, contribution policy and disclaimer | M0 | Technical Writer | Haiku 5.5 | low | 0.9 h | 0 | Under testing |
| P0-03 | Issue forms, pull request template, labels and board | M0 | Platform Engineer | Haiku 5.5 | low | 0.9 h | 0.2 | Under testing |
| P0-04 | ADR-001 to ADR-004 | M0 | Solution Architect | Opus 5.5 | high | 8.6 h | 0.4 | Under testing |
| P0-74 | `docs/standards.md` | M0 | Solution Architect | Opus 5.5 | medium | 4.3 h | 0.3 | Under testing |
| P0-73 | Root `AGENTS.md` and `CLAUDE.md` pointer | M0 | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 0.7 | Done |
| P0-75 | Bot accounts, merge queue and status automation | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 0.7 | Pending |
| P0-76 | Custom domain and origin migration | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 4.7 | Pending |

### Sub-phase 0b Design language

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P0-05 | Ledger Sheet design language specification | M0 | Motion and Visual Designer | Fable 5.2 | max | 37.5 h | 1.6 | Under testing |
| P0-06 | Design tokens as CSS variables | M0 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 1.7 | Under testing |
| P0-07 | Actor icon set and money glyph sprite | M0 | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 2 | Under testing |
| P0-08 | Static style-guide page | M0 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 2.1 | Under testing |
| P0-09 | Self-hosted, subset fonts | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 1.9 | Under testing |

### Sub-phase 0c Engine and contracts

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P0-10 | Trace contract | M0 | Solution Architect | Opus 5.5 | max | 34.5 h | 1.8 | Done |
| P0-11 | Deterministic discrete-event engine | M0 | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 2.5 | Under testing |
| P0-12 | `Money`, `Currency` and `Rate` types | M0 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 2.9 | Under testing |
| P0-61 | Property tests for `Money` | M0 | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 3 | Under testing |
| P0-13 | Fault plan | M0 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 2.9 | Under testing |
| P0-14 | Invariant trait and evaluator | M0 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 3.2 | Under testing |
| P0-15 | `Model` trait and toy reference model | M0 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 3.6 | Under testing |
| P0-16 | `sim-wasm` export and compact JSON writer | M0 | Principal Software Engineer | Sonnet 5.5 | high | 7.5 h | 3.9 | Under testing |
| P0-17 | Engine property tests: determinism and conservation | M0 | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 3.9 | Under testing |
| P0-57 | Concurrent-pair fault, schedule control and presets | M2 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 3.3 | Under testing |
| P0-59 | Bounded interleaving enumerator | M3b | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 4.2 | Pending |
| P0-60 | Late-return and file-replay faults; rail adapter hooks | M3b | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 3.3 | Under testing |
| P0-18 | `lesson-schema` crate | M0 | Solution Architect | Opus 5.5 | high | 8.6 h | 2.2 | Under testing |
| P0-19 | `sdc check` | M0 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 2.5 | Under testing |
| P0-20 | `sdc build` | M0 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 3.9 | Under testing |
| P0-21 | Prerendered first frame | M0 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.3 | Pending |
| P0-22 | Lesson authoring guide | M0 | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 4.1 | Under testing |
| P0-58 | Catalogue entry type and binding checks | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 2.7 | Pending |
| P0-70 | `guide` content type | M3a | Solution Architect | Opus 5.5 | high | 8.6 h | 2.8 | Under testing |
| P0-71 | Extension note types | M3a | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 3.2 | Pending |
| P0-82 | Lesson schema 1.1: step card text and checklist outcomes | M0 | Solution Architect | Opus 5.5 | high | 8.6 h | 4.3 | Under testing |
| P0-83 | Lesson schema 1.2: stage, predict, app view and lens fields | M2 | Solution Architect | Opus 5.5 | high | 8.6 h | 4.7 | Under testing |
| P0-85 | ADR for detection simulation | M3d | Solution Architect | Opus 5.5 | high | 8.6 h | 16.4 | Pending |
| P0-86 | Lesson schema: outcome meters with a fixed label | M3d | Solution Architect | Opus 5.5 | high | 8.6 h | 16.8 | Pending |
| P0-87 | Content-safety and Simplified Technical English lint for module Q | M3d | Product Engineer | Sonnet 5.5 | high | 7.5 h | 16.7 | Pending |
| P0-89 | Amend the detection-simulation ADR for identity checks | M3f | Solution Architect | Opus 5.5 | medium | 4.3 h | 16.6 | Pending |
| P0-90 | Extend the content-safety lint for identity checks | M3f | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 17 | Pending |
| P0-91 | Extend the content-safety lint for Q21 and Q22 | M3f | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 17.2 | Pending |
| P0-92 | Extend the content-safety lint for Q23 and Q24 | M3f | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 17.4 | Pending |
| P0-93 | Extend the content-safety lint for sign-up lesson Q25 | M3f | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 17.4 | Pending |
| P0-98 | Lesson group field and module F checks | M3b | Principal Software Engineer | Opus 5.5 | medium | 4.3 h | 8.4 | Pending |

### Sub-phase 0d Player and shell

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P0-23 | Player architecture: scheduler, scene graph, WAAPI driver | M0 | Senior Front-End Developer | Opus 5.5 | xhigh | 17.2 h | 2.6 | Under testing |
| P0-24 | SVG scene renderer | M0 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 2.9 | Under testing |
| P0-25 | Transport controls and keyboard map | M0 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 2.9 | Under testing |
| P0-26 | Step card, state diff list and learning checklist | M0 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 3.1 | Under testing |
| P0-27 | Timeline track | M0 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 3.2 | Under testing |
| P0-28 | Accessibility layer | M0 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 3.4 | Under testing |
| P0-29 | WASM loader with fallback to default traces | M0 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 4.1 | Under testing |
| P0-30 | Astro site shell | M0 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 4.5 | Under testing |
| P0-31 | Local progress with file export and validated import | M0 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.6 | Pending |
| P0-32 | Pagefind search and command palette | M0 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.6 | Pending |
| P0-33 | Service worker: precache, offline indicator, update flow | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 4.6 | Under testing |
| P0-72 | Browser Markdown export library | M3a | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.7 | Pending |
| P0-77 | Guide route and page template | M3a | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.7 | Pending |
| P0-84 | Player JavaScript split by page and feature | M2 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 5.4 | Under testing |
| P0-95 | Lesson page script at 58,200 B or less | M2 | Principal Software Engineer | Opus 5.5 | medium | 4.3 h | 7.6 | Under testing |
| P0-96 | Script budget with two rows | M2 | Principal Software Engineer | Opus 5.5 | medium | 4.3 h | 5.6 | Under testing |

### Sub-phase 0e Knowledge pipeline

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P0-34 | Note types, frontmatter properties and relation vocabulary | M0 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 2.6 | Under testing |
| P0-35 | Obsidian vault setup | M0 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 2.7 | Pending |
| P0-36 | `sdc graph`: canonical typed graph and fit matrices | M0 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 2.9 | Under testing |
| P0-37 | Graphify spike on a seed vault | M0 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 2.9 | Pending |
| P0-38 | `tools/graph-audit`: Graphify versus canonical graph | M0 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 3.2 | Pending |
| P0-55 | Framework, regulation, methodology and control note types | M0 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 3 | Pending |

### Sub-phase 0f Quality and security harness

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P0-39 | CI pipeline | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 0.3 | Under testing |
| P0-40 | GitHub Pages deploy with per-pull-request preview artefacts | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 4.6 | Under testing |
| P0-41 | Budget checks in CI | M0 | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 4.4 | In progress |
| P0-42 | Golden-trace snapshot harness and change policy | M0 | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 4.1 | Under testing |
| P0-43 | Visual regression and automated accessibility checks | M0 | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 5 | In progress |
| P0-94 | End-to-end job in shards | M2 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 5.2 | Under testing |
| P0-97 | Lighthouse in CI | M2 | Platform Engineer | Sonnet 5.6 | high | 7.5 h | 5.5 | In progress |
| P0-44 | Prebuilt WASM artefact for front-end contributors | M0 | Platform Engineer | Haiku 5.5 | low | 0.9 h | 4.2 | Pending |
| P0-81 | Local container install (Docker and Podman) | M0 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 5.3 | Pending |
| P0-78 | Rollback runbook and service-worker kill switch | M2 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 4.8 | Pending |
| P0-80 | Pseudo-localisation build and clipping check | M2 | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 5.2 | Pending |
| P0-45 | Walking skeleton review | M0 | Product and Team Lead | Fable 5.2 | medium | 4.7 h | 5.2 | Pending |
| P0-46 | Product threat model and ADR-005 | M0 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 0.7 | Done |
| P0-47 | `SECURITY.md`, disclosure policy and private reporting | M0 | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 0.2 | Under testing |
| P0-48 | Repository hardening | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 0.4 | Under testing |
| P0-49 | Supply-chain checks in CI | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 0.5 | Under testing |
| P0-50 | Static analysis, workflow linting and the `unsafe` policy | M0 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 0.5 | Under testing |
| P0-51 | Meta CSP, SRI, build manifest check and Trusted Types | M0 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 4.8 | Under testing |
| P0-54 | Agent security policy | M0 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 0.6 | Under testing |
| P0-56 | Harden and fuzz untrusted inputs | M0 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 4.9 | Pending |
| P0-52 | Release provenance: SBOM, attestations, SLSA level 2 | M2 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 5.6 | Pending |
| P0-53 | OpenSSF Scorecard workflow, badge and triage | M2 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 0.6 | Under testing |
| P0-79 | Threat-model review at each milestone exit | M1 to M6 | Application Security Engineer | Opus 5.5 | medium | 25.9 h | 0.9 | Pending |
| P0-88 | Python toolchain, lockfile and CI job for the trainer | M3d | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 16.7 | Pending |

## Phase 1: general system design


### Sub-phase 1a Release 1 slice

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-01 | Payment request path model (A1, A2) | M1 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 4.1 | Under testing |
| P1-02 | Idempotency store model (B1) | M1 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 4.6 | Under testing |
| P1-03 | Double-entry ledger model (B2) | M2 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 3.6 | Under testing |
| P1-04 | Isolation behaviours model (B3) | M2 | Principal Software Engineer | Opus 5.5 | max | 34.5 h | 5.3 | In progress |
| P1-05 | Dual write versus outbox model (D1) | M2 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 4.2 | Under testing |
| P1-06 | Transfer saga model (D3) | M2 | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 5 | Under testing |
| P1-07 | Circuit breaker and bulkhead model (E1) | M2 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 4.6 | Under testing |
| P1-08 | Rate limiter model (E2) | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.7 | Under testing |
| P1-09 | Reconciliation model (G1) | M2 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 4.7 | Under testing |
| P1-10 | Property tests for the nine R1 models | M2 | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 5.7 | Under testing |
| P1-11 | B1 template lesson script | M1 | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 5 | Under testing |
| P1-12 | B1 template scene and motion specification | M1 | Motion and Visual Designer | Fable 5.2 | xhigh | 18.8 h | 5.7 | Under testing |
| P1-13 | Scripts for A1 and A2 | M1 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 5.4 | Under testing |
| P1-14 | Scripts for B2 and B3 | M2 | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 5.8 | Under testing |
| P1-15 | Scripts for D1 and D3 | M2 | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 5.9 | Under testing |
| P1-16 | Scripts for E1, E2 and G1 | M2 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 5.5 | Under testing |
| P1-17 | Scenes for the nine remaining R1 lessons | M2 | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 6.3 | Under testing |
| P1-18 | Wire each R1 lesson | M2 | Product Engineer | Sonnet 5.5 | medium | 37.5 h | 6.9 | In progress |
| P1-19 | Knowledge notes for R1 | M2 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 6.1 | Pending |
| P1-20 | Style edit of all R1 prose | M2 | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 6.2 | In progress |
| P1-21 | Decide-section questions for R1 | M2 | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 6.2 | In progress |
| P1-22 | Invariant bar | M1 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 3.4 | Under testing |
| P1-23 | Fault deck, seed control and URL state | M1 | Senior Front-End Developer | Sonnet 5.5 | high | 18.8 h | 5.2 | Under testing |
| P1-24 | Compare mode | M1 | Senior Front-End Developer | Opus 5.5 | xhigh | 17.2 h | 5.1 | Under testing |
| P1-25 | Money glyph renderers | M1 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 3.2 | Under testing |
| P1-26 | Trade-off table, "when not to use" and compliance note components | M1 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.7 | Under testing |
| P1-27 | Quiz component | M1 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.7 | In progress |
| P1-28 | Embeddable player build and embedding guide | M2 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 5.2 | Pending |
| P1-146 | Companion content for A1, A2 and B1 | M2 | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 6.8 | Under testing |
| P1-141 | Design of the lesson companions: stage tag, predict card, app pane, lens | M2 | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 6.1 | Under testing |
| P1-142 | Stage tag, replay and autoplay keys, simplified-model label | M2 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 6.3 | Under testing |
| P1-143 | Predict before advance | M2 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 6.6 | Under testing |
| P1-144 | Customer-app pane | M2 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 6.4 | Under testing |
| P1-145 | Threat and compliance lens, text form | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 6.3 | Pending |
| P1-147 | Scene camera: follow, fit, zoom and in-step tracking | M2 | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 7.4 | In progress |
| P1-148 | Rail motion: fill, flow dashes, arrival ring, drop mark, latency badge | M2 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 7 | Under testing |
| P1-149 | Live Rails tokens, page chrome and CSS view transitions | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 6.5 | Under testing |
| P1-150 | Live Rails design language and build specs | M2 | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 6.3 | Under testing |
| P1-151 | Scene skin: rails, plates, slips and zone bands | M2 | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 6.7 | Under testing |
| P1-152 | Lesson bench: stage card, deck, rail and script | M2 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 6.9 | Under testing |
| P1-153 | Hop list and run meters | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.1 | Under testing |
| P1-252 | Lesson route at the end of each lesson page | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.1 | Under testing |
| P1-254 | Printed lesson as a one-page decision card | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.1 | Under testing |
| P1-255 | Table columns named by the scene | M2 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 7.1 | Under testing |
| P1-256 | Edge pairs with one bend | M3a | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 7.8 | Under testing |
| P1-257 | Compare mode fits the screen | M2 | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 7.8 | Under testing |
| P1-258 | Pages fit phones, tablets, laptops and large monitors | M2 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 7.7 | Under testing |
| P1-278 | Design of the payload inspector | M3a | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 7.3 | Under testing |
| P1-279 | Lesson schema 1.3: step switch and field notes | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 5 | Under testing |
| P1-280 | Payload inspector, slice 1: the fields of today | M3a | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 7.7 | Under testing |
| P1-281 | Payload inspector on the lesson page | M3a | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.8 | Under testing |
| P1-282 | Decision record and trace contract 1.3 for message content | M3a | Solution Architect | Opus 5.5 | xhigh | 17.2 h | 4.8 | Under testing |
| P1-283 | Engine recorder for message content | M3a | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 5.2 | Under testing |
| P1-284 | Payload inspector, slice 2: marks, route and values | M3a | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 8 | Under testing |
| P1-285 | Message content in the models of A1, A2 and B1 | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 7.2 | Under testing |
| P1-286 | Field notes for A1, A2 and B1 | M3a | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 7.4 | Under testing |
| P1-287 | Tests of the payload inspector | M3a | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 8.3 | In progress |
| P1-288 | Security review of the payload inspector | M3a | Application Security Engineer | Opus 5.5 | high | 8.6 h | 8.4 | In progress |

### Sub-phase 1b Failure catalogue and Release 1 hardening

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-56 | Author catalogue entries MF-01 to MF-57 | M2 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 6.5 | Pending |
| P1-57 | Failure catalogue page | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 4.7 | Pending |
| P1-58 | B1 extra scenarios | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.2 | Pending |
| P1-59 | B3 extra scenarios | M2 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 5.7 | Pending |
| P1-60 | Extra scenarios for A2, D1, D3 and G1 | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.2 | Pending |
| P1-61 | "Break it yourself" mode | M2 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 5.3 | Pending |
| P1-69 | Property tests for entries reproducible at M2 | M2 | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 7.5 | Pending |
| P1-118 | SME gate for the M2 catalogue and extra scenarios | M2 | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 7.6 | Pending |
| P1-119 | Accessibility pass on the catalogue page and break-it mode | M2 | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 5.5 | Pending |
| P1-29 | Manual accessibility pass on all R1 lessons | M2 | Accessibility Reviewer | Sonnet 5.5 | high | 7.5 h | 7.4 | Pending |
| P1-30 | SME gate for Release 1 | M2 | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 7.3 | Pending |
| P1-31 | Compliance wording review of R1 | M2 | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 7.6 | Pending |
| P1-32 | Performance pass for Release 1 | M2 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 7.4 | Pending |
| P1-33 | Cross-browser and mobile test matrix | M2 | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 7.2 | Pending |
| P1-34 | Landing page, catalogue copy and release notes | M2 | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 6.4 | Pending |
| P1-53 | Security review of the embeddable player and URL scenario state | M2 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 5.6 | Pending |
| P1-140 | Home page on the walking skeleton | M0 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 4.8 | Under testing |
| P1-139 | Home page in Live Rails: B1 hero loop, four moves, lesson previews | M2 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 7.4 | Under testing |
| P1-253 | Lesson path on the home page | M2 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.6 | Under testing |
| P1-35 | Release 1 go or no-go review | M2 | Product and Team Lead | Fable 5.2 | medium | 4.7 h | 7.8 | Pending |

### Sub-phase 1c Remaining core modules

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-36 | Models for C1, C2, G3 and G4: replication, consistency and disaster recovery | M3a | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 8.9 | Under testing |
| P1-38 | Models for C3, C4 and C5: partitioning and hot keys, caching rules, CQRS views | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 8.9 | In progress |
| P1-39 | Models for A3 to A5 and B5: latency arithmetic, load balancing, CAP with balances, holds | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 9 | In progress |
| P1-40 | Models for G2, G5 and G6: tracing, expand-and-contract migration, progressive delivery | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 9 | Pending |
| P1-99 | Models for B6, C6 and D5: deduplication, event-sourced history, two-phase commit and TCC | M3a | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 8.9 | Pending |
| P1-100 | Models for D2, D4 and D6: queues versus logs, inbox, batch cut-off | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 8.6 | In progress |
| P1-101 | Models for E3, E4 and E5: backpressure, deadlines and hedging, stand-in processing | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 8.7 | In progress |
| P1-108 | Models for F1 and F3 to F6: token vault, audit hash chain, key hierarchy, residency, request signing | M3a | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 8.2 | Pending |
| P1-73 | Model and scenarios for B7: float drift, rounding and accrual drift | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 5 | Under testing |
| P1-102 | Scripts for A3 to A5, B5 and B6 | M3a | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 8.3 | In progress |
| P1-103 | Scripts for C1 to C6 | M3a | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 8.3 | In progress |
| P1-104 | Scripts for D2, D4 to D6 and E3 to E5 | M3a | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 8.3 | In progress |
| P1-105 | Scripts for G2 to G6 | M3a | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 8.4 | In progress |
| P1-37 | Scripts for F1 and F3 to F6, including the scope-hatch story for F1 | M3a | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 9 | Pending |
| P1-74 | Script for B7, all nine anatomy parts | M3a | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 5.5 | Under testing |
| P1-106 | Scenes and motion specifications for A3 to A5, B5, B6 and C1 to C6 | M3a | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 8.7 | In progress |
| P1-107 | Scenes and motion specifications for D2, D4 to D6, E3 to E5 and G2 to G6 | M3a | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 8.8 | In progress |
| P1-109 | Scenes and motion specifications for F1 and F3 to F6, including the scope-hatch animation | M3a | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 9.4 | Pending |
| P1-115 | Scene and motion specification for B7: rounding compare layout and remainder allocation | M3a | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 5.9 | Under testing |
| P1-110 | Wire all M3a lessons: bindings, scenarios, faults, golden traces | M3a | Product Engineer | Sonnet 5.5 | medium | 108.8 h | 11 | In progress |
| P1-111 | Property tests for all M3a models | M3a | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 9.4 | Pending |
| P1-112 | SME gate for M3a lessons | M3a | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 11.4 | Pending |
| P1-113 | Accessibility pass on all M3a lessons | M3a | Accessibility Reviewer | Sonnet 5.5 | high | 7.5 h | 11.4 | Pending |
| P1-114 | Compliance wording review of all M3a compliance notes | M3a | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 11.7 | Pending |
| P1-41 | Whole systems H1 to H6, composed from existing models and scenes | M3b | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 11.9 | Pending |
| P1-270 | Model for D7: one event in three formats | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 9 | Under testing |
| P1-271 | Script for D7 and catalogue entries MF-132 to MF-134 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 9.4 | Under testing |
| P1-272 | Scene and motion specification for D7 | M3c | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 9.6 | Under testing |
| P1-273 | Wire D7 | M3c | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 9.8 | Under testing |
| P1-274 | Property tests for D7 and MF-132 to MF-134 | M3c | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 9.6 | In progress |
| P1-275 | SME gate for D7 | M3c | Fintech SME Reviewer | Fable 5.2 | medium | 4.7 h | 10 | Pending |
| P1-276 | Compliance wording review of D7 | M3c | Security and Compliance Reviewer | Opus 5.5 | medium | 4.3 h | 10.2 | Pending |
| P1-277 | Accessibility pass on D7 | M3c | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 10 | Pending |
| P1-289 | Scene and motion specification of the router parts | M3a | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 8 | Under testing |
| P1-290 | NEP-18 rule 3b in the player and in `sdc check` | M3a | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 8.3 | Under testing |
| P1-291 | The router parts in the two disaster recovery models | M3a | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 9.3 | Under testing |
| P1-292 | Script and wiring of G3 and G4 with the router parts | M3a | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 9.7 | Under testing |
| P1-293 | Tests of G3 and G4 with the router parts | M3a | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 9.9 | Under testing |
| P1-294 | Model for G7: the reconciliation run | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 10 | Pending |
| P1-295 | Script for G7 and catalogue entries MF-135 to MF-138 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 10.4 | Pending |
| P1-296 | Scene and motion specification for G7 | M3c | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 10.6 | Pending |
| P1-297 | Wire G7 | M3c | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 10.8 | Pending |
| P1-298 | Property tests for G7 and MF-135 to MF-138 | M3c | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 10.6 | Pending |
| P1-299 | SME gate for G7 | M3c | Fintech SME Reviewer | Fable 5.2 | medium | 4.7 h | 11 | Pending |
| P1-300 | Compliance wording review of G7 | M3c | Security and Compliance Reviewer | Opus 5.5 | medium | 4.3 h | 11.2 | Pending |
| P1-301 | Accessibility pass on G7 | M3c | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 11 | Pending |
| P1-302 | Design of the cloud view | M3a | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 7.8 | Under testing |
| P1-303 | Cloud services file and its lint | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 2.8 | Under testing |
| P1-304 | Compiled lesson for each cloud in `sdc build` | M3a | Product Engineer | Sonnet 5.5 | high | 7.5 h | 4.2 | Under testing |
| P1-305 | Second line of a box, and room in row 1 | M3a | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 8.7 | Under testing |
| P1-306 | Cloud pages and the cloud control on the site | M3a | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 8.1 | Under testing |
| P1-307 | Pilot content: A1, B3 and E2 on the three clouds | M3a | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 3.2 | Under testing |
| P1-308 | Tests of the cloud view on the pilot | M3a | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 9 | Under testing |
| P1-309 | Accessibility pass on the cloud view | M3a | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 8.9 | Under testing |
| P1-310 | SME gate for the cloud claims of the pilot | M3a | Fintech SME Reviewer | Fable 5.2 | medium | 4.7 h | 3.4 | Under testing |
| P1-311 | Pilot review pack, and stop for the owner | M3a | Product and Team Lead | Fable 5.2 | medium | 4.7 h | 9.2 | Done |
| P1-312 | Cloud rollout: the names-only lessons and the same-design lessons | M3b | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 9.4 | Under testing |
| P1-313 | Cloud rollout: C1 and C2 with their existing runs | M3b | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 9.6 | Under testing |
| P1-314 | Cloud parameters in the outbox and saga models | M3b | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 9.6 | Under testing |
| P1-315 | Cloud rollout: D1, D2 and D3 with their existing runs | M3b | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 10 | Under testing |
| P1-316 | Cloud parameters in the two disaster recovery models | M3b | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 10.3 | Under testing |
| P1-317 | Cloud rollout: G3 and G4 with their existing runs | M3b | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 10.7 | Under testing |
| P1-318 | Tests and accessibility of the cloud rollout | M3b | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 11 | Under testing |
| P1-319 | SME gate for the cloud claims of the rollout | M3b | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 11.1 | Under testing |
| P1-320 | Authoring rule: a new lesson includes the three clouds | M3b | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 9.4 | Under testing |
| P1-321 | Model for G8: a payment service on Kubernetes | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 11 | Pending |
| P1-322 | Script for G8 and catalogue entries MF-139 to MF-143 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 11.4 | Pending |
| P1-323 | Cloud rows for G8 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 11.6 | Pending |
| P1-324 | Scene and motion specification for G8 | M3c | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 11.6 | Pending |
| P1-325 | Wire G8 | M3c | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 11.8 | Pending |
| P1-326 | Property tests for G8 and MF-139 to MF-143 | M3c | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 11.6 | Pending |
| P1-327 | SME gate for G8 and its cloud claims | M3c | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 12.2 | Pending |
| P1-328 | Compliance wording review of G8 | M3c | Security and Compliance Reviewer | Opus 5.5 | medium | 4.3 h | 12.4 | Pending |
| P1-329 | Accessibility pass on G8 | M3c | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 12 | Pending |
| P1-330 | Provider icons on the boxes of the cloud views | M3b | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 11.4 | Under testing |
| P1-331 | Service options with pros and cons in the cloud views | M3b | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 11.8 | Under testing |

### Sub-phase 1d Security curriculum

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-43 | Framework, regulation and methodology notes, and the regulatory change-log page | M2 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 3.3 | Pending |
| P1-44 | Philippine pack: BSP circulars, RA 10173 and AFASA notes | M2 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 3.7 | Pending |
| P1-45 | Map R1 compliance notes to control notes; pin control id lists | M2 | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 6.5 | Pending |
| P1-46 | Scenario matrix rows as typed notes; Security playbook and landscape copy | M3b | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 9.6 | Pending |
| P1-47 | Security playbook page: generated matrix, jurisdiction toggle, print styles | M3b | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 9.8 | Pending |
| P1-48 | Design the threat grammar | M3b | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 2.5 | Pending |
| P1-49 | Threat overlay in the player | M3b | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 5.8 | Pending |
| P1-50 | Models for F7 to F9: threat overlay data, service identity and policy, pipeline provenance | M3b | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 9.6 | Pending |
| P1-51 | Models for F10 to F13: approval workflow, step-up authentication, FAPI flow, incident timeline | M3b | Product Engineer | Sonnet 5.5 | high | 7.5 h | 9.6 | Pending |
| P1-52 | Scripts for F7 to F13, all nine anatomy parts | M3b | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 10.4 | Pending |
| P1-116 | Scenes and motion specifications for F7 to F13 in the threat grammar | M3b | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 10.8 | Pending |
| P1-117 | Wire F7 to F13: bindings, scenarios, faults, golden traces | M3b | Product Engineer | Sonnet 5.5 | medium | 26.2 h | 11.3 | Pending |
| P1-54 | Compliance wording and content-safety review of F7 to F13 and the playbook | M3b | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 11.6 | Pending |
| P1-55 | Control coverage matrix in `sdc graph`; Graphify audit of control links; triage | M3b | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 6.7 | Pending |
| P1-350 | Authoring rules for the four asks of module F | M3a | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 8.2 | Pending |
| P1-351 | Module F page with its entry lesson and groups | M3b | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 8.6 | Pending |
| P1-355 | Knowledge notes for the sources of F14 to F23 | M3b | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 3.5 | Pending |
| P1-352 | Script for F14, the security map, and MF-152 | M3b | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 10.8 | Pending |
| P1-353 | Scene and motion specification for F14 | M3b | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 11 | Pending |
| P1-354 | Wire F14 | M3b | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 11.2 | Pending |
| P1-356 | Models for F15, F16 and F17 | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 10 | Pending |
| P1-357 | Models for F18, F19 and F22 | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 10 | Pending |
| P1-358 | Models for F20, F21 and F23 | M3c | Product Engineer | Sonnet 5.5 | high | 7.5 h | 9.9 | Pending |
| P1-359 | Scripts for F15 to F19 and MF-153 to MF-158 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 11.2 | Pending |
| P1-360 | Scripts for F20 to F23 and MF-159 to MF-164 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 10.8 | Pending |
| P1-361 | Cloud rows for F15, F16 and F17 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 11.6 | Pending |
| P1-362 | Cloud rows for F18, F19 and F22 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 11.6 | Pending |
| P1-363 | Cloud rows for F20, F21 and F23 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 11 | Pending |
| P1-364 | Scenes and motion specifications for F15 to F19 | M3c | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 11.6 | Pending |
| P1-365 | Scenes and motion specifications for F20 to F23 | M3c | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 11 | Pending |
| P1-366 | Wire F15 to F23 | M3c | Product Engineer | Sonnet 5.5 | medium | 33.8 h | 12.1 | Pending |
| P1-367 | Property tests for F15 to F23 and MF-152 to MF-164 | M3c | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 11.5 | Pending |
| P1-368 | SME gate for F15 to F23 and their cloud claims | M3c | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 12.5 | Pending |
| P1-369 | Compliance wording and content-safety review of F15 to F23 | M3c | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 12.9 | Pending |
| P1-370 | Adversarial read of F15 to F23 | M3c | Security Red-Team Reviewer | Fable 5.2 | high | 9.4 h | 13.3 | Pending |
| P1-371 | Accessibility pass on F15 to F23 | M3c | Accessibility Reviewer | Sonnet 5.5 | high | 7.5 h | 12.4 | Pending |

### Sub-phase 1e Transfer flows and race controls

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-127 | Chart of accounts and transfer transition table | M3b | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 5.1 | Pending |
| P1-62 | Model: transfer state machine and rail adapter | M3b | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 5.8 | Pending |
| P1-63 | Model: hot account and seven balance-race controls | M3b | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 6.2 | Pending |
| P1-64 | Scripts for I1 to I5 | M3b | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 6.6 | Pending |
| P1-65 | Scripts for I6 to I9 and B4 | M3b | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 6.6 | Pending |
| P1-66 | Scenes and motion specifications for module I and B4 | M3b | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 7 | Pending |
| P1-67 | Wire module I and B4 lessons | M3b | Product Engineer | Sonnet 5.5 | medium | 37.5 h | 7.8 | Pending |
| P1-68 | Race explorer | M3b | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 6 | Pending |
| P1-120 | Property tests for M3b models and entries | M3b | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 10 | Pending |
| P1-121 | SME gate for M3b lessons | M3b | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 12.2 | Pending |
| P1-70 | Compliance wording review of module I and B4 | M3b | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 8.1 | Pending |
| P1-71 | Accessibility pass on race explorer and M3b lessons | M3b | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 12 | Pending |
| P1-72 | Link catalogue entries in the graph | M3b | Knowledge Curator | Haiku 5.5 | low | 0.9 h | 8.9 | Pending |

### Sub-phase 1f Extension modules and curriculum completion

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-80 | `napkin` crate | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 3.6 | Under testing |
| P1-81 | Guides NM1 to NM4 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 7.1 | Pending |
| P1-82 | Calculator sheets and range bars design | M3c | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 2 | Pending |
| P1-83 | Calculator UI | M3c | Product Engineer | Sonnet 5.5 | high | 7.5 h | 5 | Pending |
| P1-84 | `sdc` check that recomputes worked examples | M3c | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7 | Pending |
| P1-85 | Module J visual grammar | M3c | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 2 | Pending |
| P1-86 | Model: aggregate boundary | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 6.8 | Pending |
| P1-87 | Compare scenarios for J6 and J3 | M3c | Product Engineer | Sonnet 5.5 | high | 7.5 h | 6.8 | Pending |
| P1-88 | Scripts for J1 to J6 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 9.7 | Pending |
| P1-89 | Module J renderers, scenes and wiring | M3c | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 10 | Pending |
| P1-90 | Context and aggregate notes; "by context" map filter | M3c | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 7 | Pending |
| P1-91 | SME gate for module J | M3c | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 10.4 | Pending |
| P1-92 | Model: legacy core, routing facade and cutover | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 6.9 | Pending |
| P1-93 | Model: message translator | M3c | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 6.5 | Pending |
| P1-94 | Parallel-run scenario and diff lane data | M3c | Product Engineer | Sonnet 5.5 | high | 7.5 h | 6.8 | Pending |
| P1-95 | Module K visual grammar | M3c | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 2 | Pending |
| P1-96 | Scripts for K1 to K6 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 9.7 | Pending |
| P1-97 | Module K renderers, scenes and wiring | M3c | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 10.1 | Pending |
| P1-123 | SME gate for module K | M3c | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 10.5 | Pending |
| P1-98 | Compliance wording review of module K | M3c | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 10.6 | Pending |
| P1-135 | Product module template | M3c | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 6.5 | Pending |
| P1-128 | Model: deposit and withdrawal channels (N1, N2) | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 9.3 | Pending |
| P1-129 | Model: recurring payment scheduler (N3) | M3c | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 9.6 | Pending |
| P1-130 | Model: loan (N4) | M3c | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 6.5 | Pending |
| P1-131 | Scripts for N1 to N4 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 10.4 | Pending |
| P1-132 | Scenes and motion specifications for N1 to N4 | M3c | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 10.8 | Pending |
| P1-133 | Wire N1 to N4 | M3c | Product Engineer | Sonnet 5.5 | medium | 15 h | 11.1 | Pending |
| P1-134 | Catalogue entries MF-58 to MF-72 and product notes | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 10.8 | Pending |
| P1-136 | Property tests for module N | M3c | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 11.1 | Pending |
| P1-137 | SME gate for module N | M3c | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 11.5 | Pending |
| P1-138 | Compliance wording review of module N | M3c | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 11.9 | Pending |
| P1-332 | Model for N5: the credit decision | M3c | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 6.9 | Pending |
| P1-333 | Script for N5 and catalogue entries MF-144 to MF-147 | M3c | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 11.2 | Pending |
| P1-334 | Scene and motion specification for N5 | M3c | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 11.4 | Pending |
| P1-335 | Wire N5 | M3c | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 11.6 | Pending |
| P1-336 | Property tests for N5 and MF-144 to MF-147 | M3c | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 11.4 | Pending |
| P1-337 | SME gate for N5 | M3c | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 12 | Pending |
| P1-338 | Compliance wording review of N5 | M3c | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 12.4 | Pending |
| P1-339 | Accessibility pass on N5 | M3c | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 11.8 | Pending |
| P1-340 | Model and fixture for N6: the credit model | M3d | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 18.9 | Pending |
| P1-341 | Python credit module of the reference trainer | M3d | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 19.6 | Pending |
| P1-342 | Script for N6 and catalogue entries MF-148 to MF-151 | M3d | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 20.6 | Pending |
| P1-343 | Python walkthrough for N6 | M3d | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 20.8 | Pending |
| P1-344 | Scene and motion specification for N6 | M3d | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 20.8 | Pending |
| P1-345 | Wire N6 | M3d | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 21 | Pending |
| P1-346 | Property tests for N6 and MF-148 to MF-151 | M3d | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 20.8 | Pending |
| P1-347 | SME gate for N6 | M3d | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 21.4 | Pending |
| P1-348 | Compliance and content-safety review of N6 | M3d | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 21.8 | Pending |
| P1-349 | Accessibility pass on N6 | M3d | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 21.2 | Pending |
| P1-126 | Property tests for M3c models | M3c | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 7.2 | Pending |
| P1-122 | Accessibility pass on J, K, N, calculator and guide template | M3c | Accessibility Reviewer | Sonnet 5.5 | high | 7.5 h | 11.5 | Pending |
| P1-42 | Cheat sheets | M3c | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 12.3 | Pending |
| P1-124 | Translation workflow | M3c | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 6.8 | Pending |
| P1-125 | Translate the R1 lessons | M3c | Technical Writer | Sonnet 5.5 | high | 7.5 h | 7.1 | Pending |

### Sub-phase 1g Financial crime detection: fraud

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-160 | Fraud research pack and source check | M3d | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 16.4 | Pending |
| P1-161 | Specification of the simulated stream and attack deck | M3d | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 17.1 | Pending |
| P1-162 | Design the detection grammar | M3d | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 17.2 | Pending |
| P1-163 | Model stream, decision point, review holds and queue | M3d | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 17.8 | Pending |
| P1-164 | Model versioned rules, event-time windows and feature log | M3d | Product Engineer | Sonnet 5.5 | high | 7.5 h | 17.4 | Pending |
| P1-165 | Model integer scorers and threshold bond | M3d | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 18.5 | Pending |
| P1-166 | Python reference trainer for module Q | M3d | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 19.2 | Pending |
| P1-167 | Model graph features and network signals | M3d | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 18.2 | Pending |
| P1-168 | Model lifecycle, drift and scripted investigator assistant | M3d | Product Engineer | Sonnet 5.5 | high | 7.5 h | 18.8 | Pending |
| P1-169 | Scripts for Q1 to Q4 | M3d | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 18.6 | Pending |
| P1-170 | Scripts for Q5 to Q8 | M3d | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 19.4 | Pending |
| P1-171 | Scripts for Q9 to Q12 | M3d | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 20.2 | Pending |
| P1-172 | Scenes and motion specifications for Q1 to Q12 | M3d | Motion and Visual Designer | Fable 5.2 | high | 18.8 h | 20.6 | Pending |
| P1-173 | Renderers for the detection grammar and outcome meters | M3d | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 17.5 | Pending |
| P1-174 | Connect Q1 to Q12 | M3d | Product Engineer | Sonnet 5.5 | medium | 45 h | 21.2 | Pending |
| P1-175 | Build the Detection bench on Q10 | M3d | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 18.8 | Pending |
| P1-176 | Catalogue entries MF-73 to MF-92 and MF-104 | M3d | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 20.6 | Pending |
| P1-177 | Property tests for the part 1 models | M3d | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 20.9 | Pending |
| P1-178 | SME gate for module Q part 1 | M3d | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 21.6 | Pending |
| P1-179 | Compliance and content-safety review of module Q part 1 | M3d | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 21.6 | Pending |
| P1-180 | Adversarial read of module Q part 1 | M3d | Security Red-Team Reviewer | Fable 5.2 | high | 9.4 h | 22 | Pending |
| P1-181 | Accessibility pass on module Q part 1 | M3d | Accessibility Reviewer | Sonnet 5.5 | high | 7.5 h | 21.5 | Pending |
| P1-196 | Python walkthroughs for the AI lessons | M3d | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 20.6 | Pending |

### Sub-phase 1h Financial crime detection: sanctions and monitoring

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-182 | Research pack for sanctions, monitoring and model hand-over | M3e | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 16.8 | Pending |
| P1-183 | Specification of the screening and monitoring fixtures | M3e | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 17.5 | Pending |
| P1-184 | Model sanctions screening (Q13, Q14) | M3e | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 18.5 | Pending |
| P1-185 | Model the monitoring pipeline (Q15, Q16) | M3e | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 18.2 | Pending |
| P1-186 | Scripts for Q13 to Q16 | M3e | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 19.3 | Pending |
| P1-187 | Scenes and motion specifications for Q13 to Q16 | M3e | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 19.7 | Pending |
| P1-188 | Renderers for part 2 elements and meters | M3e | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 19.9 | Pending |
| P1-189 | Connect Q13 to Q16 | M3e | Product Engineer | Sonnet 5.5 | medium | 15 h | 20.2 | Pending |
| P1-190 | Catalogue entries MF-93 to MF-103 and monitoring notes | M3e | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 19.7 | Pending |
| P1-191 | Property tests for the part 2 models | M3e | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 20 | Pending |
| P1-192 | SME gate for Q13 to Q16 | M3e | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 20.6 | Pending |
| P1-193 | Compliance and content-safety review of Q13 to Q16 | M3e | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 20.6 | Pending |
| P1-194 | Adversarial read of Q13 to Q16 | M3e | Security Red-Team Reviewer | Fable 5.2 | high | 9.4 h | 21 | Pending |
| P1-195 | Accessibility pass on Q13 to Q16 | M3e | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 20.4 | Pending |

### Sub-phase 1i Financial crime detection: identity checks and deepfake defence

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P1-197 | Research pack for identity checks | M3f | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 16.8 | Pending |
| P1-198 | Identity fixtures for Q17 to Q20 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 17.5 | Pending |
| P1-199 | Model: document verification (Q17, Q18) | M3f | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 17.9 | Pending |
| P1-200 | Model: face match and verification session (Q19, Q20) | M3f | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 19.2 | Pending |
| P1-201 | Python evaluation module for face matching (Q19) | M3f | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 19.4 | Pending |
| P1-202 | Python walkthrough for Q19 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 20.2 | Pending |
| P1-203 | Scripts for Q17 to Q20 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 20 | Pending |
| P1-204 | Scenes and motion specifications for Q17 to Q20 | M3f | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 20.4 | Pending |
| P1-205 | Renderers for part 3 elements and identity meters | M3f | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 20.6 | Pending |
| P1-206 | Connect Q17 to Q25 | M3f | Product Engineer | Sonnet 5.5 | medium | 33.8 h | 21.7 | Pending |
| P1-207 | Catalogue entries MF-105 to MF-114 and identity-check notes | M3f | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 20.4 | Pending |
| P1-208 | Property tests for Q17 to Q20 models | M3f | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 20.7 | Pending |
| P1-209 | SME gate for Q17 to Q20 | M3f | Fintech SME Reviewer | Fable 5.2 | high | 9.4 h | 22.1 | Pending |
| P1-210 | Compliance and content-safety review of Q17 to Q20 | M3f | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 22.1 | Pending |
| P1-211 | Adversarial read of Q17 to Q20 | M3f | Security Red-Team Reviewer | Fable 5.2 | high | 9.4 h | 22.5 | Pending |
| P1-212 | Accessibility pass on Q17 to Q20 | M3f | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 21.9 | Pending |
| P1-213 | Research pack for liveness and AI selfie detection | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 17 | Pending |
| P1-214 | Liveness and detector fixtures for Q21 and Q22 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 17.7 | Pending |
| P1-215 | Model: liveness check and AI selfie detection (Q21, Q22) | M3f | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 19.6 | Pending |
| P1-216 | Python evaluation module for AI selfie detection (Q22) | M3f | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 19.6 | Pending |
| P1-217 | Python walkthrough for Q22 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 20.6 | Pending |
| P1-218 | Scripts for Q21 and Q22 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 20.4 | Pending |
| P1-219 | Scenes and motion specifications for Q21 and Q22 | M3f | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 20.6 | Pending |
| P1-220 | Renderers for Q21 and Q22 elements | M3f | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 20.8 | Pending |
| P1-221 | Catalogue entries MF-115 to MF-121 and liveness notes | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 20.6 | Pending |
| P1-222 | Property tests for Q21 and Q22 models | M3f | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 20.8 | Pending |
| P1-223 | SME gate for Q21 and Q22 | M3f | Fintech SME Reviewer | Fable 5.2 | medium | 4.7 h | 21.9 | Pending |
| P1-224 | Compliance and content-safety review of Q21 and Q22 | M3f | Security and Compliance Reviewer | Opus 5.5 | medium | 4.3 h | 21.9 | Pending |
| P1-225 | Adversarial read of Q21 and Q22 | M3f | Security Red-Team Reviewer | Fable 5.2 | high | 9.4 h | 22.3 | Pending |
| P1-226 | Accessibility pass on Q21 and Q22 | M3f | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 21.9 | Pending |
| P1-227 | Research pack for deepfake defence on calls | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 17.2 | Pending |
| P1-228 | Request and call fixtures for Q23 and Q24 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 17.9 | Pending |
| P1-229 | Model: request controls and streaming media check (Q23, Q24) | M3f | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 20 | Pending |
| P1-230 | Python evaluation module for call media checks (Q24) | M3f | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 19.8 | Pending |
| P1-231 | Python walkthrough for Q24 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 21 | Pending |
| P1-232 | Scripts for Q23 and Q24 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 20.8 | Pending |
| P1-233 | Scenes and motion specifications for Q23 and Q24 | M3f | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 21 | Pending |
| P1-234 | Renderers for Q23 and Q24 elements | M3f | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 21.2 | Pending |
| P1-235 | Catalogue entries MF-122 to MF-127 and defence overview | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 21 | Pending |
| P1-236 | Property tests for Q23 and Q24 models | M3f | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 21.2 | Pending |
| P1-237 | SME gate for Q23 and Q24 | M3f | Fintech SME Reviewer | Fable 5.2 | medium | 4.7 h | 22 | Pending |
| P1-238 | Compliance and content-safety review of Q23 and Q24 | M3f | Security and Compliance Reviewer | Opus 5.5 | medium | 4.3 h | 22 | Pending |
| P1-239 | Adversarial read of Q23 and Q24 | M3f | Security Red-Team Reviewer | Fable 5.2 | high | 9.4 h | 22.4 | Pending |
| P1-240 | Accessibility pass on Q23 and Q24 | M3f | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 22 | Pending |
| P1-241 | Research pack and fixtures for Q25 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 17.9 | Pending |
| P1-242 | Model: sign-up decision and graded trust (Q25) | M3f | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 20 | Pending |
| P1-243 | Script for Q25 | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 20.7 | Pending |
| P1-244 | Scene and motion specification for Q25 | M3f | Motion and Visual Designer | Fable 5.2 | medium | 4.7 h | 20.9 | Pending |
| P1-245 | Renderers for Q25 elements | M3f | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 21.1 | Pending |
| P1-246 | Catalogue entries MF-128 to MF-131 and sign-up notes | M3f | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 h | 20.9 | Pending |
| P1-247 | Property tests for the Q25 model | M3f | QA and QE Lead | Sonnet 5.5 | medium | 3.8 h | 21.1 | Pending |
| P1-248 | SME gate for Q25 | M3f | Fintech SME Reviewer | Fable 5.2 | medium | 4.7 h | 22.1 | Pending |
| P1-249 | Compliance and content-safety review of Q25 | M3f | Security and Compliance Reviewer | Opus 5.5 | medium | 4.3 h | 22.2 | Pending |
| P1-250 | Adversarial read of Q25 | M3f | Security Red-Team Reviewer | Fable 5.2 | medium | 4.7 h | 22.4 | Pending |
| P1-251 | Accessibility pass on Q25 | M3f | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 h | 22.2 | Pending |


## Phase 2: design to technology fit


### Sub-phase 2a Taxonomy

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P2-02 | Select the initial technology list and record the lab languages | M4 | Solution Architect | Opus 5.5 | high | 8.6 h | 0.4 | Under testing |
| P2-03 | Create technology and language notes with capability properties | M4 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 0.5 | Pending |
| P2-14 | Security technology and capability notes | M4 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 0.7 | Pending |
| P2-40 | Author runtime-profile notes for JVM, Go, Rust and Node | M4 | Knowledge Curator | Sonnet 5.5 | high | 7.5 h | 7.7 | Pending |
| P2-41 | Independent review of every runtime figure, source and caveat | M4 | Solution Architect | Opus 5.5 | high | 8.6 h | 10.7 | Pending |
| P2-53 | ADR for financial-crime technology categories | M4 | Solution Architect | Opus 5.5 | high | 8.6 h | 17.3 | Pending |
| P2-54 | Technology notes for financial crime and Python | M4 | Knowledge Curator | Sonnet 5.5 | high | 7.5 h | 17.6 | Pending |
| P2-58 | ADR addendum for the identity verification category | M4 | Solution Architect | Opus 5.5 | medium | 4.3 h | 17.5 | Pending |
| P2-63 | Gate check and list update for the cloud infrastructure entries | M4 | Solution Architect | Opus 5.5 | medium | 4.3 h | 0.7 | Pending |

### Sub-phase 2b Fit rubric

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P2-01 | Define the fit rubric | M3b | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 4 | Pending |

### Sub-phase 2c Fit data

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P2-04 | Fit notes: R1 designs against relational and distributed SQL databases | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 7.2 | Pending |
| P2-43 | Fit notes: R1 designs against key-value, document and in-memory stores and caches | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 9.9 | Pending |
| P2-44 | Fit notes: R1 designs against brokers and logs | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 10 | Pending |
| P2-45 | Fit notes: R1 designs against gateways, runtimes and cloud services | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 10.2 | Pending |
| P2-05 | Fit notes: R1 designs against Java and Kotlin and their main frameworks | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 8 | Pending |
| P2-46 | Fit notes: R1 designs against Rust and Go and their main frameworks | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 10.3 | Pending |
| P2-47 | Fit notes: R1 designs against TypeScript on Node and React | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 10.3 | Pending |
| P2-51 | Fit notes: client side of R1 designs against Swift on iOS | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 10.7 | Pending |
| P2-64 | Notes and fit notes for the object stores and the added gateway | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 4.4 | Pending |
| P2-06 | Graphify audit of fit coverage | M4 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 11.6 | Pending |
| P2-07 | Independent review of every "native" and "avoid" rating | M4 | Solution Architect | Opus 5.5 | high | 8.6 h | 11.9 | Pending |
| P2-19 | Fit notes: balance-race controls against listed databases | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 10.9 | Pending |
| P2-20 | Fit notes: ordering, redelivery, dedup and dead-letter behaviour against listed brokers | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 11.1 | Pending |
| P2-49 | Fit notes: recurring scheduler designs against schedulers, job queues and databases | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 11.2 | Pending |
| P2-50 | Fit notes: loan schedule and accrual against databases and the five lab languages | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 11.2 | Pending |
| P2-21 | Independent review of P2-19, P2-20, P2-49 and P2-50 ratings | M4 | Solution Architect | Opus 5.5 | high | 8.6 h | 12 | Pending |
| P2-55 | Fit notes for rules, velocity and feature designs | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 19.8 | Pending |
| P2-56 | Fit notes for model scoring and graph designs | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 19.9 | Pending |
| P2-57 | Fit notes for screening and monitoring designs | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 19.7 | Pending |
| P2-59 | Identity notes and fit notes for document and face checks | M4 | Fintech Domain SME and Content Author | Opus 5.5 | high | 8.6 h | 20.4 | Pending |
| P2-60 | Notes and fit notes for liveness and AI selfies | M4 | Fintech Domain SME and Content Author | Opus 5.5 | medium | 4.3 h | 20.7 | Pending |
| P2-61 | Notes and fit notes for deepfake defence on calls | M4 | Fintech Domain SME and Content Author | Opus 5.5 | medium | 4.3 h | 21 | Pending |
| P2-62 | Fit notes for sign-up decisions, links and limits | M4 | Fintech Domain SME and Content Author | Opus 5.5 | medium | 4.3 h | 21.2 | Pending |
| P2-15 | Security fit notes for the five lab languages and their frameworks | M4 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 7.9 | Pending |
| P2-18 | Security fit notes for Kubernetes and container runtimes | M4 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 10.9 | Pending |
| P2-65 | Security fit notes for F15 to F23 | M4 | Fintech Domain SME and Content Author | Opus 5.5 | medium | 4.3 h | 11.4 | Pending |
| P2-52 | Security fit notes for mobile clients: Swift on iOS and Kotlin on Android | M4 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 11.3 | Pending |
| P2-17 | Independent review of all security fit ratings | M4 | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 12 | Pending |

### Sub-phase 2d "Start from your stack" wizard

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P2-11 | Design the wizard, matrix and route page visuals | M3b | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 5.1 | Pending |
| P2-08 | Fit matrix component | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.3 | Pending |
| P2-09 | "Start from your stack" wizard | M4 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 7.9 | Pending |
| P2-16 | Security profile filter in the wizard and matrix | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 11.4 | Pending |
| P2-42 | Migration-pattern and legacy technology notes; "legacy core" wizard entry | M4 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 12.2 | Pending |
| P2-48 | Accessibility pass on the matrix, wizard, route pages and map | M4 | Accessibility Reviewer | Sonnet 5.5 | high | 7.5 h | 12.2 | Pending |

### Sub-phase 2e Route pages

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P2-10 | Route pages generated per design and technology | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.5 | Pending |

### Sub-phase 2f Map view

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P2-12 | Build-time graph layout in `sdc graph` | M3b | Principal Software Engineer | Sonnet 5.5 | high | 7.5 h | 3.5 | Pending |
| P2-13 | "Explore the map" page | M3b | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 6 | Pending |

## Phase 3: technology to design fit


### Sub-phase 3a Shortlists

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P3-01 | Shortlist pages per design | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 7.6 | Pending |
| P3-03 | Add filter capability properties to technology notes | M4 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 0.7 | Pending |

### Sub-phase 3b Stack comparator

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P3-04 | Comparator page | M4 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 7.9 | Pending |
| P3-05 | Parameterise R1 models by technology behaviour | M4 | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 8 | Pending |
| P3-06 | Compare-mode scenes for three technology pairs | M4 | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 10.9 | Pending |
| P3-27 | Show runtime profiles in the comparator and shortlists | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 11.7 | Pending |

### Sub-phase 3c Constraint filters

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P3-02 | Constraint filters | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 11.5 | Pending |
| P3-29 | Four capability properties for detection techniques and technologies | M4 | Knowledge Curator | Sonnet 5.5 | medium | 3.8 h | 20.8 | Pending |

### Sub-phase 3d Decision record export

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P3-07 | Decision record export | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 9.5 | Pending |
| P3-09 | Security shortlists, profile constraint and export section | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 11.7 | Pending |
| P3-08 | SME and architecture review of Phase 3 rankings and comparator text | M4 | Solution Architect | Opus 5.5 | high | 8.6 h | 12.1 | Pending |

### Sub-phase 3e Decision toolkit

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P3-20 | Write guides TK1 to TK4 and TK6 | M4 | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 8.1 | Pending |
| P3-21 | ADR, quality-scenario and arc42 templates; extend the export | M4 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 10.5 | Pending |
| P3-22 | Quality-scenario builder and ATAM-lite workshop flow | M4 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 11.3 | Pending |
| P3-23 | C4 view component with Mermaid text export | M4 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 12.3 | Pending |
| P3-24 | Design-review checklist generated from the graph | M4 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 11.5 | Pending |
| P3-25 | Design the toolkit pages, forms and export layouts | M4 | Motion and Visual Designer | Fable 5.2 | high | 9.4 h | 11.9 | Pending |
| P3-26 | Architecture and compliance review of templates and checklist wording | M4 | Solution Architect | Opus 5.5 | high | 8.6 h | 12.1 | Pending |
| P3-28 | Accessibility pass on shortlists, comparator, filters, export and toolkit forms | M4 | Accessibility Reviewer | Sonnet 5.5 | high | 7.5 h | 12.3 | Pending |

## Phase 4: best-practice sample code


### Sub-phase 4a Harness

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P4-01 | Reference domain specification for the transfer service | M5 | Solution Architect | Opus 5.5 | xhigh | 17.2 h | 12.8 | Pending |
| P4-02 | Lab template and conventions for five languages | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 13.1 | Pending |
| P4-03 | CI matrix for the five lab languages | M5 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 13.4 | Pending |
| P4-04 | Parity checker for lab event logs | M5 | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 13.4 | Pending |
| P4-17 | Secure coding conventions per language | M5 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 13.5 | Pending |
| P4-19 | Lab CI security scans and SBOM per lab | M5 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 13.7 | Pending |
| P4-27 | Race lab specification and deterministic harness | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 13.5 | Pending |

### Sub-phase 4b First labs

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P4-05 | Java labs: idempotency, ledger, outbox, saga | M5 | Lab Engineer (Java) | Sonnet 5.5 | high | 7.5 h | 13.8 | Pending |
| P4-14 | Kotlin labs: idempotency, ledger, outbox, saga | M5 | Lab Engineer (Kotlin) | Sonnet 5.5 | high | 7.5 h | 13.8 | Pending |
| P4-55 | Rust labs: idempotency, ledger, outbox, saga, with WASM builds | M5 | Lab Engineer (Rust) | Sonnet 5.5 | high | 7.5 h | 13.8 | Pending |
| P4-06 | Go labs: idempotency, ledger, outbox, saga | M5 | Lab Engineer (Go) | Sonnet 5.5 | high | 7.5 h | 13.8 | Pending |
| P4-07 | TypeScript labs: idempotency, ledger, outbox, saga, with Web Worker mode | M5 | Lab Engineer (TypeScript) | Sonnet 5.5 | high | 7.5 h | 13.8 | Pending |
| P4-08 | Expert review of all first labs | M5 | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 14.6 | Pending |
| P4-09 | Security review of first labs | M5 | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 h | 14.4 | Pending |
| P4-28 | Race labs in Java, Kotlin and Go | M5 | Lab Engineer (Java, Kotlin, Go) | Sonnet 5.5 | high | 7.5 h | 13.9 | Pending |
| P4-29 | Race labs in Rust and TypeScript | M5 | Lab Engineer (Rust, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14 | Pending |

### Sub-phase 4c Code viewer

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P4-10 | Code viewer with build-time highlighting | M5 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 4.7 | Pending |
| P4-11 | Step linking between player and code | M5 | Product Engineer | Sonnet 5.5 | high | 7.5 h | 14.1 | Pending |
| P4-12 | In-browser runner for TypeScript and Rust WASM labs | M5 | Senior Front-End Developer | Opus 5.5 | high | 8.6 h | 14.4 | Pending |
| P4-13 | Annotations and pattern explanations for the first labs | M5 | Technical Writer | Sonnet 5.5 | medium | 3.8 h | 14.9 | Pending |
| P4-20 | Runner sandbox hardening and escape tests | M5 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 14.8 | Pending |
| P4-73 | Python view in the code viewer for AI lessons | M5 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 21.3 | Pending |
| P4-84 | Cloud code view in the code viewer | M5 | Senior Front-End Developer | Sonnet 5.5 | medium | 3.8 h | 15.4 | Pending |

### Sub-phase 4d Expansion

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P4-30 | Wallet-to-bank transfer lab | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.9 | Pending |
| P4-32 | Decimal lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 13.8 | Pending |
| P4-56 | React front-end labs: submit, optimistic UI, decimal input | M5 | Lab Engineer (TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.1 | Pending |
| P4-57 | Recurring scheduler lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.1 | Pending |
| P4-58 | Loan schedule lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.1 | Pending |
| P4-59 | React front-end labs for products | M5 | Lab Engineer (TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.6 | Pending |
| P4-31 | Expert review of race, transfer, decimal, scheduler, loan and front-end labs | M5 | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 15.6 | Pending |
| P4-85 | Payment router lab | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.4 | Pending |
| P4-86 | Expert review of the payment router lab | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 14.8 | Pending |
| P4-88 | Reconciliation run lab | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.4 | Pending |
| P4-89 | Expert review of the reconciliation run lab | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 14.8 | Pending |
| P4-90 | Pod lifecycle lab | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.7 | Pending |
| P4-91 | Expert review of the pod lifecycle lab | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 15.1 | Pending |
| P4-92 | Credit decision lab | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.1 | Pending |
| P4-93 | Expert review of the credit decision lab | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 14.5 | Pending |
| P4-94 | Python credit model lab | M5 | Lab Engineer (Python) | Sonnet 5.5 | high | 7.5 h | 19.9 | Pending |
| P4-95 | Expert review of the credit model lab | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 20.3 | Pending |
| P4-96 | Idempotency check lab in a Spring Boot service | M5 | Lab Engineer (Java, Kotlin) | Sonnet 5.5 | high | 7.5 h | 14.1 | Pending |
| P4-97 | Idempotency gateway lab on Spring Cloud Gateway | M5 | Lab Engineer (Java, Kotlin) | Sonnet 5.5 | high | 7.5 h | 14.4 | Pending |
| P4-98 | Setup instruction for the idempotency check | M5 | Technical Writer | Sonnet 5.5 | high | 7.5 h | 14.7 | Pending |
| P4-99 | Expert and security review of the idempotency check labs | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 15.1 | Pending |
| P4-15 | Labs for the remaining R1 designs | After M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 37.5 h | 15.5 | Pending |
| P4-16 | Link labs into the knowledge graph | After M5 | Knowledge Curator | Haiku 5.5 | low | 0.9 h | 15.5 | Pending |
| P4-60 | Swift lab template, toolchain pin and CI cell | After M5 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 15.9 | Pending |
| P4-61 | Swift mobile client labs: submit, offline queue, decimal input | After M5 | Lab Engineer (Swift) | Sonnet 5.5 | high | 7.5 h | 16.2 | Pending |
| P4-63 | Kotlin on Android parity for the mobile client labs | After M5 | Lab Engineer (Kotlin) | Sonnet 5.5 | high | 7.5 h | 16.8 | Pending |
| P4-64 | Financial-crime lab specification and shared fixtures | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 19.6 | Pending |
| P4-65 | Rules and velocity lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 21.4 | Pending |
| P4-66 | Feature and scoring lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 21.4 | Pending |
| P4-67 | Decision and alert queue lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 21.5 | Pending |
| P4-68 | React lab for payee warning and investigator queue | M5 | Lab Engineer (TypeScript) | Sonnet 5.5 | high | 7.5 h | 21.8 | Pending |
| P4-69 | Expert and content-safety review of financial-crime labs | M5 | Application Security Engineer | Opus 5.5 | high | 17.2 h | 22.4 | Pending |
| P4-70 | Python lab template and CI cell for AI labs | M5 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 16.9 | Pending |
| P4-71 | Python training lab for baselines, scorecard and export | M5 | Lab Engineer (Python) | Sonnet 5.5 | high | 7.5 h | 21.5 | Pending |
| P4-72 | Python evaluation and model lifecycle lab | M5 | Lab Engineer (Python) | Sonnet 5.5 | high | 7.5 h | 21.6 | Pending |
| P4-74 | Sanctions screening lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 21.6 | Pending |
| P4-75 | Transaction monitoring lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 21.7 | Pending |
| P4-76 | Identity checks lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 30 h | 22 | Pending |
| P4-77 | Expert and content-safety review of identity lab | M5 | Application Security Engineer | Opus 5.5 | medium | 4.3 h | 22.2 | Pending |
| P4-18 | Secure-coding labs in Java, Rust, Go and TypeScript | M5 | Lab Engineer (Java, Rust, Go, TypeScript) | Sonnet 5.5 | high | 30 h | 14.6 | Pending |
| P4-22 | Secure-coding labs in Kotlin | M5 | Lab Engineer (Kotlin) | Sonnet 5.5 | high | 7.5 h | 14.9 | Pending |
| P4-23 | React front-end security lab | M5 | Lab Engineer (TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.4 | Pending |
| P4-62 | Mobile client security lab in Swift | After M5 | Lab Engineer (Swift) | Sonnet 5.5 | high | 7.5 h | 16.5 | Pending |
| P4-24 | Container hardening lab | M5 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 14.1 | Pending |
| P4-25 | Kubernetes hardening lab | M5 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 14.4 | Pending |
| P4-26 | Expert security review of stack, container and Kubernetes labs | M5 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 15.3 | Pending |
| P4-78 | Cloud lab specification | M5 | Solution Architect | Opus 5.5 | high | 8.6 h | 13.9 | Pending |
| P4-79 | Cloud lab template, tool pins and CI cell | M5 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 14.2 | Pending |
| P4-80 | AWS infrastructure code lab | M5 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 14.5 | Pending |
| P4-81 | Azure infrastructure code lab | M5 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 14.8 | Pending |
| P4-82 | Object store lab in five languages | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.5 | Pending |
| P4-83 | Expert and security review of the cloud labs | M5 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 15.2 | Pending |
| P4-100 | Data access lab | M5 | Lab Engineer (Java) | Sonnet 5.5 | high | 7.5 h | 13.8 | Pending |
| P4-101 | Restore drill lab | M5 | Lab Engineer (Java) | Sonnet 5.5 | high | 7.5 h | 13.8 | Pending |
| P4-102 | Expert and security review of the data access and restore labs | M5 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 14.2 | Pending |
| P4-21 | Link labs to ASVS control notes | M5 | Knowledge Curator | Haiku 5.5 | low | 0.9 h | 14.6 | Pending |
| P4-50 | Guide TK5 and fitness-function labs | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 14.9 | Pending |
| P4-54 | Anti-corruption layer and parallel-run labs | M5 | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 h | 15 | Pending |
| P4-51 | Expert and security review of fitness and modernisation labs | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 15.4 | Pending |
| P4-52 | Benchmark harness for the reference transfer service | M5 | Platform Engineer | Sonnet 5.5 | high | 7.5 h | 15 | Pending |
| P4-53 | Publish measured runtime profiles | M5 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 15.3 | Pending |

## Phase 5: Design Lab


### Sub-phase 5a Composition engine

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P5-01 | ADR and spike for block composition | M3a | Solution Architect | Opus 5.5 | xhigh | 17.2 h | 8.6 | Pending |
| P5-02 | Extract R1 model logic into shared policy components | M3a | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 9.3 | Pending |
| P5-03 | Eleven blocks and `Composite` in `sim-blocks` | M6 | Principal Software Engineer | Opus 5.5 | xhigh | 17.2 h | 12.8 | Pending |
| P5-04 | Load profile generator and bulk run mode | M6 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 13.2 | Pending |
| P5-05 | Composed invariants, SLO evaluator and score card data | M6 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 13.5 | Pending |
| P5-06 | Lab WASM build, Worker host and budget checks | M6 | Platform Engineer | Sonnet 5.5 | medium | 3.8 h | 13.3 | Pending |
| P5-18 | Risk-check policy slot for the Design Lab | M6 | Principal Software Engineer | Opus 5.5 | high | 8.6 h | 18.9 | Pending |

### Sub-phase 5b Lab design and editor

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P5-07 | Design the Design Lab | M6 | Motion and Visual Designer | Fable 5.2 | xhigh | 18.8 h | 12.9 | Pending |
| P5-08 | Canvas editor | M6 | Senior Front-End Developer | Opus 5.5 | xhigh | 17.2 h | 13.6 | Pending |
| P5-09 | Outline editor and run transcript | M6 | Senior Front-End Developer | Sonnet 5.5 | high | 7.5 h | 14.7 | Pending |
| P5-10 | Scenario schema, URL codec, file export and migration | M6 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 13 | Pending |

### Sub-phase 5c Score card and challenges

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P5-11 | Score card and verdict detail | M6 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 14.3 | Pending |
| P5-12 | Challenges DL1 to DL6 | M6 | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | 18.8 h | 14.5 | Pending |
| P5-13 | Challenge library, progress and Markdown export | M6 | Product Engineer | Sonnet 5.5 | medium | 3.8 h | 14.7 | Pending |
| P5-14 | Solution tests across all seeds | M6 | QA and QE Lead | Sonnet 5.5 | high | 7.5 h | 14.9 | Pending |
| P5-19 | Challenge DL7: stop a mule cash-out | M6 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 h | 19.3 | Pending |

### Sub-phase 5d Hardening and release

| ID | Task | Milestone | Owner | Model | Effort | Estimate | Finish by (day) | Status |
|---|---|---|---|---|---|---|---|---|
| P5-15 | Security review of scenario parsing, URL state and the Worker boundary | M6 | Application Security Engineer | Opus 5.5 | high | 8.6 h | 13.3 | Pending |
| P5-17 | Manual accessibility pass on the Design Lab | M6 | Accessibility Reviewer | Sonnet 5.5 | high | 7.5 h | 15.1 | Pending |
| P5-16 | Design Lab go or no-go review | M6 | Product and Team Lead | Fable 5.2 | medium | 4.7 h | 15.3 | Pending |
