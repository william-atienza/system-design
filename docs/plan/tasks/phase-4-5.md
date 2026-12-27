# Phases 4 and 5: code labs and Design Lab

**Status lifecycle.** Every task moves Pending -> In progress -> Under testing -> Done, as defined under "Task status workflow" in the Agent implementation guide. Pending leaves when all dependencies are Done and an agent of the owner persona self-assigns. In progress needs branch `task/<ID>-<slug>` and a linked draft pull request. Under testing starts when the pull request is ready for review. Done follows the merge-queue merge and green post-merge checks. Agents update the Status line here and the GitHub `status:*` label together. "Blocked" is a `needs:*` label, never a status.

Conventions used in every spec below:

- Lab languages are Java, Kotlin, Rust, Go and TypeScript, in that order (owner decision 16). Front-end labs use TypeScript with React. Mobile client labs use Swift for iOS, with Kotlin parity for Android (ADR-008); "the five lab languages" still means the five above. C# is out of scope. Python is used only in the two AI labs of module Q (ADR-011). Only the two cloud labs use OpenTofu configuration (ADR-015). It is not a lab language.
- Lab paths are `labs/<design>/<language>/`, with `<language>` one of `java`, `kotlin`, `rust`, `go`, `typescript`, `react`, `swift`, `python`, `tofu`. `swift` appears only under the `mobile-*` designs. `tofu` appears only under the `cloud-*` designs.
- "Standard checks" means the commands in "Standard acceptance-check commands". `make verify` runs all that apply to the changed paths.
- Lab lockfiles, `.github/` and the lab runner are sensitive paths. They need the product-security gate and two-key approval .

# Phase 4: best-practice sample code

## Sub-phase 4a Harness

Purpose: fix the reference domain, lab template, CI matrix, parity checker and conventions before any lab is written.

### E4.1 Harness and reference domain

Goal: one shared transfer-service domain and one harness that every lab in five languages builds on. Accountable: Solution Architect. Label: `epic:E4.1`.

#### P4-01 · Reference domain specification for the transfer service

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Solution Architect  ·  **Model:** Opus 5.5  ·  **Effort:** xhigh  ·  **Estimate:** 17.2 agent-hours (elapsed about the same); planned finish day 12.8
- **Depends on:** P1-35
- **Goal:** Specify "a small transfer service" once: API, data model and scripted scenarios. Every lab implements this specification and nothing else.
- **Context:** "Phase 4: best-practice sample code"; "Code-lab runner for Phase 4"; "Lab parity rule"; "Trace contract"; "Decimal and rounding problems in ledgers" (design rules); R1 lessons B1, B2, D1, D3 and G1.
- **Scope:** In: API contract, relational schema, chart of accounts, state machine, event-log format, scripted scenarios mapped to simulation scenarios. Out: lab code, templates (P4-02), CI (P4-03), parity tool (P4-04).
- **Deliverables:**
  - `docs/labs/reference-domain.md`: endpoints, error model, idempotency-key rules, transfer states, invariants.
  - `labs/_shared/openapi.yaml`, `labs/_shared/schema.sql`, `labs/_shared/chart-of-accounts.toml`.
  - `labs/_shared/event-log.schema.json`: one JSON Lines event format for all languages.
  - `labs/_shared/scenarios/*.toml`: one scripted scenario per first-lab design, each naming its lesson scenario and seed.
- **Implementation notes:**
  - Amounts are integer minor-unit strings plus a currency code on the wire and in the event log. The schemas reject JSON numbers.
  - Event fields cover exactly the parity fields: kind, actor, transfer reference or idempotency key, state transition, posting account, side, amount, currency.
  - Scenario scripts reuse the fault and seed of the matching R1 golden trace, so parity is possible.
  - Every scenario that moves money ends with a statement export and a reconciliation step, mirroring G1.
  - The specification is language-neutral. It names no framework and no vendor (owner decision 3).
  - The relational schema uses double-entry postings with a database constraint that debits equal credits per transfer.
- **Acceptance checks:**
  - `cargo run -p sdc -- check` passes; scenario files reference existing lesson scenarios and markers.
  - `vale docs/labs && lychee --offline docs/labs` report no error.
  - Manual: each first-lab design (idempotency, ledger, outbox, saga) has one scenario with a named golden trace.
  - Manual: the OpenAPI file validates with the pinned linter in the dev container.
- **Definition of done:**
  - [ ] Specification, schemas and scenarios merged under `docs/labs/` and `labs/_shared/`.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Architecture gate passed; the event-log format is recorded as a versioned contract.
  - [ ] QA gate passed; scenario-to-trace mapping checked by the QA and QE Lead.
  - [ ] Fintech SME Reviewer confirmed postings and state names match lessons B2 and D3.
- **Escalate if:** an R1 trace lacks a field the parity rule needs; raise with the Principal Software Engineer under `needs:arch`. A banking-practice doubt on postings goes to `needs:sme`.
- **Open questions:** The plan names no path for shared lab assets. This spec uses `labs/_shared/` and `docs/labs/`.

#### P4-02 · Lab template and conventions for five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 13.1
- **Depends on:** P4-01
- **Goal:** Give every Lab Engineer a copy-ready project skeleton per language, with one test style and one way to document patterns.
- **Context:** "Phase 4: best-practice sample code"; "Coding standards per language"; "Environment and toolchain pins"; "Code-lab runner for Phase 4"; `docs/standards.md`.
- **Scope:** In: templates for Java, Kotlin, Rust, Go and TypeScript, a React variant, the `labs/Makefile`, conventions document. Out: real lab logic, CI workflows, security conventions (P4-17), race harness (P4-27).
- **Deliverables:**
  - `labs/_template/{java,kotlin,rust,go,typescript,react}/` with build file, lockfile, formatter and linter configuration.
  - `labs/Makefile` exposing `make -C labs test LANG=<language> DESIGN=<design>` and a `BUG=1` mode that runs without the fix.
  - `docs/labs/conventions.md`: layout, naming, test style, pattern documentation, event-log export, `lab.toml` skeleton.
  - `labs/_template/<language>/lab.toml` and `PATTERNS.md` stubs.
- **Implementation notes:**
  - Each lab holds a naive implementation and a fixed one behind one switch. The bug test must fail on naive and pass on fixed.
  - Pins follow the table: JDK 25, Kotlin 2.x on the same JDK, one exact Go and Rust version, TypeScript `strict`.
  - Each lab is a self-contained project with its own lockfile. Rust labs stay outside the root Cargo workspace.
  - Every template exports `build/events.jsonl` in the P4-01 format from a scripted test.
  - A pattern is named only where it removes a real risk. `PATTERNS.md` states the risk beside each pattern.
  - Money helpers follow the per-language rule: `BigDecimal` from strings or `long`, integer minor units in Go, Rust and TypeScript.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=_template` passes for all six template variants.
  - Each template's formatter and linter pass with zero warnings.
  - `make verify` passes on the branch.
  - Manual: a fresh copy of a template builds in the dev container with a frozen install.
- **Definition of done:**
  - [ ] Six template variants and the Makefile merged.
  - [ ] Conventions document merged and linked from `AGENTS.md`.
  - [ ] Peer review by a Lab Engineer or the Product Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval recorded for new lockfiles.
  - [ ] Each new dependency has a dependency issue stating need, licence and maintenance health.
- **Escalate if:** a pinned toolchain cannot build in the dev container after three attempts; label `needs:arch`. Any unclear licence goes to `needs:security`.
- **Open questions:** The plan does not say how the naive and fixed variants are switched. This spec uses one `BUG=1` switch per lab.

#### P4-03 · CI matrix for the five lab languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.4
- **Depends on:** P4-02
- **Goal:** Build and test every lab on every relevant change, with containerised PostgreSQL and a Kafka-compatible broker, fast enough to stay on by default.
- **Context:** "Code-lab runner for Phase 4"; "Environment and toolchain pins"; "S8. Secure development lifecycle and supply chain"; "Quality strategy" (Labs row).
- **Scope:** In: workflow, compose files, caching, path filters, both bug and fix runs. Out: security scans (P4-19), parity job logic (P4-04), benchmark (P4-52).
- **Deliverables:**
  - `.github/workflows/labs.yml`: matrix over design and language.
  - `labs/_shared/compose.yaml`: PostgreSQL and broker, pinned by image digest.
  - `labs/_shared/ci/` helper scripts, checked with `shellcheck`.
  - `docs/labs/ci.md`: how the matrix, filters and caches work.
- **Implementation notes:**
  - Path filters run only the labs whose files, template or shared assets changed. A change under `labs/_shared/` runs everything.
  - Each cell runs twice: `BUG=1` must fail the bug test; the default run must pass. A passing bug run fails the job.
  - Actions are pinned by commit SHA. The token is read-only. No `pull_request_target`.
  - Installs are frozen. Caches key on the lockfile hash and the toolchain pin.
  - Go tests run with `-race`. Recorded test output is saved as an artefact for the site.
- **Acceptance checks:**
  - `actionlint` and `shellcheck` report no finding.
  - The workflow passes on the template labs in all five languages.
  - A deliberately broken fix in a scratch branch turns the matching cell red, and only that cell.
  - Manual: a documentation-only change triggers no lab job.
- **Definition of done:**
  - [ ] Workflow and compose files merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed.
  - [ ] Maintainer agent approved the `.github/` change.
  - [ ] `docs/labs/ci.md` merged.
- **Escalate if:** total matrix time exceeds 20 minutes on a full run; propose sharding options under `needs:arch`. Any need for a secret in pull-request CI goes to `needs:security`.

#### P4-04 · Parity checker for lab event logs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** QA and QE Lead  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.4
- **Depends on:** P4-02, P0-42
- **Goal:** Prove that each lab behaves like its simulation scenario, by comparing the lab's event log with the golden trace.
- **Context:** "Lab parity rule"; "Trace contract"; "Golden trace and schema policy"; "Code-lab runner for Phase 4".
- **Scope:** In: `sdc parity` subcommand, comparison rules, readable diff output, tests. Out: changing traces, lab code, CI wiring beyond one job step.
- **Deliverables:**
  - `crates/sdc/src/parity/` implementing `cargo run -p sdc -- parity labs/<design>/<language>`.
  - `crates/sdc/tests/parity/` with matching and mismatching fixtures.
  - A parity step added to `.github/workflows/labs.yml`.
  - `docs/labs/parity.md`: fields, ordering rule, how to read a failure.
- **Implementation notes:**
  - Compared fields: event kind, actor, transfer reference or idempotency key, state transition, and each posting's account, side, amount and currency.
  - Order is compared per actor, not globally. Timestamps, generated IDs and log text are ignored.
  - Money tolerance is zero. Any extra, missing or different posting fails.
  - Amounts are parsed as minor-unit strings into the `Money` type. A numeric JSON amount is a hard error.
  - The scenario and golden trace are read from the lab's `lab.toml`. A lab without a simulation scenario is skipped with a stated reason.
  - Parsing is bounded in size and line count. Errors are typed enums; no `unwrap` outside tests.
- **Acceptance checks:**
  - `cargo test -p sdc parity` passes, including one fixture per mismatch class.
  - `cargo clippy --workspace --all-targets -- -D warnings` passes.
  - `cargo run -p sdc -- parity labs/_template/java` exits zero against the toy scenario.
  - A fixture with one posting off by one minor unit exits non-zero and names the posting.
- **Definition of done:**
  - [ ] Subcommand, tests and documentation merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Architecture gate consulted if the event-log schema changed.
  - [ ] Maintainer agent approved the workflow change.
  - [ ] Parity step is required in the lab matrix.
- **Escalate if:** a trace event kind has no lab equivalent; propose a mapping under `needs:arch`. Do not loosen the rule locally.

#### P4-17 · Secure coding conventions per language

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Application Security Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 13.5
- **Depends on:** P4-02
- **Goal:** Give every lab one secure-coding rule set per language, wired into the template and the review checklist.
- **Context:** "S5. Security in Phases 2, 3 and 4"; "S6. Security by stack"; "Coding standards per language"; lessons F8, F11 and F12.
- **Scope:** In: conventions for Java, Kotlin, Rust, Go, TypeScript on Node, and React; linter configuration; review checklist. Out: the secure-coding labs themselves (P4-18, P4-22, P4-23); CI scans (P4-19).
- **Deliverables:**
  - `docs/labs/secure-coding.md`, one section per language plus React.
  - Security linter configuration added to `labs/_template/<language>/`: FindSecBugs, detekt rules, `gosec`, ESLint security rules, Clippy lints.
  - `docs/labs/review-checklist.md`, used by P4-08, P4-09, P4-26, P4-31 and P4-51.
- **Implementation notes:**
  - Cover the seven S5 patterns: boundary validation, parameterised queries, object-level authorisation, vault secrets, vetted crypto, constant-time comparison, safe logging.
  - Record the pitfalls in S6 per stack, such as coroutine locks across suspension and ignored Go errors.
  - React rules: no tokens in web storage, no `dangerouslySetInnerHTML`, amounts formatted at the edge only.
  - Cite ASVS chapters by ID only. Never copy text from paid standards. Write "commonly mapped to", never "compliant".
  - Labs use synthetic data and local stub secrets only. No real credential ever appears in a lab.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=_template` still passes with the new linters, for all languages.
  - `vale docs/labs && lychee --offline docs/labs` report no error.
  - A seeded violation per language, in a scratch branch, is caught by the configured linter.
- **Definition of done:**
  - [ ] Conventions and checklist merged; templates updated.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Content-security gate passed by the Security and Compliance Reviewer.
  - [ ] QA gate passed; two-key approval recorded for lockfile changes.
  - [ ] `docs/standards.md` links to the new document.
- **Escalate if:** a required linter has no maintained release for a pinned toolchain; raise a dependency issue and label `needs:arch`.

#### P4-19 · Lab CI security scans and SBOM per lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 13.7
- **Depends on:** P4-03, P0-49
- **Goal:** Run static analysis, dependency scans and secret scans on every lab, and publish one SBOM per lab.
- **Context:** "S8. Secure development lifecycle and supply chain"; "S6. Security by stack"; "S9. Agent-specific controls".
- **Scope:** In: per-language scan jobs, SBOM generation, licence policy for lab dependencies. Out: fixing findings in labs, container scanning (P4-24).
- **Deliverables:**
  - `.github/workflows/labs-security.yml`.
  - `labs/_shared/ci/sbom.sh` and scan configuration files.
  - CycloneDX SBOM per lab, uploaded as a build artefact.
  - A section in `docs/labs/ci.md` on scans and triage.
- **Implementation notes:**
  - Tools follow S6: OWASP Dependency-Check for the JVM, `cargo-audit` and `cargo-deny` for Rust, `govulncheck` and `gosec` for Go, `pnpm audit` for TypeScript.
  - Secret scanning covers lab fixtures. Test credentials use an allow-listed, obviously fake format.
  - Actions are SHA-pinned with a read-only token. Scans need no secret in pull-request CI.
  - An open advisory or a denied licence fails the job. Findings become issues.
  - SBOMs are artefacts, never committed.
- **Acceptance checks:**
  - `actionlint` passes.
  - The workflow is green on the templates in all five languages.
  - A scratch branch with a known-vulnerable dependency fails the scan for that language.
  - A scratch branch with a fake committed key fails the secret scan.
- **Definition of done:**
  - [ ] Workflow merged and required for lab paths.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Product-security gate passed by the Application Security Engineer.
  - [ ] Maintainer agent approved the `.github/` change.
  - [ ] Triage steps documented.
- **Escalate if:** a scanner needs network access to an unlisted origin or an API key; stop and label `needs:security`.

#### P4-27 · Race lab specification and deterministic harness

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 13.5
- **Depends on:** P4-02
- **Goal:** Specify how a concurrent money bug is reproduced deterministically in each language, so race labs never flake.
- **Context:** "Concurrency patterns compared"; "Phase 2 to 4 impact" (Phase 4 labs); catalogue entries MF-10 and MF-16; lessons B3 and B4.
- **Scope:** In: specification, per-language harness helpers, conventions for barriers and latches, deadlock test design. Out: the race labs (P4-28, P4-29).
- **Deliverables:**
  - `docs/labs/race-lab.md`: scenario, schedules, expected outcomes, harness rules per language.
  - `labs/_template/<language>/` test helpers for forced interleavings.
  - `labs/_shared/scenarios/race.toml`: balance 100, two concurrent debits of 80, mapped to the B4 scenario.
- **Implementation notes:**
  - Interleavings are forced with barriers or latches at named points. No test relies on sleeps or repetition.
  - Fix one is a conditional atomic update. Fix two is a row lock or a single writer.
  - The deadlock test forces opposite lock order (MF-16), bounds the wait, then shows the fixed lock-ordering.
  - TypeScript on Node has one thread. Its race is across `await` points on two database connections.
  - Kotlin coroutines never hold a database lock across a suspension point.
  - Exactly one debit must succeed. The final balance and postings are asserted in minor units.
- **Acceptance checks:**
  - Each harness helper has a self-test that passes 100 consecutive runs locally.
  - `make -C labs test LANG=<language> DESIGN=_template` passes for all five languages.
  - `vale docs/labs` reports no error.
- **Definition of done:**
  - [ ] Specification, helpers and scenario merged.
  - [ ] Peer review by the Product Engineer or a Lab Engineer approved.
  - [ ] QA gate passed; the QA and QE Lead confirmed determinism evidence.
  - [ ] Scenario maps to an existing B4 golden trace, or the gap is recorded.
- **Escalate if:** a language cannot force the interleaving without a new dependency; file a dependency issue and label `needs:arch`.
- **Open questions:** B4 ships in M3b. If its golden trace differs from this scenario, the parity mapping needs an architecture decision.

## Sub-phase 4b First labs

Purpose: ship idempotency, ledger, outbox and saga labs in all five languages, plus the race labs, and review them.

### E4.2 First labs

Goal: four designs, five languages, each with a failing bug test, a fix and named patterns. Accountable: Principal Software Engineer. Label: `epic:E4.2`.

#### P4-05 · Java labs: idempotency, ledger, outbox, saga

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.8
- **Depends on:** P4-03
- **Goal:** Deliver the four first labs in Java. Java is the first language, so these labs set the pattern for the other four.
- **Context:** "Phase 4: best-practice sample code"; "Code-lab runner for Phase 4"; "Lab parity rule"; `docs/labs/reference-domain.md`; `docs/labs/conventions.md`; lessons B1, B2, D1, D3, G1.
- **Scope:** In: `labs/{idempotency,ledger,outbox,saga}/java/`. Out: annotations prose (P4-13), step-link maps beyond a stub (P4-11), secure-coding labs (P4-18). One sub-issue per design.
- **Deliverables:**
  - Four projects copied from `labs/_template/java/`, each with naive and fixed code.
  - A failing-first bug test per lab, an event-log export, and `PATTERNS.md`.
  - `lab.toml` per lab naming its scenario and golden trace.
  - Statement export and reconciliation test in every lab that moves money.
- **Implementation notes:**
  - Money is `long` minor units, or `BigDecimal` built from strings and compared with `compareTo`.
  - Transaction boundaries are explicit. No field injection.
  - Patterns come from the plan's list: Repository, Unit of Work, State, Outbox, Process Manager. Name one only where it removes a risk.
  - The idempotency lab stores key, request hash and response in the same transaction as the posting.
  - Keep the key store of the idempotency lab behind one interface. The idempotency check lab (P4-96) uses it again.
  - The outbox lab writes the event in the business transaction. The relay publishes at least once; consumers deduplicate.
  - A money path never swallows an error and never retries without an idempotency key.
- **Acceptance checks:**
  - `make -C labs test LANG=java DESIGN=<design>` passes for all four designs.
  - `make -C labs test LANG=java DESIGN=<design> BUG=1` fails on the bug test only.
  - `cargo run -p sdc -- parity labs/<design>/java` passes for all four.
  - Spotless, Error Prone and SpotBugs with FindSecBugs report no finding.
- **Definition of done:**
  - [ ] Four labs merged and green in the CI matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; lockfile changes approved by the Maintainer agent.
  - [ ] Parity passes and each money lab reconciles its statement.
  - [ ] Each lab is queued for P4-08 and P4-09.
- **Escalate if:** parity fails because the lab and trace disagree on behaviour, not format; label `needs:arch`. Never edit a golden trace to match.

#### P4-14 · Kotlin labs: idempotency, ledger, outbox, saga

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Kotlin)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.8
- **Depends on:** P4-03
- **Goal:** Deliver the same four labs in idiomatic Kotlin on the JVM, matching the Java labs in behaviour.
- **Context:** As P4-05; "Coding standards per language" (Kotlin row); "S6. Security by stack" (Kotlin row).
- **Scope:** In: `labs/{idempotency,ledger,outbox,saga}/kotlin/`. Out: translating Java line by line; secure-coding labs (P4-22). One sub-issue per design.
- **Deliverables:**
  - Four Kotlin projects with naive and fixed code, bug tests and event-log export.
  - `lab.toml` and `PATTERNS.md` per lab.
  - Statement export and reconciliation test per money lab.
- **Implementation notes:**
  - Same money rules as Java. No `!!`. Null handling on money fields is explicit.
  - Keep the key store of the idempotency lab behind one interface. The idempotency check lab (P4-96) uses it again.
  - Coroutines never hold a database lock or transaction across a suspension point.
  - Use sealed types for the transfer and saga states, so `when` is exhaustive.
  - Kotlin 2.x on JDK 25, the same JDK as the Java labs.
  - Behaviour and event log must match the Java lab for the same scenario.
- **Acceptance checks:**
  - `make -C labs test LANG=kotlin DESIGN=<design>` passes for all four designs.
  - The `BUG=1` run fails on the bug test only.
  - `cargo run -p sdc -- parity labs/<design>/kotlin` passes for all four.
  - ktlint and detekt report no finding.
- **Definition of done:**
  - [ ] Four labs merged and green in the CI matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Parity passes; money labs reconcile.
  - [ ] Each lab is queued for P4-08 and P4-09.
- **Escalate if:** an idiomatic coroutine design cannot meet the lock rule; propose two options under `needs:arch`.
- **Open questions:** The dependency is P4-03 only. Starting after the matching Java lab is recommended, not required.

#### P4-55 · Rust labs: idempotency, ledger, outbox, saga, with WASM builds

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Rust)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.8
- **Depends on:** P4-03
- **Goal:** Deliver the four labs in Rust, and build each as WASM so the in-browser runner can execute them.
- **Context:** As P4-05; "Code-lab runner for Phase 4"; "S6. Security by stack" (Rust row); "S7. Threat model of the product" (lab runner row).
- **Scope:** In: `labs/{idempotency,ledger,outbox,saga}/rust/`, native and `wasm32-unknown-unknown` builds. Out: the runner (P4-12); changes to `crates/`. One sub-issue per design.
- **Deliverables:**
  - Four Rust projects outside the root Cargo workspace, each with its own `Cargo.lock`.
  - A storage trait with two back ends: PostgreSQL for CI, in-memory for WASM.
  - Prebuilt WASM artefacts produced at build time, not committed.
  - `lab.toml`, `PATTERNS.md`, event-log export and reconciliation test per lab.
- **Implementation notes:**
  - `#![forbid(unsafe_code)]`. Checked arithmetic on amounts. No `unwrap` or `expect` outside tests.
  - Money is integer minor units in a newtype with a currency code.
  - The WASM build has no network or clock imports. The in-memory store uses ordered maps for deterministic output.
  - The WASM entry point runs the scripted scenario and returns the event log and test results as bytes.
  - Typed error enums on every money path. A panic is a bug, never control flow.
- **Acceptance checks:**
  - `make -C labs test LANG=rust DESIGN=<design>` passes for all four; the `BUG=1` run fails on the bug test only.
  - `cargo run -p sdc -- parity labs/<design>/rust` passes for all four.
  - `cargo fmt -- --check`, `cargo clippy -- -D warnings`, `cargo deny check` and `cargo audit` pass in each lab.
  - Each lab builds for `wasm32-unknown-unknown`; the in-memory run gives the same event log as the PostgreSQL run.
- **Definition of done:**
  - [ ] Four labs merged; native and WASM builds green in CI.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Parity passes; money labs reconcile.
  - [ ] WASM artefact sizes recorded for P4-12.
- **Escalate if:** a database driver cannot be excluded cleanly from the WASM build; label `needs:arch` with two options.
- **Open questions:** The plan sets no size budget for lab WASM. This spec records sizes and leaves the limit to P4-12.

#### P4-06 · Go labs: idempotency, ledger, outbox, saga

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Go)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.8
- **Depends on:** P4-03
- **Goal:** Deliver the same four labs in idiomatic Go, matching the reference behaviour.
- **Context:** As P4-05; "Coding standards per language" (Go row); "S6. Security by stack" (Go row).
- **Scope:** In: `labs/{idempotency,ledger,outbox,saga}/go/`. Out: secure-coding labs (P4-18). One sub-issue per design.
- **Deliverables:**
  - Four Go modules with naive and fixed code, bug tests and event-log export.
  - `lab.toml` and `PATTERNS.md` per lab.
  - Statement export and reconciliation test per money lab.
- **Implementation notes:**
  - Every error is handled. A money path never discards an error.
  - Every database and broker call takes a `context` with a deadline.
  - Money is `int64` minor units in a named type with a currency code. No floats.
  - Tests run with `-race`. Transactions use explicit begin, commit and rollback with deferred rollback.
  - `go.mod` carries the pinned toolchain line. Keep dependencies minimal; prefer the standard library.
- **Acceptance checks:**
  - `make -C labs test LANG=go DESIGN=<design>` passes for all four; the `BUG=1` run fails on the bug test only.
  - `cargo run -p sdc -- parity labs/<design>/go` passes for all four.
  - `gofmt`, `go vet`, `staticcheck` and `gosec` report no finding.
- **Definition of done:**
  - [ ] Four labs merged and green in the CI matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for `go.sum` changes.
  - [ ] Parity passes; money labs reconcile.
  - [ ] Each lab is queued for P4-08 and P4-09.
- **Escalate if:** the race detector reports a race in the fixed code that three attempts do not remove; label `needs:arch`.

#### P4-07 · TypeScript labs: idempotency, ledger, outbox, saga, with Web Worker mode

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.8
- **Depends on:** P4-03
- **Goal:** Deliver the four labs in TypeScript on Node, with an in-memory mode that runs unchanged in a Web Worker.
- **Context:** As P4-05; "Code-lab runner for Phase 4"; "Coding standards per language" (TypeScript rows); "S6. Security by stack" (TypeScript row).
- **Scope:** In: `labs/{idempotency,ledger,outbox,saga}/typescript/`, Node mode and in-memory mode. Out: the runner (P4-12); React labs (P4-56).
- **Deliverables:**
  - Four TypeScript projects with naive and fixed code, bug tests and event-log export.
  - A store interface with PostgreSQL and in-memory implementations.
  - A precompiled, self-contained worker bundle per lab, built at build time.
  - `lab.toml`, `PATTERNS.md` and reconciliation test per lab.
- **Implementation notes:**
  - `strict` on. No `any`. No `eval`. Money is a minor-unit string or `bigint`, never `number`.
  - The in-memory bundle uses no Node API, no network and no dynamic import.
  - Schema validation rejects JSON numbers for amounts at the API boundary (MF-46).
  - Install scripts are disabled. Installs are frozen from the lab lockfile.
  - The in-memory run and the PostgreSQL run must produce the same event log.
- **Acceptance checks:**
  - `make -C labs test LANG=typescript DESIGN=<design>` passes for all four; the `BUG=1` run fails on the bug test only.
  - `cargo run -p sdc -- parity labs/<design>/typescript` passes for all four.
  - Prettier and ESLint with security rules pass; `pnpm audit --prod` is clean.
  - A test loads each bundle in a worker-like context with no network and gets the expected event log.
- **Definition of done:**
  - [ ] Four labs merged and green in the CI matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Parity passes; money labs reconcile.
  - [ ] Bundle sizes recorded for P4-12.
- **Escalate if:** a dependency needs an install script or a Node-only API in the worker bundle; label `needs:security` or `needs:arch`.

#### P4-08 · Expert review of all first labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** xhigh  ·  **Estimate:** 17.2 agent-hours (elapsed about the same); planned finish day 14.6
- **Depends on:** P4-05, P4-06, P4-07, P4-14, P4-55
- **Goal:** Confirm that all twenty first labs are correct under concurrency and idiomatic in their language, before anything is built on them.
- **Context:** "Phase 4: best-practice sample code"; "Definition of done per phase" (Phase 4); "Concurrency patterns compared"; `docs/labs/review-checklist.md`; lessons B1, B2, D1, D3.
- **Scope:** In: review of four designs in five languages, findings, re-review of fixes, signed record. Out: authoring fixes; security review (P4-09).
- **Deliverables:**
  - `docs/labs/reviews/first-labs-expert-review.md`: one row per lab, verdict, findings, issue links.
  - One issue per finding, labelled with the lab and language.
  - A sign-off comment on this issue.
- **Implementation notes:**
  - Check each bug test truly reproduces the money bug, and fails for the stated reason only.
  - Check isolation level, lock scope, retry safety and idempotency under concurrent duplicates and crash points.
  - Check the outbox relay and saga compensation under redelivery and partial failure.
  - Check idiom: a Kotlin lab must not read as translated Java; Go errors and contexts follow the standard.
  - Check that each named pattern removes a real risk, and that money never touches a float.
  - Cross-language behaviour must match. A difference is a finding unless the conventions allow it.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=<design>` passes for all twenty labs on `main`.
  - `cargo run -p sdc -- parity labs/<design>/<language>` passes for all twenty.
  - Manual: every checklist item is answered for every lab; no open critical or high finding.
- **Definition of done:**
  - [ ] Review record merged; every lab has a verdict.
  - [ ] All critical and high findings fixed and re-reviewed.
  - [ ] Peer review of the record by the Solution Architect approved.
  - [ ] QA and QE Lead confirmed the record against CI results.
  - [ ] Sign-off recorded in the issue.
- **Escalate if:** a finding shows the reference domain or a model is wrong; label `needs:arch` and pause dependent lab tasks.
- **Open questions:** The Principal Software Engineer shares a bot account with lab peer reviewers. This review is a separate signed record, not a pull-request approval.

#### P4-09 · Security review of first labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Security and Compliance Reviewer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 14.4
- **Depends on:** P4-05, P4-06, P4-07, P4-14, P4-55, P4-17
- **Goal:** Confirm the first labs handle input, secrets, licences and supply chain safely, so they can be shown as best practice.
- **Context:** "S5. Security in Phases 2, 3 and 4"; "S6. Security by stack"; "S8. Secure development lifecycle and supply chain"; `docs/labs/secure-coding.md`.
- **Scope:** In: review of twenty labs against the conventions, licence check of all lab dependencies, findings and sign-off. Out: writing fixes; runner sandbox (P4-20).
- **Deliverables:**
  - `docs/labs/reviews/first-labs-security-review.md`: per-lab verdict, findings, licence table.
  - One issue per finding, labelled `needs:security` where urgent.
  - Sign-off comment on this issue.
- **Implementation notes:**
  - Check boundary validation of amounts, parameterised queries, and safe logging in every lab.
  - Check no secret, token or realistic card number exists in code, fixtures, logs or recorded test output.
  - Check each dependency has a dependency issue, an allowed licence and a healthy maintenance record.
  - Check lockfiles are frozen and image references use digests.
  - Use "commonly mapped to" for any control reference. Never state compliance.
- **Acceptance checks:**
  - The lab security workflow from P4-19 is green for all twenty labs, if P4-19 is merged.
  - `cargo deny check` and `pnpm audit --prod` pass in the Rust and TypeScript labs.
  - Manual: checklist complete for every lab; no open critical or high finding.
- **Definition of done:**
  - [ ] Review record merged with a licence table.
  - [ ] All critical and high findings fixed and verified.
  - [ ] Peer review by the Application Security Engineer approved.
  - [ ] Content-security gate sign-off recorded in the issue.
- **Escalate if:** a leaked secret or a suspected injection is found; stop, label `needs:security`, and do not quote the secret.
- **Open questions:** P4-19 is not a listed dependency. If it is not merged, the reviewer runs the scanners locally and records the output.

### E4.3 Race labs

Goal: reproduce the double debit and the deadlock deterministically in all five languages, with two fixes. Accountable: Principal Software Engineer. Label: `epic:E4.3`.

#### P4-28 · Race labs in Java, Kotlin and Go

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Go)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.9
- **Depends on:** P4-27, P4-03
- **Goal:** Ship race labs in three languages: a failing concurrent test, two fixes and a deadlock test with the lock-ordering fix.
- **Context:** `docs/labs/race-lab.md`; "Concurrency patterns compared"; "Phase 2 to 4 impact" (Phase 4 labs); MF-10, MF-16; lessons B3, B4.
- **Scope:** In: `labs/race/{java,kotlin,go}/`. Out: other concurrency patterns in the table; harness changes. One sub-issue per language.
- **Deliverables:**
  - Three projects with naive code, fix one and fix two.
  - Tests: double debit reproduced, each fix proven, deadlock reproduced, lock ordering proven.
  - `lab.toml`, `PATTERNS.md` and event-log export per lab.
- **Implementation notes:**
  - Scenario: balance 100, two concurrent debits of 80. Exactly one succeeds.
  - Use the P4-27 barriers and latches. No sleeps. No "run it many times" tests.
  - Fix one is `UPDATE ... WHERE balance >= x` with a rows-affected check. Fix two is a row lock or single writer.
  - The deadlock test locks accounts in opposite order, with a bounded wait. The fix locks in a fixed account order.
  - Kotlin holds no lock across a suspension point. Go tests run with `-race` and context deadlines.
  - Assertions compare balances and postings in minor units.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=race` passes for Java, Kotlin and Go.
  - The `BUG=1` run fails on the double-debit and deadlock tests only.
  - Each test suite passes 50 consecutive CI-equivalent runs locally.
  - `cargo run -p sdc -- parity labs/race/<language>` passes where a B4 scenario is mapped.
- **Definition of done:**
  - [ ] Three labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Determinism evidence pasted in the pull request.
  - [ ] Labs queued for P4-31.
- **Escalate if:** a test flakes even once in 50 runs after three fixes; label `needs:arch` and attach the schedule.

#### P4-29 · Race labs in Rust and TypeScript

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Rust, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14
- **Depends on:** P4-27, P4-03
- **Goal:** Ship the same race lab content in Rust and TypeScript.
- **Context:** As P4-28.
- **Scope:** In: `labs/race/{rust,typescript}/`. Out: in-browser execution of race labs; harness changes. One sub-issue per language.
- **Deliverables:**
  - Two projects with naive code, fix one and fix two.
  - Double-debit, fix, deadlock and lock-ordering tests.
  - `lab.toml`, `PATTERNS.md` and event-log export per lab.
- **Implementation notes:**
  - Same scenario and fixes as P4-28. Behaviour and event log must match the other languages.
  - Rust: the race is in the database, not in memory. Two connections are driven to the forced interleaving.
  - TypeScript: one thread; the race crosses `await` points on two connections, sequenced by the harness.
  - Rust uses checked arithmetic and typed errors. TypeScript keeps amounts as strings or `bigint`.
  - No sleeps and no timing assumptions in any test.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=race` passes for Rust and TypeScript.
  - The `BUG=1` run fails on the double-debit and deadlock tests only.
  - Each suite passes 50 consecutive runs locally.
  - `cargo run -p sdc -- parity labs/race/<language>` passes where a B4 scenario is mapped.
- **Definition of done:**
  - [ ] Two labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Determinism evidence pasted in the pull request.
  - [ ] Labs queued for P4-31.
- **Escalate if:** the Rust or Node driver cannot hold two transactions open as the harness needs; label `needs:arch`.

## Sub-phase 4c Code viewer

Purpose: show lab code in the app, linked step by step to the animation, and run it safely in the browser where cheap.

### E4.4 In-app code viewer and runner

Goal: an accessible code viewer, step linking, a sandboxed runner and the annotations that explain each lab. Accountable: Senior Front-End Developer. Label: `epic:E4.4`.

#### P4-10 · Code viewer with build-time highlighting

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Senior Front-End Developer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 4.7
- **Depends on:** P0-30
- **Goal:** Show lab source in the site with highlighting, annotations and language tabs, readable by keyboard and screen reader.
- **Context:** "Code-lab runner for Phase 4"; "S8" (meta CSP rules); "Reduced motion, keyboard and screen readers"; "Performance budget".
- **Scope:** In: viewer component, build-time highlighting, annotation rendering, language tabs, line focus, recorded test output panel. Out: step linking (P4-11), runner (P4-12), annotation text (P4-13).
- **Deliverables:**
  - `packages/site/src/components/code-viewer/`.
  - A build step that reads `labs/<design>/<language>/` and emits highlighted static HTML.
  - A lab route template, with a link to open the lab in a cloud dev environment.
  - Playwright and axe tests under `packages/site/tests/`.
- **Implementation notes:**
  - Highlighting runs at build time. Output uses classes and CSS variables; no inline style and no `style=` attribute.
  - The page ships zero JavaScript for static viewing. Tabs and line focus hydrate only on interaction.
  - Tabs follow the ARIA tabs pattern. Each code line is addressable; focused ranges are announced.
  - Colour never carries meaning alone. Both themes meet contrast.
  - Lab code is rendered as text. Nothing from a lab file is injected as markup.
  - The highlighter is a build-only dependency and needs a dependency issue.
- **Acceptance checks:**
  - `pnpm -r typecheck && pnpm -r lint` pass.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - `pnpm e2e` passes, including axe checks in both themes.
  - `pnpm budget:size` shows no growth on lesson pages.
- **Definition of done:**
  - [ ] Viewer and lab route merged.
  - [ ] Peer review by the Platform Engineer or Principal Software Engineer approved.
  - [ ] QA gate and accessibility gate passed.
  - [ ] Product-security gate passed for the new dependency.
  - [ ] Design gate passed for the viewer's tokens and layout.
- **Escalate if:** the highlighter cannot emit class-based output without inline styles; label `needs:arch`.

#### P4-11 · Step linking between player and code

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Product Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.1
- **Depends on:** P4-10, P4-05
- **Goal:** As the animation steps, the viewer highlights the code lines that implement that step, in the selected language.
- **Context:** "Code-lab runner for Phase 4" (step linking); "Trace contract" (markers); "Embed contract"; `docs/labs/conventions.md`.
- **Scope:** In: `lab.toml` schema for marker-to-lines maps, `sdc` validation, viewer highlight sync, maps for the Java first labs. Out: maps for other languages (their lab tasks or P4-13 follow-ups).
- **Deliverables:**
  - `lab.toml` types in `crates/lesson-schema/`, with JSON Schema emit.
  - Validation in `crates/sdc/`: marker exists, file exists, line range is in bounds.
  - Sync code in `packages/site/src/components/code-viewer/`.
  - Completed `lab.toml` maps for `labs/{idempotency,ledger,outbox,saga}/java/`.
- **Implementation notes:**
  - The viewer listens to the player's public step event. It adds no new player API unless the architecture gate approves.
  - A marker may map to several ranges. A step with no map clears the highlight.
  - The highlight is announced politely to screen readers, and never steals focus.
  - Reduced motion: no scroll animation; the range is scrolled into view instantly.
  - `sdc check` fails when a mapped range drifts out of bounds after a code change.
  - No timers run while the player is paused.
- **Acceptance checks:**
  - `cargo test -p lesson-schema && cargo test -p sdc` pass.
  - `cargo run -p sdc -- check` passes; a fixture with a missing marker fails.
  - `pnpm -r test && pnpm e2e` pass, with a test that steps the player and asserts the highlighted lines.
  - `pnpm budget:perf` passes on a lesson page with the viewer open.
- **Definition of done:**
  - [ ] Schema, validation and sync merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Architecture gate passed for the schema addition.
  - [ ] QA gate and accessibility gate passed.
  - [ ] Authoring guide explains how to write a map.
- **Escalate if:** linking needs a change to the public player API; label `needs:arch` before coding it.
- **Open questions:** Line ranges break when code moves. Region markers in comments may be more robust; raise with the Solution Architect.

#### P4-12 · In-browser runner for TypeScript and Rust WASM labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Senior Front-End Developer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 14.4
- **Depends on:** P4-07, P4-10, P4-55
- **Goal:** Let a learner run a TypeScript or Rust lab in the browser, isolated from the page, the network and the service worker.
- **Context:** "Code-lab runner for Phase 4"; "S7. Threat model of the product" (lab runner row); "S8" (meta CSP); "Performance budget".
- **Scope:** In: sandboxed iframe, worker host, message protocol, result panel, limits. Out: editable code, Java, Kotlin and Go execution, hardening tests (P4-20).
- **Deliverables:**
  - `packages/site/src/lab-runner/`: host component, iframe document, worker bootstrap.
  - Build step that packages the precompiled bundles from P4-07 and P4-55.
  - Unit and Playwright tests.
  - A threat-model update note for P0-79.
- **Implementation notes:**
  - The iframe uses `sandbox="allow-scripts"`, so its origin is opaque. It cannot reach storage or the service worker.
  - The iframe's CSP sets `connect-src 'none'` and `worker-src blob:`. WASM labs add `'wasm-unsafe-eval'` there only.
  - The parent fetches the hashed bundle, checks it against the build manifest, and passes bytes by `postMessage`.
  - The iframe starts the worker from a blob URL. No `eval`. Code is read-only in release 1.
  - Messages are a small versioned schema. The parent validates every message and renders results as text only.
  - The host kills the worker at a time limit and caps output size. Runner assets load only on user action.
- **Acceptance checks:**
  - `pnpm -r typecheck && pnpm -r lint && pnpm -r test` pass.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - `pnpm e2e` passes: each first lab runs in the browser and shows the recorded-equivalent result.
  - `pnpm budget:size && pnpm budget:perf` pass; lesson pages do not grow.
- **Definition of done:**
  - [ ] Runner merged behind the lab route.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA, accessibility and product-security gates passed.
  - [ ] Maintainer agent approved the runner and CSP changes.
  - [ ] Threat model note filed for the milestone review.
- **Escalate if:** the meta CSP cannot express the sandbox rules on GitHub Pages; stop and label `needs:security` with options.
- **Open questions:** The task text says "sandboxed in a worker". The plan's runner section requires an opaque-origin iframe that hosts the worker; this spec follows that.

#### P4-13 · Annotations and pattern explanations for the first labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Technical Writer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 14.9
- **Depends on:** P4-08
- **Goal:** Explain each first lab in plain words: what the bug is, where the fix is, and why each pattern is there.
- **Context:** "Phase 4: best-practice sample code"; "Lesson anatomy"; "Coding standards per language" (TOML and Markdown row); `docs/labs/conventions.md`.
- **Scope:** In: annotations and `PATTERNS.md` text for four designs in five languages. Out: code changes beyond comments; new patterns.
- **Deliverables:**
  - Annotation files beside each lab, in the format the P4-10 viewer reads.
  - Final `PATTERNS.md` for each of the twenty labs.
  - Remaining `lab.toml` step-link maps for Kotlin, Rust, Go and TypeScript.
- **Implementation notes:**
  - Sentences under 25 words. Plain English. One idea per annotation.
  - Each annotation names the failure ID it prevents and links to the lesson that teaches it.
  - Each pattern note states the risk it removes. No pattern is praised in general terms.
  - Money examples use minor-unit strings plus a currency code, as in lessons.
  - No raw HTML. No compliance claim; "commonly mapped to" only.
  - Shared wording across languages stays identical, so the tabs compare cleanly.
- **Acceptance checks:**
  - `cargo run -p sdc -- check` passes, including all `lab.toml` maps.
  - `vale . && lychee --offline .` report no error-level finding.
  - `pnpm --filter site build` passes and every annotation renders.
  - Manual: every first lab has at least one annotation per bug, fix and pattern.
- **Definition of done:**
  - [ ] Annotations, pattern notes and maps merged.
  - [ ] Peer review by the Product and Team Lead or Motion and Visual Designer approved.
  - [ ] Principal Software Engineer confirmed technical accuracy.
  - [ ] SME gate passed; content status set to `sme-reviewed` or badged.
  - [ ] QA gate passed.
- **Escalate if:** an annotation needs a banking claim not in a lesson; label `needs:sme` and mark it "unreviewed".

#### P4-20 · Runner sandbox hardening and escape tests

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Application Security Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 14.8
- **Depends on:** P4-12
- **Goal:** Prove with tests that lab code cannot reach the network, the page, storage or the service worker, and cannot exhaust the browser.
- **Context:** "S7. Threat model of the product"; "S8"; "Quality strategy" (Security row); milestone M5 exit gate.
- **Scope:** In: hostile test bundles, escape tests, resource-limit tests, hardening fixes, threat-model update. Out: new runner features.
- **Deliverables:**
  - `packages/site/tests/runner-sandbox/`: Playwright escape and limit tests.
  - Hostile fixture bundles under the test directory, never shipped.
  - Hardening changes in `packages/site/src/lab-runner/`.
  - Updated runner section in the threat model under `docs/`.
- **Implementation notes:**
  - Tests attempt `fetch`, WebSocket, image beacons, navigation, `window.parent` access, storage, cookies and service-worker registration. All must fail.
  - Tests send forged and oversized messages. The parent must reject them.
  - Tests run an infinite loop and a memory bomb. The host must terminate within the limit and stay responsive.
  - Bundles are verified against the build manifest before use. A tampered bundle is refused.
  - Document known gaps honestly, such as limits of a meta-tag CSP.
- **Acceptance checks:**
  - `pnpm e2e` passes with the sandbox suite in all supported browsers.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - Removing one sandbox control in a scratch branch turns at least one test red.
- **Definition of done:**
  - [ ] Escape and limit tests merged and required in CI.
  - [ ] Peer review by the Senior Front-End Developer approved.
  - [ ] Maintainer agent approved runner and CSP changes.
  - [ ] Threat model updated; QA gate passed.
  - [ ] Sign-off recorded for the M5 exit gate.
- **Escalate if:** any escape succeeds and cannot be closed in the session; stop, label `needs:security`, and tell the Maintainer agent.

#### P4-73 · Python view in the code viewer for AI lessons

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Senior Front-End Developer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 21.3
- **Depends on:** P4-10, P4-11, P1-196, P1-202, P1-217, P1-231, P1-343
- **Goal:** Each AI lesson shows its trainer excerpts in the code viewer, linked to lesson steps and labelled as training code. Python never has a run control.
- **Context:** "Financial crime detection (module Q): Python in the AI lessons" (what the learner sees); ADR-011 (rule 3); "Code-lab runner for Phase 4"; P4-10 (viewer); P4-11 (step links); P4-12 (runner); P1-196, P1-202, P1-217 and P1-231 (excerpts).
- **Scope:** In: Python highlighting, the view for Q5 to Q8, Q11, Q12, Q19, Q22 and Q24, step links, the label, and the no-run test. Out: excerpt text, runner features, a Python interpreter, Python for any other lesson.
- **Deliverables:**
  - The Python grammar and view in `packages/site/src/components/code-viewer/`.
  - Step maps for the excerpts, checked by `sdc`.
  - Unit, Playwright and axe tests, including the no-run test.
- **Implementation notes:**
  - Highlight at build time with classes. Use no inline style and add no client script for the static view.
  - Show the label "training code, not serving code" as text next to the language tab. For Q19, Q22 and Q24, add that the code is evaluation only.
  - Read the excerpt from the trainer source through the checked reference. Do not copy the code into the site.
  - The view replaces the static excerpt where M3d or M3f shipped one. The page never shows both.
  - The no-run test searches every Python view for a run control. It also fails if the site ships a Python interpreter.
  - A screen reader hears the label before the code. Colour never carries the meaning alone.
  - Add the step links to the excerpts of P1-343 (N6) also.
- **Acceptance checks:**
  - `pnpm -r typecheck && pnpm -r lint && pnpm -r test` pass.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - `pnpm e2e` passes: step through Q7 and see the mapped lines, the label and no run control.
  - `cargo run -p sdc -- check` passes. A fixture with an excerpt that differs from the source fails.
  - `pnpm budget:size` shows no growth on lesson pages without a Python view.
- **Definition of done:**
  - [ ] View, step maps and tests merged.
  - [ ] Peer review by the Platform Engineer or Principal Software Engineer approved.
  - [ ] QA, accessibility and design gates passed.
  - [ ] Product-security gate passed if the highlighter grammar adds a dependency.
- **Escalate if:** a lesson page goes above its size limit; label `needs:arch`. A request asks for runnable Python in the browser; stop and label `needs:supervisor` (ADR-011 rule 3).
- **Open questions:** P4-12 is not a dependency, so the runner can be absent. Default: the test passes when no runner exists, and it stays in CI to check P4-12 later.

#### P4-84 · Cloud code view in the code viewer

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Senior Front-End Developer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 15.4
- **Depends on:** P4-10, P4-83
- **Goal:** The site shows the cloud lab files with highlighting and the fixed label. A cloud code view never has a run control.
- **Context:** "Cloud code for infrastructure parts" (the label); ADR-015 (rule 8); "Code-lab runner for Phase 4"; P4-10 (viewer); P4-12 (runner); P4-73 (the pattern).
- **Scope:** In: highlighting for OpenTofu files, the label and the no-run test. Also the links from the lab route to the lessons of `lab.toml`. Out: lab text, a lesson change, step links to lesson markers, runner features.
- **Deliverables:**
  - The grammar and the view in `packages/site/src/components/code-viewer/`.
  - Unit, Playwright and axe tests, including the no-run test.
- **Implementation notes:**
  - Highlight at build time with classes. Use no inline style and add no client script for the static view.
  - Show the fixed label as text before the code. Read the text from one source file, not from a copy.
  - A screen reader hears the label before the code. Colour never carries the meaning alone.
  - Show the naive and the hardened variant as two tabs. The naive tab has the text "insecure example".
  - The no-run test searches every cloud code view for a run control. It also fails if the page has a deploy link or a link to a cloud console. The link to the development environment of P4-10 is not a deploy link.
  - Use a grammar that the highlighter of P4-10 already ships, if one exists. A new package needs a dependency issue.
  - Show a lab only if the P4-83 record has a pass for it. A test fails if the site shows a different cloud lab.
  - Show the label on the object store lab also.
  - Change the site build filter of P4-79 to a list of passed labs.
- **Acceptance checks:**
  - `pnpm -r typecheck && pnpm -r lint && pnpm -r test` pass.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - `pnpm e2e` passes: open the AWS lab and see the label, two tabs and no run control.
  - `pnpm budget:size` shows no growth on lesson pages.
- **Definition of done:**
  - [ ] View and tests merged.
  - [ ] Peer review by the Platform Engineer or Principal Software Engineer approved.
  - [ ] QA, accessibility and design gates passed.
  - [ ] Product-security gate passed if the grammar adds a dependency.
- **Escalate if:** a request asks for a deploy button, or for a link that opens a cloud console; stop and label `needs:supervisor` (ADR-015 rule 5).

## Sub-phase 4d Expansion

Purpose: extend the labs to transfers, decimals, products, front ends, secure coding, infrastructure, fitness functions, modernisation and the benchmark.

### E4.5 Design, money and front-end labs

Goal: labs for the money failures that hurt most: unknown outcomes, rounding, schedulers, loans and client-side mistakes. Accountable: Principal Software Engineer. Label: `epic:E4.5`.

#### P4-30 · Wallet-to-bank transfer lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.9
- **Depends on:** P4-01, P4-08
- **Goal:** Show a cash-out that survives a rail that drops responses: no refund-plus-payout, and no transfer stuck in `UNKNOWN`.
- **Context:** "Wallet to bank (cash-out)"; "Phase 2 to 4 impact" (Phase 4 labs); MF-19, MF-25, MF-18; lessons I3, I9, B5, D1, G1.
- **Scope:** In: `labs/transfer/<language>/` for five languages, Java first. Out: a real rail integration; other transfer flows. One sub-issue per language.
- **Deliverables:**
  - A stub rail that drops responses deterministically from a seed.
  - Hold, outbox, status-inquiry worker and reconciliation job in each lab.
  - Bug tests for MF-19 and MF-25; statement export and reconciliation test.
  - `lab.toml`, `PATTERNS.md` and event-log export per lab.
- **Implementation notes:**
  - Never reverse on timeout. Reverse only on a definite reject from the rail or the inquiry.
  - Every state has a deadline. The inquiry worker resolves `UNKNOWN` within a stated, tested window.
  - The hold is placed by conditional update. Postings are appended; the hold is captured or released exactly once.
  - The rail call carries an idempotency key. Retries reuse it.
  - The stub rail's seed and drop plan match the I3 simulation scenario, so parity applies.
  - Java lands first. Other languages copy its behaviour and event log, not its structure.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=transfer` passes for all five languages.
  - The `BUG=1` run fails on the MF-19 and MF-25 tests only.
  - `cargo run -p sdc -- parity labs/transfer/<language>` passes for all five.
  - The reconciliation test reports zero breaks under the fix and a classified break under the bug.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Parity passes; every lab exports and reconciles a statement.
  - [ ] Labs queued for P4-31.
- **Escalate if:** the I3 trace and the reference domain disagree on states; label `needs:arch`. Rail-rule doubts go to `needs:sme`.

#### P4-32 · Decimal lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.8
- **Depends on:** P4-02, P4-03, P4-17, P1-74
- **Goal:** Reproduce the silent decimal bugs in code and fix them with one money type and one rounding policy per language.
- **Context:** "Decimal and rounding problems in ledgers"; MF-46, MF-48, MF-33, MF-47; lesson B7; "Coding standards per language".
- **Scope:** In: `labs/decimal/<language>/` for five languages; MF-47 in Java and Kotlin only. Out: FX, accrual and fee-to-zero entries; UI rounding (P4-56). One sub-issue per language.
- **Deliverables:**
  - Failing tests for MF-46 (float at a boundary), MF-48 (rounding mode mismatch) and MF-33 (remainder allocation).
  - MF-47 tests in Java and Kotlin: constructor from a double, `equals` versus `compareTo`.
  - A small money module per lab with largest-remainder allocation.
  - `lab.toml`, `PATTERNS.md`, event-log export.
- **Implementation notes:**
  - Go, Rust and TypeScript have no standard decimal type. Use integer minor units, or the chosen library through a dependency issue.
  - The MF-46 test parses a JSON number such as 19.99 and shows the lost minor unit. The fix rejects JSON numbers.
  - Each calculation names its rounding mode and rounding point. One documented policy per lab.
  - Property tests assert "sum of parts equals the whole" and "charge plus refund equals zero".
  - Cover exponent classes 0, 2 and 3 with an ISO 4217 exponent table, not a two-decimal assumption.
  - The naive code may use floats. It is fenced in one clearly named module, with a lint exception there only.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=decimal` passes for all five languages.
  - The `BUG=1` run fails on the named MF tests only.
  - `cargo run -p sdc -- parity labs/decimal/<language>` passes against the B7 scenario.
  - Property tests run at least 1,000 cases per property.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Results match the worked numbers in the B7 script.
  - [ ] Labs queued for P4-31.
- **Escalate if:** a lab result differs from a number in the B7 script; label `needs:sme`. A decimal library choice goes to `needs:arch`.
- **Open questions:** The plan says "the chosen decimal library" but names no chooser. This spec assumes one dependency issue per language, decided by the Solution Architect.

#### P4-56 · React front-end labs: submit, optimistic UI, decimal input

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.1
- **Depends on:** P4-07, P4-17
- **Goal:** Show three client-side money bugs in React, each with a failing test and a fix.
- **Context:** "Phase 4: best-practice sample code" (front-end labs); MF-02, MF-30, MF-55; "Coding standards per language" (React row); "S6" (TypeScript row); lessons B1, C2, B7.
- **Scope:** In: `labs/frontend-submit/react/`, `labs/frontend-optimistic/react/`, `labs/frontend-decimal/react/`. Out: token handling (P4-23); product forms (P4-59); in-browser runner support.
- **Deliverables:**
  - Three React projects with naive and fixed components and component tests.
  - A mock transfer API built from the P4-07 in-memory lab.
  - `lab.toml` and `PATTERNS.md` per lab.
- **Implementation notes:**
  - Idempotent submit: mint the key when the screen opens, lock the button, reuse the key on retry. Two taps yield one transfer.
  - Optimistic UI: optimistic state is visibly marked. Server state is the truth and replaces it, including on failure.
  - Decimal input: parse the typed string to minor units once. Format at the edge only. Never parse a display string back.
  - Amounts are strings or `bigint` in state. No `number` arithmetic on money.
  - No `dangerouslySetInnerHTML`. No tokens in web storage. Inputs have labels and error text for assistive technology.
  - The React version is pinned in each lab lockfile.
- **Acceptance checks:**
  - `make -C labs test LANG=react DESIGN=<design>` passes for the three designs.
  - The `BUG=1` run fails on the MF-02, MF-30 and MF-55 tests respectively.
  - Prettier and ESLint with React and security rules pass; `pnpm audit --prod` is clean.
  - Component tests include a keyboard-only path and an axe check.
- **Definition of done:**
  - [ ] Three labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Accessibility Reviewer checked the three forms.
  - [ ] Labs queued for P4-31.
- **Escalate if:** the lab matrix cannot run a React variant with `LANG=react`; label `needs:arch`.
- **Open questions:** The parity rule targets service event logs. Front-end labs are assumed exempt; confirm with the QA and QE Lead.

#### P4-57 · Recurring scheduler lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.1
- **Depends on:** P4-02, P4-03, P4-17, P1-131
- **Goal:** Reproduce the four recurring-payment failures and fix them with a run ledger, calendar-derived due dates and guarded mandate transitions.
- **Context:** "N3 Recurring payments"; "Phase 2 and Phase 4 impact" (module N); MF-63, MF-64, MF-65, MF-66; lesson N3.
- **Scope:** In: `labs/scheduler/<language>/` for five languages. Out: real scheduler products; the set-up form (P4-59). One sub-issue per language.
- **Deliverables:**
  - Failing tests for double execution, missed runs, month-end drift and revocation race.
  - Run ledger, business calendar and mandate store in each lab.
  - `lab.toml`, `PATTERNS.md`, event-log export, statement and reconciliation test.
- **Implementation notes:**
  - The run ledger has a unique key of mandate and due date. A run is claimed by insert; the run key is the idempotency key.
  - Due runs derive from the calendar and the stored anchor day, never from wake-up times.
  - Catch-up after an outage is ordered and rate-limited, and raises a "missed run" signal.
  - Month-end rule is explicit. Tests span several years, including a 29 February anchor.
  - The mandate is re-checked inside the payment transaction. Transitions are guarded on one row.
  - Time is injected through a clock interface. No test reads the wall clock.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=scheduler` passes for all five languages.
  - The `BUG=1` run fails on the four named MF tests only.
  - `cargo run -p sdc -- parity labs/scheduler/<language>` passes against the N3 scenario.
  - The double-execution test uses the P4-27 harness and passes 50 consecutive runs.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Parity passes; statement reconciles.
  - [ ] Labs queued for P4-31.
- **Escalate if:** the N3 script's business-day rule is ambiguous or flagged "(verify with SME)"; label `needs:sme` and keep the rule configurable.

#### P4-58 · Loan schedule lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.1
- **Depends on:** P4-02, P4-03, P4-17, P1-131, P4-32
- **Goal:** Reproduce the four loan-schedule failures and fix them with one allocation function, a typed day-count convention and a balancing final instalment.
- **Context:** "N4 Loans"; "Phase 2 and Phase 4 impact" (module N); MF-68, MF-69, MF-70, MF-71, MF-50; lessons N4 and B7.
- **Scope:** In: `labs/loan/<language>/` for five languages. Out: credit decisions (P4-92), collections, the schedule table UI (P4-59). One sub-issue per language.
- **Deliverables:**
  - Failing tests for allocation order, day-count mismatch, final instalment residue and prepayment.
  - Amortisation, accrual and allocation modules reusing the money module from P4-32.
  - `lab.toml`, `PATTERNS.md`, event-log export, statement and reconciliation test.
- **Implementation notes:**
  - One allocation function serves every channel. The order is stored on the loan.
  - Day-count convention is a typed field on the loan. One accrual routine reads it.
  - The final instalment equals the remaining balance. The closure invariant is exactly zero.
  - Every unscheduled payment re-amortises. The borrower's choice of term or instalment is recorded.
  - Interest accrues at higher precision and rounds once at posting. Rates and amounts are different types.
  - Property tests assert that instalments sum to principal plus interest, in minor units.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=loan` passes for all five languages.
  - The `BUG=1` run fails on the four named MF tests only.
  - `cargo run -p sdc -- parity labs/loan/<language>` passes against the N4 scenario.
  - All five languages produce identical schedules for the shared test vectors.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Schedules match the worked example in the N4 script.
  - [ ] Labs queued for P4-31.
- **Escalate if:** a schedule differs from the N4 script by even one minor unit; label `needs:sme` with the vector.

#### P4-59 · React front-end labs for products

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.6
- **Depends on:** P4-56, P4-58
- **Goal:** Show two product screens done right: a recurring set-up form with a due-date preview, and a repayment table that never computes money.
- **Context:** "Phase 2 and Phase 4 impact" (module N); MF-65, MF-55, MF-70; lessons N3, N4; "Coding standards per language" (React row).
- **Scope:** In: `labs/frontend-recurring/react/` and `labs/frontend-loan-schedule/react/`. Out: scheduler and loan logic, which stay server-side.
- **Deliverables:**
  - Two React projects with naive and fixed components and component tests.
  - Mock APIs backed by the TypeScript scheduler and loan labs.
  - `lab.toml` and `PATTERNS.md` per lab.
- **Implementation notes:**
  - The due-date preview comes from the server's business-day rule. The client does not compute dates itself.
  - The bug test shows a client-side date calculation that drifts at month end.
  - The schedule table renders server-computed strings. It never sums, rounds or recomputes an amount.
  - The bug test shows a client-side total that differs from the server total by a minor unit.
  - Tables use real table markup with headers. Dates and amounts are formatted at the edge with the locale.
  - No tokens in web storage and no `dangerouslySetInnerHTML`.
- **Acceptance checks:**
  - `make -C labs test LANG=react DESIGN=<design>` passes for both designs.
  - The `BUG=1` run fails on the date-drift and recomputed-total tests only.
  - An ESLint rule or test forbids arithmetic on amount fields in the fixed components.
  - Component tests include keyboard and axe checks.
- **Definition of done:**
  - [ ] Two labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Accessibility Reviewer checked the form and the table.
  - [ ] Labs queued for P4-31.
- **Escalate if:** the server labs expose no preview or schedule endpoint; raise it on P4-57 or P4-58 and label `needs:arch`.

#### P4-31 · Expert review of race, transfer, decimal, scheduler, loan and front-end labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** xhigh  ·  **Estimate:** 17.2 agent-hours (elapsed about the same); planned finish day 15.6
- **Depends on:** P4-28, P4-29, P4-30, P4-32, P4-56, P4-57, P4-58, P4-59
- **Goal:** Confirm the expansion labs are correct under concurrency and exact on money, before M5 closes.
- **Context:** "Definition of done per phase" (Phase 4); "Concurrency patterns compared"; "Decimal and rounding problems in ledgers"; `docs/labs/review-checklist.md`; `docs/labs/race-lab.md`.
- **Scope:** In: review of all labs from the eight dependency tasks, findings, re-review, signed record. Out: authoring fixes; security labs (P4-26).
- **Deliverables:**
  - `docs/labs/reviews/expansion-labs-expert-review.md` with one verdict per lab and language.
  - One issue per finding.
  - Sign-off comment on this issue.
- **Implementation notes:**
  - Race labs: confirm determinism, that both fixes hold, and that the deadlock test proves lock ordering.
  - Transfer lab: confirm no reversal on timeout, bounded `UNKNOWN`, and exactly-once hold capture.
  - Decimal and loan labs: recompute sample vectors by hand or with `napkin`; zero tolerance.
  - Scheduler lab: check claim-by-insert under two nodes and restart, and the revocation race.
  - Front-end labs: check that no money arithmetic happens in the browser, and that server truth wins.
  - Check cross-language equality of results and event logs.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=<design>` passes on `main` for every reviewed lab.
  - `cargo run -p sdc -- parity labs/<design>/<language>` passes wherever a scenario is mapped.
  - Manual: checklist complete; no open critical or high finding.
- **Definition of done:**
  - [ ] Review record merged; every lab has a verdict.
  - [ ] Critical and high findings fixed and re-reviewed.
  - [ ] Peer review of the record by the Solution Architect approved.
  - [ ] QA and QE Lead confirmed against CI results.
  - [ ] Sign-off recorded for the M5 exit gate.
- **Escalate if:** a lab contradicts a lesson's stated fix; label `needs:arch` and `needs:sme`, and pause that lab's publication.

#### P4-85 · Payment router lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.4
- **Depends on:** P4-02, P4-03, P4-04, P4-11, P4-17, P1-291
- **Goal:** A reader can read, run and test the 5 parts of the payment router in each lab language.
- **Context:** `docs/plan/research/payment-router-parts.md` ("How to build it", with the Java sketch); the lab template (P4-02); the golden traces of G3 and G4.
- **Scope:** In: `labs/router/<language>/` for Java, Kotlin, Rust, Go and TypeScript, each with its `lab.toml`. Out: a real lease store; a real network; money movement.
- **Deliverables:**
  - Java first: the failing test for the late write without a fence (each region shows 260.00 EUR; the correct balance is 140.00 EUR), then the fence.
  - The other parts in the build order, each with its test: route table, forwarder, lease store client, failover controller.
  - The event log export, and the parity run against G3 `good`, G3 `slow-fenced` and G4 `home-region`.
  - `lab.toml`: the markers `router-timeout`, `lead-sent` and `write-refused`, and the rows of the build table, to lines.
  - The same lab in the four other languages.
- **Implementation notes:**
  - The regions and the lease store are in-memory fakes behind ports. The lease store fake has an atomic compare-and-set.
  - The region saves its epoch in the same transaction as the ledger row.
  - The controller does the steps in this order: compare-and-set, fence, promote, route. If the fence fails, it does not promote.
  - Name the patterns in the code comments: Fencing token and Lease.
  - Use no sleep in a test. Use the fake clock of the lab template.
- **Acceptance checks:**
  - The lab CI matrix: each language passes its tests.
  - The first commit of each language has the failing test, and CI shows it red.
  - The parity checker: no difference for the three runs, in each language.
  - `cargo run -p sdc -- check`: each marker of `lab.toml` has lines that exist.
- **Definition of done:**
  - [ ] Merged, one pull request for each language, Java first.
  - [ ] Secure coding checklist of P4-17 completed.
  - [ ] Status label and this file updated.
- **Escalate if:** the parity checker cannot compare a run with hops of 0 ms: `needs:lead`.

#### P4-86 · Expert review of the payment router lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 14.8
- **Depends on:** P4-85
- **Goal:** The lab is correct under concurrency, and each language reads as its own idiom.
- **Context:** the lab of P4-85; the review checklist of the first labs (P4-08); Kleppmann, "How to do distributed locking" (source S1 of the design record).
- **Scope:** In: review of the five labs; fixes; new tests for each defect. Out: new parts; a real lease store.
- **Deliverables:**
  - A review note for each language, in the pull request.
  - Tests for: 2 controllers at the same time; a controller that stops between the compare-and-set and the fence; a forwarder with an old route; a second `deny` and a second `lead`.
- **Implementation notes:**
  - Find each interleaving in which 2 regions accept a write for one epoch. None must exist.
  - Check that no test depends on real time.
- **Acceptance checks:**
  - The lab CI matrix: pass, with the new tests.
  - The parity checker: no difference.
- **Definition of done:**
  - [ ] Review notes and fixes merged.
  - [ ] Status label and this file updated.
- **Escalate if:** a defect is in a model of P1-291 and not in the lab: `needs:lead`.

#### P4-88 · Reconciliation run lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.4
- **Depends on:** P4-02, P4-03, P4-04, P4-11, P4-17, P1-294
- **Goal:** A reader can read, run and test the parts of a reconciliation design in each lab language.
- **Context:** `docs/plan/research/reconciliation-lesson.md` ("How to build it", with the Java sketch, and "Cases and where each one goes"); the lab template (P4-02); the golden traces of G7; the port of the object store lab (P4-82), if it is merged.
- **Scope:** In: `labs/recon-run/<language>/` for Java, Kotlin, Rust, Go and TypeScript, each with its `lab.toml`. Out: a real bank connection; a parser of a bank file format; a real file transfer; a matcher with rules (the lab of G1 has the matcher); money movement.
- **Deliverables:**
  - Java first: the failing test for a lost receipt with a new file id (the fake bank pays 31 400.00 EUR twice), then File out with one id for each run.
  - The other parts in the build order, each with its test: route table, file intake, calendar, scheduler, break queue.
  - Tests for the cases with no lesson step: a second copy, a file with 2 of 3 lines, a half day, a calendar change, a holiday of the firm only, a statement file for a partner, a new year with statement number 1, a corrected statement with an old number, a corrected payment file after a rejection.
  - The event log export, and the parity run against the G7 runs of the fix: the good day and the week with 3 faults.
  - `lab.toml`: the markers of the fix steps, and the rows of the build table, to lines.
  - The same lab in the four other languages.
- **Implementation notes:**
  - The bank, the file folder, the ledger and the matcher are in-memory fakes behind ports. The fake bank keeps each file id and rejects a second copy.
  - The file register and the sent register have a unique key. A second insert fails, and the code reads the row that exists.
  - The file id is a pure function of the account, the business date, the kind of file and the version. Only a rejection makes a new version.
  - The hash is SHA-256 of the received bytes, before the parse.
  - The intake checks a file in this order: signature (a fake), in the register, complete, next number, opening balance. It gives no line to the matcher before all checks pass.
  - The run list is a pure function of the calendar, the account and a range of dates. The scheduler does not read the time "now" to select a run.
  - A write-off or a match by hand needs the ids of 2 different persons. A write-off posts one ledger entry keyed by the break id.
  - Name the patterns in the code comments: Run ledger, File register, Control total, Idempotent file id.
  - Use no sleep and no system clock in a test. Use the fake clock of the lab template. Amounts are integer minor units.
- **Acceptance checks:**
  - The lab CI matrix: each language passes its tests.
  - The first commit of each language has the failing test, and CI shows it red.
  - The parity checker: no difference for the two runs, in each language.
  - `cargo run -p sdc -- check`: each marker of `lab.toml` has lines that exist.
- **Definition of done:**
  - [ ] Merged, one pull request for each language, Java first.
  - [ ] Secure coding checklist of P4-17 completed.
  - [ ] Status label and this file updated.
- **Escalate if:** the parity checker cannot compare a run with a person's action as a timer, or the port of P4-82 does not fit the file register: `needs:lead`.

#### P4-89 · Expert review of the reconciliation run lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 14.8
- **Depends on:** P4-88
- **Goal:** The lab is correct under concurrency and after a crash, and each language reads as its own idiom.
- **Context:** the lab of P4-88; the review checklist of the first labs (P4-08); the design record ("Failure, copies and state").
- **Scope:** In: review of the five labs; fixes; new tests for each defect. Out: new parts; a real bank connection.
- **Deliverables:**
  - A review note for each language, in the pull request.
  - Tests for: 2 schedulers that claim one run; 2 intakes that get one statement at the same time; statements 19 and 18 that arrive in each order; a File out that stops between the register row and the send; a receipt that arrives after the second send; 2 persons who repair one break.
- **Implementation notes:**
  - Find each interleaving in which a statement reaches the matcher two times, or a file gets 2 ids. None must exist.
  - Check that a crash after the register row and before the send sends the same file at the next start.
  - Check that no test depends on real time, and that no amount is a float.
- **Acceptance checks:**
  - The lab CI matrix: pass, with the new tests.
  - The parity checker: no difference.
- **Definition of done:**
  - [ ] Review notes and fixes merged.
  - [ ] Status label and this file updated.
- **Escalate if:** a defect is in the model of P1-294 and not in the lab: `needs:lead`.

#### P4-90 · Pod lifecycle lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.7
- **Depends on:** P4-02, P4-03, P4-04, P4-11, P4-17, P4-25, P1-321
- **Goal:** A reader can read, run and test a payment service that stops correctly, in each lab language, with manifests that a team can use.
- **Context:** `docs/plan/research/kubernetes-lesson.md` ("How to build it", with the manifest); the lab template (P4-02); the golden traces of G8; `labs/k8s-hardening/manifests/hardened/` (P4-25).
- **Scope:** In: `labs/pod-lifecycle/<language>/` for Java, Kotlin, Rust, Go and TypeScript, each with its `lab.toml`; `labs/pod-lifecycle/manifests/`. Out: a cluster in CI; a cloud account; cluster security (P4-25); a service mesh; money movement.
- **Deliverables:**
  - Java first: the failing test (a kill after the commit, then a retry on a second instance, gives 2 debits), then the payment record with the key in the transaction of the debit.
  - The stop handler and the endpoints `/started`, `/ready` and `/live`, each with its test.
  - `labs/pod-lifecycle/manifests/`: the Deployment, the disruption budget and the autoscaler. They start from the hardened manifests of P4-25.
  - A policy test of the connection rule.
  - The event log export, and the parity run against `week-fix`.
  - `lab.toml`: the markers of the fix steps, and the rows of the build table, to lines.
  - The same lab in the four other languages.
- **Implementation notes:**
  - The key has a unique constraint. A test sends a retry to the second instance while the first attempt is in progress, and gets one debit (MF-13).
  - The kill is a real process kill in a test, not an exception. The database is the container of the lab template.
  - A fake load balancer removes an instance 3 s late, on the fake clock.
  - After the TERM signal, `/ready` is false, and the service starts no new payment. It completes the payments in flight, closes the pool and exits.
  - `/live` never calls the database. A test with a database that answers in 3 s proves it.
  - The policy test reads the manifests: (maximum pods + surge + pods that end) x pool <= connection limit - reserve.
  - Use no sleep and no system clock in a test. Amounts are integer minor units.
  - No cluster runs in CI. The README has the optional commands for a local cluster.
- **Acceptance checks:**
  - The lab CI matrix: each language passes its tests.
  - The first commit of each language has the failing test, and CI shows it red.
  - The manifests pass a strict check against the pinned Kubernetes schema, and the admission tests of P4-25.
  - The parity checker: no difference for `week-fix`, in each language.
  - `cargo run -p sdc -- check`: each marker of `lab.toml` has lines that exist.
- **Definition of done:**
  - [ ] Merged, one pull request for each language, Java first.
  - [ ] Secure coding checklist of P4-17 completed.
  - [ ] Lab queued for P4-26.
  - [ ] Status label and this file updated.
- **Escalate if:** the test harness cannot kill a process and keep the database: `needs:arch`. The parity checker cannot compare a run with a kill: `needs:lead`.

#### P4-91 · Expert review of the pod lifecycle lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 15.1
- **Depends on:** P4-90
- **Goal:** The lab is correct after a kill at each point and during a stop, and each language reads as its own idiom.
- **Context:** the lab of P4-90; the review checklist of the first labs (P4-08); the design record ("The parts").
- **Scope:** In: review of the five labs and the manifests; fixes; new tests for each defect. Out: new parts; cluster security (P4-26).
- **Deliverables:**
  - A review note for each language, in the pull request.
  - Tests for: a kill before the commit; a kill after the commit; a kill after the reply; a TERM signal with 2 payments in flight; a payment longer than the grace period; a retry that arrives while the first attempt is in progress.
- **Implementation notes:**
  - Find each interleaving in which one key gives 2 debits. None must exist.
  - Check that each runtime gets the TERM signal: a shell as the first process of a container can keep it.
  - Check that no test depends on real time, and that no amount is a float.
- **Acceptance checks:**
  - The lab CI matrix: pass, with the new tests.
  - The parity checker: no difference.
- **Definition of done:**
  - [ ] Review notes and fixes merged.
  - [ ] Status label and this file updated.
- **Escalate if:** a defect is in the model of P1-321 and not in the lab: `needs:lead`.

#### P4-92 · Credit decision lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.1
- **Depends on:** P4-02, P4-03, P4-04, P4-17, P4-32, P1-332
- **Goal:** A reader can read, run and test a credit decision service that keeps its evidence, in each lab language.
- **Context:** `docs/plan/research/credit-risk-rating-lesson.md` ("How to build it", with the record sketch); the lab template (P4-02); the golden traces of N5.
- **Scope:** In: `labs/credit-decision/<language>/` for Java, Kotlin, Rust, Go and TypeScript, each with its `lab.toml`. Out: training code; a machine learning library; the loan schedule (P4-58); a real bureau.
- **Deliverables:**
  - Java first: the failing test (2 applications at the same time are approved above the limit), then the reservation in the transaction of the decision.
  - The bureau client with 3 results, the versioned policy, the decision record with its replay, the pay-out guard and the allowance posting, each with its test.
  - The event log export, and the parity run against `quarter-fix`.
  - `lab.toml`: the markers of the fix steps, and the rows of the build table, to lines.
  - The same lab in the four other languages.
- **Implementation notes:**
  - The reservation and the decision are one database transaction.
  - A fake bureau gives each of the 3 results. No decision uses `not-available`.
  - The decision record has no update. A replay gives the same score, result and reasons after a policy change.
  - The posting key is the loan and the rating date. A second run posts nothing.
  - Use a fake clock. Use no sleep and no system clock in a test. Amounts are integer minor units.
- **Acceptance checks:**
  - The lab CI matrix: each language passes its tests.
  - The first commit of each language has the failing test, and CI shows it red.
  - The parity checker: no difference for `quarter-fix`, in each language.
  - `cargo run -p sdc -- check`: each marker of `lab.toml` has lines that exist.
- **Definition of done:**
  - [ ] Merged, one pull request for each language, Java first.
  - [ ] Secure coding checklist of P4-17 completed.
  - [ ] Status label and this file updated.
- **Escalate if:** the parity checker cannot compare a run with `concurrent-pair`: `needs:lead`.

#### P4-93 · Expert review of the credit decision lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 14.5
- **Depends on:** P4-92
- **Goal:** The lab is correct in each order of steps, and each language reads as its own idiom.
- **Context:** the lab of P4-92; the review checklist of the first labs (P4-08); the design record ("The parts").
- **Scope:** In: review of the five labs; fixes; new tests for each defect. Out: new parts; the credit model lab (P4-95).
- **Deliverables:**
  - A review note for each language, in the pull request.
  - Tests for: 3 applications for one limit; a decision that ends while the pay-out starts; a rating run that stops after a posting; a policy change during a referral.
- **Implementation notes:**
  - Find each order of steps with reservations above the limit. None must exist.
  - Check that no code updates a decision record.
  - Check that no test depends on real time, and that no amount is a float.
- **Acceptance checks:**
  - The lab CI matrix: pass, with the new tests.
  - The parity checker: no difference.
- **Definition of done:**
  - [ ] Review notes and fixes merged.
  - [ ] Status label and this file updated.
- **Escalate if:** a defect is in the model of P1-332 and not in the lab: `needs:lead`.

#### P4-94 · Python credit model lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Python)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 19.9
- **Depends on:** P4-64, P4-70, P1-341
- **Goal:** A reader can build the data set, run the gate and make the calibration table, and see each naive test fail first.
- **Context:** `docs/plan/research/ai-credit-rating-lesson.md` ("How to build it"); ADR-011 with its line of 2026-12-26; the Python lab template (P4-70); P4-72 as the pattern; the `credit` module (P1-341).
- **Scope:** In: `labs/credit-model/python/` with its `lab.toml`. Out: a second trainer; a serving service; a deep model; real data; the five lab languages (P4-92 has the decision).
- **Deliverables:**
  - The 3 failing tests: a raw output used as a PD (MF-148), a young loan counted as good (MF-89), and a model with one approval (MF-150).
  - The fix for each one: the calibration table, the data set rule and the gate with 2 approvals.
  - The hash check of the exported tables.
  - `lab.toml`, and a README with the label simulated.
- **Implementation notes:**
  - The failing tests are first, and CI shows them red.
  - The lab calls the trainer package. It is not a second trainer.
  - Read only the committed fixture. Add no package, no notebook and no network call.
  - The tables after the export have integers only.
- **Acceptance checks:**
  - The Python lab cell of P4-70 passes: format, lint, types, tests and table hash.
  - Manual: a changed fixture makes the hash check fail.
- **Definition of done:**
  - [ ] Lab merged, with each failing test and its fix.
  - [ ] Secure coding checklist of P4-17 completed.
  - [ ] Status label and this file updated.
- **Escalate if:** P4-64 is late because of P1-183: `needs:lead`. A new package is necessary: `needs:arch`.

#### P4-95 · Expert review of the credit model lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 20.3
- **Depends on:** P4-94
- **Goal:** The credit model lab is correct, its supply chain does not change, and its text makes no claim on real performance.
- **Context:** the lab of P4-94; the review checklist of the first labs (P4-08); ADR-011; "Content safety rules" of module Q.
- **Scope:** In: review of the Python lab; fixes; new tests for each defect. Out: the other financial-crime labs (P4-69); the credit decision lab (P4-93).
- **Deliverables:**
  - A review note in the pull request.
  - Tests for: a loan of 11 months; a calibration table for a different model; a gate that changes after the search starts.
- **Implementation notes:**
  - Check that no amount and no score is a float after the export.
  - Check that the lockfile did not change.
  - Check that the search code cannot read the test set.
  - Check that the lab has no loader for real data and no claim on a real group.
- **Acceptance checks:**
  - The Python lab cell of P4-70: pass, with the new tests.
- **Definition of done:**
  - [ ] Review note and fixes merged.
  - [ ] Status label and this file updated.
- **Escalate if:** a defect is in the module of P1-341 and not in the lab: `needs:lead`.

#### P4-96 · Idempotency check lab in a Spring Boot service

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.1
- **Depends on:** P4-02, P4-03, P4-05, P4-14, P4-17, P1-38, P1-103
- **Goal:** A reader can read, run and test the idempotency key check of lesson C4 in a Spring Boot service. The lab has an interceptor, then a filter, with a cache and the database constraint.
- **Context:** `docs/plan/research/idempotency-gateway-setup.md` (the record in the cache, parts 1, 2, 4, 5 and 6, "If the cache is down"); the owner request of 2026-12-26 under "Owner decisions"; lessons C4 and B1; the idempotency labs (P4-05, P4-14); the lab template (P4-02).
- **Scope:** In: `labs/idempotency-check/java/` and `labs/idempotency-check/kotlin/`, each with its `lab.toml`. Out: the gateway (P4-97); the instruction text (P4-98); Rust, Go and TypeScript; a second key store in the database; a managed gateway. Two sub-issues: `P4-96.java`, then `P4-96.kotlin`.
- **Deliverables:**
  - The cache port (`claim`, `read`, `complete`, `release`), its in-memory fake with a fake clock, and its adapter.
  - Variant 1: a `HandlerInterceptor` with its registration, for the header, the claim, 409 and the stored reply.
  - The 2 failing tests that show the limits of the interceptor: it cannot make the fingerprint, and it cannot store the reply.
  - Variant 2, the fix: one servlet filter with the claim, 400, 409, 422, the fingerprint and the stored reply.
  - The 10 tests of part 4 of the design record, each with a failing first run on the naive variant.
  - `lab.toml` with the lessons C4 and B1 and the markers of each step. `PATTERNS.md`.
- **Implementation notes:**
  - The claim is one command: set if absent, with an expiry time. A read and then a write is the naive variant.
  - The change to `done` and the release compare the token of the request, in one step.
  - Use the key store and the unique constraint of the idempotency lab. Do not write a second store.
  - The check fails open when the cache does not answer, with a time-out, a circuit breaker and a meter. State the reason in `PATTERNS.md`.
  - The client id in the entry name comes from the authenticated identity. Authentication runs before the check.
  - Validate the key, limit the body and the stored reply, and store no card data.
  - Spring Boot, the cache client and the cache image each come through a dependency issue. The default cache is Valkey.
  - Read the official page for each item that the design record marks "not verified". Put the page and the date in `PATTERNS.md`.
  - Unit tests use the fake and the fake clock. One container test for each cache case uses an expiry time in milliseconds.
  - Kotlin has the same behaviour and the same event log as Java.
- **Acceptance checks:**
  - `make -C labs test LANG=java DESIGN=idempotency-check` and the same for `LANG=kotlin` pass.
  - The `BUG=1` run fails on the bug tests only.
  - `cargo run -p sdc -- parity labs/idempotency-check/<language>` passes against the gateway runs of C4.
  - `cargo run -p sdc -- check`: each marker of `lab.toml` has lines that exist.
- **Definition of done:**
  - [ ] Merged, one pull request for each language, Java first.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Secure coding checklist of P4-17 completed.
  - [ ] Status label and this file updated.
- **Escalate if:** the lab template has no place for a web framework: `needs:arch`. A fact of the design record is wrong in the official documentation: `needs:lead`, and keep the text of the documentation.
- **Open questions:** The parity rule compares service event logs. This spec assumes that the check writes one event for each claim, refusal and stored reply.

#### P4-97 · Idempotency gateway lab on Spring Cloud Gateway

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.4
- **Depends on:** P4-96
- **Goal:** A reader can read, run and test the same check in a gateway that the team runs.
- **Context:** `docs/plan/research/idempotency-gateway-setup.md` (part 3, "Managed gateways"); the lab of P4-96 (the cache port and the tests); lesson C4; "Cloud code for infrastructure parts" (the API gateway part).
- **Scope:** In: `labs/idempotency-gateway/java/` and `labs/idempotency-gateway/kotlin/`, each with its `lab.toml`. Out: a managed gateway; OpenTofu code; rate limits and authorisers (P4-80, P4-81); a second cache port. Two sub-issues: `P4-97.java`, then `P4-97.kotlin`.
- **Deliverables:**
  - A gateway filter factory with the claim, 400, 409, 422 and the stored reply, and a route configuration for the payment routes only.
  - The reactive adapter of the cache port of P4-96.
  - The tests of part 4 again, through the gateway, with a stub payment service that counts its calls.
  - A test that fails when the gateway and the service both do the claim.
  - `lab.toml` with lesson C4. `PATTERNS.md` with the rule "one place for the check".
- **Implementation notes:**
  - Use the WebFlux server of Spring Cloud Gateway. The filter never blocks.
  - The logic before `chain.filter` does the claim. The logic after it writes `done`, or it releases the entry.
  - Set a size limit before the filter keeps a response body.
  - The service behind the gateway has no interceptor and no filter for the check. It keeps the unique constraint.
  - Spring Cloud Gateway comes through a dependency issue.
  - Read the official page for each item that the design record marks "not verified".
- **Acceptance checks:**
  - `make -C labs test LANG=java DESIGN=idempotency-gateway` and the same for `LANG=kotlin` pass.
  - The `BUG=1` run fails on the bug tests only.
  - The stub service counts one call for 2 requests with one key at the same moment.
  - `cargo run -p sdc -- check`: each marker of `lab.toml` has lines that exist.
- **Definition of done:**
  - [ ] Merged, one pull request for each language, Java first.
  - [ ] Peer review by the Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Secure coding checklist of P4-17 completed.
  - [ ] Status label and this file updated.
- **Escalate if:** the filter cannot keep a response body with no blocking call: `needs:arch`, with 2 options.

#### P4-98 · Setup instruction for the idempotency check

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Technical Writer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.7
- **Depends on:** P4-96, P4-97, P4-78
- **Goal:** A learner can set up the interceptor, the filter and the gateway step by step. The learner knows what a managed gateway cannot do.
- **Context:** `docs/plan/research/idempotency-gateway-setup.md` (the full outline); the labs of P4-96 and P4-97; `docs/labs/cloud.md` (P4-78); `docs/authoring-guide.md` (Simplified Technical English); the owner request of 2026-12-26.
- **Scope:** In: `docs/labs/idempotency-check.md`, its page on the site, and the links from C4 and B1. Out: lab code; a change to a lesson step; cloud code; an instruction for Rust, Go or TypeScript.
- **Deliverables:**
  - The instruction in 6 parts: interceptor, filter, gateway, tests, the unique constraint, security and limits.
  - Each step with the file and the lines of the lab that do it.
  - The section "If the cache is down", with the decision and its reason.
  - The managed gateway table for AWS, Azure and Google Cloud. Each cell has the page of the provider and the date of reading.
  - One link from lesson C4 and one from lesson B1 to the page.
- **Implementation notes:**
  - Write no step that the lab does not do. Copy no code into the page: show lines from the lab.
  - Read each provider page again. Write "not verified" in a cell that has no source.
  - Say plainly: the cache is a fast filter, and the database constraint is the guarantee.
  - Say in one sentence why the key is in the header and not in the body.
  - Name the status codes with the draft of the IETF and its version. It is a draft.
  - The text is Simplified Technical English. Sentences have 20 words at most.
- **Acceptance checks:**
  - `vale docs/labs && lychee --offline docs/labs` report no error.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - Manual: a person who follows the steps on a clean copy gets a green test run.
  - Manual: each cell of the managed gateway table has a source and a date, or "not verified".
- **Definition of done:**
  - [ ] Page merged and linked from C4 and B1.
  - [ ] Technical Writer key held by the Product and Team Lead, because the Technical Writer is the author.
  - [ ] Peer review by the Platform Engineer approved for the gateway facts.
  - [ ] Status label and this file updated.
- **Escalate if:** a provider page shows a managed gateway that does the atomic check: `needs:lead`, because the table and lesson C4 change.

#### P4-99 · Expert and security review of the idempotency check labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 15.1
- **Depends on:** P4-96, P4-97, P4-98
- **Goal:** The 2 labs are correct in each order of steps, safe, and equal to their instruction.
- **Context:** the labs of P4-96 and P4-97; the instruction of P4-98; the review checklist of the first labs (P4-08); the design record ("The record in the cache", part 6).
- **Scope:** In: review of the 2 labs in the 2 languages and of the instruction; fixes; new tests for each defect. Out: new parts; the idempotency labs (P4-08, P4-09); the cloud labs (P4-83).
- **Deliverables:**
  - A review note for each lab and language, in the pull request.
  - Tests for: 3 copies at the same moment; a request that ends after its entry expired; a cache that starts again during a payment; a key of a different client.
  - A list of each difference between the instruction and the labs, with the fix.
- **Implementation notes:**
  - Find each order of steps that gives 2 debits. None must exist with the constraint.
  - Find each order of steps that refuses a client for ever. None must exist.
  - Check that no entry has no expiry time, and that no stored reply has card data.
  - Check that the client id never comes from a header that the client sets.
  - Check that no test depends on real time, apart from the container tests with an expiry time in milliseconds.
  - The Application Security Engineer holds the product-security gate.
- **Acceptance checks:**
  - The lab CI matrix: pass, with the new tests.
  - The parity checker: no difference.
- **Definition of done:**
  - [ ] Review notes and fixes merged.
  - [ ] Product-security gate passed by the Application Security Engineer.
  - [ ] Status label and this file updated.
- **Escalate if:** a defect is in the model of P1-38 or in lesson C4 and not in the lab: `needs:lead`.

#### P4-15 · Labs for the remaining R1 designs

- **Status:** Pending
- **Milestone:** After M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 37.5 agent-hours in total (5 sub-issues of 7.5 h; about 15 h elapsed with three agents in parallel); planned finish day 15.5
- **Depends on:** P4-08
- **Goal:** Cover the R1 designs that have no lab yet, in all five languages. This gates no milestone.
- **Context:** "First release slice and its order"; "Phase 4: best-practice sample code"; `docs/labs/conventions.md`; R1 models in `crates/sim-models/`.
- **Scope:** In: labs for R1 designs beyond idempotency, ledger, outbox, saga and race, such as timeouts and retries, isolation, breaker, limiter and reconciliation. Out: non-R1 designs. One sub-issue per language.
- **Deliverables:**
  - `labs/<design>/<language>/` for each remaining R1 design and each of five languages.
  - Bug test, fix, `lab.toml`, `PATTERNS.md` and event-log export per lab.
  - Reconciliation test wherever money moves.
- **Implementation notes:**
  - Java lands first for each design. Other languages match its behaviour and event log.
  - Resilience labs use the Decorator pattern only where it removes a real risk.
  - Rate limiter and breaker labs inject time through a clock interface. No sleeps.
  - A design with no lab-shaped bug, such as A1, gets no lab. Record the reason in the sub-issue.
  - All standing rules apply: minor units, frozen lockfiles, per-language standards.
  - The reconciliation lab is the matcher of G1. Put the matcher behind a port, because the lab of P4-88 uses it.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=<design>` passes; the `BUG=1` run fails on the bug test only.
  - `cargo run -p sdc -- parity labs/<design>/<language>` passes for each lab with a scenario.
  - Language linters and the lab security workflow are green.
- **Definition of done:**
  - [ ] Every remaining R1 design has five labs, or a recorded reason for none.
  - [ ] Peer review by the Principal Software Engineer approved for each sub-issue.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Each lab passed an expert review recorded in a follow-up to P4-08.
- **Escalate if:** it is unclear which R1 designs are in scope; label `needs:lead` with a proposed list.
- **Open questions:** The plan does not list the "remaining R1 designs". The Fable lead should confirm the list before sub-issues are created.

#### P4-16 · Link labs into the knowledge graph

- **Status:** Pending
- **Milestone:** After M5  ·  **Owner:** Knowledge Curator  ·  **Model:** Haiku 5.5  ·  **Effort:** low  ·  **Estimate:** 0.9 agent-hours (elapsed about the same); planned finish day 15.5
- **Depends on:** P4-15, P4-83, P2-64, P0-38
- **Goal:** Make each lab citable evidence on the fit notes it supports, and re-run the graph audit.
- **Context:** "Tooling" (Obsidian, Graphify); "Knowledge pipeline" in "Components and call graph"; fit-note properties; "Content status".
- **Scope:** In: the cloud labs as evidence for the P2-64 fit notes; `evidence` links from fit notes to labs, lab links on design notes, one Graphify audit run and triage. Out: changing any fit level; new fit notes.
- **Deliverables:**
  - Updated frontmatter in `kb/fits/<design>--<technology>.md` and `kb/designs/`.
  - An audit report from `tools/graph-audit`, with findings filed as `kb:audit` issues.
- **Implementation notes:**
  - A lab is evidence only for the language and technology it actually uses.
  - Never raise or lower a `level`. A lab that contradicts a rating becomes a `kb:audit` issue.
  - Links use stable note IDs and repo paths. No external URL is added.
  - Graphify runs in the scheduled session on the maintainer runner, not in pull-request CI.
  - `reviewed_by` and `reviewed_on` change only when a reviewer actually re-reviews the note.
- **Acceptance checks:**
  - `cargo run -p sdc -- check` passes.
  - `cargo run -p sdc -- graph --check` passes: no broken link, orphan or fit edge without evidence.
  - `lychee --offline kb` reports no broken internal link.
  - Manual: the audit report is attached and every finding has an issue.
- **Definition of done:**
  - [ ] Evidence links merged for every lab.
  - [ ] Peer review by the Product and Team Lead or Motion and Visual Designer approved.
  - [ ] SME gate passed for the changed fit notes.
  - [ ] Audit findings triaged; none left unfiled.
- **Escalate if:** a lab contradicts a "native" or "avoid" rating; label `needs:sme` and do not edit the rating.

#### P4-60 · Swift lab template, toolchain pin and CI cell

- **Status:** Pending
- **Milestone:** After M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 15.9
- **Depends on:** P4-02, P4-03, P4-19
- **Goal:** Give the Swift Lab Engineer a copy-ready Swift package skeleton that builds, tests and is scanned in CI on Linux, with no proprietary SDK.
- **Context:** ADR-008 (`docs/adr/ADR-008-swift-for-ios-client-labs.md`) (rules 2 and 3); "Phase 4: best-practice sample code"; "Environment and toolchain pins" (Swift row); "Coding standards per language" (Swift row); "S8. Secure development lifecycle and supply chain"; P4-19 (the scan workflow this extends); `docs/labs/conventions.md`; `docs/labs/ci.md`.
- **Scope:** In: `labs/_template/swift/`, the `LANG=swift` path in `labs/Makefile`, one Swift cell in `.github/workflows/labs.yml`, a Swift job in `.github/workflows/labs-security.yml`, a `swift` entry in `.github/dependabot.yml`, the conventions and CI documents. Out: real lab logic, fixing findings in labs, an Xcode project, a macOS runner, UI code.
- **Deliverables:**
  - `labs/_template/swift/`: `Package.swift`, `.swift-version`, formatter configuration, `lab.toml` and `PATTERNS.md` stubs. `Package.resolved` exists, and is committed, only once a lab has a dependency.
  - `make -C labs test LANG=swift DESIGN=_template`, with the same `BUG=1` switch as the other templates.
  - A Swift cell in the labs workflow, on the pinned open-source toolchain image.
  - A Swift job in `labs-security.yml`: an advisory scan of each `Package.resolved` (for example OSV-Scanner), a CycloneDX SBOM per lab through `labs/_shared/ci/sbom.sh`, the lab licence policy, and the secret scan extended to `labs/**/swift/`.
  - `tools/ci/check-dependency-issue.sh` extended to read lab `Package.swift` and `Package.resolved` files, so a new Swift package needs a linked dependency issue like any other.
  - A `.github/CODEOWNERS` entry for `labs/**/Package.resolved` and `labs/**/Package.swift`, so lab lockfiles get two-key review.
  - A `swift` package-ecosystem entry in `.github/dependabot.yml`, grouped and cooled off like the other entries.
  - The Swift row in the "Toolchain pins" table of `docs/standards.md`.
  - A "Swift" section in `docs/labs/conventions.md` and `docs/labs/ci.md`.
- **Implementation notes:**
  - The template is a Swift package, not an app. It imports no Apple-only framework, so it builds on Linux.
  - Each platform service is a protocol in the lab (secure store, attestation, push, network). Tests use fakes written in the lab.
  - The toolchain image is pinned by digest. The exact Swift version is recorded in `docs/standards.md` through a dependency issue.
  - Format and lint with the toolchain's own `swift format`. The lab compiles in Swift 6 language mode.
  - Warnings become errors in the lab's own targets only, never in dependencies. Each lab target sets `treatAllWarnings(as: .error)` in `Package.swift`, which needs Swift 6.2 or later.
  - A global `-Xswiftc -warnings-as-errors` is not used: it also reaches dependencies and clashes with the warning suppression SwiftPM applies to them.
  - The template has no third-party package. A later lab that needs one files a dependency issue first.
  - Dependencies are pinned: exact versions in `Package.swift` and a committed `Package.resolved`. CI runs `swift package resolve --force-resolved-versions` and fails on drift.
  - A manifest that declares a dependency with no committed `Package.resolved` fails the build and the scan. Neither job creates the file.
  - `binaryTarget` is forbidden; a check in the Swift job fails the build when a manifest declares one.
  - The scan job runs on every Swift lab. With no `Package.resolved`, it first confirms that the manifest declares no dependency; only then does it report an empty SBOM and pass.
  - Licences are read from the resolved checkouts, not from registry metadata. A package with no licence file fails the policy.
  - An open advisory or a denied licence fails the job, as P4-19 defines. SBOMs are artefacts, never committed.
  - The cell runs twice, as P4-03 defines: `BUG=1` must fail the bug test; the default run must pass.
  - Actions stay pinned by commit SHA. The token is read-only. No secret is needed.
- **Acceptance checks:**
  - `make -C labs test LANG=swift DESIGN=_template` passes; the `BUG=1` run fails on the bug test only.
  - `swift format lint --strict --recursive .` reports no finding.
  - `actionlint` and `shellcheck` report no finding; `make verify` passes on the branch.
  - A scratch branch with a known-vulnerable Swift package fails the scan.
  - A scratch branch with a fake committed key under `labs/_template/swift/` fails the secret scan.
  - A scratch branch whose `Package.resolved` differs from the manifest's resolution fails the build.
  - A scratch branch that adds a dependency and no `Package.resolved` fails the build and the scan.
  - A scratch branch that adds a Swift package with no linked dependency issue fails `check-dependency-issue.sh`.
  - Manual: a change under `labs/_template/swift/` triggers the Swift cell and no other language cell.
- **Definition of done:**
  - [ ] Template, Makefile path, workflow cell, security scan job, Dependabot entry, CODEOWNERS entry and the extended dependency-issue check merged; the scan job is required for Swift lab paths.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval recorded for the `.github/`, `tools/ci/` and `docs/standards.md` changes.
  - [ ] Dependency issue for the Swift toolchain image merged, stating need, licence and maintenance health.
  - [ ] `docs/standards.md` records the exact Swift version in its "Toolchain pins" table.
- **Escalate if:** the pinned toolchain cannot build in the dev container after three attempts; label `needs:arch`. Any step needs a macOS runner or an Apple SDK; stop and label `needs:arch` (ADR-008 rule 3).

#### P4-61 · Swift mobile client labs: submit, offline queue, decimal input

- **Status:** Pending
- **Milestone:** After M5  ·  **Owner:** Lab Engineer (Swift)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 16.2
- **Depends on:** P4-60, P4-56
- **Goal:** Show three client-side money bugs in a Swift mobile client, each with a failing test, a fix and the named pattern.
- **Context:** ADR-008 (`docs/adr/ADR-008-swift-for-ios-client-labs.md`); "Phase 4: best-practice sample code" (mobile client labs); MF-01, MF-02, MF-30, MF-46, MF-55; "Coding standards per language" (Swift row); lessons B1, A2, C2, B7; P4-56 (the React labs these mirror).
- **Scope:** In: `labs/mobile-submit/swift/`, `labs/mobile-offline-queue/swift/`, `labs/mobile-decimal/swift/`, and shared vectors in `labs/_shared/mobile-vectors/`. Out: security patterns (P4-62); Android (P4-63); views and navigation; in-browser runner support.
- **Deliverables:**
  - Three Swift packages with naive and fixed code and bug tests.
  - Scenario vectors as JSON in `labs/_shared/mobile-vectors/`: inputs, fault points and expected outcomes, written so P4-63 can replay them. Every amount is a minor-unit string plus a currency code.
  - A mock transfer API in each lab, behaving as the P4-07 in-memory lab does.
  - `lab.toml` and `PATTERNS.md` per lab.
- **Implementation notes:**
  - Idempotent submit: mint the key when the screen opens and store it before the first send. Two taps yield one transfer.
  - Restart case: the app is killed after the send and before the reply. On restart the same key is reused and the status is asked first.
  - Unknown outcome: a timeout shows "pending" and starts a status inquiry. It never shows "failed" and never mints a new key.
  - Offline queue: a durable on-device queue replays in order with the stored keys. Each entry has an expiry; an expired payment asks the customer again.
  - Locked device: the queue is not replayed while the device is locked. The storage protocol reports "locked", the entry waits, and its expiry is checked again on unlock. A test covers it.
  - Server truth: optimistic state is marked. The server's balance replaces it, including after a failure.
  - Decimal input: parse the typed string once to minor units, with the locale's separator. Format at the edge only. Never parse a display string back.
  - Strict parsing: validate the whole string before parsing. `Decimal(string:)` accepts a valid prefix, so "19.99abc" must be rejected by the lab's own check.
  - Reject trailing characters, a second decimal separator, grouping separators in unexpected places and more fraction digits than the currency allows. Each has a test.
  - Fraction digits come from the ISO 4217 minor-unit exponent, not a fixed two: JPY has 0 and KWD has 3. The vectors hold both.
  - Amounts are `Decimal` built from validated strings, or integer minor units. No `Double` holds money.
  - The MF-46 bug test uses `Double` arithmetic: 19.99 times 100, truncated, gives 1998 minor units. It does not rely on `Decimal(19.99)`, whose result differs between Foundation implementations.
  - The offline queue sits behind a storage protocol. The README states the storage class a real app needs: device-only, never in a backup or a device transfer, and unreadable while locked. The fake cannot show it.
  - Actor state is re-checked after every `await`. The naive submit shows the check-then-act race.
  - The labs test view-model logic. They ship no view code and import no Apple-only framework (ADR-008 rule 3).
  - Each README names SwiftUI and shows how a view binds to the view model. The snippet is prose; it is not built (ADR-008 rule 7).
  - Patterns named only where they remove a risk: State for the payment status, Repository for the queue, Strategy for the retry policy.
- **Acceptance checks:**
  - `make -C labs test LANG=swift DESIGN=<design>` passes for the three designs.
  - The `BUG=1` run fails on the bug tests only: MF-01 and MF-02, MF-30, and MF-46 and MF-55 respectively.
  - Every vector in `labs/_shared/mobile-vectors/` is replayed by a test, and the outcome matches.
  - `swift format lint --strict --recursive .` reports no finding.
- **Definition of done:**
  - [ ] Three labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Expert review by the Principal Software Engineer for correctness under concurrency, by the P4-31 method.
  - [ ] Labs linked into the knowledge graph as evidence for the `swift` fit notes, by the P4-16 method. P4-16 itself finishes before these labs exist.
- **Escalate if:** a scenario cannot be made deterministic without a real device clock or network; label `needs:arch`.
- **Open questions:** The parity rule targets service event logs. Mobile client labs are assumed exempt, as front-end labs are (P4-56); cross-platform parity comes from the shared vectors instead.

#### P4-63 · Kotlin on Android parity for the mobile client labs

- **Status:** Pending
- **Milestone:** After M5  ·  **Owner:** Lab Engineer (Kotlin)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 16.8
- **Depends on:** P4-14, P4-61, P4-62
- **Goal:** Deliver the mobile client labs in idiomatic Kotlin for Android, matching the Swift labs outcome for outcome.
- **Context:** ADR-008 (`docs/adr/ADR-008-swift-for-ios-client-labs.md`) (rule 2); as P4-61 and P4-62; "Coding standards per language" (Kotlin row); the P2-52 parity table.
- **Scope:** In: `labs/mobile-submit/kotlin/`, `labs/mobile-offline-queue/kotlin/`, `labs/mobile-decimal/kotlin/`, `labs/mobile-security/kotlin/`. Out: new scenarios; an Android application module; the Android SDK or an emulator in CI; translating Swift line by line.
- **Deliverables:**
  - Four Kotlin projects with naive and fixed code and bug tests, on the P4-02 Kotlin template.
  - Tests that replay every vector in `labs/_shared/mobile-vectors/` and the P4-62 security vectors.
  - `lab.toml` and `PATTERNS.md` per lab, each with a short "differs from iOS" section.
  - A README per lab that shows the real Android Keystore and Play Integrity call beside each interface, citing the platform documentation, and repeats what the fakes cannot show.
- **Implementation notes:**
  - The labs are plain Kotlin on the JVM. Keystore, Play Integrity, background work and push sit behind interfaces with fakes in the lab.
  - Same money rules as the other Kotlin labs. No `!!`. No lock or stored state is assumed unchanged across a suspension point.
  - Use sealed types for the payment status, so `when` is exhaustive.
  - State where Android differs: background execution limits for the queue, hardware key availability by device, the attestation verdict format.
  - The Swift labs own the vectors (ADR-008 rule 2). Do not add vectors here. A missing case is raised on P4-61 or P4-62, so both platforms gain it.
  - Content-safety rules apply as in P4-62.
- **Acceptance checks:**
  - `make -C labs test LANG=kotlin DESIGN=<design>` passes for the four designs.
  - The `BUG=1` run fails on the same bug tests as the Swift lab of the same design.
  - Every shared vector is replayed, and the outcome matches the Swift lab.
  - ktlint and detekt report no finding.
- **Definition of done:**
  - [ ] Four labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Expert review by the Principal Software Engineer for correctness under concurrency, by the P4-31 method.
  - [ ] Content-safety check by the Security and Compliance Reviewer passed.
  - [ ] Security review of `labs/mobile-security/kotlin/` by the Application Security Engineer, by the P4-26 method; Security Red-Team Reviewer co-signed the attestation and step-up patterns.
  - [ ] Labs linked into the knowledge graph as evidence for the fit notes, by the P4-16 method; the Graphify audit re-run over the mobile cells.
- **Escalate if:** a shared vector cannot hold on Android for a platform reason; raise it on P4-61 or P4-62 and label `needs:arch`. Never change a vector to make one platform pass.

#### P4-64 · Financial-crime lab specification and shared fixtures

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 19.6
- **Depends on:** P4-02, P1-166, P1-183
- **Goal:** Every financial-crime lab uses the same fixtures, table format, parity rule and conventions. No Lab Engineer has to choose them alone.
- **Context:** "Financial crime detection (module Q): Phase 2, 3, 4 and 5 impact" (Phase 4 labs); "Financial crime detection (module Q): Python in the AI lessons" (how the model moves to serving); "Financial crime detection (module Q): Content safety rules" (rules 10, 17, 18 and 22); "Lab parity rule"; the detection-simulation ADR (P0-85); ADR-011; `docs/labs/conventions.md`.
- **Scope:** In: the specification, shared stream, list and ledger fixtures, table format for labs, parity against golden scores, conventions per language, and the list of Python labs. Out: lab code (P4-65 to P4-68, P4-71, P4-72, P4-74 to P4-76), new lesson fixtures, trainer changes.
- **Deliverables:**
  - `docs/labs/financial-crime.md`: labs, designs, MF entries, fixtures, parity rule and conventions.
  - `labs/_shared/fincrime/`: the exported stream, the synthetic list versions, the ledger extract, the model table and the golden scores of the fraud model, with a manifest of hashes. For the name test set, only golden counts per variant class and one digest of all match scores.
  - A check that each shared file equals its lesson source by hash.
- **Implementation notes:**
  - Copy no fixture by hand. Generate each file from the committed lesson fixture, and record the source path and hash.
  - The Python labs are P4-71, P4-72 and P4-94 only. All other labs use Java, Kotlin, Rust, Go and TypeScript. P4-68 is React.
  - Golden-score parity: the same input row, table hash and model version give the same integer score and reason codes. Tolerance is zero.
  - Name-matching parity: the counts per variant class and the digest of all match scores are equal. No shared file, test name or failure message pairs a variant with a score or a verdict. Define the row order and the byte format of the digest.
  - Event-log parity stays as P4-04 defines it. State for each lab which of the two rules applies.
  - Define load rules for the table: check the hash, the version and the threshold bond before the first score.
  - State the integer width, overflow and rounding rule for each language. TypeScript uses `bigint` for money.
  - Labs have no loader for other data, no free-text name input and no network client for a real system.
  - No Python runs in the five-language lab builds. They read the committed table file.
  - Name each lab folder by design, so `make -C labs test LANG=<language> DESIGN=<design>` works.
  - The table format includes a calibration table.
- **Acceptance checks:**
  - The hash check passes, and fails when a scratch branch changes one fixture byte.
  - `cargo run -p sdc -- check` passes, including the P0-87 content-safety lint on the fixtures.
  - `vale docs/labs && lychee --offline docs/labs` report no error.
  - Manual: each MF entry of the Phase 4 lab list is in exactly one lab, or is marked as split between training and serving.
- **Definition of done:**
  - [ ] Specification, fixtures and hash check merged.
  - [ ] Peer review by the Product Engineer or a Lab Engineer approved.
  - [ ] Architecture gate passed for the table and parity rules. QA gate passed.
  - [ ] Content-security gate passed for the fixtures.
  - [ ] Two-key approval recorded if a sensitive path changed.
- **Escalate if:** the golden scores of the lesson and the committed table do not agree; stop and label `needs:arch`. A lab needs data outside the committed fixtures; label `needs:security`.

#### P4-65 · Rules and velocity lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 21.4
- **Depends on:** P4-64, P4-03, P4-17
- **Goal:** Reproduce three failures of rules and counters, then fix them with versioned rules, list expiry and event-time windows.
- **Context:** "Financial crime detection (module Q): Lesson table, part 1: fraud" (Q4, Q5); "Financial crime detection (module Q): Module Q catalogue entries" (MF-76, MF-77, MF-78); `docs/labs/financial-crime.md`; `docs/labs/secure-coding.md`.
- **Scope:** In: `labs/fraud-rules/<language>/` for Java, Kotlin, Rust, Go and TypeScript. Out: scoring (P4-66), the alert queue (P4-67), a real stream processor or rule engine, Python.
- **Deliverables:**
  - Failing tests for MF-76, MF-77 and MF-78 in each language, then the fix behind the `BUG=1` switch.
  - `lab.toml`, `PATTERNS.md` and the event-log export per language.
- **Implementation notes:**
  - MF-76: two workers read one ordered rule stream. The naive lab gives each worker its own rule copy.
  - The fixed lab decides with the rule version at the stream position. Each decision stores the rule ID and version.
  - MF-77: a list entry has an owner, a reason and an expiry. An entry after its expiry is never used.
  - MF-78: the window uses event time with a stated lateness. A late event updates the count.
  - Inject time through a clock interface. No test reads the wall clock or sleeps.
  - Rules are data from the shared fixture. Their values are invented and have the label simulated.
  - Use the shared stream only. The lab has no traffic generator and no attack editor.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=fraud-rules` passes for all five languages.
  - The `BUG=1` run fails on the three named MF tests only.
  - `cargo run -p sdc -- parity labs/fraud-rules/<language>` passes against the mapped Q4 and Q5 scenarios.
  - Manual: all five labs give the same decisions for the shared stream.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for lockfiles.
  - [ ] Labs handed to P4-69.
- **Escalate if:** a language cannot reproduce the late event without a sleep; label `needs:arch`. A test needs an attack pattern that is not in the fixture; stop and label `needs:security`.

#### P4-66 · Feature and scoring lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 21.4
- **Depends on:** P4-64, P4-03, P4-17
- **Goal:** Score the committed model table with integers in five languages and match the golden scores exactly. Reproduce and fix three failures on the serving side.
- **Context:** "Financial crime detection (module Q): Lesson table, part 1: fraud" (Q5, Q7); "Financial crime detection (module Q): Python in the AI lessons" (how the model moves to serving); MF-79 (serving side), MF-81 and MF-104; the detection-simulation ADR; `docs/labs/financial-crime.md`.
- **Scope:** In: `labs/fraud-scoring/<language>/` for Java, Kotlin, Rust, Go and TypeScript. Out: the training side of MF-79 (P4-71), any fit, a scoring runtime or exchange format, Python.
- **Deliverables:**
  - Failing tests for the serving side of MF-79, and for MF-81 and MF-104, then the fix.
  - An integer scorer for the scorecard, the trees and the small sequence network.
  - A feature log that is written at decision time.
  - `lab.toml`, `PATTERNS.md` and the event-log export per language.
- **Implementation notes:**
  - MF-79: the naive lab stores no feature value. The fixed lab logs each value with the decision, for later training.
  - MF-81: the threshold is bound to the model version. A load with an old threshold fails closed with a clear error.
  - MF-104: the naive lab implements one input a second time. The fixed lab checks the table hash and scores the exported table.
  - Use no float on the scoring path. Follow the integer width and overflow rule of the lab specification.
  - Each decline stores reason codes. Their sum equals the score.
  - TypeScript bitwise operators use 32 bits. Test the accumulator limits with the golden rows.
  - Read the table as data. A malformed table gives a typed error, never a partial load.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=fraud-scoring` passes for all five languages.
  - The `BUG=1` run fails on the three named MF tests only.
  - The golden-score test passes with zero tolerance for each row, score and reason code.
  - `cargo run -p sdc -- parity labs/fraud-scoring/<language>` passes for the mapped scenario.
  - A test with one changed table byte fails at load.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for lockfiles.
  - [ ] Labs handed to P4-69.
- **Escalate if:** one language cannot match a golden score; stop and label `needs:arch`. Never change the golden score or the table in this task.

#### P4-67 · Decision and alert queue lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 21.5
- **Depends on:** P4-64, P4-03, P4-17
- **Goal:** Reproduce three failures of holds, queues and layer policy, then fix them in five languages.
- **Context:** "Financial crime detection (module Q): Lesson table, part 1: fraud" (Q3, Q10); "Financial crime detection (module Q): Module Q catalogue entries" (MF-74, MF-87, MF-88); lesson B5 (hold model); `docs/labs/financial-crime.md`.
- **Scope:** In: `labs/fraud-decision/<language>/` for Java, Kotlin, Rust, Go and TypeScript. Out: scorers (P4-66), the investigator screen (P4-68), case management, Python.
- **Deliverables:**
  - Failing tests for MF-74, MF-87 and MF-88, then the fix.
  - A review hold, a decision policy and an alert queue in each lab.
  - `lab.toml`, `PATTERNS.md`, the event-log export and a reconciliation test.
- **Implementation notes:**
  - MF-74: score and hold the inbound credit before it becomes available. Release is a guarded transition.
  - MF-88: the states are allow, challenge, hold and decline. The strictest layer wins, and each override has an owner.
  - MF-87: the queue is in order of amount at risk. Its size fits a stated capacity, and an alarm starts before a hold expires.
  - A hold that expires without review follows a defined state. It never releases with no record.
  - Funds under review are not in the available balance. Holds and postings use minor units.
  - Each payment gets exactly one final decision, also after a retry.
  - Inject time through a clock interface. Capacity values are invented and have the label simulated.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=fraud-decision` passes for all five languages.
  - The `BUG=1` run fails on the three named MF tests only.
  - `cargo run -p sdc -- parity labs/fraud-decision/<language>` passes against the mapped Q3 and Q10 scenarios.
  - The reconciliation test shows debits equal to credits after each run.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for lockfiles.
  - [ ] The in-memory API is documented for P4-68. Labs handed to P4-69.
- **Escalate if:** the state after an expired hold is not clear in the Q10 script; label `needs:lead` and keep the state configurable.

#### P4-68 · React lab for payee warning and investigator queue

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 21.8
- **Depends on:** P4-56, P4-67
- **Goal:** Show in React how a payment screen stores what the customer saw, and how an investigator queue puts the largest amount at risk first.
- **Context:** "Financial crime detection (module Q): Lesson table, part 1: fraud" (Q2, Q9, Q10); "Financial crime detection (module Q): Content safety rules" (rules 1, 12 and 21); MF-86; P4-56 (React lab pattern); P4-67 (decision and queue API); "Coding standards per language" (React row).
- **Scope:** In: `labs/frontend-fraud/react/` with a payment screen and an investigator queue. Out: login and tokens (P4-23), case notes, the scripted assistant (Q12), screening or monitoring screens, the in-browser runner.
- **Deliverables:**
  - Naive and fixed components, with a failing test for MF-86, then the fix.
  - A mock API built from the TypeScript lab of P4-67.
  - `lab.toml`, `PATTERNS.md` and component tests.
- **Implementation notes:**
  - Store the name-check result, the warning version and the answer with the payment. Do this before the release request.
  - The server confirms the stored record. A failed store stops the release and shows a clear message.
  - The warning is specific and neutral. It has no scam wording and does not blame the customer.
  - Customer text never shows an alert, a score or a review state.
  - The queue comes from the server in order of amount at risk. The client does not calculate the order.
  - Show the time to hold expiry as text, not only as colour.
  - Amounts are strings or `bigint` in state. Render payment memos as text, never as markup.
  - No screen says that a held customer is a criminal.
- **Acceptance checks:**
  - `make -C labs test LANG=react DESIGN=frontend-fraud` passes. The `BUG=1` run fails on the MF-86 test only.
  - Prettier and ESLint with React and security rules pass. `pnpm audit --prod` is clean.
  - Component tests include a keyboard-only path and an axe check for both screens.
  - A test with markup in a payment memo shows inert text.
- **Definition of done:**
  - [ ] Lab merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for the lockfile.
  - [ ] Accessibility Reviewer checked both screens.
  - [ ] Lab handed to P4-69.
- **Escalate if:** the warning text needs scam detail to be useful; stop and label `needs:security`. The P4-67 API lacks a needed field; label `needs:arch`.

#### P4-69 · Expert and content-safety review of financial-crime labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Application Security Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 17.2 agent-hours in total (2 sub-issues of 8.6 h; about 8.6 h elapsed with three agents in parallel); planned finish day 22.4
- **Depends on:** P4-65 to P4-68, P4-71, P4-72, P4-74, P4-75
- **Goal:** Confirm that the financial-crime labs are correct, match their lessons and cannot be used against a real system.
- **Context:** "Financial crime detection (module Q): Content safety rules" (rules 1 to 22); "Financial crime detection (module Q): Phase 2, 3, 4 and 5 impact"; "Definition of done per phase" (Phase 4); ADR-011; `docs/labs/review-checklist.md`; `docs/labs/financial-crime.md`.
- **Scope:** In: review of P4-65 to P4-68, P4-71, P4-72, P4-74 and P4-75, findings and re-review. Out: fixes by the reviewer, the identity checks lab (P4-77), lesson text; the credit model lab (P4-95). Two sub-issues:
  - `P4-69.labs`: the five-language labs and the React lab.
  - `P4-69.python`: the two Python labs and their supply chain.
- **Deliverables:**
  - `docs/labs/reviews/financial-crime-labs-expert-review.md`, with one verdict per lab and language.
  - One issue per finding, and a sign-off comment on each sub-issue.
- **Implementation notes:**
  - Correctness: each bug test shows the real failure, and each fix removes it. Recompute five golden scores by hand.
  - Money: check guarded release, holds, minor units and reconciliation.
  - Content safety: use the test of rule 13 on each lab, fixture, comment and test name.
  - Check that no lab has a network client, a traffic generator, a free-text name input or a loader for other data.
  - Screening lab: results appear as counts per class. No result per variant appears for a real algorithm.
  - Monitoring lab: scenarios are opaque. No customer response contains case state.
  - Python: check the hashed lockfile, wheels-only install, licences, advisories, SBOM and image digest.
  - Python: check for no pickle, no network, fixed seeds, one thread and no float in the exported table.
  - The reviewer wrote none of these labs. Lab authors answer the findings.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=<design>` passes on `main` for every reviewed lab. Each `BUG=1` run fails as stated.
  - `cargo run -p sdc -- parity labs/<design>/<language>` passes wherever a scenario is mapped.
  - The lab security workflow is green for all reviewed labs.
  - Manual: the checklist is complete, and no critical or high finding is open.
- **Definition of done:**
  - [ ] Review record merged. Every lab has a verdict in both sub-issues.
  - [ ] Critical and high findings fixed and checked again.
  - [ ] Peer review of the record by the Security and Compliance Reviewer approved.
  - [ ] Security Red-Team Reviewer offered the batch for sign-off.
  - [ ] QA and QE Lead confirmed the record against CI. Sign-off recorded for the M5 exit gate.
- **Escalate if:** a lab gives a reader a way to probe or bypass a real system; block its publication and label `needs:security`. A lab contradicts its lesson; label `needs:arch` and `needs:sme`.

#### P4-70 · Python lab template and CI cell for AI labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 16.9
- **Depends on:** P4-02, P4-03, P4-19, P0-88
- **Goal:** Give the Python Lab Engineer a copy-ready project skeleton that builds, tests and is scanned in CI, on the image that P0-88 pinned.
- **Context:** ADR-011 "Python for AI lessons" (rules 2, 4, 6 and 7); "Financial crime detection (module Q): Python in the AI lessons"; "Environment and toolchain pins" (Python row); "Coding standards per language" (Python row); "S8. Secure development lifecycle and supply chain"; P0-88 (toolchain and scan job this extends); P4-19; P4-60 (the pattern this spec follows); `docs/labs/conventions.md`; `docs/labs/ci.md`.
- **Scope:** In: `labs/_template/python/`, the `LANG=python` path in `labs/Makefile`, one Python cell in `.github/workflows/labs.yml`, the P0-88 scan job extended to lab lockfiles, and the conventions and CI documents. Out: lab logic (P4-71, P4-72), the trainer, a new toolchain pin, a Python cell for any service-side, front-end, mobile, secure-coding or infrastructure lab.
- **Deliverables:**
  - `labs/_template/python/`: `pyproject.toml`, `.python-version`, a lockfile with hashes, tool configuration, one package folder, tests, `lab.toml` and `PATTERNS.md` stubs.
  - `make -C labs test LANG=python DESIGN=_template`, with the same `BUG=1` switch as the other templates.
  - A Python cell in the labs workflow, on the pinned image. It accepts only the designs of the closed AI-lab list.
  - The scan job extended to every Python lab lockfile: advisory scan, CycloneDX SBOM per lab, lab licence policy and secret scan.
  - `tools/ci/check-dependency-issue.sh` extended to lab Python manifests and lockfiles, with new test cases.
  - `.github/CODEOWNERS` and `.github/dependabot.yml` entries for the Python lab files.
  - A "Python" section in `docs/labs/conventions.md` and `docs/labs/ci.md`.
- **Implementation notes:**
  - The template uses the Python version, image digest, lock tool, linter and type checker of P0-88. It adds no second pin.
  - `.python-version` in a lab equals the trainer value. CI fails on a difference.
  - The template has no third-party package except the test and lint tools. A lab uses only packages that the trainer already has.
  - A new package needs a dependency issue first. A deep-learning framework, a notebook stack and an LLM client are denied.
  - Install from the frozen lockfile with hashes, from binary wheels only. CI fails on drift.
  - A manifest that declares a dependency with no committed lockfile fails the build and the scan. Neither job creates the file.
  - Read licences from the installed packages, not from index metadata. A package with no licence file fails the policy.
  - Keep the P0-88 lint rules: no pickle, no network, no notebook, fixed seeds and one thread.
  - Warnings are errors in the lab's own code only, never in dependencies.
  - The scan job runs on every Python lab. An open advisory or a denied licence fails it. SBOMs are artefacts, never committed.
  - The cell runs twice, as P4-03 defines: `BUG=1` must fail the bug test, and the default run must pass.
  - The cells of other languages stay on their own images and call no Python.
  - Pin actions by commit SHA. The token is read-only. No secret is needed.
  - The Python cell also runs the credit model lab (P4-94).
- **Acceptance checks:**
  - `make -C labs test LANG=python DESIGN=_template` passes. The `BUG=1` run fails on the bug test only.
  - The format, lint and type checks of P0-88 report no finding on the template.
  - `actionlint` and `shellcheck` report no finding. `make verify` passes on the branch.
  - A scratch branch with a known-vulnerable Python package in a lab lockfile fails the scan.
  - A scratch branch with a fake committed key under `labs/_template/python/` fails the secret scan.
  - A scratch branch whose lockfile differs from the manifest fails the build.
  - A scratch branch that adds a dependency and no lockfile fails the build and the scan.
  - A scratch branch that adds a package with no linked dependency issue fails `check-dependency-issue.sh`.
  - A scratch branch with a Python folder in a design outside the AI-lab list fails the cell.
  - Manual: a change under `labs/_template/python/` starts the Python cell and no other language cell.
- **Definition of done:**
  - [ ] Template, Makefile path, workflow cell, scan extension, Dependabot entry, CODEOWNERS entries and the extended dependency-issue check merged. The scan job is required for Python lab paths.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed.
  - [ ] Two-key approval recorded for `.github/`, `tools/ci/` and the lockfile.
  - [ ] "The five lab languages" keeps its meaning in every document that changed.
- **Escalate if:** the pinned image cannot run the lab matrix after three attempts; label `needs:arch`. A lab needs a package outside the P0-88 set; label `needs:arch` and do not add it here. Another lab asks for a Python cell; stop and label `needs:supervisor` (ADR-011 rule 8).

#### P4-71 · Python training lab for baselines, scorecard and export

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Python)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 21.5
- **Depends on:** P4-64, P4-70
- **Goal:** A learner reproduces four training failures in Python, fixes them and exports a table whose hash matches the committed table.
- **Context:** "Financial crime detection (module Q): Python in the AI lessons"; "Financial crime detection (module Q): Lesson table, part 1: fraud" (Q5 to Q7); MF-79 (training side), MF-80, MF-81 and MF-104; ADR-011; P1-166 (reference trainer); `docs/labs/financial-crime.md`.
- **Scope:** In: `labs/fraud-training/python/`. Out: evaluation and drift (P4-72), serving code (P4-66), new models, any change to the reference trainer or its table.
- **Deliverables:**
  - Failing tests for the training side of MF-79, and for MF-80, MF-81 and MF-104, then the fix.
  - The export step that writes the integer table with version and hash.
  - `lab.toml`, `PATTERNS.md` and a short learner guide in the lab `README.md`.
- **Implementation notes:**
  - The lab imports the trainer package from `labs/fraud-trainer/` by a path that P4-64 defines. It is not a second trainer (ADR-011, point 5).
  - MF-79: the naive join reads the latest feature value. The fixed join reads the value at decision time.
  - MF-80: build the baseline from confirmed-good history. Score a new customer against the peer group.
  - MF-81: store the threshold with the model version. An export with a threshold of another version fails.
  - MF-104: evaluate the exported integer table, not the float model.
  - Call the reference trainer functions where they exist. The lab is not a second trainer.
  - Read only the committed fixtures. Use fixed seeds and one thread. Use no network and no pickle.
  - The fit can use floats. The exported table has integers only.
  - The learner guide says that the stream is synthetic and that the result is not real-world performance.
- **Acceptance checks:**
  - `make -C labs test LANG=python DESIGN=fraud-training` passes. The `BUG=1` run fails on the four named MF tests only.
  - The hash of the exported table equals the committed hash in the pinned image.
  - The golden-score test passes with zero tolerance.
  - The P0-88 format, lint and type checks, and the P4-70 scan job, pass.
- **Definition of done:**
  - [ ] Lab merged and green in the Python cell.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for the lockfile.
  - [ ] Lab handed to P4-69.
- **Escalate if:** the hash does not reproduce in the pinned image after three attempts; label `needs:arch` and do not change the committed hash.

#### P4-72 · Python evaluation and model lifecycle lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Python)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 21.6
- **Depends on:** P4-64, P4-70
- **Goal:** A learner reproduces four evaluation and lifecycle failures in Python, then fixes them on the committed fixtures.
- **Context:** "Financial crime detection (module Q): Python in the AI lessons"; "Financial crime detection (module Q): Lesson table, part 1: fraud" (Q8, Q11, Q12); MF-89, MF-90, MF-91 and MF-92; ADR-011; lesson G6 (staged roll-out); `docs/labs/financial-crime.md`.
- **Scope:** In: `labs/fraud-evaluation/python/`. Out: any fit (P4-71), the Q19, Q22 and Q24 evaluation modules, an LLM library or API call, serving code.
- **Deliverables:**
  - Failing tests for MF-89, MF-90, MF-91 and MF-92, then the fix.
  - A shadow-comparison report and a drift measure as plain text output.
  - `lab.toml`, `PATTERNS.md` and a short learner guide in the lab `README.md`.
- **Implementation notes:**
  - MF-89: count only payments with a closed label window. Keep investigator feedback apart from delayed labels.
  - MF-90: compare two committed tables in shadow. A promotion without a complete shadow record fails.
  - MF-91: calculate the drift measure on the input mix, before labels arrive. An alarm asks for review.
  - MF-92: the citation check fails a summary that cites a record that does not exist in the case.
  - The assistant summaries are authored fixtures. The tool contract is typed and read-only.
  - Show injected text only as the marker `INJ`. No working prompt text appears.
  - Report precision in the top k at the stated capacity next to one ranking metric, as Q8 and Q10 teach.
  - Read only the committed fixtures. Use fixed seeds and one thread. Use no network and no pickle.
- **Acceptance checks:**
  - `make -C labs test LANG=python DESIGN=fraud-evaluation` passes. The `BUG=1` run fails on the four named MF tests only.
  - Two runs in the pinned image give byte-identical reports.
  - The P0-88 format, lint and type checks, and the P4-70 scan job, pass.
- **Definition of done:**
  - [ ] Lab merged and green in the Python cell.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for the lockfile.
  - [ ] Lab handed to P4-69.
- **Escalate if:** a test needs a live language model or text that works as an injection; stop and label `needs:security`. The fixtures have too few matured labels for the test; label `needs:arch`.

#### P4-74 · Sanctions screening lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 21.6
- **Depends on:** P4-64, P4-03, P4-17, P1-184
- **Goal:** Reproduce four screening failures, then fix them with version guards, a new screen after a change, alias strength and bound suppression entries.
- **Context:** "Financial crime detection (module Q): Lesson table, part 2: sanctions and anti-money laundering" (Q13, Q14); "Financial crime detection (module Q): Content safety rules" (rules 15 to 18 and 21); MF-93, MF-95, MF-96 and MF-98; `docs/labs/financial-crime.md`.
- **Scope:** In: `labs/screening/<language>/` for Java, Kotlin, Rust, Go and TypeScript. Out: MF-94 and MF-97 (lesson only), real lists, a third-party matcher, a name input, Python, a React screen.
- **Deliverables:**
  - Failing tests for MF-93, MF-95, MF-96 and MF-98, then the fix.
  - An integer matcher that runs only on the fixed test set.
  - `lab.toml`, `PATTERNS.md` and the event-log export per language.
- **Implementation notes:**
  - MF-93: release is a guarded transition on the list version in force. A changed list starts a new check of held payments.
  - MF-95: each customer has a screened version. The payment path stops a customer with an older version until the new screen is complete.
  - MF-96: a weak alias supports a hit and never raises one alone.
  - MF-98: a suppression entry is bound to one customer and one list-entry version. A changed entry makes it void.
  - Similarity is an integer from 0 to 1000. Use the small ordered equivalence tables of the fixture.
  - Report results as counts per variant class. Write no result per variant and no text on what passes the matcher. This applies to files, test names and failure messages. A failed digest names the language only.
  - Names and list entries come from the synthetic fixture. The lab has no loader for another list.
  - An alert is a possible match. No message treats a customer as guilty.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=screening` passes for all five languages.
  - The `BUG=1` run fails on the four named MF tests only.
  - `cargo run -p sdc -- parity labs/screening/<language>` passes against the mapped Q13 scenario.
  - Every language gives the golden counts per variant class and the same digest of all similarity values, with zero tolerance.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for lockfiles.
  - [ ] Labs handed to P4-69.
- **Escalate if:** Unicode handling differs between languages for a fixture name; label `needs:arch` and do not change the fixture. A test would show how a name passes a matcher; stop and label `needs:security`.

#### P4-75 · Transaction monitoring lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 21.7
- **Depends on:** P4-64, P4-03, P4-17, P1-185
- **Goal:** Reproduce four monitoring failures, then fix them with a feed tie-out, an alert key, a clock from the alert and a restricted case zone.
- **Context:** "Financial crime detection (module Q): Lesson table, part 2: sanctions and anti-money laundering" (Q15, Q16); "Financial crime detection (module Q): Content safety rules" (rules 14, 19 and 20); MF-99, MF-100, MF-102 and MF-103; lesson G1; `docs/labs/financial-crime.md`.
- **Scope:** In: `labs/monitoring/<language>/` for Java, Kotlin, Rust, Go and TypeScript. Out: MF-101 (lesson only), a report format of a regulator, typologies, a case tool, Python, a React screen.
- **Deliverables:**
  - Failing tests for MF-99, MF-100, MF-102 and MF-103, then the fix.
  - `lab.toml`, `PATTERNS.md`, the event-log export and a tie-out test.
- **Implementation notes:**
  - MF-99: compare the control totals of the ledger extract with the intake. Each run records the feeds and business dates that it covered.
  - Mark an incomplete run and repeat it. A transaction outside a run is on a not-covered list with a reason and an owner.
  - MF-100: the alert key is customer, scenario version and window. Raise an alert by insert, so a second run adds none.
  - MF-102: the clock starts at the alert. A deadline alarm starts an escalation. A report has one reference and is filed one time.
  - MF-103: case fields are in a separate store with an access log. Customer answers come from a closed neutral set.
  - The answer code must have no path to case state. Test this at the module boundary.
  - A scenario is an opaque ID with a version, such as `SCN-04 v3`. Do not describe its logic as a pattern.
  - Deadlines are invented and have the label simulated. The event that starts a legal clock is "(verify with SME)".
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=monitoring` passes for all five languages.
  - The `BUG=1` run fails on the four named MF tests only.
  - `cargo run -p sdc -- parity labs/monitoring/<language>` passes against the mapped Q15 and Q16 scenarios.
  - The tie-out test accounts for every transaction of the extract, with zero money tolerance.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for lockfiles.
  - [ ] Labs handed to P4-69.
- **Escalate if:** a test needs scenario logic that a reader could avoid; stop and label `needs:security`. The clock rule of the Q16 script is ambiguous; label `needs:sme` and keep it configurable.

#### P4-76 · Identity checks lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 30 agent-hours in total (4 sub-issues of 7.5 h; about 15 h elapsed with three agents in parallel); planned finish day 22
- **Depends on:** P4-64, P4-03, P4-17, P1-198, P1-214, P1-228, P1-241, P1-199, P1-200, P1-215, P1-229, P1-242
- **Goal:** Reproduce sixteen failures of identity checks, call controls and sign-up, then fix them with deterministic rules on records.
- **Context:** "Financial crime detection (module Q): Lesson table, part 3: identity checks"; "Financial crime detection (module Q): Lesson table, part 4: deepfake defence on calls and requests"; "Financial crime detection (module Q): Content safety rules" (rules 23 to 50); MF-105 to MF-131; ADR-012 (points 6, 7 and 11); `docs/labs/financial-crime.md`.
- **Scope:** In: Java, Kotlin, Rust, Go and TypeScript, on the fixed fixtures. Out: image, audio, camera, microphone, detector and cryptography libraries; Python, React and mobile labs; the other MF entries of parts 3 and 4. Four sub-issues:
  - `P4-76.checks`, `labs/identity-checks/<language>/`: MF-105, MF-107, MF-109 and MF-112.
  - `P4-76.selfie`, `labs/identity-selfie/<language>/`: MF-115, MF-116, MF-118 and MF-120.
  - `P4-76.calls`, `labs/identity-calls/<language>/`: MF-122, MF-123, MF-124 and MF-125.
  - `P4-76.signup`, `labs/identity-signup/<language>/`: MF-128, MF-129, MF-130 and MF-131.
- **Deliverables:**
  - Per sub-issue and language: four failing tests, then the fix, with `lab.toml`, `PATTERNS.md` and the event-log export.
  - The fixtures of P1-198, P1-214, P1-228 and P1-241 in `labs/_shared/fincrime/`, by hash, as P4-64 defines.
- **Implementation notes:**
  - Checks: add the evidence-class policy, the age guard on trust data, the atomic attempt limit and the bound session.
  - Selfie: add a challenge with an end time and one use, the not-run state, the evaluation age guard and three provenance states.
  - Calls: add the request record, the stored contact with a waiting time, the separate approval and the guard on score arrival.
  - Sign-up: add the capture record, the decision record with its agreement check, the link count with its guard and the trust-level limit.
  - A signature is an integer tag. A face, liveness, detector or media score is a fixture value from 0 to 1000.
  - A missing result is a defined state and never a pass. A score or a link starts a review and never refuses alone.
  - Another route always exists. Test that it gives the same result to a genuine applicant.
  - Attacks are the opaque markers of the fixture. Test names, comments and logs give them no property.
  - Use only `G1` to `G4`, `D1` to `D3`, `GEN-A` to `GEN-D`, `CH1` to `CH3` and `TL0` to `TL2`.
  - Limits, ages and waiting times are invented. Inject time through a clock interface.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=<design>` passes for the four designs in all five languages.
  - Each `BUG=1` run fails on the four named MF tests of its design only.
  - `cargo run -p sdc -- parity labs/<design>/<language>` passes wherever a Q17 to Q25 scenario is mapped.
  - The P0-90 to P0-93 lint passes on the four lab folders.
  - Manual: the dependency list of each lab has no image, audio, camera, detector or cryptography library.
- **Definition of done:**
  - [ ] Four sub-issues merged and green in the matrix for all five languages.
  - [ ] Peer review by the Principal Software Engineer approved per sub-issue.
  - [ ] QA gate and product-security gate passed. Two-key approval recorded for lockfiles.
  - [ ] Labs handed to P4-77.
- **Escalate if:** a test needs a real capture, a marker property or a new marker; stop and label `needs:security`. A fixture is ambiguous for one rule; label `needs:lead` and do not add a value.

#### P4-77 · Expert and content-safety review of identity lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Application Security Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** medium  ·  **Estimate:** 4.3 agent-hours (elapsed about the same); planned finish day 22.2
- **Depends on:** P4-76
- **Goal:** Confirm that the four parts of the identity checks lab are correct against their fixtures and give no help to an attacker.
- **Context:** "Financial crime detection (module Q): Content safety rules" (rules 23 to 50); "Financial crime detection (module Q): Phase 2, 3, 4 and 5 impact" (identity checks lab); "Definition of done per phase" (Phase 4); `docs/labs/review-checklist.md`; P4-69 (review pattern).
- **Scope:** In: review of `P4-76.checks`, `P4-76.selfie`, `P4-76.calls` and `P4-76.signup` in all five languages, findings and re-review. Out: fixes by the reviewer, the other financial-crime labs (P4-69), lesson text.
- **Deliverables:**
  - `docs/labs/reviews/identity-labs-expert-review.md`, with one verdict per design and language.
  - One issue per finding, and a sign-off comment on this issue.
- **Implementation notes:**
  - Check each of the sixteen bug tests: it shows the stated failure, and the fix removes it.
  - Check results against the fixtures. All five languages must agree.
  - Check guards for races: attempt limit, one-time challenge, link count, trust-level limit and waiting time.
  - Permit no image, audio or file input. Permit no name outside the invented sets.
  - Check that no text, test name or log says how to make an attack, avoid a link or stay below a limit.
  - Check that another route exists for each refusal and that a missing result is never a pass.
  - Check that no lab can connect to, or test, a real system.
  - Use the test of rule 13. When there is doubt, remove the passage.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=<design>` passes on `main` for all four designs. Each `BUG=1` run fails as stated.
  - `cargo run -p sdc -- parity labs/<design>/<language>` passes wherever a scenario is mapped.
  - The lab security workflow is green for the four designs.
  - Manual: the checklist is complete, and no critical or high finding is open.
- **Definition of done:**
  - [ ] Review record merged, with a verdict for all four sub-issues.
  - [ ] Critical and high findings fixed and checked again.
  - [ ] Peer review of the record by the Security and Compliance Reviewer approved.
  - [ ] Security Red-Team Reviewer offered the batch for sign-off.
  - [ ] Sign-off recorded for the M5 exit gate.
- **Escalate if:** a lab gives a method, a list of signs or a way to avoid a control; block its publication and label `needs:security`.

### E4.6 Secure-coding and infrastructure labs

Goal: the seven secure-coding patterns per stack, a front-end security lab, hardened container and Kubernetes examples, and cloud code for four infrastructure parts. Accountable: Application Security Engineer. Label: `epic:E4.6`.

#### P4-18 · Secure-coding labs in Java, Rust, Go and TypeScript

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 30 agent-hours in total (4 sub-issues of 7.5 h; about 15 h elapsed with three agents in parallel); planned finish day 14.6
- **Depends on:** P4-17, P4-05, P4-06, P4-07, P4-55
- **Goal:** Show the seven S5 secure-coding patterns on the transfer service, each with a failing test that demonstrates the bug.
- **Context:** "S5. Security in Phases 2, 3 and 4" (lab pattern table); "S6. Security by stack"; `docs/labs/secure-coding.md`; lessons F8, F9, F12, B2.
- **Scope:** In: `labs/secure-coding/{java,rust,go,typescript}/`, service side. Out: Kotlin (P4-22); React (P4-23); infrastructure (P4-24, P4-25). One sub-issue per language.
- **Deliverables:**
  - Seven bug tests and fixes per language: boundary validation, parameterised queries, object-level authorisation, vault secrets, vetted crypto, constant-time comparison, safe logging.
  - A local stub secret store. `lab.toml` and `PATTERNS.md` per lab.
- **Implementation notes:**
  - Tests show effects and defences only. No test or note reads as an attack how-to (S4 content-safety rules).
  - Validation rejects negative and over-precise amounts at the boundary.
  - The authorisation test proves a caller cannot read or debit another customer's account.
  - Crypto uses the vetted libraries named in S6. Signature checks use a constant-time compare.
  - The logging test asserts no card number or token appears in captured logs. All data is synthetic.
  - The timing test asserts the code path, not a wall-clock measurement, so it cannot flake.
  - The object-level authorisation pattern links to F16, secrets from a vault to F19, and safe logging to F23.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=secure-coding` passes for the four languages.
  - The `BUG=1` run fails on the seven bug tests only.
  - The lab security workflow is green; the secret scan allow-lists only the fake fixture format.
  - Language linters with security rules report no finding in fixed code.
- **Definition of done:**
  - [ ] Four labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Content-safety check by the Security and Compliance Reviewer passed.
  - [ ] Labs queued for P4-26 and P4-21.
- **Escalate if:** a pattern cannot be shown without a new crypto dependency; file a dependency issue and label `needs:security`.

#### P4-22 · Secure-coding labs in Kotlin

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Kotlin)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.9
- **Depends on:** P4-18, P4-14
- **Goal:** Deliver the same seven secure-coding patterns in idiomatic Kotlin.
- **Context:** As P4-18; "S6. Security by stack" (Kotlin row).
- **Scope:** In: `labs/secure-coding/kotlin/`. Out: other languages; framework tours.
- **Deliverables:**
  - Seven bug tests and fixes, matching the P4-18 behaviour.
  - `lab.toml` and `PATTERNS.md`.
- **Implementation notes:**
  - Reuse the Java lab's test vectors and expected outcomes. Do not translate Java line by line.
  - Add the Kotlin pitfalls from S6: platform types hiding nulls on money fields, default-open serialisers.
  - No lock or transaction is held across a suspension point.
  - Use the same JCA providers as the Java lab. No `!!`.
  - Content-safety rules apply: effects and defences only; synthetic data.
- **Acceptance checks:**
  - `make -C labs test LANG=kotlin DESIGN=secure-coding` passes.
  - The `BUG=1` run fails on the seven bug tests only.
  - ktlint and detekt report no finding; the lab security workflow is green.
- **Definition of done:**
  - [ ] Lab merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Lab queued for P4-26.
- **Escalate if:** the Java lab's vectors are wrong or ambiguous; raise on P4-18 and label `needs:security`.

#### P4-23 · React front-end security lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.4
- **Depends on:** P4-17, P4-07
- **Goal:** Show safe token handling and safe rendering in a React client, with a back end for front end.
- **Context:** "S6. Security by stack" (TypeScript, Node and React row); "Phase 4: best-practice sample code" (front-end labs); lessons F11, F12; "Coding standards per language" (React row).
- **Scope:** In: `labs/frontend-security/react/` with a small Node back end for front end. Out: a real identity provider; full OAuth flows beyond a local stub.
- **Deliverables:**
  - Naive and fixed client and back-end code.
  - Bug tests: token readable from web storage, unsafe HTML rendering, missing CSP, script sink without Trusted Types.
  - `lab.toml` and `PATTERNS.md`.
- **Implementation notes:**
  - The fix keeps tokens server-side. The browser holds an HTTP-only, same-site session cookie only.
  - The fix serves a strict CSP and enables Trusted Types where supported.
  - No `dangerouslySetInnerHTML`. User-supplied text renders as text.
  - The identity provider is a local stub with synthetic users. No secret is in the client bundle; a test checks the bundle.
  - Server routes validate targets to prevent server-side request forgery.
  - Tests show defences and effects, not exploit recipes.
  - The lab links to F15, which teaches the session and the tokens.
- **Acceptance checks:**
  - `make -C labs test LANG=react DESIGN=frontend-security` passes.
  - The `BUG=1` run fails on the four bug tests only.
  - Prettier and ESLint with React and security rules pass; `pnpm audit --prod` is clean.
  - A test greps the built client bundle and finds no token or secret.
- **Definition of done:**
  - [ ] Lab merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Lab queued for P4-26.
- **Escalate if:** Trusted Types cannot be tested in the pinned test browser; label `needs:security` with a fallback proposal.

#### P4-62 · Mobile client security lab in Swift

- **Status:** Pending
- **Milestone:** After M5  ·  **Owner:** Lab Engineer (Swift)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 16.5
- **Depends on:** P4-17, P4-61
- **Goal:** Show five mobile client security mistakes in Swift, each with a failing test and the fix.
- **Context:** ADR-008 (`docs/adr/ADR-008-swift-for-ios-client-labs.md`); "S6. Security by stack" (Swift row); "S3" (Mobile banking app rows); lesson F11; MASVS storage, crypto, authentication, network and resilience groups; `docs/labs/secure-coding.md` (P4-17).
- **Scope:** In: `labs/mobile-security/swift/` and its security vectors under `labs/_shared/mobile-vectors/security/`. Out: jailbreak detection, obfuscation and app shielding; biometric UI; a real push or attestation service; Android (P4-63).
- **Deliverables:**
  - Five bug tests and fixes, one per pattern.
  - A small verifier stub that plays the server: it issues nonces and checks signatures and attestation results.
  - Security vectors as JSON, written so P4-63 can replay them.
  - `lab.toml` and `PATTERNS.md`, mapping each pattern to its MASVS group as "commonly mapped to".
  - A "Swift mobile client" section in `docs/labs/secure-coding.md`, with the five rules.
- **Implementation notes:**
  - Secure storage: the naive code keeps the token in a plain preferences store. The fix uses the secure-store protocol, device-only and unlocked-only.
  - Pinning: the naive code pins one leaf certificate and locks customers out at renewal. The fix pins public keys, with a backup pin and a tested rotation.
  - Step-up signing: the naive code signs a bare "approve". The fix signs amount, payee and a server nonce with a key the signing protocol never exports (dynamic linking).
  - Attestation: the naive client reports "device is fine" itself. The fix sends an attestation bound to a server nonce, and the verifier decides.
  - Push as a hint: the naive code approves from the push payload. The fix fetches the challenge from the server over the pinned channel.
  - Keychain, Secure Enclave, App Attest and push are protocols with fakes in the lab. The README shows the real call beside each protocol, citing Apple's documentation.
  - Signing and test-time certificates use `swift-crypto` and, if certificate building needs it, `swift-certificates`. Each needs its own dependency issue before the first commit that adds it.
  - `swift-asn1` arrives as a transitive package of both. It is allowed, and the dependency issue lists it with every other transitive package.
  - The README has a "What this lab cannot show" section. The key is a software key behind a protocol; a real app uses a key held in the Secure Enclave. Pinning is a check on a set of public-key hashes, with no TLS handshake.
  - That section also names, with one line each and a link to the P2-52 stack note: the biometric pitfall (a returned "true" versus a key the platform gates on biometry), logs and personal data, deep links, app-switcher snapshot masking, and App Transport Security.
  - Enrolment change: the fake signing key is invalidated when the fake reports a change of biometric enrolment. The fix then re-registers the key through step-up; a test covers it.
  - Keys and certificates in tests are generated at test time. No key material is committed.
  - Content-safety rules apply: effects and defences only; synthetic data; no bypass technique.
- **Acceptance checks:**
  - `make -C labs test LANG=swift DESIGN=mobile-security` passes.
  - The `BUG=1` run fails on the five bug tests only.
  - The rotation test passes with the old pin removed; the replay test rejects a reused nonce.
  - `swift format lint --strict --recursive .` reports no finding; the Swift job in the lab security workflow (P4-60) is green and its SBOM lists every package.
- **Definition of done:**
  - [ ] Lab merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Content-safety check by the Security and Compliance Reviewer passed.
  - [ ] Expert security review by the Application Security Engineer, by the P4-26 method; Security Red-Team Reviewer co-signed the attestation and step-up patterns.
  - [ ] Dependency issues for `swift-crypto` and any other package merged, stating need, licence and maintenance health.
  - [ ] Lab linked into the knowledge graph as evidence for the `swift` security fit notes, by the P4-16 method.
- **Escalate if:** a pattern cannot be shown without a crypto dependency beyond the two named; file a dependency issue and label `needs:security`. A pattern needs an Apple-only framework to be meaningful; label `needs:arch`.

#### P4-24 · Container hardening lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.1
- **Depends on:** P4-19
- **Goal:** Show an insecure and a hardened container build for the transfer service, with policy tests that fail then pass.
- **Context:** "S6. Security by stack" (Containers row and closing note); "S8"; lesson F9.
- **Scope:** In: `labs/container-hardening/` with Containerfiles for Docker and rootless Podman, scan, SBOM and signature policy tests. Out: registries, production deployment, Kubernetes (P4-25).
- **Deliverables:**
  - `Containerfile.naive` and `Containerfile.hardened` for one reference lab service.
  - Policy tests: non-root user, read-only root filesystem, dropped capabilities, digest-pinned base, no secrets in layers.
  - Scan, SBOM and signature-verification steps as CI policy tests.
  - `lab.toml`, `PATTERNS.md`, and a workflow job.
- **Implementation notes:**
  - The "bug" is the insecure Containerfile. The policy test fails on it and passes on the hardened one.
  - Base images are minimal or distroless and pinned by digest.
  - Tools follow S6: Trivy or Grype, Syft, cosign. Each needs a dependency issue and a pinned version.
  - Signature checks use a local test key generated in the job. No real signing key is used.
  - The same Containerfile must build under Docker and rootless Podman.
  - Images are never pushed from pull-request CI.
- **Acceptance checks:**
  - `make -C labs test LANG=container DESIGN=container-hardening` passes; the `BUG=1` run fails on the policy tests.
  - `actionlint` and `shellcheck` pass.
  - The hardened image builds with both Docker and Podman in CI.
  - The scan step reports no open critical finding on the hardened image.
- **Definition of done:**
  - [ ] Lab and workflow job merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Product-security gate passed; Maintainer agent approved `.github/` changes.
  - [ ] QA gate passed.
  - [ ] Lab queued for P4-25 and P4-26.
- **Escalate if:** rootless Podman cannot run on the CI runner; label `needs:arch` with options. Scanner database access to an unlisted origin goes to `needs:security`.
- **Open questions:** `LANG=container` is this spec's choice for the Makefile argument. P4-02 conventions may name it differently.

#### P4-25 · Kubernetes hardening lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.4
- **Depends on:** P4-24
- **Goal:** Show insecure and hardened manifests for the transfer service, with admission policy tests that fail then pass in CI.
- **Context:** "S6. Security by stack" (Kubernetes row and closing note); lessons F8, F9.
- **Scope:** In: `labs/k8s-hardening/` with manifests, Pod Security settings, NetworkPolicy, RBAC and admission policies with tests. Out: a managed cluster, service mesh, runtime detection; probes, the disruption budget and the autoscaler (P4-90).
- **Deliverables:**
  - `manifests/naive/` and `manifests/hardened/`.
  - Admission policies with unit tests, in one policy engine.
  - `lab.toml`, `PATTERNS.md`, and a workflow job.
- **Implementation notes:**
  - Hardened manifests meet the "restricted" Pod Security Standard and use the hardened image digest from P4-24.
  - NetworkPolicy is default deny, with explicit allows for the service, database and broker.
  - RBAC grants least privilege. No `cluster-admin` binding for pipelines.
  - Secrets come by reference from an external store. A policy rejects inline secret values and mutable image tags.
  - Policy tests run offline with the engine's command-line tool. No cluster is needed for the default run.
  - Cite benchmarks by name only. Write "commonly mapped to", never "compliant".
  - The NetworkPolicy part links to F18.
- **Acceptance checks:**
  - `make -C labs test LANG=k8s DESIGN=k8s-hardening` passes; the `BUG=1` run fails on the policy tests.
  - Manifests validate against the pinned Kubernetes schema version.
  - `actionlint` passes.
  - Each naive manifest violates at least one named policy; each hardened one violates none.
- **Definition of done:**
  - [ ] Lab and workflow job merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Product-security gate passed; Maintainer agent approved `.github/` changes.
  - [ ] QA gate passed.
  - [ ] Lab queued for P4-26.
- **Escalate if:** the choice between Kyverno and OPA Gatekeeper is unclear; label `needs:security` with a recommendation.
- **Open questions:** The plan says "Kyverno or OPA Gatekeeper". This spec assumes one engine, tested offline, with no cluster in CI.

#### P4-26 · Expert security review of stack, container and Kubernetes labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Application Security Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 15.3
- **Depends on:** P4-18, P4-22, P4-23, P4-25, P4-90
- **Goal:** Confirm the secure-coding and infrastructure labs teach correct, current practice and cannot be misread as attack guidance.
- **Context:** "S5"; "S6. Security by stack"; "S4. Principles, patterns and new lessons" (content safety); `docs/labs/review-checklist.md`.
- **Scope:** In: review of secure-coding labs in five languages, the React security lab, and the container and Kubernetes labs. Out: authoring fixes; runner sandbox (P4-20).
- **Deliverables:**
  - `docs/labs/reviews/security-labs-expert-review.md` with one verdict per lab.
  - One issue per finding.
  - Sign-off comment on this issue.
- **Implementation notes:**
  - Check each bug test demonstrates the real weakness, and each fix removes it rather than hiding it.
  - Check crypto use: vetted library, safe mode, no home-made composition, constant-time compare.
  - Check authorisation tests cover object-level access on every money action.
  - Check manifests and Containerfiles against the pitfalls listed in S6.
  - Check the manifests of the pod lifecycle lab (P4-90) against the same list.
  - Check wording: defences and effects only; no compliance claim; benchmark names without copied text.
  - The reviewer authored none of these labs. P4-24 and P4-25 authors answer findings.
- **Acceptance checks:**
  - `make -C labs test` passes on `main` for every reviewed lab, in bug and fix modes.
  - The lab security workflow is green.
  - Manual: checklist complete; no open critical or high finding.
- **Definition of done:**
  - [ ] Review record merged; every lab has a verdict.
  - [ ] Critical and high findings fixed and re-verified.
  - [ ] Peer review of the record by the Security and Compliance Reviewer approved.
  - [ ] Security Red-Team Reviewer offered the batch for sign-off.
  - [ ] Sign-off recorded for the M5 exit gate.
- **Escalate if:** a lab teaches a practice the reviewer considers unsafe; block its publication and label `needs:security`.

#### P4-78 · Cloud lab specification

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Solution Architect  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 13.9
- **Depends on:** P4-02, P4-17
- **Goal:** Every cloud lab uses the same parts, rules, port and safety rules. No Lab Engineer has to choose them alone.
- **Context:** "Cloud code for infrastructure parts"; ADR-015; "S6. Security by stack" (closing note); "S4. Principles, patterns and new lessons" (content safety); "Failure catalogue" (MF-04, MF-06, MF-18, MF-26, MF-43, MF-114); `docs/labs/conventions.md`; P4-24 and P4-25 (the pattern).
- **Scope:** In: the specification, the demand-test record, the rule list of each part, the port, the safety rules and the "not tested" list. Out: the template and CI (P4-79), lab code (P4-80 to P4-82), a new part, a lesson change.
- **Deliverables:**
  - `docs/labs/cloud.md`: the demand-test record, the four parts and the rules of each part for the two clouds. It also holds the safety rules CS-1 to CS-14.
  - A table in that file: each rule with its AWS setting and its Azure setting. Each line gives the provider page and the date of reading.
  - The `ObjectStore` port: `createIfAbsent`, `read` and `issueReadLink`, with the result types and the event-log fields.
  - The "not tested" list and the fixed label, as text that each lab copies.
- **Implementation notes:**
  - Apply the four statements of the demand test to all 118 lessons. Record one line for each part that passes or fails.
  - A fifth part needs a new ruling by the Product and Team Lead. Do not add it here.
  - Give each rule a stable id, a naive value and a hardened value. A plan test names the rule id.
  - Open the provider documentation for each behaviour again. Give the page, the version or date, and the exact limit.
  - Cover at least these behaviours: create-if-absent and its answer codes, retention modes and link lifetime. Cover also gateway limit accuracy, timeout limits, the dedup window and dead-letter retention.
  - Record that the idempotency key check does not pass the demand test: no setting of a managed gateway decides it. Link to `docs/labs/idempotency-check.md` (P4-98).
  - State where the two clouds differ. Do not hide a difference to keep the files parallel.
  - The audit store and the capture store are two stores. A retention lock and a deletion duty cannot share one store.
  - Define the example values of CS-12: a retention time of one day, and a mode that lets the account owner delete the data.
  - Record for each rule if it prevents the failure or only relates to it. MF-04, MF-18 and MF-43 are related only.
  - Define the cost table: each part with a standing cost, as text with no price.
  - Write "commonly mapped to", never "compliant". Name a benchmark only by its name.
  - The port names no cloud. The fake keeps object content and a hash in memory.
- **Acceptance checks:**
  - `vale docs/labs && lychee --offline docs/labs` report no error.
  - Manual: each rule has an id, two settings, a source and a date.
  - Manual: each of the four parts links to one or more lessons and to a named failure.
  - Manual: the "not tested" list covers each rule that a plan test reads only as text.
- **Definition of done:**
  - [ ] Specification merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Product-security gate passed by the Application Security Engineer for the safety rules.
  - [ ] Architecture gate countersigned by the Product and Team Lead, because the Solution Architect is the author.
  - [ ] P4-79 to P4-82 notified that rule ids and the port are final.
- **Escalate if:** a part passes the demand test and is not in ADR-015; label `needs:lead`. A provider page contradicts a rule of this plan; label `needs:lead` and keep the provider text.

#### P4-79 · Cloud lab template, tool pins and CI cell

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.2
- **Depends on:** P4-78, P4-03, P4-19
- **Goal:** A copy-ready cloud lab skeleton builds and tests in CI. It uses no account, no credential and no network call to a cloud.
- **Context:** ADR-015 (rules 3, 5, 6 and 7); "Cloud code for infrastructure parts"; "Environment and toolchain pins"; "Coding standards per language"; "S8. Secure development lifecycle and supply chain"; `docs/security/supply-chain.md`; `docs/labs/cloud.md`; P4-60 and P4-70 (the pattern).
- **Scope:** In: `labs/_template/tofu/`, the `LANG=tofu` path, the pins and the provider mirror in the CI image. Also the cloud cell, the emulator services, the safety check and the documents. Out: lab logic (P4-80 to P4-82), a cloud account, a deploy job, a third provider.
- **Deliverables:**
  - `labs/_template/tofu/`: a naive and a hardened module, and one test file with a mocked provider. Also the lock file with hashes, and `lab.toml` and `PATTERNS.md` stubs.
  - `make -C labs test LANG=tofu DESIGN=_template`, with the same `BUG=1` switch as the other templates.
  - A cloud cell in `.github/workflows/labs.yml`, on an image with a digest pin that holds OpenTofu and the provider mirror.
  - Two emulator services in `labs/_shared/compose.yaml`, each with a digest pin: Azurite, and one S3 emulator.
  - `tools/ci/check-cloud-safety.sh` with tests, for CS-2, CS-3, CS-4 and CS-9. It is a required job on each pull request, with no path filter.
  - A filter in the site build that leaves out `labs/cloud-*/` and `labs/object-store/`, with a test. P4-84 changes the filter.
  - `tools/ci/check-dependency-issue.sh` extended to the provider lock file and the manifests of these labs.
  - `.github/CODEOWNERS` and `.github/dependabot.yml` entries for the cloud lab files.
  - A "Cloud" section in `docs/labs/conventions.md`, `docs/labs/ci.md`, `docs/standards.md` and `docs/security/supply-chain.md`.
- **Implementation notes:**
  - Open one dependency issue for OpenTofu and the two providers. State need, licence and maintenance health. Ask for the licence exception as a tool that the project never changes and never ships.
  - Pin the newest stable release of each that is past the cooling-off period of S8. Pin the OpenTofu binary by sha256. Name an advisory scan for the providers and the images. Give exact versions. Commit the lock file with hashes for each CI platform.
  - Build the provider mirror into the CI image. `tofu init` reads only the mirror, with the lock file read-only.
  - Run the plan tests in a container with no network. The step fails if a provider download starts.
  - The cell fails if a cloud credential variable exists. The job has a read-only token and no identity-token permission.
  - The precondition of CS-10 reads a boolean variable with the default `false`. Only the test sets it to `true`. Without this, the plan stops before the policy test runs.
  - Write each policy with `jsonencode`. A mocked data source gives a policy that the test cannot read.
  - The Azurite service has an HTTPS endpoint with `--oauth basic`. The job makes the test certificate at run time. The repository holds no private key.
  - The emulators listen on the local host only. They get no container socket.
  - If no S3 emulator passes, use the fallback of ADR-015: port tests and signer tests only.
  - Each test uses a mocked provider and `command = plan`. No test applies.
  - Select the S3 emulator by the five statements of ADR-015 rule 6. Test create-if-absent first.
  - Try Floci first, then Adobe S3Mock. Do not use LocalStack. Do not use an image that runs Python in the job.
  - The emulator keys are public test values. Add only these exact values to the allow-list of the secret scan.
  - The safety check fails on an account id that is not the documentation value. It also fails on a backend block or a credential field.
  - For CS-9, the check reads `.github/`, `Makefile`, `labs/` and the scripts that they call. It fails on these items:
    - an apply or destroy command, or an `aws` or `az` command;
    - a cloud login action, or a cloud credential name;
    - `id-token: write` outside a reviewed list. Today the list has the Pages deploy job and the Scorecard job.
  - The cell runs two times, as P4-03 defines: `BUG=1` must fail, and the default run must pass.
  - The cells of other languages call no OpenTofu. A change under `labs/cloud-*/` starts only the cloud cell.
  - Pin actions by commit SHA. The cell needs no secret.
- **Acceptance checks:**
  - `make -C labs test LANG=tofu DESIGN=_template` passes. The `BUG=1` run fails on the policy test only.
  - `actionlint` and `shellcheck` report no finding. `make verify` passes on the branch.
  - A scratch branch with a real-format account id fails the safety check.
  - A scratch branch with a remote backend block fails the safety check.
  - A scratch branch with a committed access key, generated for the test, fails the secret scan.
  - A scratch branch whose lock file differs from the configuration fails the build.
  - A scratch branch that adds an apply step to a workflow fails the safety check.
  - Three scratch branches change a workflow other than `labs.yml`: a cloud login action, `id-token: write`, and an `az` command. Each one fails the safety check.
  - The site build has no page and no file from a cloud lab or the object store lab.
  - Manual: the job log shows no request to a cloud endpoint or to a registry.
- **Definition of done:**
  - [ ] Template, Makefile path, image, cell, emulator services, safety check and documents merged. Cloud lab paths require the cell.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed.
  - [ ] Two-key approval recorded for `.github/`, `tools/ci/` and the lock file.
  - [ ] "The five lab languages" keeps its meaning in every document that changed.
- **Escalate if:** no S3 emulator passes the five statements; label `needs:lead` with the results. The image build needs an origin that the policy does not list; label `needs:security`. The provider mirror makes the image too large for the runner; label `needs:arch`.
- **Open questions:** `LANG=tofu` follows `LANG=container` of P4-24. P4-02 conventions may name it differently.

#### P4-80 · AWS infrastructure code lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.5
- **Depends on:** P4-79
- **Goal:** Show a naive and a hardened configuration of the four parts on AWS. The plan tests fail, then pass.
- **Context:** "Cloud code for infrastructure parts"; ADR-015; `docs/labs/cloud.md` (rule ids); MF-06, MF-18, MF-26, MF-43, MF-114; lessons A2, D2, D4, E2, F3, F4, F5, F12, G1, I5 and Q20.
- **Scope:** In: `labs/cloud-aws/tofu/` with modules for object store and key, API gateway, and queue, in two variants, with plan tests. Out: compute, networks, identity providers, a deployed stack, SDK code (P4-82).
- **Deliverables:**
  - `modules/object-store/`, `modules/api-gateway/` and `modules/queue/`, each with `naive/` and `hardened/`.
  - One test file for each module. Each assertion names a rule id of `docs/labs/cloud.md`.
  - `lab.toml` with the lessons and failures of each module. `PATTERNS.md` with the label, the cost table, the "not tested" list and the tear-down steps.
- **Implementation notes:**
  - Object store: two stores. The audit store has versions and a retention lock. The capture store has an expiry rule for current and old versions.
  - Object store: public access blocked, TLS only, a customer-managed key, and a region list as a variable validation.
  - Key: rotation on and a deletion waiting time. The administrator role has no key use, no `kms:PutKeyPolicy`, no `kms:CreateGrant` and no `kms:*`. A plan test checks this.
  - Key: a different role controls the key policy and the grants. Name it in `PATTERNS.md` as a remaining risk.
  - Gateway: a throttle and a quota for each client, and an authoriser on each route. Also a minimum TLS version and a stated timeout.
  - Gateway: say in a comment that the provider calls these limits approximate. The money limit stays in the service.
  - Gateway: say in a comment that the gateway does not do the idempotency key check. That check is code of the team (P4-96, P4-97).
  - Queue: a dead-letter queue with a delivery limit. Its retention is longer than the source retention. Equal values fail the plan test.
  - Queue: a standard queue keeps the first enqueue time in the dead-letter queue. A FIFO queue sets it again. State this in a comment.
  - Queue: TLS only and encryption with the customer-managed key.
  - Object store: the TLS rule is a Deny statement with a wildcard principal. CS-5 permits it.
  - Gateway: use the REST API type, because the limits for each client need usage plans.
  - The naive variant has a precondition that stops an apply (CS-10).
  - The example values follow CS-12. Show the production values as text.
  - Use only the documentation account id and documentation names. Add the `teardown` tag to each resource.
  - Use local modules only. Add no provider beyond the pinned one.
- **Acceptance checks:**
  - `make -C labs test LANG=tofu DESIGN=cloud-aws` passes. The `BUG=1` run fails on the policy tests.
  - Each naive module breaks one or more named rules. Each hardened module breaks none.
  - `tools/ci/check-cloud-safety.sh` and the secret scan report no finding.
  - `cargo run -p sdc -- check` passes on `lab.toml`.
- **Definition of done:**
  - [ ] Lab merged and green in the cloud cell.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Product-security gate passed.
  - [ ] QA gate passed.
  - [ ] Lab queued for P4-81, P4-83 and P4-84.
- **Escalate if:** a plan with a mocked provider does not show a rule; label `needs:arch` and move the rule to the "not tested" list. A setting needs a paid feature tier; label `needs:lead`.
- **Open questions:** The parity rule compares service event logs. This spec assumes that infrastructure labs are exempt, as P4-24 and P4-25 are.

#### P4-81 · Azure infrastructure code lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.8
- **Depends on:** P4-79, P4-80
- **Goal:** Show the same four parts and the same rules on Azure, with plan tests that fail then pass.
- **Context:** "Cloud code for infrastructure parts"; ADR-015; `docs/labs/cloud.md` (rule ids and the difference table); P4-80 (module layout); MF-06, MF-18, MF-26, MF-43, MF-114.
- **Scope:** In: `labs/cloud-azure/tofu/` with modules for object store and key, API gateway, and queue, in two variants, with plan tests. Out: compute, networks, identity providers, a deployed stack, SDK code (P4-82).
- **Deliverables:**
  - The same three module folders as P4-80, each with `naive/` and `hardened/`.
  - One test file for each module, with the same rule ids as the AWS lab.
  - `lab.toml` and `PATTERNS.md`, with the same sections as the AWS lab.
- **Implementation notes:**
  - Copy the rule ids and the test names of P4-80. Do not copy its structure where the service differs.
  - Object store: anonymous access off, shared-key access off and TLS 1.2 or later. The customer-managed key is in a key vault.
  - Object store: blob versions and an immutability policy on the audit store. A lifecycle rule on the capture store.
  - The example policy is unlocked, with one day (CS-12). State that only a locked policy gives the full protection.
  - Key vault: Azure role-based access, not access policies. The administrator has a custom role with no cryptographic action. The built-in Crypto Officer role can use keys, so do not use it.
  - Key vault: soft delete and purge protection as rules. State in the tear-down list what stays, and for how long.
  - Gateway: a rate limit and a quota for each client key. Also a token check on each operation, a minimum TLS version and a stated timeout.
  - Gateway: say in a comment that the cache policies do the read and the write as 2 steps. The idempotency key check is code of the team (P4-96, P4-97).
  - Queue: a minimum TLS version and the customer-managed key. If the key needs a paid tier, escalate.
  - Queue: a delivery limit, dead-lettering when a message expires, and a stated duplicate-detection window.
  - Use only the all-zero subscription and tenant id.
  - Where a rule has no Azure setting, record it in the difference table. Do not invent a setting.
- **Acceptance checks:**
  - `make -C labs test LANG=tofu DESIGN=cloud-azure` passes. The `BUG=1` run fails on the policy tests.
  - Each naive module breaks one or more named rules. Each hardened module breaks none.
  - `tools/ci/check-cloud-safety.sh` and the secret scan report no finding.
  - Manual: each rule id of the AWS lab has a test here, or a line in the difference table.
- **Definition of done:**
  - [ ] Lab merged and green in the cloud cell.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Product-security gate passed.
  - [ ] QA gate passed.
  - [ ] Lab queued for P4-83.
- **Escalate if:** the two clouds differ so much that a shared rule id misleads; label `needs:arch` with the rule. A setting needs a paid feature tier; label `needs:lead`.

#### P4-82 · Object store lab in five languages

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.5
- **Depends on:** P4-78, P4-79, P4-17
- **Goal:** Reproduce a duplicate batch file and a long-lived statement link in code. Fix them with two calls to the object store.
- **Context:** "Cloud code for infrastructure parts"; ADR-015 (rules 4 and 6); `docs/labs/cloud.md` (the port); MF-06, MF-07; lessons I5 and G1; "Coding standards per language".
- **Scope:** In: `labs/object-store/<language>/` for five languages, Java first. Out: retention and expiry rules (P4-80, P4-81), key service calls, queue and gateway clients, Python, Swift. One sub-issue per language.
- **Deliverables:**
  - The `ObjectStore` port, an in-memory fake, an AWS adapter and an Azure adapter in each lab.
  - A bug test for MF-06 and a bug test for the link lifetime.
  - Adapter tests against the two emulators of P4-79.
  - `lab.toml`, `PATTERNS.md` with the label and the "not tested" list, and the event-log export.
- **Implementation notes:**
  - The naive code writes a batch file with a plain put. A second upload replaces the first with no error.
  - The fix calls `createIfAbsent` with the file id as the key. It stores a hash of the content.
  - On "already exists", compare the hashes. The same hash returns the first receipt. A different hash is an error, as in MF-07.
  - The naive link is valid for seven days. The fix asks for a stated short lifetime, for one object, for read only.
  - Test the lifetime with the offline signer of each SDK. This test uses no network.
  - Each adapter test proves one thing: the second `createIfAbsent` returns "already exists" on the emulator.
  - The Kotlin lab uses the Java clients. The other labs use the client of their own language.
  - Add each SDK package through a dependency issue. Import only the storage and identity clients.
  - A credential comes only from the environment of the emulator. No lab file holds a key.
  - Java, Kotlin, Go and TypeScript sign the Azure link with the public emulator key in CI. State that a real service uses a user delegation key.
  - The Azure SDK for Rust has no shared-key signer. The Rust link test uses `SasBuilder` with an invented `UserDelegationKey`, offline.
  - The Rust adapter test uses a test token credential against Azurite on HTTPS with `--oauth basic`.
  - If P4-79 found no S3 emulator, the AWS adapter has port tests and signer tests only. Add this to the "not tested" list.
  - Java lands first. Other languages copy its behaviour and event log, not its structure.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=object-store` passes for all five languages.
  - The `BUG=1` run fails on the MF-06 test and the link test only.
  - The adapter tests pass against each emulator that P4-79 selected. They make no request to a host other than the local host.
  - The secret scan and the lab security workflow are green.
- **Definition of done:**
  - [ ] Five labs merged and green in the matrix.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Every lab shows the label and the "not tested" list.
  - [ ] Labs queued for P4-83.
- **Escalate if:** an emulator gives a different answer from the provider documentation; label `needs:arch` and record it in the "not tested" list. An SDK needs a package with a denied licence; label `needs:security`.
- **Open questions:** The lab moves no money and has no posting, so it exports no statement. This spec assumes an exemption from the parity rule until an I5 scenario maps the file events; confirm with the QA and QE Lead.

#### P4-83 · Expert and security review of the cloud labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Application Security Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 15.2
- **Depends on:** P4-80 to P4-82
- **Goal:** Confirm that the cloud labs teach correct, current practice and keep every safety rule. Confirm that they say what CI did not test.
- **Context:** "Cloud code for infrastructure parts"; ADR-015; `docs/labs/cloud.md`; "S4. Principles, patterns and new lessons" (content safety); "Definition of done per phase" (Phase 4); `docs/labs/review-checklist.md`.
- **Scope:** In: review of P4-80, P4-81 and P4-82, and of the P4-79 cell as it runs them. Also findings and a second review. Out: fixes by the reviewer, the container and Kubernetes labs (P4-26), the viewer (P4-84).
- **Deliverables:**
  - `docs/labs/reviews/cloud-labs-expert-review.md`, with one verdict for each module and each language.
  - One issue per finding, and a sign-off comment on this issue.
- **Implementation notes:**
  - Open the provider page of each rule again. Check the setting name, the limit and the date.
  - Check that each naive variant shows the real weakness, and that each fix removes it.
  - Check each policy by hand for a wildcard in an Allow statement, a missing condition and a role that can do two duties.
  - Check CS-1 to CS-14 one by one. Record the evidence for each rule.
  - Check that no workflow can reach a cloud: no credential, no cloud login action and no apply step. No job outside the reviewed list has the identity-token permission.
  - Check that the example values let a learner remove every resource. A key or a key vault can stay until its waiting time ends. The tear-down list must say this. Follow the tear-down list on paper.
  - Check the label, the cost table and the "not tested" list in each lab.
  - Check the wording: defences and effects only, and no compliance claim. No text gives a method to find a store of a different party.
  - Check each SDK dependency: licence, advisories, SBOM and the dependency issue.
  - The reviewer wrote none of these labs. Lab authors answer the findings.
- **Acceptance checks:**
  - `make -C labs test` passes on `main` for every reviewed lab, in bug and fix modes.
  - `tools/ci/check-cloud-safety.sh` and the lab security workflow are green.
  - Manual: the checklist is complete, and no critical or high finding is open.
- **Definition of done:**
  - [ ] Review record merged. Every module and language has a verdict.
  - [ ] Critical and high findings fixed and checked again.
  - [ ] Peer review of the record by the Security and Compliance Reviewer approved.
  - [ ] Security Red-Team Reviewer offered the batch for sign-off.
  - [ ] Sign-off recorded for the M5 exit gate, with a pass or a fail for each lab. P4-84 reads this record.
- **Escalate if:** a lab teaches a setting that the reviewer considers unsafe; block its publication and label `needs:security`. A resource stays after tear-down and the tear-down list does not name it; block it and label `needs:lead`.

#### P4-100 · Data access lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.8
- **Depends on:** P4-02, P4-03, P4-17, P1-358
- **Goal:** A failing test shows that one database account can read and export each customer record. The fix makes it pass.
- **Context:** `docs/plan/research/security-lessons.md` (F21); P4-18 as the pattern; "S5" (secure coding labs).
- **Scope:** In: one Java lab with a database container. Out: other lab languages; the decision in the application (P4-18); field encryption.
- **Deliverables:**
  - `labs/data-access/java/` with the naive schema, the fix and the tests.
  - A README with the pros, the cons and when not to use it.
- **Implementation notes:**
  - All data is invented. A test scans the test copy for each source identifier.
  - Row-level security is a second layer. The lab says so.
  - After the masking, debits still equal credits.
  - The export limit counts the rows for each person and each day.
  - The service role is not the table owner, a superuser or a `BYPASSRLS` role, because row security does not apply to them by default. A test proves it.
- **Acceptance checks:**
  - `make -C labs test LANG=java DESIGN=data-access` passes.
  - Each bug test fails without the fix.
- **Definition of done:**
  - [ ] The lab links to F21.
  - [ ] Review by P4-102.
  - [ ] Status label and this file updated.
- **Escalate if:** The masked copy needs a new dependency: open a dependency issue first.

#### P4-101 · Restore drill lab

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 13.8
- **Depends on:** P4-02, P4-03, P4-17, P1-357
- **Goal:** A failing test shows that a backup job can be green and the restore can be wrong.
- **Context:** `docs/plan/research/security-lessons.md` (F22); the ledger lab (P4-06); lesson G1; "S5".
- **Scope:** In: one Java lab with 2 database containers. Out: other lab languages; a cloud vault (the object store module of P4-80 and P4-81 has the retention lock).
- **Deliverables:**
  - `labs/restore-drill/java/` with the backup, the restore, the checks and the tests.
  - A README with the order of the steps.
- **Implementation notes:**
  - The restore goes to an empty database. It never writes to the source.
  - 3 checks: debits equal credits, the audit chain is correct, and the gap has 0 breaks after the rebuild.
  - The rebuild uses the rail file and the reference of each payment, so that no posting occurs 2 times.
- **Acceptance checks:**
  - `make -C labs test LANG=java DESIGN=restore-drill` passes.
  - Each bug test fails without the fix.
- **Definition of done:**
  - [ ] The lab links to F22 and G1.
  - [ ] Review by P4-102.
  - [ ] Status label and this file updated.
- **Escalate if:** CI cannot run 2 database containers in its time limit: `needs:arch`.

#### P4-102 · Expert and security review of the data access and restore labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Application Security Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 14.2
- **Depends on:** P4-100, P4-101
- **Goal:** The 2 labs are correct and safe to copy.
- **Context:** `docs/plan/research/security-lessons.md` (F21, F22); P4-26 as the pattern; "S4" (content safety rules).
- **Scope:** In: the 2 labs and their text. Out: a correction (findings go to the authors).
- **Deliverables:**
  - A review record in `docs/reviews/`, with each check and its result.
- **Implementation notes:**
  - Remove the fix in a copy. Each bug test must fail.
  - Look for a role with more rights than its test needs.
  - The Principal Software Engineer reads the Java code for idiom.
- **Acceptance checks:**
  - The 2 labs are green in CI.
  - Manual: the record has no open blocker.
- **Definition of done:**
  - [ ] The site shows the 2 labs only after this review.
  - [ ] Status label and this file updated.
- **Escalate if:** A lab gives a false sense of protection: `needs:security`.

#### P4-21 · Link labs to ASVS control notes

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Knowledge Curator  ·  **Model:** Haiku 5.5  ·  **Effort:** low  ·  **Estimate:** 0.9 agent-hours (elapsed about the same); planned finish day 14.6
- **Depends on:** P4-18, P1-55
- **Goal:** Make the control coverage matrix show which labs demonstrate which controls, and re-run the coverage audit.
- **Context:** "S5" (compliance mapping per lesson); "Tooling" (Graphify); control notes in `kb/controls/`.
- **Scope:** In: `commonly_mapped_to` links between secure-coding labs and existing ASVS control notes; one coverage audit and triage. Out: new control notes; any copied standard text.
- **Deliverables:**
  - Lab references added to control notes in `kb/controls/`, or control links added to lab metadata.
  - Regenerated control coverage matrix.
  - Audit report with findings filed as `kb:audit` issues.
- **Implementation notes:**
  - Use the typed `commonly_mapped_to` relation only. Never write "compliant" or "satisfies".
  - Control IDs must exist in the pinned list for the framework version.
  - Link a lab to a control only where a test demonstrates it.
  - Never copy text from a paid standard into a note.
  - Graphify runs in the scheduled session, not in pull-request CI.
  - Include the controls of F14 to F23 in the audit.
- **Acceptance checks:**
  - `cargo run -p sdc -- check` passes.
  - `cargo run -p sdc -- graph --check` passes; no orphan control and no unknown control ID.
  - Manual: the coverage matrix shows each of the seven patterns against at least one control.
- **Definition of done:**
  - [ ] Links merged; coverage matrix regenerated.
  - [ ] Peer review by the Product and Team Lead or Motion and Visual Designer approved.
  - [ ] Content-security gate passed by the Security and Compliance Reviewer.
  - [ ] Audit findings triaged and filed.
- **Escalate if:** a pattern maps to no pinned control ID; label `needs:security` and leave the link out.
- **Open questions:** The plan does not say where a lab's control links live. This spec defaults to control-note frontmatter.

### E4.7 Fitness, modernisation and benchmark labs

Goal: keep decisions true with tests, show safe modernisation in code, and publish measured runtime evidence. Accountable: Principal Software Engineer. Label: `epic:E4.7`.

#### P4-50 · Guide TK5 and fitness-function labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.9
- **Depends on:** P4-08, P0-70, P0-77
- **Goal:** Publish guide TK5 "Keep the decision true" and labs that turn an invariant, a latency budget and a dependency rule into CI tests.
- **Context:** "2. Decision toolkit" (TK5); `guide` content type (P0-70); `fitness-function` and `quality-scenario` note types (P0-71); "Phase 4: best-practice sample code".
- **Scope:** In: `guides/tk5-keep-the-decision-true/`, `labs/fitness/<language>/` for five languages. Out: guides TK1 to TK4 and TK6; production monitoring. One sub-issue per language, one for the guide.
- **Deliverables:**
  - Guide TK5 with stakes, worked example, template and checklist.
  - Three fitness functions per lab: a ledger invariant test, a latency-budget test, a dependency-rule test.
  - `fitness-function` notes in `kb/`, citing quality scenarios by ID.
  - `lab.toml` and `PATTERNS.md` per lab.
- **Implementation notes:**
  - TK5 embeds the player. A lesson invariant is shown beside the equivalent lab test.
  - The bug is a change that silently breaks the decision. The fitness function fails on it.
  - The latency test measures against a simulated clock or a fixed work count. It never depends on runner speed.
  - The dependency rule forbids, for example, the domain layer importing the database driver. Use each language's standard tooling.
  - Guide prose: sentences under 25 words, no raw HTML, numbers labelled indicative.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=fitness` passes for five languages; the `BUG=1` run fails on the three functions.
  - `cargo run -p sdc -- check && cargo run -p sdc -- build` pass with the guide.
  - `cargo run -p sdc -- graph --check` passes.
  - `vale guides && pnpm --filter site build && pnpm e2e` pass, including axe on the guide page.
- **Definition of done:**
  - [ ] Guide and five labs merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] SME gate passed for the guide, or the "unreviewed" badge shown.
  - [ ] QA, accessibility and product-security gates passed.
  - [ ] Work queued for P4-51.
- **Escalate if:** the latency test cannot be made deterministic in a language; label `needs:arch`. Guide wording doubts go to `needs:lead`.
- **Open questions:** A Lab Engineer authors guide prose here. The Technical Writer should edit it; this spec treats that as peer review.

#### P4-54 · Anti-corruption layer and parallel-run labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Lab Engineer (Java, Kotlin, Rust, Go, TypeScript)  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 15
- **Depends on:** P4-08, P1-93
- **Goal:** Show two modernisation tools in code: a translator that guards the core boundary, and a comparator that finds parallel-run breaks.
- **Context:** "5. Legacy and core-banking modernisation"; lessons K3, K4, K6; MF-48; the translator model from P1-93; owner decision 3.
- **Scope:** In: `labs/acl-translator/<language>/` and `labs/parallel-run/<language>/` for five languages, with synthetic test vectors. Out: real core-banking formats, mainframe code, full ISO 20022 handling. One sub-issue per language.
- **Deliverables:**
  - Translator with field maps, lossy-field handling and rejection rules.
  - Comparator that diffs old-path and new-path postings and classifies each break.
  - `labs/_shared/vectors/modernisation/*.json`: synthetic messages and expected results.
  - `lab.toml`, `PATTERNS.md`, event-log export per lab.
- **Implementation notes:**
  - Translator bug: an implied-decimal amount read as whole units, so 120.00 becomes 12,000. The fix uses explicit scale per field.
  - A lossy or unmappable field is rejected or recorded. It is never silently dropped.
  - Comparator bug: the new path rounds fees differently and small breaks pass unseen. The fix compares at zero tolerance.
  - Each mismatch is reported with its amount in minor units and a classification.
  - All vectors are synthetic. No real bank message, account number or vendor format appears.
  - The core is called "core banking system". Mainframes are context, not lab languages.
- **Acceptance checks:**
  - `make -C labs test LANG=<language> DESIGN=acl-translator` and `DESIGN=parallel-run` pass for five languages.
  - The `BUG=1` runs fail on the implied-decimal and hidden-break tests only.
  - `cargo run -p sdc -- parity labs/<design>/<language>` passes against the K3 and K4 scenarios.
  - All five languages give identical output for every shared vector.
- **Definition of done:**
  - [ ] Ten labs and the shared vectors merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] QA gate and product-security gate passed; two-key approval for lockfiles.
  - [ ] Fintech SME Reviewer checked the vectors, or they carry the "unreviewed" badge.
  - [ ] Labs queued for P4-51.
- **Escalate if:** a vector needs a message-standard detail tagged "(verify with SME)"; label `needs:sme` and keep the vector generic.

#### P4-51 · Expert and security review of fitness and modernisation labs

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 15.4
- **Depends on:** P4-50, P4-54
- **Goal:** Confirm the fitness-function and modernisation labs are correct, safe and built on sound test vectors.
- **Context:** "2. Decision toolkit"; "5. Legacy and core-banking modernisation" (risks); `docs/labs/review-checklist.md`; `docs/labs/secure-coding.md`.
- **Scope:** In: review of the P4-50 and P4-54 labs and vectors, findings, re-review, signed record. Out: reviewing TK5 prose for banking accuracy, which is the SME gate.
- **Deliverables:**
  - `docs/labs/reviews/fitness-modernisation-review.md` with a verdict per lab and a vector audit table.
  - One issue per finding.
  - Sign-off comment on this issue.
- **Implementation notes:**
  - Check each fitness function fails for the right reason and cannot flake on a slow runner.
  - Recompute every modernisation vector independently. Tolerance is zero.
  - Confirm vectors are synthetic and name no vendor.
  - Apply the security checklist: input bounds on message parsing, safe logging, dependency licences.
  - Check the translator rejects malformed and oversized input without panic or unbounded memory.
  - Cross-language outputs must be identical.
- **Acceptance checks:**
  - `make -C labs test` passes on `main` for the fifteen labs, in bug and fix modes.
  - Parity passes where a scenario is mapped; the lab security workflow is green.
  - Manual: checklist complete; no open critical or high finding.
- **Definition of done:**
  - [ ] Review record merged.
  - [ ] Critical and high findings fixed and re-reviewed.
  - [ ] Security findings countersigned by the Application Security Engineer.
  - [ ] Peer review of the record by the Solution Architect approved.
  - [ ] Sign-off recorded for the M5 exit gate.
- **Escalate if:** a vector's expected value cannot be derived from a lesson or source; label `needs:sme` and exclude the vector.
- **Open questions:** The task gives the security review to the Principal Software Engineer. This spec adds an Application Security Engineer countersign, since that persona holds the gate.

#### P4-52 · Benchmark harness for the reference transfer service

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 15
- **Depends on:** P4-08
- **Goal:** Measure CPU per request, memory at rest and cold start for the transfer service on each runtime, with a method anyone can repeat.
- **Context:** "3. Napkin math and cost" (runtime comparison rules); "Extensions" risks; `runtime-profile` note type; first labs.
- **Scope:** In: harness, workload definition, pinned environment, raw result format, method document. Out: publishing results as notes (P4-53); tuning labs to win.
- **Deliverables:**
  - `labs/bench/`: load driver, run scripts, container definitions pinned by digest.
  - `docs/labs/benchmark-method.md`: workload, hardware, versions, warm-up, repetitions, known limits.
  - A manually triggered workflow, and a raw results schema in JSON.
- **Implementation notes:**
  - Runtimes compared: the JVM (Java and Kotlin), Go, Rust and Node. Each runs the same first-lab transfer scenario.
  - Same database, same schema, same container limits. Versions come from the pins.
  - Record warm-up, repetitions and variance. Report ranges, never one number.
  - Runs are not part of pull-request CI. Shared runners are noisy; the method states the hardware used.
  - Raw results are artefacts with date, commit and environment. They are not committed.
  - No tuning beyond documented defaults, unless applied and documented for every runtime.
- **Acceptance checks:**
  - `actionlint` and `shellcheck` pass.
  - A dry run completes for all five lab languages and writes schema-valid results.
  - Two consecutive runs on the same machine agree within the variance the method states.
  - `vale docs/labs && lychee --offline docs/labs` pass.
- **Definition of done:**
  - [ ] Harness, workflow and method merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Product-security gate passed; Maintainer agent approved `.github/` changes.
  - [ ] QA gate passed; repeatability evidence attached.
  - [ ] Results handed to P4-53.
- **Escalate if:** the benchmark runner is too noisy for stable results; label `needs:arch` with options and a recommendation.
- **Open questions:** The plan does not say where benchmarks run. This spec assumes the maintainer runner, triggered manually.

#### P4-53 · Publish measured runtime profiles

- **Status:** Pending
- **Milestone:** M5  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 15.3
- **Depends on:** P4-52
- **Goal:** Turn the benchmark results into sourced `runtime-profile` evidence, with wording that cannot be read as a vendor or capacity claim.
- **Context:** "3. Napkin math and cost" (rules for the runtime comparison); "Extensions" risks; P2-40 cited profiles; Phase 3 comparator.
- **Scope:** In: review of method and results, updated `runtime-profile` notes, wording review. Out: changing the harness; new calculator features.
- **Deliverables:**
  - Measured rows added to `kb/` `runtime-profile` notes for the JVM, Go, Rust and Node.
  - A results summary appended to `docs/labs/benchmark-method.md`, with date and commit.
  - A short method review record in the issue.
- **Implementation notes:**
  - Every figure is a range, labelled "indicative", with a workload description and a measurement date.
  - Every row carries a source: the harness commit and the published method.
  - Measured rows sit beside the cited rows from P2-40. They do not replace them.
  - No ranking language and no "fastest". State what was measured and its limits.
  - Reject any result whose variance exceeds the method's bound; re-run instead.
  - The calculator's runtime sheet and the comparator read the notes; no code change is expected.
- **Acceptance checks:**
  - `cargo run -p sdc -- check` passes; a `runtime-profile` row without a source fails.
  - `cargo run -p sdc -- graph --check` passes.
  - `vale . && lychee --offline .` report no error.
  - `pnpm --filter site build` passes and the comparator shows the new rows as ranges.
- **Definition of done:**
  - [ ] Notes and summary merged.
  - [ ] Peer review by the Solution Architect approved.
  - [ ] SME gate passed on wording; content status set.
  - [ ] QA gate passed.
  - [ ] Fable lead confirmed the "indicative" labelling on the site.
- **Escalate if:** results contradict a cited P2-40 range by a wide margin; label `needs:arch` and publish neither until explained.

# Phase 5: Design Lab

Question answered: "Can our own design survive this load and these faults?" Lab budgets, quoted in the specs below, come from "1. Design Lab" in the Extensions section.

## Sub-phase 5a Composition engine

Purpose: build the `sim-blocks` crate, shared policy components, load profiles, bulk runs and the SLO evaluator.

### E5.1 Composition engine

Goal: learner-built topologies run through the unchanged `run(model, params, faults, seed)` contract, within the lab budgets. Accountable: Principal Software Engineer. Label: `epic:E5.1`.

#### P5-01 · ADR and spike for block composition

- **Status:** Pending
- **Milestone:** M3a  ·  **Owner:** Solution Architect  ·  **Model:** Opus 5.5  ·  **Effort:** xhigh  ·  **Estimate:** 17.2 agent-hours (elapsed about the same); planned finish day 8.6
- **Depends on:** P0-15, P1-35
- **Goal:** Decide the composition architecture and prove, on a five-block wallet, that it can meet the lab budgets. This is the main schedule risk; report early.
- **Context:** "1. Design Lab" (reuse, budgets, design notes); "Milestones and sequencing" in Extensions; "Extensions" risks; "Trace contract"; "Golden trace and schema policy"; "Components and call graph".
- **Scope:** In: ADR, throwaway-quality spike crate, budget measurements, fallback recommendation. Out: the eleven blocks (P5-03), policy extraction (P5-02), any editor work.
- **Deliverables:**
  - `docs/adr/` entry with the next free ADR number: `Block` trait, typed ports, `Composite` as `Model`, two-tier load, the `metric` event kind, policy component location.
  - `crates/sim-blocks/` spike: five blocks (client, gateway, service, ledger, rail) wired as a wallet.
  - `docs/design-lab/spike-report.md`: measured WASM size, bulk time per seed, heap, against each budget.
- **Implementation notes:**
  - `Composite` implements the existing `Model` trait. `run` is unchanged; the topology travels in `params`.
  - Blocks emit only existing event kinds, so the player needs no change. `metric` is the single additive kind.
  - Two tiers: a traced sample of up to 200 payments, and a bulk run of up to 20,000 with counters and histograms only.
  - Measure against: lab WASM 200 KB gzipped, bulk run 250 ms per seed in a Worker, topology cap of 14 blocks and 24 edges.
  - Keep `no_std` plus `alloc`, ordered maps, integer minor units and checked arithmetic. Same seed gives an identical trace.
  - The ADR states where policy components live, so P5-02 and P1-41 can proceed.
  - If a budget is missed, the report recommends the challenge-only fallback: fixed topologies with editable policies.
- **Acceptance checks:**
  - `cargo test -p sim-blocks` passes, including a determinism test over repeated seeds.
  - `cargo clippy --workspace --all-targets -- -D warnings` passes.
  - `pnpm wasm:build && pnpm budget:size` pass, with the spike bundle measured separately from lesson bundles.
  - `cargo insta test --workspace --check` shows no existing golden changed.
  - Manual: the spike report states pass or fail for every budget, with numbers and method.
- **Definition of done:**
  - [ ] ADR merged and accepted.
  - [ ] Spike and report merged; every budget has a measured value.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Architecture gate recorded by the Fable lead or Maintainer agent, since the author holds that gate.
  - [ ] Spike review held with both leads; full lab or challenge-only fallback decided and recorded.
  - [ ] QA gate passed.
- **Escalate if:** any budget is missed by more than 20% after two design attempts; report to the Fable lead under `needs:lead` at once.
- **Open questions:** The Solution Architect authors this ADR and also holds the architecture gate. A second approver is needed; this spec names the Fable lead.

#### P5-02 · Extract R1 model logic into shared policy components

- **Status:** Pending
- **Milestone:** M3a  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** xhigh  ·  **Estimate:** 17.2 agent-hours (elapsed about the same); planned finish day 9.3
- **Depends on:** P5-01, P1-10
- **Goal:** Move idempotency, outbox, saga, breaker and limiter logic into shared policy components, with every existing golden trace byte-identical.
- **Context:** "1. Design Lab" (reuse); "Golden trace and schema policy" (refactor rule); "Extensions" risks (policy extraction); the P5-01 ADR; R1 models in `crates/sim-models/`.
- **Scope:** In: five policy components, R1 models rewired to use them, tests. Out: new behaviour, new scenarios, blocks, any golden change.
- **Deliverables:**
  - Policy components at the location the ADR fixes; default `crates/sim-models/src/policy/`.
  - R1 models for B1, D1, D3, E1 and E2 refactored to call the components.
  - Unit and property tests per component.
- **Implementation notes:**
  - This is a pure refactor. Goldens must stay byte-identical; that is the acceptance check.
  - Never regenerate or accept a snapshot in this task. A diff means the refactor is wrong.
  - PRNG draw order and event emission order must not change. Extract one policy at a time and run goldens after each.
  - Components take explicit state and configuration. They hold no hidden globals and do no I/O.
  - Keep `no_std` plus `alloc`, ordered maps and checked arithmetic.
  - P1-41, the H batch, depends on this. Keep the component API small and documented.
- **Acceptance checks:**
  - `cargo insta test --workspace --check` passes with zero snapshot differences.
  - `git diff --stat main -- lessons/*/golden` is empty.
  - `cargo test --workspace` passes, including the P1-10 property tests over 1,000 seeds.
  - `cargo clippy --workspace --all-targets -- -D warnings` passes.
  - `pnpm wasm:build && pnpm budget:size` pass; lesson bundles stay within 150 KB gzipped.
- **Definition of done:**
  - [ ] Five components merged; R1 models use them.
  - [ ] No file under any `golden/` directory changed.
  - [ ] Peer review by the Product Engineer or Senior Front-End Developer approved.
  - [ ] Architecture gate and QA gate passed.
  - [ ] Component API documented for P1-41 and P5-03.
- **Escalate if:** byte-identical goldens cannot be kept for a model after three attempts; stop and label `needs:arch`. Do not change a golden.

#### P5-03 · Eleven blocks and `Composite` in `sim-blocks`

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** xhigh  ·  **Estimate:** 17.2 agent-hours (elapsed about the same); planned finish day 12.8
- **Depends on:** P5-02
- **Goal:** Implement the production blocks and the `Composite` model, so any permitted topology runs deterministically and reports invariant facts.
- **Context:** "1. Design Lab" (what ships, reuse, budgets); the P5-01 ADR and spike report; "Coding standards per language" (Rust row); "Trace contract".
- **Scope:** In: eleven blocks, policy slots, `Composite`, topology validation, property tests. Out: load profiles and bulk mode (P5-04), SLO evaluation (P5-05), editor.
- **Deliverables:**
  - `crates/sim-blocks/src/blocks/`: client, gateway, service, relational store, ledger, cache, queue, log, worker, rail, core banking system.
  - `crates/sim-blocks/src/composite.rs` and topology types with validation.
  - Policy slots on blocks and edges: timeout, retry, idempotency key, circuit breaker, rate limit, outbox, saga step.
  - Property tests per block under `crates/sim-blocks/tests/`.
- **Implementation notes:**
  - Each block has typed ports, a message handler and the invariant facts it can report.
  - Policies are settings that reuse the P5-02 components. They are never extra blocks.
  - Validation enforces 14 blocks, 24 edges, port type matching and permitted zones. Invalid topologies return typed errors.
  - Topology input is untrusted. Parsing is bounded; no panic, no unbounded allocation.
  - Same topology, faults and seed give an identical trace. Iteration uses ordered maps only.
  - Money is the `Money` type in minor units. The existing fault deck applies to any block or edge.
  - The core banking system block is generic and models a batch window (owner decision 3).
- **Acceptance checks:**
  - `cargo test -p sim-blocks` passes; each block has property tests over at least 1,000 seeds.
  - A property test shows money conservation across random valid topologies.
  - `cargo clippy --workspace --all-targets -- -D warnings` and `cargo fmt --all -- --check` pass.
  - `cargo insta test --workspace --check` shows existing goldens unchanged.
  - A composite that mirrors lesson B1 produces the same invariant outcomes as the B1 model.
- **Definition of done:**
  - [ ] Eleven blocks and `Composite` merged.
  - [ ] Peer review by the Product Engineer or Senior Front-End Developer approved.
  - [ ] Architecture gate and QA gate passed.
  - [ ] Lab WASM size measured and within 200 KB gzipped, or the overage escalated.
  - [ ] Block-to-note mapping listed for P5-11.
- **Escalate if:** the lab bundle exceeds 200 KB gzipped with all blocks; label `needs:arch` and name the heaviest blocks from `twiggy`.

#### P5-04 · Load profile generator and bulk run mode

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 13.2
- **Depends on:** P5-03
- **Goal:** Drive a composite with realistic load shapes, and run up to 20,000 payments fast by recording counters and histograms only.
- **Context:** "1. Design Lab" (load profiles, two tiers, `metric` kind, budgets); "Trace contract"; "Golden trace and schema policy" (additive change).
- **Scope:** In: five load profiles, traced tier, bulk tier, `metric` event kind, schema version bump. Out: SLO verdicts (P5-05), Worker host (P5-06).
- **Deliverables:**
  - `crates/sim-blocks/src/load/`: steady, payday peak, month-end batch, third-party burst, slow drain after an outage.
  - Bulk run mode with counters and fixed-bucket histograms.
  - `metric` added to the trace contract in `crates/sim-core/` and `crates/lesson-schema/`, with a minor version raise.
  - ADR-002 updated; tests and a benchmark.
- **Implementation notes:**
  - Arrivals come from the seeded PRNG only. Same seed and profile give identical output.
  - The traced tier caps at 200 payments. The bulk tier caps at 20,000 and emits no per-payment events.
  - Histograms use integer buckets. No floats; latencies are simulated time in integer units.
  - `metric` is additive. Old traces stay valid and existing goldens stay byte-identical.
  - The player must ignore unknown-to-it `metric` events safely until P5-11 renders them.
  - Target: 250 ms or less per seed for a bulk run at the 14-block limit, measured natively and in WASM.
- **Acceptance checks:**
  - `cargo test -p sim-blocks && cargo test -p sim-core && cargo test -p lesson-schema` pass.
  - `cargo insta test --workspace --check` shows no existing golden changed.
  - A benchmark test reports bulk time per seed at the topology limit.
  - `pnpm -r typecheck && pnpm -r test` pass with regenerated trace types.
  - `cargo run -p sdc -- check && cargo run -p sdc -- build` pass.
- **Definition of done:**
  - [ ] Profiles, bulk mode and `metric` merged.
  - [ ] Architecture gate passed; ADR-002 records the minor version raise.
  - [ ] Peer review by the Product Engineer or Senior Front-End Developer approved.
  - [ ] QA gate passed; new goldens for lab scenarios committed with reasons.
  - [ ] Bulk timing recorded for P5-06.
- **Escalate if:** bulk timing misses 250 ms per seed after profiling; label `needs:arch` and propose a smaller cap.

#### P5-05 · Composed invariants, SLO evaluator and score card data

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 13.5
- **Depends on:** P5-04, P1-80
- **Goal:** Produce the three score card verdicts, invariants held, SLOs met and indicative cost, over a fixed set of twenty seeds.
- **Context:** "1. Design Lab" (score card, challenges, budgets); "3. Napkin math and cost" (cost sheet reuse); "The invariant bar"; `quality-scenario` notes.
- **Scope:** In: invariant composition, SLO evaluation, cost in indicative units, the fixed seed set, result schema. Out: score card UI (P5-11), challenge content (P5-12).
- **Deliverables:**
  - `crates/sim-blocks/src/score/`: invariant composer, SLO evaluator, cost calculation through `crates/napkin/`.
  - A versioned score-result schema in `crates/lesson-schema/`.
  - The fixed list of twenty seeds as a constant, with tests.
- **Implementation notes:**
  - Invariants are composed from block facts: debits equal credits, no negative balance, charged exactly once, no lost top-up.
  - SLOs are typed: percentile latency, deadline met, resolution window, fairness per client. They cite quality scenarios by ID.
  - The three verdicts stay separate. Nothing collapses them into one number.
  - Cost uses the `napkin` cost sheet and integer arithmetic. It is labelled indicative.
  - A failed invariant records the first violating seed and event, so the UI can replay it.
  - The seed set is fixed and versioned. Changing it is a schema change.
  - All twenty seeds must finish within 5 s in total in the Worker.
- **Acceptance checks:**
  - `cargo test -p sim-blocks && cargo test -p napkin` pass.
  - A test shows a naive wallet fails a named invariant and a fixed one passes, on all twenty seeds.
  - Results are identical across two runs and across native and WASM builds.
  - `cargo clippy --workspace --all-targets -- -D warnings` passes; `pnpm wasm:build && pnpm budget:size` pass.
- **Definition of done:**
  - [ ] Evaluator, schema and seed set merged.
  - [ ] Peer review by the Product Engineer approved.
  - [ ] Architecture gate passed for the result schema.
  - [ ] QA gate passed.
  - [ ] SLO types documented for P5-12 authors.
- **Escalate if:** adding `napkin` pushes the lab WASM past 200 KB gzipped; label `needs:arch` with a size breakdown.

#### P5-06 · Lab WASM build, Worker host and budget checks

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Platform Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 13.3
- **Depends on:** P5-04, P0-41
- **Goal:** Ship the lab engine as its own lazy WASM bundle, run it in a Web Worker, and enforce the lab budgets in CI.
- **Context:** "1. Design Lab" (budgets); "S8" (meta CSP, `'wasm-unsafe-eval'`, manifest checks); "Performance budget"; `sim-wasm` in "Components and call graph".
- **Scope:** In: lab bundle in `sim-wasm`, Worker host, progress messages, size, time and heap checks. Out: editor UI, scenario parsing rules (P5-10).
- **Deliverables:**
  - A `lab` bundle target in `crates/sim-wasm/`, built by `pnpm wasm:build`.
  - `packages/site/src/lab/worker/`: Worker host and a typed message protocol.
  - Budget entries and tests for the lab in the P0-41 budget tooling.
  - CI wiring in the existing workflows.
- **Implementation notes:**
  - The lab bundle loads only on the lab route. Lesson pages must not grow.
  - Same ABI as other bundles: no imports, exported memory, one `run` over pointer and length.
  - The Worker loads from a hashed file checked against the build manifest. No blob or inline script on this route.
  - The Worker reports progress per seed. The host can cancel a run by terminating the Worker.
  - Budgets enforced: WASM 200 KB gzipped, bulk run 250 ms per seed, twenty seeds in 5 s, heap 80 MB after ten runs.
  - The main thread never runs a simulation on the lab route.
- **Acceptance checks:**
  - `pnpm wasm:build && pnpm budget:size` pass with the lab entry.
  - `pnpm budget:perf` passes with lab time and heap checks at the 14-block limit.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - `pnpm -r typecheck && pnpm -r test` pass.
  - A scratch branch that inflates the bundle fails the size check.
- **Definition of done:**
  - [ ] Bundle, Worker host and checks merged.
  - [ ] Peer review by the Senior Front-End Developer or Product Engineer approved.
  - [ ] QA gate and product-security gate passed.
  - [ ] Maintainer agent approved any `.github/` or CSP change.
  - [ ] Lab budgets are required checks on `main`.
- **Escalate if:** CI hardware makes the time budget flaky; label `needs:arch` and propose a calibrated reference factor.
- **Open questions:** The SLO evaluator (P5-05) is not a dependency. Budget checks must be re-run when it lands.

#### P5-18 · Risk-check policy slot for the Design Lab

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Principal Software Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 18.9
- **Depends on:** P5-03, P1-163, P1-165
- **Goal:** A learner can set a risk check on a Design Lab block or edge and see the effect on money, latency and good customers.
- **Context:** "Financial crime detection (module Q): Phase 2, 3, 4 and 5 impact" (Phase 5); "1. Design Lab" (policy slots, budgets); lessons H5, Q3 and Q10; MF-74, MF-82 and MF-88; the detection-simulation ADR; P5-03 (blocks and `Composite`).
- **Scope:** In: one policy slot in `crates/sim-blocks`, its settings, facts, tests and defaults. Out: a new block, a new scorer, a graph or sequence option, the challenge (P5-19), editor design beyond the existing policy form.
- **Deliverables:**
  - The risk-check policy with three settings: in path or after, fail-open or fail-closed, and hold on review.
  - Invariant facts for the Q3 and Q10 invariants, and the outcome-meter events.
  - Property tests in `crates/sim-blocks/tests/`.
  - The block-defaults entry and the block-to-note mapping for the policy.
- **Implementation notes:**
  - Call the module Q scorers from `crates/sim-models`. Copy no scorer and no table.
  - Include only the rules and scorecard scorers if the size limit requires it. State the choice in the pull request.
  - A check in the path adds latency from the block-defaults table. A check after the path can come too late to stop the money.
  - Fail-open always writes a bypass record. A skip with no record is the MF-82 failure.
  - Hold on review uses the P1-163 hold. Held funds are never available.
  - The strictest layer wins if a topology has two risk checks.
  - An absent slot gives the same trace as today. Existing goldens stay byte-identical.
  - The bulk mode counts meters in integers. Detection results are meters with the fixed label, never invariants.
- **Acceptance checks:**
  - `cargo test -p sim-blocks` passes, with property tests over at least 1,000 seeds for each setting.
  - `cargo clippy --workspace --all-targets -- -D warnings` and `cargo fmt --all -- --check` pass.
  - `cargo insta test --workspace --check` shows existing goldens unchanged.
  - `pnpm wasm:build && pnpm budget:size` pass. The lab bundle is within 200 KB gzipped.
  - `pnpm budget:perf` passes. The bulk run stays within 250 ms per seed.
- **Definition of done:**
  - [ ] Policy slot, facts and tests merged.
  - [ ] Peer review by the Product Engineer or Senior Front-End Developer approved.
  - [ ] Architecture gate and QA gate passed.
  - [ ] Lab size and bulk time recorded in the pull request.
- **Escalate if:** the lab bundle is above 200 KB or the bulk run is above 250 ms; label `needs:arch` and name the heaviest part. Sharing the scorers needs a change to a lesson model; label `needs:arch`.

## Sub-phase 5b Lab design and editor

Purpose: design the lab, then build the canvas editor, the outline editor and the scenario codec.

### E5.2 Lab design and editor

Goal: a learner can build, edit, share and run a topology by pointer or by keyboard alone. Accountable: Senior Front-End Developer. Label: `epic:E5.2`.

#### P5-07 · Design the Design Lab

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Motion and Visual Designer  ·  **Model:** Fable 5.2  ·  **Effort:** xhigh  ·  **Estimate:** 18.8 agent-hours (elapsed about the same); planned finish day 12.9
- **Depends on:** P5-01, P0-05
- **Goal:** Specify how the lab looks and behaves in edit and run modes, so engineers build it without inventing visual language.
- **Context:** "1. Design Lab" (design notes); all of "Graphics and animation design language", especially "Node, edge and packet grammar", "The invariant bar", "Reduced motion, keyboard and screen readers" and "Responsive behaviour".
- **Scope:** In: design specification, block palette, policy slots, score card, outline editor, small-screen variant, new tokens and icons. Out: implementation; challenge content.
- **Deliverables:**
  - `docs/design-language/design-lab.md`: layouts, states, interaction rules, keyboard map, motion specification.
  - New tokens and block icons in `packages/tokens/`.
  - Annotated static mock-ups as SVG under `docs/design-language/design-lab/`.
- **Implementation notes:**
  - The canvas is the same Ledger Sheet: strict 2D, 8 px grid, horizontal trust zones.
  - Blocks snap to the grid and only to permitted zones. A rail sits in External parties; a ledger sits in Data.
  - Edges route orthogonally by a deterministic rule. No free-form drawing and no drag physics.
  - Edit mode shows a dotted grid and a "Draft" stamp. Run mode locks the sheet and shows the transport.
  - The score card shows three separate verdicts and the word "simulated". Colour never carries meaning alone.
  - The outline editor is a first-class path, not a fallback. Every pointer action has a keyboard equivalent.
  - The small-screen variant leads with the outline. Editing idles with no timers and no animation frames.
  - Policies are settings on blocks and edges, drawn as slots, never as extra boxes.
- **Acceptance checks:**
  - `pnpm --filter tokens test` passes; new tokens meet contrast in both themes.
  - `vale docs && lychee --offline docs` report no error.
  - Manual: the specification covers every block, policy, load profile and score card state.
  - Manual: the keyboard map covers place, move, connect, set policy, delete, undo and run.
- **Definition of done:**
  - [ ] Specification, tokens and icons merged.
  - [ ] Peer review by the Fintech Domain SME and Content Author approved, for meaning.
  - [ ] Design sign-off by the Product and Team Lead, since the author holds the design gate.
  - [ ] Accessibility Reviewer approved the keyboard map and small-screen variant.
  - [ ] Senior Front-End Developer confirmed it is buildable within 45 KB gzipped of editor JavaScript.
- **Escalate if:** the spike review chose the challenge-only fallback; label `needs:lead` and reduce the design to fixed topologies.

#### P5-08 · Canvas editor

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Senior Front-End Developer  ·  **Model:** Opus 5.5  ·  **Effort:** xhigh  ·  **Estimate:** 17.2 agent-hours (elapsed about the same); planned finish day 13.6
- **Depends on:** P5-07
- **Goal:** Build the lab canvas: place and connect blocks under zone rules, route edges, undo, and do all of it by keyboard.
- **Context:** `docs/design-language/design-lab.md`; "1. Design Lab" (budgets, design notes); "Coding standards per language" (TypeScript row); "S8" (CSP); "Performance budget".
- **Scope:** In: lab route, canvas editor, scenario state store, orthogonal router, undo and redo, keyboard placement, run-mode hand-off to the player. Out: outline editor (P5-09), codec (P5-10), score card (P5-11).
- **Deliverables:**
  - `packages/site/src/lab/editor/`: canvas, state store, router, command history.
  - The lab route page in `packages/site/`, loading lab assets lazily.
  - Unit tests, Playwright tests and budget entries.
- **Implementation notes:**
  - One scenario state object is the single source of truth. Canvas and outline both edit it through commands.
  - The router is a pure, deterministic function of the topology. The same scenario always draws the same edges.
  - Placement validates zone rules and the 14-block, 24-edge cap in the UI, mirroring `sim-blocks` validation.
  - Rendering is SVG with classes and CSS variables. No `innerHTML`, no inline styles, no `eval`.
  - Labels are user text. Render them as text nodes only, with a length limit.
  - Editing idles with no timers and no animation frames. Editor JavaScript stays within 45 KB gzipped.
  - Run mode locks the sheet and feeds the trace to the unchanged player. Frame work stays within 12 ms at the 14-block limit.
- **Acceptance checks:**
  - `pnpm -r typecheck && pnpm -r lint && pnpm -r test` pass.
  - `pnpm e2e` passes: a keyboard-only test builds a five-block wallet, connects it, undoes and runs it.
  - `pnpm budget:size && pnpm budget:perf` pass with lab entries, including idle and heap checks.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - Router unit tests are snapshot-stable across runs.
- **Definition of done:**
  - [ ] Editor and lab route merged.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] Design gate, QA gate and accessibility gate passed.
  - [ ] Product-security gate passed for the new route and its CSP.
  - [ ] All lab front-end budgets are green in CI.
- **Escalate if:** the editor cannot fit 45 KB gzipped without a framework decision; label `needs:arch` with a size breakdown.
- **Open questions:** Svelte islands are limited to the wizard, matrices and map. This spec assumes a framework-free TypeScript editor.

#### P5-09 · Outline editor and run transcript

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Senior Front-End Developer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.7
- **Depends on:** P5-08
- **Goal:** Give keyboard and screen-reader users a complete path: a structured outline that edits the same scenario, and a transcript of each run.
- **Context:** "1. Design Lab" (design notes, outline); "Reduced motion, keyboard and screen readers"; `docs/design-language/design-lab.md`; the player's transcript component.
- **Scope:** In: outline editor for blocks, policies, connections, profile and faults; run transcript; focus management. Out: canvas features; the accessibility sign-off (P5-17).
- **Deliverables:**
  - `packages/site/src/lab/outline/`.
  - Transcript integration for lab runs, reusing the player's transcript.
  - Playwright tests with a keyboard-only and screen-reader-oriented path.
- **Implementation notes:**
  - The outline dispatches the same commands as the canvas. It keeps no separate state.
  - Every edit possible on the canvas is possible in the outline: add, remove, connect, move zone, set policy, set profile, add fault.
  - Use native form controls and list semantics before custom widgets. Each control has a visible label.
  - Validation errors are announced and name the rule, such as "a rail must sit in External parties".
  - The transcript lists traced events as text and summarises bulk results and verdicts.
  - Focus is preserved across edits and mode changes. Nothing moves focus without a user action.
  - Stay inside the 45 KB gzipped editor budget, shared with P5-08.
- **Acceptance checks:**
  - `pnpm -r typecheck && pnpm -r lint && pnpm -r test` pass.
  - `pnpm e2e` passes: a test completes challenge-sized edits using the outline only, with no pointer events.
  - A parity test shows the same command sequence gives the same scenario from canvas and outline.
  - Axe reports no violation on the lab route in both themes.
  - `pnpm budget:size && pnpm budget:perf` pass.
- **Definition of done:**
  - [ ] Outline editor and transcript merged.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and design gate passed.
  - [ ] Automated accessibility checks green; manual pass handed to P5-17.
- **Escalate if:** an edit exists on the canvas with no outline equivalent; raise on P5-07 under `needs:lead`.

#### P5-10 · Scenario schema, URL codec, file export and migration

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Product Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 13
- **Depends on:** P5-03
- **Goal:** Make a lab scenario shareable: one schema, a compact URL fragment form, file export and import, and migration between versions.
- **Context:** "1. Design Lab" (shareable scenarios, budgets, design notes); "S7. Threat model of the product" (tampered input, XSS rows); "Embed contract"; `lesson-schema`.
- **Scope:** In: scenario schema, codec, import and export, version migration, fuzz and round-trip tests. Out: editor UI; the security review (P5-15).
- **Deliverables:**
  - Scenario types in `crates/lesson-schema/`, with JSON Schema and generated TypeScript types.
  - `packages/site/src/lab/codec/`: encode, decode, validate, migrate.
  - Round-trip, property and fuzz-style tests.
- **Implementation notes:**
  - A scenario holds topology, policies, profile, faults and seed, plus a schema version.
  - A typical shared scenario fits 2 KB in the URL fragment. The decoder enforces a hard size cap before parsing.
  - All input is hostile. Validate against the schema, then against topology caps, before any use.
  - Decoding never throws to the page. It returns a typed error and a plain-text message.
  - Labels are length-limited text. They are never interpreted as markup or as a URL.
  - Money fields are minor-unit strings plus a currency code. The schema rejects numbers.
  - Old versions migrate forward by pure functions. Unknown future versions are refused with a clear message.
  - No compression library is added without a dependency issue.
- **Acceptance checks:**
  - `cargo test -p lesson-schema` passes.
  - `pnpm -r typecheck && pnpm -r test` pass, with a property test: decode(encode(s)) equals s.
  - A test asserts each reference-sized scenario encodes to 2 KB or less.
  - A corpus of malformed fragments and files yields typed errors only, with no exception.
  - `pnpm budget:size` passes.
- **Definition of done:**
  - [ ] Schema, codec and tests merged.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Architecture gate passed for the schema.
  - [ ] QA gate and product-security gate passed.
  - [ ] Format documented for P5-15 and for embedders.
- **Escalate if:** a 14-block scenario cannot fit 2 KB without compression; label `needs:arch` with measured sizes and options.

## Sub-phase 5c Score card and challenges

Purpose: show verdicts, write the six challenges and prove their solutions.

### E5.3 Score card and challenges

Goal: learners get an honest three-part verdict, six challenges and a path from each failure to the lesson that fixes it. Accountable: Product Engineer. Label: `epic:E5.3`.

#### P5-11 · Score card and verdict detail

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Product Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 14.3
- **Depends on:** P5-05, P5-08
- **Goal:** Show the three verdicts with their evidence, and link each failed invariant to the lesson that teaches the fix.
- **Context:** "1. Design Lab" (score card, reuse, budgets, design notes); `docs/design-language/design-lab.md`; "The invariant bar"; the score-result schema from P5-05.
- **Scope:** In: score card component, verdict detail, progress display, lesson links, replay of the first failing seed. Out: challenge pages (P5-13); evaluator logic.
- **Deliverables:**
  - `packages/site/src/lab/scorecard/`.
  - A block-to-note and invariant-to-lesson map compiled by `sdc` from the graph.
  - Unit and Playwright tests.
- **Implementation notes:**
  - Three verdicts: invariants held, SLOs met, cost in indicative units. Never one combined number.
  - Every result is labelled "simulated". Cost is labelled "indicative".
  - Progress is shown per seed while the Worker runs. The page stays responsive and cancellable.
  - A failed invariant offers "replay this seed", which plays the traced sample in the player.
  - Lesson links come from reviewed graph data only. No link is hard-coded in the component.
  - Verdicts use shape and text as well as colour. Histograms have a table view.
  - Amounts are formatted at the edge from minor-unit strings.
- **Acceptance checks:**
  - `pnpm -r typecheck && pnpm -r lint && pnpm -r test` pass.
  - `pnpm e2e` passes: a naive wallet shows a failed invariant with a working lesson link and replay.
  - `cargo run -p sdc -- build && cargo run -p sdc -- graph --check` pass.
  - `pnpm budget:size && pnpm budget:perf` pass; twenty seeds complete within 5 s with progress shown.
- **Definition of done:**
  - [ ] Score card merged on the lab route.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] Design gate and QA gate passed.
  - [ ] Automated accessibility checks green; manual pass handed to P5-17.
  - [ ] Wording of "simulated" and "indicative" approved by the Fable lead.
- **Escalate if:** an invariant has no lesson to link to; label `needs:lead` and list the gaps.

#### P5-12 · Challenges DL1 to DL6

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Fintech Domain SME and Content Author  ·  **Model:** Fable 5.2  ·  **Effort:** xhigh  ·  **Estimate:** 18.8 agent-hours (elapsed about the same); planned finish day 14.5
- **Depends on:** P5-05
- **Goal:** Write six challenges that make a team choose a design, then prove the choice under a fixed load and fault deck.
- **Context:** "1. Design Lab" (first challenges table, what ships); lessons I3, I9, E1, E2, G1 and the module C and K lessons on replication and batch windows; "Scenarios and fault injection"; `quality-scenario` notes; "Content status".
- **Scope:** In: briefs, constraints, load and fault decks, SLOs, reference solutions with trade-offs, stated naive designs, block default values. Out: UI; the solution test harness (P5-14).
- **Deliverables:**
  - `lessons/design-lab/dl1-rail-outage/` to `dl6-third-party-burst/`, each with `challenge.toml`, `brief.en.md`, `solution.toml` and `naive.toml`.
  - `quality-scenario` notes in `kb/` for every SLO used.
  - A block-defaults table with sources, in `kb/`.
  - A sign-off pack for the Fintech SME Reviewer.
- **Implementation notes:**
  - DL1: no lost top-up; balance never negative; 99% of payments answered in 2 s.
  - DL2: charged exactly once; shed load refused cleanly, never half-posted.
  - DL3: debits equal credits after catch-up; stand-in limits respected.
  - DL4: customer answered within ten seconds; every unknown resolved by inquiry within a stated window.
  - DL5: stated RPO met; every break found and classified.
  - DL6: fair quotas per client; first-party traffic keeps its latency budget.
  - Each reference solution states its trade-offs and its cost. At least one stated naive design per challenge must fail.
  - Every solution fits 14 blocks and 24 edges and passes on all twenty seeds.
  - Block defaults, such as timeouts and rail latency, are indicative, sourced, and SME-checked. Flag doubts "(verify with SME)".
  - Briefs: sentences under 25 words; money as minor-unit strings in TOML; no vendor names for cores.
- **Acceptance checks:**
  - `cargo run -p sdc -- check && cargo run -p sdc -- build` pass with the challenge files.
  - `cargo run -p sdc -- graph --check` passes.
  - `vale lessons/design-lab && lychee --offline lessons/design-lab` report no error.
  - Each `solution.toml` passes and each `naive.toml` fails, when run through the evaluator locally.
- **Definition of done:**
  - [ ] Six challenges, notes and defaults merged.
  - [ ] Peer review by the Motion and Visual Designer approved, for showability.
  - [ ] SME gate passed by the Fintech SME Reviewer; SME Verifier batch offered.
  - [ ] QA gate passed; content status set, with badges where unsigned.
  - [ ] Files handed to P5-14.
- **Escalate if:** a challenge cannot be solved within the block set or caps; label `needs:arch` and `needs:lead` with the missing capability.
- **Open questions:** The plan names no path or file format for challenges. This spec uses `lessons/design-lab/` and TOML scenario files.

#### P5-13 · Challenge library, progress and Markdown export

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Product Engineer  ·  **Model:** Sonnet 5.5  ·  **Effort:** medium  ·  **Estimate:** 3.8 agent-hours (elapsed about the same); planned finish day 14.7
- **Depends on:** P5-11, P5-12, P0-72
- **Goal:** Let learners browse challenges, track what they solved, and export a solved design as a Markdown file they own.
- **Context:** "1. Design Lab" (challenge library); "2. Decision toolkit" (exports); P0-72 export library; owner decision 6 (no analytics); "S7" (shared-origin and XSS rows).
- **Scope:** In: library page, challenge page shell, local progress, Markdown export. Out: challenge content; accounts; any server.
- **Deliverables:**
  - Challenge library and challenge routes in `packages/site/`.
  - Progress storage module under `packages/site/src/lab/progress/`.
  - Export template using the shared Markdown export library.
  - Unit and Playwright tests.
- **Implementation notes:**
  - Progress lives in local storage only. It holds challenge IDs and verdicts, and no personal data.
  - Stored progress is schema-validated on read. Corrupt data is discarded safely.
  - Export uses the P0-72 escaping-safe renderer. Learner labels are escaped; nothing is rendered as markup.
  - The export contains topology, policies, profile, faults, seed, the three verdicts, trade-offs and the share link.
  - Export states "simulated" results and the date. Nothing leaves the browser.
  - The library page is static HTML. Scripts load only on interaction.
  - A challenge opens the editor with its fixed load and fault deck locked.
- **Acceptance checks:**
  - `pnpm -r typecheck && pnpm -r lint && pnpm -r test` pass.
  - `pnpm e2e` passes: solve a challenge with its reference solution, see progress, export, and re-import the share link.
  - An export test with hostile labels produces inert Markdown.
  - `pnpm --filter site build && pnpm csp:check && pnpm budget:size` pass.
- **Definition of done:**
  - [ ] Library, progress and export merged.
  - [ ] Peer review by the Principal Software Engineer or Platform Engineer approved.
  - [ ] QA gate and design gate passed.
  - [ ] Automated accessibility checks green; manual pass handed to P5-17.
  - [ ] Round trip through URL fragment and file export demonstrated.
- **Escalate if:** the export library lacks a needed block type; open an issue on P0-72 and label `needs:arch`. Do not write a second renderer.

#### P5-14 · Solution tests across all seeds

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** QA and QE Lead  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 14.9
- **Depends on:** P5-12
- **Goal:** Prove in CI that every reference solution passes and every stated naive design fails, on all twenty seeds.
- **Context:** "Definition of done per phase" (Phase 5); milestone M6 exit gate; "Quality strategy" (both directions asserted); "Golden trace and schema policy".
- **Scope:** In: native test harness over challenge files, golden score results, CI job. Out: fixing challenges or blocks.
- **Deliverables:**
  - `crates/sim-blocks/tests/challenges.rs`, reading `lessons/design-lab/`.
  - Committed golden score results per challenge and seed.
  - A CI step in the existing Rust test workflow, and a WASM-versus-native equality test.
- **Implementation notes:**
  - Both directions are asserted. A naive design that passes on any seed is a failure.
  - A naive design must fail for its stated reason: the named invariant or SLO, not an unrelated one.
  - The seed list is the constant from P5-05. The test fails if a challenge uses another list.
  - Golden score results follow the golden policy. A change needs a stated reason in the pull request.
  - Native and WASM runs must give identical results for every challenge.
  - A new challenge is picked up automatically from its folder; no test edit is needed.
- **Acceptance checks:**
  - `cargo test -p sim-blocks --test challenges` passes: six solutions pass and all naive designs fail on twenty seeds.
  - `cargo insta test --workspace --check` passes with the new goldens.
  - `pnpm -r test` passes the native-versus-WASM equality test.
  - A scratch change that weakens one reference solution turns the test red.
- **Definition of done:**
  - [ ] Harness and goldens merged; job required on `main`.
  - [ ] Peer review by the Principal Software Engineer approved.
  - [ ] Findings on challenges filed against P5-12 and closed.
  - [ ] Evidence recorded for the M6 exit gate.
- **Escalate if:** a reference solution fails on some seeds; return P5-12 to In progress and label `needs:sme`. Do not change the seed list.
- **Open questions:** The QA and QE Lead authors this and holds the QA gate. The Principal Software Engineer's peer review stands in for the gate on this pull request.

#### P5-19 · Challenge DL7: stop a mule cash-out

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Fintech Domain SME and Content Author  ·  **Model:** Fable 5.2  ·  **Effort:** high  ·  **Estimate:** 9.4 agent-hours (elapsed about the same); planned finish day 19.3
- **Depends on:** P5-12, P5-14, P5-18
- **Goal:** A team designs a receiving-side control that stops a mule cash-out and still answers payday payments in time. The full challenge title is "Stop a mule cash-out without blocking payday".
- **Context:** "Financial crime detection (module Q): Phase 2, 3, 4 and 5 impact" (Phase 5); "1. Design Lab" (first challenges); lessons Q3 and Q10; MF-74 and MF-87; "Financial crime detection (module Q): Content safety rules" (rules 1 to 7); P5-12 (challenge format); P5-14 (solution tests); P5-18 (policy slot).
- **Scope:** In: brief, load and fault deck, SLOs, reference solution, naive design, and the pass and fail test for DL7. Out: new blocks or policies, changes to the P5-14 harness, a second challenge for parts 2 to 4.
- **Deliverables:**
  - `lessons/design-lab/dl7-mule-cash-out/` with `challenge.toml`, `brief.en.md`, `solution.toml` and `naive.toml`.
  - `quality-scenario` notes in `kb/` for the SLOs.
  - Golden score results for DL7 through the P5-14 harness.
- **Implementation notes:**
  - The deck joins a payday burst of good credits with one mule preset from the attack deck of P1-161.
  - Score two invariants: funds under review are never available to withdraw, and every alert is reviewed before its hold expires.
  - The SLO is the share of good payments answered in time. A solution that holds all payments must fail it.
  - The naive design credits first and scores later. It must fail on the Q3 invariant, not on a different one.
  - The reference solution uses the risk-check slot and a capacity-bound queue. It states its trade-offs and its cost.
  - Show money that arrives and leaves. Do not show how a person gets or operates an account.
  - All values are invented and have the label simulated. No text says how to stay below a control.
  - The solution fits 14 blocks and 24 edges and passes on all twenty seeds.
  - The brief has short sentences, no vendor names for cores, and money as minor-unit strings in TOML.
- **Acceptance checks:**
  - `cargo run -p sdc -- check && cargo run -p sdc -- build` pass with the DL7 files.
  - `cargo test -p sim-blocks --test challenges` passes. DL7 passes with the solution and fails with the naive design on twenty seeds.
  - `cargo run -p sdc -- graph --check` passes.
  - `vale lessons/design-lab && lychee --offline lessons/design-lab` report no error.
- **Definition of done:**
  - [ ] Challenge, notes and golden results merged.
  - [ ] Peer review by the Motion and Visual Designer approved, for showability.
  - [ ] SME gate passed. The Payments Operations Reviewer checked the hold and payday claims.
  - [ ] Content-security gate passed for the content-safety rules.
  - [ ] QA gate passed. Evidence recorded for the M6 exit gate.
- **Escalate if:** no design meets both the invariants and the SLO on all seeds; label `needs:arch` and `needs:lead`. Do not change the seed list. A brief needs detail on how mule accounts operate; stop and label `needs:security`.

## Sub-phase 5d Hardening and release

Purpose: security review, accessibility pass and the go or no-go decision for M6.

### E5.4 Hardening and release

Goal: the Design Lab meets the M6 exit gate with security, accessibility and SME gates signed. Accountable: Product and Team Lead. Label: `epic:E5.4`.

#### P5-15 · Security review of scenario parsing, URL state and the Worker boundary

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Application Security Engineer  ·  **Model:** Opus 5.5  ·  **Effort:** high  ·  **Estimate:** 8.6 agent-hours (elapsed about the same); planned finish day 13.3
- **Depends on:** P5-10
- **Goal:** Confirm that hostile scenarios, shared links and Worker messages cannot run script, exhaust the browser or corrupt results.
- **Context:** "S7. Threat model of the product" (tampered input, XSS, embed rows); "S8" (CSP); "1. Design Lab" (design notes on parsing and labels); the P5-10 format documentation.
- **Scope:** In: review and tests of the codec, schema validation, `sim-blocks` topology parsing, Worker protocol, export paths and lab CSP; threat-model update. Out: authoring fixes outside small hardening patches.
- **Deliverables:**
  - `docs/security/reviews/design-lab-review.md` with findings and verdict.
  - Fuzz targets for scenario decoding and for `run` with topology params.
  - Negative tests under `packages/site/tests/lab-security/`.
  - Threat model updated with the lab's data flows.
- **Implementation notes:**
  - Fuzz the decoder and the engine entry point. No panic, no hang, bounded memory and steps.
  - Test oversized fragments, deep nesting, cap violations, cyclic topologies and unknown versions.
  - Test labels containing markup, script URLs and control characters in canvas, outline, transcript and export.
  - Check the Worker accepts only schema-valid messages, and that the page validates Worker replies.
  - Check `'wasm-unsafe-eval'` is limited to the lab routes and no inline script or style exists.
  - Check local-storage progress import against tampering.
- **Acceptance checks:**
  - Fuzz targets run for the agreed time with no crash; the corpus is committed.
  - `pnpm e2e` passes with the lab security suite.
  - `pnpm --filter site build && pnpm csp:check` pass.
  - `cargo test -p sim-blocks` passes with the new negative tests.
  - Manual: no open critical or high finding.
- **Definition of done:**
  - [ ] Review record, fuzz targets and tests merged.
  - [ ] Critical and high findings fixed and verified.
  - [ ] Peer review by the Security and Compliance Reviewer or Principal Software Engineer approved.
  - [ ] Security Red-Team Reviewer approved the record.
  - [ ] Threat model updated; sign-off recorded for the M6 exit gate.
- **Escalate if:** script execution or an unbounded run is achieved from a shared link; stop, label `needs:security`, and notify the Maintainer agent.
- **Open questions:** Only P5-10 is a dependency. The Worker host (P5-06) and exports (P5-13) must exist before this review can finish.

#### P5-17 · Manual accessibility pass on the Design Lab

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Accessibility Reviewer  ·  **Model:** Sonnet 5.5  ·  **Effort:** high  ·  **Estimate:** 7.5 agent-hours (elapsed about the same); planned finish day 15.1
- **Depends on:** P5-09, P5-11, P5-13
- **Goal:** Verify by hand that a keyboard or screen-reader user can build, run, score and export a design, to WCAG 2.2 AA.
- **Context:** "Reduced motion, keyboard and screen readers"; "Quality strategy" (Accessibility row); "1. Design Lab" (outline editor); `docs/design-language/design-lab.md`.
- **Scope:** In: manual review of canvas, outline editor, score card, challenge library and export; findings; re-test; signed checklist. Out: building fixes. The reviewer never builds what it reviews.
- **Deliverables:**
  - `docs/accessibility/reviews/design-lab.md`: signed checklist, test matrix, findings.
  - One issue per finding, assigned to the building persona.
  - Sign-off comment on this issue.
- **Implementation notes:**
  - Complete challenge DL1 end to end using the keyboard only, then again with a screen reader.
  - Test at least two screen-reader and browser pairs, both themes, reduced motion and 200% zoom.
  - Check focus order, visible focus, target size, names and roles, error messages and live-region announcements.
  - Check the score card conveys verdicts without colour, and histograms have a text alternative.
  - Check the small-screen variant and reflow at 320 CSS pixels.
  - Check that a run in progress can be paused or cancelled, and nothing flashes.
- **Acceptance checks:**
  - `pnpm e2e` passes, including axe on every lab and challenge page.
  - Manual: every checklist item is pass, or has a linked issue.
  - Manual: no open finding at WCAG A or AA level at sign-off.
- **Definition of done:**
  - [ ] Checklist merged and signed.
  - [ ] All A and AA findings fixed by their owners and re-tested.
  - [ ] Peer review of the record by the QA and QE Lead approved.
  - [ ] Accessibility gate recorded for the M6 exit gate.
- **Escalate if:** an edit cannot be done without a pointer; return P5-09 to In progress and label `needs:lead`.

#### P5-16 · Design Lab go or no-go review

- **Status:** Pending
- **Milestone:** M6  ·  **Owner:** Product and Team Lead  ·  **Model:** Fable 5.2  ·  **Effort:** medium  ·  **Estimate:** 4.7 agent-hours (elapsed about the same); planned finish day 15.3
- **Depends on:** P5-09, P5-13, P5-14, P5-15, P5-17
- **Goal:** Decide, against the M6 exit gate, whether the Design Lab ships, and record the decision with evidence.
- **Context:** "Milestones" (M6 row); "Definition of done per phase" (Phase 5); "1. Design Lab" (budgets); "Extensions" risks; "Rollback".
- **Scope:** In: evidence check, decision record, owner questions, backlog re-rank. Out: fixing findings; new scope.
- **Deliverables:**
  - `docs/releases/m6-design-lab-go-no-go.md`: checklist, evidence links, decision, open risks.
  - A lead digest entry with budget spend and owner questions.
  - Follow-up issues for anything deferred.
- **Implementation notes:**
  - Gate item 1: all lab budgets pass in CI on `main`.
  - Gate item 2: every reference solution passes and every naive design fails, on all twenty seeds.
  - Gate item 3: existing golden traces are unchanged since the policy extraction.
  - Gate item 4: accessibility, security and SME gates are signed. Unverified batches ship with the badge.
  - Gate item 5: shared scenarios round-trip through the URL fragment and file export.
  - Confirm results are labelled "simulated" everywhere, and the P0-79 threat-model review for M6 is filed.
  - A no-go lists each failing item with an owner. The lead never widens scope in the decision.
- **Acceptance checks:**
  - `make verify` is green on `main`.
  - `pnpm budget:size && pnpm budget:perf` pass with all lab entries.
  - `cargo insta test --workspace --check` passes.
  - Manual: each gate item links to its evidence; the rollback path was checked.
- **Definition of done:**
  - [ ] Decision record merged.
  - [ ] Peer review by the Solution Architect approved.
  - [ ] QA and QE Lead confirmed the release-gate evidence.
  - [ ] Owner informed through the digest; owner questions batched.
  - [ ] Milestone M6 closed, or a dated no-go with follow-up issues recorded.
- **Escalate if:** a gate item fails and cannot be fixed within the milestone; escalate to the Program Supervisor under `needs:supervisor`, with options and a recommendation.
