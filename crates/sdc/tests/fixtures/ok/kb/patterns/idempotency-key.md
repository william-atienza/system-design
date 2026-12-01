---
type: pattern
status: draft
title: "Idempotency key"
summary: "Store a key per request and replay the reply."
pros: ["A retry cannot charge twice."]
cons: ["Every key is stored."]
mitigates: ["[[mf-01]]"]
---

# Idempotency key

A key per request lets a server replay its reply. See [the lesson](../../lessons/b1-idempotency-keys/steps.en.md).
