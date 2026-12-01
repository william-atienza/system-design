---
type: pattern
status: draft
title: "Markup bypass"
summary: "Markup the old scanner missed."
pros:
  - "One benefit."
cons:
  - "One cost."
---
# Markup the security review got past the old scanner (PR #46, B1 and B2)

Entity colon [e1](javascript&#58;alert(1)) here.

Hex entity [e2](&#x6A;avascript:alert(1)) here.

Named entity [e3](javascript&colon;alert(1)) here.

Backslash escape [e4](javascript\:alert(1)) here.

Next-line destination [e5](
javascript:alert(1)) here.

[d1]:
javascript:alert(1)

> [d2]: javascript:alert(1)

- [d3]: javascript:alert(1)

Unmatched backtick a ` b [e6](javascript:alert(1)) here.

Double run ``a ` b`` [e7](javascript:alert(1)) here.

Escaped backtick \` <img src=x onerror=alert(1)> here.

```x`
Not a fence <img src=y onerror=alert(1)> and [e8](javascript:alert(2)) here.
