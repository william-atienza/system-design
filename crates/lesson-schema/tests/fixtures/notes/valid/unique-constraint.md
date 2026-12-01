---
type: pattern
status: sme-reviewed
title: "Unique constraint"
summary: "The database refuses a second row with the same key."
pros: ["The database enforces it, not the application."]
cons: ["It needs one authoritative database for the key."]
requires: ["[[maker-checker]]"]
mitigates: ["[[mf-13]]", "[[mf-100]]"]
reviewed_by: "fintech-sme-reviewer"
reviewed_on: "2026-12-01"
---

Fixture body. Only the frontmatter is read.
