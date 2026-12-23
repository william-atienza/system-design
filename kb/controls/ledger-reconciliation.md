---
type: control
status: unreviewed
title: 'Ledger reconciliation'
summary: 'A scheduled job compares the ledger with an independent record, such as settlement files or downstream events. Every difference becomes a break with an owner.'
pros:
  - 'It finds silent failures that raise no error anywhere.'
cons:
  - 'It detects a failure after the fact; it does not prevent it.'
  - 'Each break needs a person and a process to investigate and repair it.'
mitigates:
  - '[[mf-04]]'
  - '[[mf-21]]'
  - '[[mf-40]]'
---

# Ledger reconciliation

Reconciliation is a detective control. It does not stop a duplicate posting or a missing event. It makes sure that someone learns of it within one cycle, with the records needed to repair it.

## Trade-off

The value depends on the second record being independent of the ledger. Comparing the ledger with a copy of itself finds nothing.
