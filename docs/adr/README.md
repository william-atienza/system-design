# Architecture decision records

Each ADR records one decision that engineers build against. ADRs are short and dated. After acceptance an ADR changes only in three ways: its status, a "Superseded by" link, or a dated amendment line in its header that fills a named open point (for example P0-10 recording the final trace field list in ADR-002) or records a versioned breaking change under ADR-002 rule 7, or records where an accepted rule now lives when a later task moves a boundary without changing the rule (for example P0-50 moving the ADR-002 rule 5 shim into its own crate). The body text stays as accepted; the header line says what changed and why. An amendment never reverses a decision; that needs a new ADR.

## Status rules

| Status     | Meaning                                                                |
| ---------- | ---------------------------------------------------------------------- |
| Proposed   | Open for review in a pull request. Not yet binding.                    |
| Accepted   | Binding. Code and content must follow it. Changing it needs a new ADR. |
| Superseded | Replaced by a later ADR, linked in the header. Kept for history.       |
| Deprecated | No longer applies, with no replacement.                                |

- An ADR becomes Accepted when its pull request merges with the architecture gate passed (Solution Architect; when the Solution Architect is the author, the Product and Team Lead reviews and the Principal Software Engineer gives peer review).
- Each ADR has a review date. At that date the Solution Architect confirms it still holds or opens a superseding ADR.
- A contradiction between an ADR and the plan is escalated to the Product and Team Lead with `needs:lead`; the ADR wins until it is resolved.
- New ADRs copy [template.md](template.md) and take the next number.

## Index

| ADR                                                       | Title                                                       | Status   | Task   |
| --------------------------------------------------------- | ----------------------------------------------------------- | -------- | ------ |
| [ADR-001](ADR-001-stack.md)                               | Technology stack                                            | Accepted | P0-04  |
| [ADR-002](ADR-002-trace-contract-and-wasm-abi.md)         | Trace contract and WASM ABI                                 | Accepted | P0-04  |
| [ADR-003](ADR-003-content-formats.md)                     | Content formats                                             | Accepted | P0-04  |
| [ADR-004](ADR-004-deterministic-graph.md)                 | Deterministic knowledge graph                               | Accepted | P0-04  |
| [ADR-005](ADR-005-security-architecture.md)               | Security architecture                                       | Accepted | P0-46  |
| [ADR-006](ADR-006-technology-list-and-lab-languages.md)   | Initial technology list and lab languages                   | Proposed | P2-02  |
| [ADR-007](ADR-007-adopted-owner-defaults.md)              | Owner-decision defaults of 2026-12-01                       | Accepted | none   |
| [ADR-008](ADR-008-swift-for-ios-client-labs.md)           | Swift for iOS mobile client labs                            | Proposed | none   |
| [ADR-009](ADR-009-visual-stack.md)                        | Visual stack: scene camera, motion accents and paper tokens | Accepted | none   |
| [ADR-010](ADR-010-live-rails-visual-rules.md)             | Live Rails visual rules: bounded loops, plate and themes    | Accepted | P1-150 |
| [ADR-011](ADR-011-python-for-ai-lessons.md)               | Python for AI lessons                                       | Accepted | none   |
| [ADR-012](ADR-012-financial-crime-detection-module.md)    | Financial crime detection module (module Q)                 | Accepted | none   |
| [ADR-013](ADR-013-product-name.md)                        | Product name                                                | Accepted | P0-02  |
| [ADR-014](ADR-014-two-row-script-budget.md)               | Script budget with two rows                                 | Accepted | P0-96  |
| [ADR-015](ADR-015-cloud-code-for-infrastructure-parts.md) | Cloud code for infrastructure parts                         | Accepted | none   |
| [ADR-016](ADR-016-message-content-in-the-trace.md)        | Message content in the trace                                | Accepted | P1-282 |
| [ADR-017](ADR-017-cloud-services-in-lessons.md)           | Cloud services in lessons                                   | Accepted | P1-302 |
| [ADR-018](ADR-018-provider-icons-in-cloud-views.md)       | Provider icons in cloud views                               | Accepted | P1-330 |
| [ADR-019](ADR-019-service-options-in-cloud-views.md)      | Service options in cloud views                              | Accepted | P1-331 |
