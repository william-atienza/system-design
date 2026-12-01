---
type: design
status: verified
title: "Transactional outbox"
summary: 'Write the event row with the ledger change; it''s one transaction.'
pros: ["The ledger and the event cannot disagree."]
cons:
  - "Consumers see duplicates."
alternatives:
requires: []
composes_with: ["[[idempotency-keys]]", "[[inbox-dedup]]"]
mitigates:
  - "[[mf-21]]"
exposes_to: ["[[mf-04]]"]
reviewed_by: sme-verifier
reviewed_on: 2026-12-01
---

Fixture body. Only the frontmatter is read.
