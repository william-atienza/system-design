---
type: pattern
summary: "Store a key per request and replay the reply."
mitigates: ["[[duplicate-charge]]"]
example: { minor: "12000", currency: "EUR" }
---

# Idempotency key

A key per request lets a server replay its reply. See [the lesson](../../lessons/b1-idempotency-keys/steps.en.md).
