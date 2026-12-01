---
type: control
status: unreviewed
title: 'Maker-checker (four-eyes approval)'
summary: 'One person prepares a sensitive action, and a different person approves it before it takes effect.'
pros:
  - 'One mistake, or one compromised account, cannot move money alone.'
cons:
  - 'Every action waits for a second person, which slows urgent repairs.'
mitigates:
  - '[[mf-41]]'
---

# Maker-checker (four-eyes approval)

The maker enters a manual adjustment, a limit change or a payment file. The checker sees the same data and approves or rejects it. The system refuses an approval from the person who made the entry.

## Trade-off

The control adds a human delay to every action it covers. Teams therefore scope it to actions that are rare and costly to reverse, such as manual ledger repairs.
