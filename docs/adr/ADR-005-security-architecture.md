# ADR-005: Security architecture

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** Application Security Engineer (author), Security Red-Team Reviewer (co-signer), Solution Architect (architecture gate)
- **Task:** P0-46
- **Review date:** 2027-05-31, and at each milestone exit (P0-79)
- **Supersedes / Superseded by:** none
- **Amendments:** none (dated lines only; see README)

## Context

The product is a teaching course that banks will embed and rely on, so its main asset is trust: the code users run must be the code that was reviewed, and the course must not become a way into a learner's browser or a host page. The plan fixes the shape (S7, S8, "Embed contract", "Code-lab runner for Phase 4") and ADR-001 to ADR-004 fix the stack, the WASM ABI, the content formats and the graph. Agents write most of the code, so they are actors in the threat model (S9). The [threat model](../security/threat-model.md) and [data-flow diagram](../security/dfd.md) hold the analysis; this ADR records the decisions they rest on.

Constraints: GitHub Pages serves the public site and cannot set response headers; a local container (ADR-001, P0-81) serves the same output inside bank networks with real headers. There is no human security reviewer (owner decision 11). There is no analytics (owner decision 6). The custom domain (owner decision 2) is not chosen yet.

## Decision

1. **No server side.** The product is a static site. It has no backend, API, accounts, sign-in, cookies or personal data. Progress lives in the learner's browser only (owner decision 6). Adding any of these needs a new ADR.
2. **One origin per deployment, never shared.** On Pages the site runs on its own custom domain, never a shared `github.io` origin, before any public deploy (P0-76). In the local container (ADR-001 hosting mode, P0-81) it runs on a hostname the operator gives it alone; the install guide says so. In both modes it loads nothing from a third-party origin: no CDN, font host, analytics, beacon or frame source.
3. **One CSP, two carriers.** Every page carries a `<meta>` CSP with `default-src 'self'`, scripts and styles external or hashed, no `unsafe-inline` and no `unsafe-eval`. `'wasm-unsafe-eval'` appears only on pages that load WASM. Static tags carry SRI; a build manifest check covers dynamic imports, workers and WASM. Prerendered SVG has no `style=` attributes. Trusted Types are on where supported. A referrer-policy meta tag is set. The build also emits a `_headers` file with the same policy per route. The local container turns it into real response headers and adds `frame-ancestors` (`'none'` on site pages, the embed-contract origins on `/embed/`) and a reporting directive. It never sends `Cross-Origin-Embedder-Policy` (P0-51, P0-81).
4. **Accepted meta-CSP gaps on Pages.** On Pages, `frame-ancestors` and violation reporting cannot be set by a meta tag. They are accepted gaps with the compensating controls in the threat model: no actions of value to clickjack, the embed as the supported framing path, and `csp:check` in CI before deploy. The container closes both gaps, and CI checks that its headers match `_headers` route by route.
5. **The WASM boundary is fixed.** The engine runs in its own sandbox wherever it loads: the site pages and the embed iframe load the same hashed module. It has no imports. It exports `memory`, `alloc`, `dealloc`, `run` and `version` over a pointer-and-length ABI (ADR-002 rule 5), and nothing else. It has no clock, network or storage. `unsafe` code exists only in the one-file shim crate under the unsafe policy. CI builds the module and fails if the exports or imports differ (`tools/ci/check-wasm-exports.sh`, once P0-16 gives the shim a `cdylib` target).
6. **Every input is untrusted and validated at the boundary.** The untrusted inputs are lesson content, URL and fragment state, imported progress files, `postMessage` messages, search results and, later, lab bundles. Each is parsed against a schema with size and step limits, rendered as text and never as HTML, and fuzzed (P0-56). The engine returns typed errors and never traps on bad input.
7. **The embed is a sandbox.** Hosts embed a versioned URL in `<iframe sandbox="allow-scripts">`, which gives it an opaque origin. Embed mode uses no storage and holds no secrets. No course script runs in the host page. The `postMessage` API is minimal, versioned, and checks origin and schema on every message (P1-28, P1-53).
8. **The lab runner is a sandbox.** Labs run in a sandboxed iframe with an opaque origin, starting a worker from a blob URL under `worker-src blob:` and `connect-src 'none'`. They cannot use the service worker. Bundles are precompiled and code is read-only in release 1, so no `eval`. Time and memory limits apply (P4-12, P4-20).
9. **The service worker serves only our own hashed assets.** It caches same-origin, content-hashed files in a versioned cache, has a tested update flow, and has a kill switch with a rehearsed rollback (P0-33, P0-78).
10. **The pipeline is part of the product.** Supply chain, repository and release controls are those in S8, owned by P0-48 to P0-53: settings as code, rulesets with no bypass, two keys on sensitive paths, SHA-pinned actions, read-only pull-request tokens, OIDC deploys, signed provenance.
11. **Agents are actors, governed by the agent security policy.** Over-privilege, prompt injection and poisoned dependencies are threats in the model, with controls in S9 and the [agent security policy](../security/agent-security-policy.md). This ADR does not restate them.
12. **The local container is hardened and verifiable.** Base and lab images are pinned by digest and scanned. The site image runs nginx as non-root with a read-only root file system, no capabilities and no privilege escalation, and its Kubernetes manifest passes restricted Pod Security with a no-egress NetworkPolicy. The optional `labs` profile binds PostgreSQL and Kafka to `127.0.0.1` and keeps credentials in a git-ignored `.env`. Operators pull the signed image by digest and verify it (P0-52, P0-81).
13. **Graphify and agent sessions are the only outbound flows of project text; nothing secret goes to either.** Graphify runs on the maintainer runner, never in pull-request CI, with the provider API key and an `issues: write` token for `kb:audit` issues in a protected environment. Its output is advisory and never ships (ADR-004). Agent sessions send the text they read to their model provider; no secret is in the repository or a session (agent security policy). `kb/`, `labs/` and lessons hold no secrets or personal data.
14. **Re-review triggers.** The threat model and this ADR are reviewed before merging any change on the trigger list in the threat model: an architecture-gate change, a new origin, a new storage use, analytics, a new input surface, a backend, a hosting change, an embed or runner change, or a new class of agent access.

## Options considered

| Option                                          | For                                                       | Against                                                                                                     | Verdict                                                                           |
| ----------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Static site, no backend (chosen)                | Smallest attack surface; no personal data; cheap; offline | No server-side headers; no CSP reports; progress cannot sync                                                | Chosen                                                                            |
| Small backend for progress sync and CSP reports | Sync across devices; real headers; reports                | Accounts and personal data; a server to patch and monitor; GDPR and bank data-handling questions            | Rejected                                                                          |
| Serve through a proxy or CDN that sets headers  | `frame-ancestors`, HSTS and reporting become possible     | A third party in the path of every request; another account to secure; contradicts "no third-party origins" | Deferred for Pages. The local container already sets real headers from `_headers` |
| Stay on `github.io`                             | No domain to buy or run                                   | Shares storage with every other project on the origin                                                       | Rejected                                                                          |
| WASM with WASI or `wasm-bindgen` glue           | Easier I/O and tooling                                    | Imports give the engine capabilities and widen the boundary                                                 | Rejected (ADR-002)                                                                |
| Editable, `eval`-based code labs                | Richer learning                                           | Needs `unsafe-eval`; arbitrary code on the course origin                                                    | Rejected for release 1; revisit with a new threat-model review                    |

## Consequences

- Easier: there is no server to secure, no personal data to protect and no secret in the browser. Most threats reduce to supply chain, XSS and input handling, which CI can check.
- Harder: some header-only protections are missing on Pages and must be compensated, and CSP problems are found in CI, not by reports from the field.
- Follow-up work: P0-81 (local container), P0-37 (Graphify run), P0-51 (CSP and SRI), P0-56 (fuzzing), P0-76 (domain), P0-33 and P0-78 (service worker), P1-28 and P1-53 (embed), P4-12 and P4-20 (runner), P0-79 (milestone reviews). Each threat-model row names its owning task.

## Compatibility

This ADR adds no breaking change. It records rules the existing ADRs and the plan already imply. A change that breaks one of the rules above, such as adding an origin, a backend or a WASM import, needs a new ADR that supersedes the affected rule and a threat-model review.

## Open points

- Owner decision 2: the custom domain. Until it is chosen, there is no public deploy (P0-76).
- Whether the owner later picks a host that sets headers, which would close the `frame-ancestors` and reporting gaps (rule 4).
