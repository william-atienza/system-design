# Product threat model

Owner: P0-46 (Application Security Engineer). Co-signed by the Security Red-Team Reviewer (owner decision 11). Plan reference: S7 (threat model of the product), S8 (lifecycle and supply chain), S9 (agent controls), "Embed contract", "Code-lab runner for Phase 4". Decisions: [ADR-005](../adr/ADR-005-security-architecture.md). Diagram and element IDs: [data-flow diagram](dfd.md).

This document covers the product: the repository, the build and release pipeline, the deployed site, the embeddable player and the future lab runner. The curriculum's security lessons are module F. The rules agents follow are the [agent security policy](agent-security-policy.md); this model cites them by ID and does not restate them.

Contents: [Fixed facts](#fixed-facts) · [Assets](#assets) · [Actors](#actors) · [Assumptions](#assumptions) · [STRIDE table](#stride-table) · [S7 coverage](#s7-coverage) · [Accepted gaps](#accepted-gaps) · [Residual risks](#residual-risks) · [Review triggers](#review-triggers)

## Fixed facts

These are architecture facts. Changing any of them is a [review trigger](#review-triggers).

- The site is static. There is no backend, no API, no database and no server-side code.
- There are no accounts and no sign-in. The site collects no personal data.
- There is no analytics and no telemetry (owner decision 6). Progress stays in the learner's browser.
- There are no third-party origins: no CDN scripts, fonts, images, frames or beacons.
- The site runs on its own custom domain, not a shared `github.io` origin (owner decision 2, P0-76), so its storage is not shared with other projects.
- The WASM engine has no imports. It exports its memory and `alloc`, `dealloc`, `run` and `version` over a pointer-and-length ABI (ADR-002 rule 5). It has no clock, network or storage access.
- GitHub Pages cannot set response headers, so the CSP is a `<meta>` tag (S8).

## Assets

| ID  | Asset                                  | Why it matters                                                                                                     |
| --- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| A1  | Integrity of the code users run        | Banks embed and rely on the course. Malicious code on the site reaches every learner and every host page's iframe. |
| A2  | Correctness of lesson content          | Wrong security or regulatory guidance misleads teams who make real decisions.                                      |
| A3  | The course origin's reputation         | A defaced or hijacked domain damages trust and could phish learners.                                               |
| A4  | Learner progress                       | Low value, no personal data, but learners expect it to survive and stay private.                                   |
| A5  | Repository and pipeline credentials    | The owner's account, the settings App key, the Pages deploy identity, release signing.                             |
| A6  | Availability of the site and the embed | Courses and intranet pages depend on it.                                                                           |
| A7  | Unpublished vulnerability reports      | Leaking one before the fix exposes users.                                                                          |

## Actors

| ID  | Actor                                | Capability assumed                                                                                                          |
| --- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| T1  | Anonymous internet user              | Opens issues and comments, forks, opens pull requests, crafts URLs and files, hosts pages that embed or link to the course. |
| T2  | Hostile host page                    | Embeds the player and sends any `postMessage`; controls the surrounding page and its CSP.                                   |
| T3  | Compromised dependency or maintainer | Publishes a malicious version of a crate, npm package or GitHub Action.                                                     |
| T4  | Manipulated agent                    | An agent session that follows injected text or holds more access than its task needs (S9).                                  |
| T5  | Network attacker                     | On the learner's network; can see and alter non-HTTPS traffic and DNS answers.                                              |
| T6  | Malicious learner                    | Edits their own progress file or URL; shares crafted links or files with other learners.                                    |
| T7  | Domain or account takeover           | Takes over the DNS record, the domain registration or the owner's GitHub account.                                           |

## Assumptions

- GitHub, GitHub Pages, GitHub Actions and the browser sandbox work as documented. A failure in them is out of scope, except where a control below limits the damage.
- Browsers are evergreen. Trusted Types are enforced only where supported; elsewhere the other XSS controls stand alone.
- The owner keeps the owner account protected with two-factor authentication and controls the domain registration and DNS.
- Learners are not authenticated and the site holds nothing about them, so confidentiality threats concern only their own browser.

## STRIDE table

Each row names the vector, the control, the task that owns the control, and how it is verified. S7 is the S7 threat it extends: 1 malicious code, 2 XSS, 3 hostile trace input, 4 embed abuse, 5 shared origin, 6 offline cache, 7 lab runner escape, 8 misleading content, 9 agent manipulation. "Issue" means a control with no task yet; it is listed under [Residual risks](#residual-risks).

### Authoring and build (TB1, TB2)

| ID  | Element or flow | STRIDE | Threat and vector                                                                                      | Control                                                                                                                                                    | Owner task          | Verification                                                                 | S7  |
| --- | --------------- | ------ | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------- | --- |
| R1  | E1, F1          | S      | Someone posts a review or comment that looks like an agent's verdict, to get a change merged.          | Only counted verdicts (login, head SHA, verdict line, dispatched session) count until P0-75; then bot accounts and required approvals.                     | P0-54, P0-75        | Review of merges; `two-key` check after P0-75                                | 9   |
| R2  | E1, F15         | T, E   | Prompt injection in an issue, pull request, comment, web page or dependency README makes an agent act. | Text is data (ASP-50 to ASP-58); injection handling (ASP-60); only listed instruction sources; forbidden actions (ASP-20 to ASP-29).                       | P0-54, P0-73        | Tabletop test each quarter; `injection-examples.md`                          | 9   |
| R3  | E1              | E      | An agent holds more access than its task needs, or uses the owner's admin rights.                      | Settings only through `apply-settings` (ASP-22); fine-grained tokens per role group; no admin scope for agents.                                            | P0-48, P0-75        | Ruleset has no bypass actors; token scope audit                              | 9   |
| R4  | E1, F1          | R      | A harmful change cannot be traced to the session that wrote it.                                        | Signed commits, DCO sign-off and `Agent:` trailer; weekly digest of dependency and workflow changes.                                                       | P0-02, P0-48, P0-54 | `dco` required check; signed-commit rule; digest                             | 9   |
| R5  | F1, E2          | T      | A direct push or force-push to `main` bypasses review.                                                 | `main` ruleset: pull request required, no force push, no deletion, no bypass actors.                                                                       | P0-48               | Direct push rejected (repo-settings verification)                            | 1   |
| R6  | F1, E2          | T, E   | A change to a workflow, lockfile, CSP, service worker or runner slips through one review.              | Two-key approval on ASP-35 paths through CODEOWNERS; sensitive paths decided by the diff.                                                                  | P0-48, P0-75        | CODEOWNERS review request; counted verdicts                                  | 1   |
| R7  | F2              | T      | A malicious or typo-squatted crate or npm package enters the build.                                    | Dependency issue for every new package; `cargo deny` sources and licences; frozen lockfiles; dependency review; Dependabot cooling-off.                    | P0-49               | `dependency issue linked`, `cargo deny and cargo audit`, `dependency review` | 1   |
| R8  | F2, E3          | E      | An npm install script or a Rust build script runs attacker code on the runner.                         | `ignore-scripts=true`; build scripts and proc macros banned in the workspace; pull-request jobs have no secrets and a read-only token.                     | P0-49, P0-50        | `.npmrc` check; `check-unsafe.sh`                                            | 1   |
| R9  | F3, E3          | T, E   | A pull request edits a workflow to steal a secret or write to the repository.                          | Actions pinned by SHA; top-level `permissions: contents: read`; no `pull_request_target` that runs PR code (ASP-82); workflow linting; CodeQL for actions. | P0-49, P0-50        | `actions pinned and permissions declared`; actionlint; CodeQL                | 1   |
| R10 | E3              | I      | A secret is printed in a log or committed.                                                             | Secret scanning with push protection; secrets only in the `admin` environment; masked tokens; agents never handle secrets (ASP-23, ASP-70).                | P0-48               | Push-protection test (repo-settings verification)                            | 1   |
| R11 | E3, E2          | E      | A pull request reaches the settings App key and changes repository settings.                           | The `admin` environment allows `main` only; settings applied from `main` after two keys; token minted per run and revoked.                                 | P0-48               | Dispatch from a branch is refused                                            | 1   |
| R12 | E3              | D      | A new advisory or a slow dependency turns every pull request red.                                      | Documented exception path with expiry; daily scan files one issue.                                                                                         | P0-49               | `supply-chain.md` procedure                                                  | 1   |
| R13 | F4a, E5         | T      | Build output differs from the reviewed source (cache poisoning, a tampered tool).                      | Pinned toolchains and tools; `--locked` builds; build manifest check; SLSA level 2 provenance.                                                             | P0-39, P0-51, P0-52 | Manifest check in CI; attestation verify                                     | 1   |
| R14 | F4b, E6         | S, E   | Someone other than the deploy job publishes to Pages.                                                  | Pages deploy through OIDC from `main` only, in a protected environment; no long-lived deploy token.                                                        | P0-40               | Environment rule; deploy from a branch refused                               | 1   |
| R15 | F17, E16        | T, S   | A tampered container image or release artefact is presented as genuine.                                | Signed attestations with Sigstore; SBOM; signed multi-arch image.                                                                                          | P0-52               | `gh attestation verify` in the release check                                 | 1   |
| R16 | F16, E2         | I      | An unpublished vulnerability report leaks before the fix.                                              | Private vulnerability reporting only; fixes in the advisory's private fork; agents never quote report content.                                             | P0-47               | Disclosure process; test report                                              | –   |
| R17 | E2              | T      | Repository or project measurement drifts (branch protection removed, token permissions widened).       | Settings as code with read-back verification; OpenSSF Scorecard weekly.                                                                                    | P0-48, P0-53        | `apply-settings` summary; Scorecard target 7                                 | 1   |

### Hosting and the course origin (TB3, TB4)

| ID  | Element or flow | STRIDE | Threat and vector                                                                                         | Control                                                                                                                                                                 | Owner task                        | Verification                                                           | S7  |
| --- | --------------- | ------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------- | --- |
| R20 | E6, F5          | S      | A dangling DNS record or an unverified Pages domain lets someone else serve content on the course domain. | Custom domain verified in the GitHub account settings; DNS records kept with the deploy configuration; HTTPS enforced.                                                  | P0-76                             | Domain verification shown; HTTPS-only check                            | 5   |
| R21 | F5, F5b         | T, I   | A network attacker alters assets in transit.                                                              | HTTPS enforced by Pages; HSTS through the browser's HTTPS defaults; SRI on static script and style tags; hashed filenames.                                              | P0-40, P0-51, P0-76               | SRI and manifest check in CI                                           | 1   |
| R22 | E7, F7          | T, E   | Cross-site scripting through lesson content, notes or Markdown.                                           | No raw HTML in lessons; schema-validated content; the renderer builds DOM with safe APIs; `innerHTML` banned by lint; strict meta CSP; Trusted Types.                   | P0-18, P0-19, P0-24, P0-50, P0-51 | `sdc check`; ESLint rule; `csp:check`; XSS fixtures                    | 2   |
| R23 | E7, F7          | T, E   | Cross-site scripting through URL fragment or query state.                                                 | Fragment state parsed by a schema-validated codec, never written as HTML; size limit.                                                                                   | P0-56, P5-10                      | Fuzzing of the codec; unit tests                                       | 2   |
| R24 | E7, F14         | T      | Cross-site scripting through the search index or search results.                                          | The index is built from site output only; results rendered as text; Pagefind loaded from the same origin under the CSP.                                                 | P0-32, P0-51                      | XSS fixture page in the search build                                   | 2   |
| R25 | E7              | I      | A third-party origin learns which lessons a learner reads.                                                | No third-party origins at all; `default-src 'self'`; referrer policy meta tag.                                                                                          | P0-51                             | `csp:check` rejects other origins                                      | –   |
| R26 | E7              | T      | The page is framed by another site to trick clicks (clickjacking).                                        | Accepted gap: `frame-ancestors` cannot be set by meta tag. Compensating: no state-changing actions of value; the `_headers` file sets it on hosts that support headers. | P0-51                             | See [Accepted gaps](#accepted-gaps)                                    | 4   |
| R27 | E7, E9          | D      | A crafted lesson or scenario freezes the page.                                                            | Step and size limits; no idle loop; heavy work in WASM with bounded input.                                                                                              | P0-16, P0-23, P0-56               | Fuzz corpus; performance budgets                                       | 3   |
| R28 | F6, E8          | T, D   | A crafted scenario or imported file crashes or hangs the engine, or produces a misleading trace.          | Bounded parsing; size and step limits; typed errors, never a trap; fuzzing of `run`.                                                                                    | P0-10, P0-16, P0-56               | `cargo fuzz` corpus in CI; property tests                              | 3   |
| R29 | E8              | E      | The engine escapes its sandbox or gains a capability (network, clock, storage).                           | No imports; exports fixed to the ADR-002 list; `unsafe` only in the reviewed shim; export gate in CI.                                                                   | P0-16, P0-50                      | `check-wasm-exports.sh` (exports exact, no imports); `check-unsafe.sh` | 3   |
| R30 | E8, F6          | T      | A memory-safety bug in the shim corrupts the trace (out-of-bounds read, double free).                     | Pointer and length checks in the shim; `SAFETY:` comments; ownership rules of ADR-002; fuzzing across the ABI.                                                          | P0-16, P0-56                      | Fuzzing; review under the unsafe policy                                | 3   |
| R31 | E9, F8          | T      | A stale or poisoned cache keeps serving old or altered assets.                                            | Hashed assets; versioned cache; tested update flow; same-origin fetches only; kill switch.                                                                              | P0-33, P0-56, P0-78               | Update-flow test; kill-switch rehearsal                                | 6   |
| R32 | E9              | D      | A broken service worker keeps learners on a broken version.                                               | Kill-switch worker and rollback runbook.                                                                                                                                | P0-78                             | Rehearsed once                                                         | 6   |
| R33 | E10, F9         | I      | Another project on the same origin reads progress.                                                        | Custom domain, not `github.io`; progress holds no personal data.                                                                                                        | P0-76, P0-31                      | Domain check; progress schema review                                   | 5   |
| R34 | F10, E15        | T, E   | An imported progress file carries a script or an oversized payload.                                       | Schema-validated import; size limit; values treated as data and never as HTML.                                                                                          | P0-31, P0-56                      | Fuzzing of the import; unit tests                                      | 2   |
| R35 | F10b, E15       | I      | An exported progress file reveals something private.                                                      | Progress holds lesson IDs, states and dates only; no personal data.                                                                                                     | P0-31                             | Schema review                                                          | –   |
| R36 | E10             | R      | A learner disputes their progress record.                                                                 | Accepted: progress is self-reported and has no value outside the learner's browser.                                                                                     | –                                 | Not needed                                                             | –   |
| R37 | E6              | D      | Pages is down or rate-limited.                                                                            | Service worker serves visited lessons offline; the portable build can move to another host.                                                                             | P0-33, P0-51                      | Offline test                                                           | –   |

### Embed and lab runner (TB5)

| ID  | Element or flow | STRIDE | Threat and vector                                                     | Control                                                                                                                                  | Owner task   | Verification                                       | S7  |
| --- | --------------- | ------ | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------- | --- |
| R40 | F11, E11        | S, T   | A hostile host page sends forged `postMessage` commands.              | Minimal, versioned message API; origin and schema checks on every message; unknown messages ignored.                                     | P1-28, P1-53 | Embed security review; message fuzz tests          | 4   |
| R41 | E11             | I      | The embed leaks course-origin storage or secrets to the host.         | `sandbox="allow-scripts"` gives an opaque origin; embed mode uses no storage and holds no secrets.                                       | P1-28        | Embed test page checks storage is unused           | 4   |
| R42 | F12             | I      | The embed sends data to an unintended window.                         | `postMessage` with an explicit target origin where known; messages carry no state beyond the documented API.                             | P1-28, P1-53 | Review; unit tests                                 | 4   |
| R43 | E11, F11        | T      | A crafted iframe URL injects scenario state that misleads the viewer. | Same schema-validated fragment codec as the site; the embed shows the scenario it runs.                                                  | P1-28, P5-10 | Fuzzing of the codec                               | 3   |
| R44 | E12             | E      | The course runs script in the host page.                              | No course script runs in the host page; the host needs only `frame-src` for the course domain.                                           | P1-28        | Embedding guide; review                            | 4   |
| R45 | E11             | D      | A host breaks when the embed API changes.                             | Versioned URLs; a major version stays live 12 months after its successor.                                                                | P1-28        | Release checklist                                  | 4   |
| R46 | E13, F13        | E      | Lab code reaches the network, the page or the service worker.         | Sandboxed iframe with an opaque origin; worker from a blob URL under `worker-src blob:`; `connect-src 'none'`; no service worker access. | P4-12, P4-20 | Escape tests                                       | 7   |
| R47 | E13             | D      | Lab code loops forever or exhausts memory.                            | Time and memory limits; the worker is terminated on timeout.                                                                             | P4-12, P4-20 | Escape tests include a loop and a large allocation | 7   |
| R48 | E13, F13        | T      | Arbitrary code runs because a lab accepts edited code.                | Precompiled bundles; code is read-only in release 1, so no `eval`.                                                                       | P4-12        | CSP has no `unsafe-eval`; review                   | 7   |

### Content (A2)

| ID  | Element or flow | STRIDE | Threat and vector                                                   | Control                                                                                                                            | Owner task          | Verification                        | S7  |
| --- | --------------- | ------ | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------- | --- |
| R50 | E7, E2          | T      | Wrong security or regulatory guidance is published as reviewed.     | SME and content-security gates; content status badges ("unreviewed", "not yet independently verified"); sources recorded in notes. | P0-30, review gates | Gate records; badge shown per state | 8   |
| R51 | E2, F1          | T      | A contributor adds real account, card or personal data to a lesson. | Documented test values only (ASP-74); secret scanning; content review.                                                             | P0-48, review gates | Secret scanning; SME gate           | 8   |

## S7 coverage

| S7 threat                         | Rows                      |
| --------------------------------- | ------------------------- |
| 1 Malicious code reaches users    | R5 to R15, R17, R21       |
| 2 Cross-site scripting            | R22, R23, R24, R34        |
| 3 Tampered or hostile trace input | R27 to R30, R43           |
| 4 Abuse of the embeddable player  | R26, R40 to R42, R44, R45 |
| 5 Shared-origin data exposure     | R20, R33                  |
| 6 Stale or poisoned offline cache | R31, R32                  |
| 7 Lab runner escape               | R46 to R48                |
| 8 Misleading content              | R50, R51                  |
| 9 Agent manipulation              | R1 to R4                  |

Every element (E1 to E18) and flow (F1 to F17) in the [data-flow diagram](dfd.md) appears in at least one row. E14 (learner) appears through F7, F10 and R23; E18 (reporter) through F16 and R16.

## Accepted gaps

| Gap                                             | Why                                                                            | Compensating control                                                                                                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `frame-ancestors` cannot be set (R26)           | A meta CSP ignores it, and Pages cannot set headers.                           | The site has no accounts and no state-changing action of value, so clickjacking gains little. The embed is the supported framing path. The `_headers` file sets it on capable hosts. |
| No CSP violation reporting                      | A meta CSP cannot set `report-to`, and there is no backend to receive reports. | `csp:check` in CI rejects unhashed inline script and style and any other origin before deploy (P0-51).                                                                               |
| `'wasm-unsafe-eval'` is page-wide on WASM pages | CSP has no per-module grant.                                                   | Only same-origin, hashed WASM is fetched; the manifest check covers it; WASM pages have no other dynamic code.                                                                       |
| Trusted Types only where supported              | Not every browser enforces them.                                               | The other XSS controls (no raw HTML, lint ban on sinks, schema validation) stand on their own.                                                                                       |
| No HSTS preload header                          | Pages sets its own headers.                                                    | Pages enforces HTTPS and redirects HTTP; the domain can be submitted for preload once the owner chooses it.                                                                          |

## Residual risks

| Risk                                                                                    | Rows       | Why it remains                                 | Follow-up                                                                                    |
| --------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Until P0-75, every agent shares the owner's account and GitHub cannot enforce two keys. | R1, R3, R6 | Bot accounts do not exist yet.                 | P0-75; process rule in [Interim operation](agent-security-policy.md#interim-operation).      |
| Owner decision 2 (domain) is still open, so the site would launch on `github.io`.       | R20, R33   | The custom domain is not chosen.               | Owner decision 2 and P0-76 before any public deploy.                                         |
| Takeover of the owner's GitHub account or the domain registrar account.                 | R14, R20   | A single human holds both.                     | Owner keeps two-factor authentication on both; the rollback runbook (P0-78) covers recovery. |
| A compromise of GitHub itself (Actions, Pages, the dependency graph).                   | R7, R13    | Outside the project's control.                 | Provenance lets users verify artefacts (P0-52).                                              |
| A malicious dependency that passes review and the cooling-off period.                   | R7         | Review and scanners cannot see every backdoor. | Minimal dependencies in WASM; SBOM to scope the blast radius; daily advisory scan.           |
| Misleading content reviewed only by agents.                                             | R50        | No human SME (owner decision 4).               | Two independent models; badges; "report an error" link.                                      |

## Review triggers

Re-review this model, and ADR-005, before merging any of these. The Application Security Engineer holds the gate, and the review is also run at each milestone exit (P0-79).

- Any change that passes the architecture gate: the trace contract, the schema, the WASM ABI or the public player API.
- A new origin: a CDN, a font host, an API, an iframe source or a link-preview service.
- A new use of browser storage, cookies, IndexedDB or the Cache API.
- Analytics, telemetry or error reporting of any kind (owner decision 6).
- A new input surface: a new URL parameter, file import, `postMessage` message, search source or editable lab code.
- A backend, accounts or personal data of any kind.
- A new hosting provider, a change to the custom domain, or headers set in a new way.
- A change to the embed contract or the lab runner sandbox.
- A new class of agent access: a new token scope, bot account or workflow with a write permission.
