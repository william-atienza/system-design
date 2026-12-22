# ADR-013: Product name

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** owner (decision), Solution Architect (author), Product and Team Lead (review), Principal Software Engineer (peer review)
- **Task:** P0-02
- **Review date:** 2027-06-01
- **Supersedes / Superseded by:** supersedes [ADR-007](ADR-007-adopted-owner-defaults.md), decision 2, brand name only
- **Amendments:** none (dated lines only; see README)

## Context

On 2026-12-22 the owner wrote, verbatim: "also, change all System Design Animator text to System Design". ADR-007, "Compatibility", says that an owner override needs a new ADR.

## Decision

1. The product name is "System Design". This supersedes the brand name in ADR-007, decision 2.
2. The domain rules of that decision do not change. The site still uses one `.dev` domain, served only from `www`.
3. The repository name, URLs, package names, container image names and custom element names do not change.

## Options considered

| Option                       | For                               | Against                                  | Verdict  |
| ---------------------------- | --------------------------------- | ---------------------------------------- | -------- |
| Change the name in text only | Meets the request; breaks no link | Identifiers keep the old name            | Adopted  |
| Change identifiers too       | One name everywhere               | Breaks links, imports and image commands | Rejected |

## Consequences

- New text uses "System Design".
- Identifiers such as `system-design-animator` stay.
- The accepted body of ADR-007 keeps the old name as a record.

## Compatibility

Nothing breaks. No URL, package or element changes.

## Open points

None.
