# ADR-002: Trace contract and WASM ABI

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** Solution Architect (author), Principal Software Engineer, Senior Front-End Developer
- **Task:** P0-04
- **Review date:** 2027-05-31
- **Supersedes / Superseded by:** none
- **Amendments:**
  - 2026-11-30 (P0-50), rule 5 boundary: the export shim is its own one-file crate, `crates/sim-wasm-abi/src/lib.rs`, which is the WASM build target, rather than a module inside `sim-wasm`. `sim-wasm` keeps the safe side and forbids `unsafe`, so the compiler enforces the boundary. The decision (one shim, the only `unsafe` code) is unchanged. See `docs/security/unsafe-policy.md`.
  - 2026-11-30 (P0-10): fills the open points. The final field list, limits and error codes of version 1.0 are in [`docs/trace-contract.md`](../trace-contract.md) and [`trace-v1.schema.json`](../contracts/trace-v1.schema.json). Request at most 64 KiB, trace at most 16 MiB, nesting depth 10. Error codes: `invalid-json`, `invalid-request`, `unsupported-version`, `unknown-model`, `unknown-scenario`, `limit-exceeded`, `internal`. `run` returns a packed `u64`, `(ptr << 32) | len`, not a caller-supplied slot: one return value keeps the ABI to five exports with no out-pointer. Rates are `{"rate": "<decimal string>"}` with at most 18 fractional digits; quantities are `{"qty": "<integer string>", "unit": "<slug>"}`; every JSON number in the contract is a plain integer. The migration rule for a major version, and how rule 7's "old players can ignore" works (producers and the checker stay strict at their own minor; a player reading a newer minor of a known major skips unknown event kinds and ignores unknown fields, and applies every other rule), are in the contract page under "Versioning and migration".
  - 2026-12-01 (P0-12), rule 3: the money range is `i128` minor units. The contract's `intString` keeps its 40-character limit (the length of `i128::MIN`); the engine refuses a value outside `i128` as out of range (the checker does not yet; tightening it is a separate change). The exponent table is pinned in `crates/sim-core/src/money/iso4217.rs`. Trace currency codes still follow the contract rule (three upper-case letters, no code without a minor unit); moving the contract to the table is a separate change. No decision changed.
  - 2026-12-01 (#89), rule 3 and the pre-release corrections window: text in a request, trace or error object must not contain control, bidirectional, other format (except U+200C and U+200D), U+2028, U+2029 or noncharacter code points. See [`docs/trace-contract.md`](../trace-contract.md#forbidden-characters).
  - 2026-12-01 (batch 2 follow-ups), P0-10 open point (field rules): a second `receive` of one message id on one edge is valid only with `payload.duplicate: true`. This corrects the 1.0 rules on the contract page before any release and is not a version change under rule 7; see "Pre-release corrections" in [`docs/trace-contract.md`](../trace-contract.md). No decision changed.
  - 2026-12-01 (P0-13), P0-10 open point (field rules and fault kinds): a first `receive` may carry `payload.duplicate: true` only when that message's `send` had `duplicate_of`, and each fault kind has one trace form (`duplicate` is a same-id redelivery; a replay is a copy with its own id and `duplicate_of`). The standard fault kinds and their trace forms are listed under "Fault kinds" in [`docs/trace-contract.md`](../trace-contract.md). The pre-release correction window there now closes at the first committed golden trace (P0-42) or the first tagged release, whichever comes first. This corrects the 1.0 rules before any release and is not a version change under rule 7. No decision changed.
  - 2026-12-05 (#156 slice 1), rules 3 and 7: trace contract 1.1, an additive minor version. An `invariant` event's `measured`, `expected` and `discrepancy` may be a quantity, `{"qty": "<integer string>", "unit": "<slug>"}`, instead of money: all three money in one currency, or all three quantities in one unit, with the same arithmetic and status rule. Money is still never a JSON number, and every other amount stays money. A quantity amount needs `schema_version` 1.1. A writer stamps the lowest version whose schema the trace meets, so a trace without a quantity amount still says 1.0 and every committed golden stays byte-identical; error objects say 1.0. The engine accepts requests up to 1.1 and `version()` returns 1.1; the ABI is unchanged. A 1.0 player rejects a 1.1 trace that carries a quantity amount and plays the default trace. How the invariant bar draws a quantity is #156 slice 2, with P1-18.A1. See [`docs/trace-contract.md`](../trace-contract.md).
  - 2026-12-05 (#156 slice 2), rules 3 and 7: trace contract 1.2, an additive minor version. An `invariant` event may carry an optional `bound`: `"exact"`, the default and the 1.0 rule (`discrepancy = measured - expected`), or `"at-most"`, which applies to quantity amounts only: the invariant holds when `measured <= expected`, and `discrepancy` is the overrun, `max(0, measured - expected)`. The status rule is unchanged: `holds` exactly when the discrepancy is zero. Money keeps the equality rule until a lesson needs a bound on money. Writers leave an exact bound out and stamp the lowest version a trace needs: 1.2 only with a `bound`, 1.1 with a quantity and no `bound`, otherwise 1.0, so every toy and B1 golden stays byte-identical. The engine accepts requests up to 1.2 and `version()` returns 1.2; the ABI is unchanged. The checker, the engine's recorder and the player's trace check apply the rule, and the player's trace check now re-checks every invariant's arithmetic and status, money included. The payment path's `reply-in-budget` is the first user: the app's wait against its budget, in milliseconds. A 1.1 player ignores `bound` as an unknown field and shows the status the trace states. See [`docs/trace-contract.md`](../trace-contract.md).
  - 2026-12-24 (P1-282), rule 7: trace contract 1.3, an additive minor version. The payload of a `send` event may carry `reply_to`, `made_from` and `content`. Each older trace stays valid, and a writer stamps 1.3 only on a trace that uses one of the fields. The checker accepts 1.3. The engine follows with P1-283. The ABI is unchanged. No decision changed. See [ADR-016](ADR-016-message-content-in-the-trace.md).

## Context

Every consumer of a lesson run (rendering, scrubbing, the text transcript, reduced-motion view, tests, golden files, Phase 4 parity) needs the same facts about what happened. If each consumer talked to the engine on its own, they would drift, and the WASM boundary would be crossed thousands of times per run. The product's threat model (ADR-005, P0-46) also treats the WASM boundary and any imported trace as untrusted input.

## Decision

**1. The trace is the product contract.** A run of the simulation produces one immutable trace: an ordered list of events. Rendering, scrubbing, the transcript, the reduced-motion view, golden tests and parity checks all read that trace and nothing else.

**2. Event shape.** Each event has a simulated time (integer simulated milliseconds), a kind, the actor or edge it concerns, a payload and an optional narration marker. Event kinds at version 1: `send`, `receive`, `drop`, `timeout`, `state`, `row-insert`, `row-update`, `post-entry`, `invariant`, `marker`. Models never mention pixels, colours or durations; the player maps kinds to visuals.

**3. Money is never a JSON number.** Every amount is an object with an integer minor-unit string and an ISO 4217 currency code, for example `{"minor": "12000", "currency": "EUR"}`.

- `minor` counts units of the currency's ISO 4217 minor-unit exponent (0, 2, 3 or 4 decimals), taken from a pinned exponent table in `sim-core`. Codes with no minor unit defined (for example `XAU`, `XXX`) are rejected.
- `minor` matches `^-?(0|[1-9][0-9]*)$`: no leading zeros, no plus sign, no decimal point, no exponent. The integer range is decided in P0-12.
- The schema rejects numeric amounts. Rates and quantities are separate types with their own precision (decided in P0-10 and P0-12).

**4. One boundary crossing per run.** The WASM module exposes one entry point. Input is a request (model id, parameters, fault plan, seed); output is a whole trace. The player never calls into WASM during playback and never receives callbacks. It calls `run` again only when the learner changes faults or the seed.

**5. Raw C ABI over pointer and length.**

- Exports: `memory`, `alloc(len) -> ptr`, `dealloc(ptr, len)`, `run(ptr, len) -> u64` where the result packs a pointer and length of the output buffer, and `version() -> u32` returning `(major << 16) | minor` of the trace schema.
- The ABI (export names, signatures, packing and ownership) has no separate version: any ABI change raises the trace schema major version.
- Ownership: the caller gets an input buffer from `alloc`, writes the request and passes it to `run`. `run` takes ownership of the input and frees it on every path, success or error. The caller owns the output and frees it with `dealloc(ptr, len)`, passing the exact length `run` returned. `dealloc` with any other length is undefined behaviour and is a bug.
- `alloc` returns 0 instead of trapping when the request is too large or allocation fails; a 0 pointer always means failure. A `run` result of 0 means the module could not allocate even an error object.
- The module has **no imports**: no WASI, no JavaScript glue, no `wasm-bindgen`. It cannot reach the DOM, the network or the clock.
- Input and output are UTF-8 JSON in linear memory. The caller frees the output with `dealloc`.
- Errors are returned as a trace-shaped error object with a typed code, never as a trap. A trap is a bug.
- Exact error codes, field names and size limits are decided in P0-10 and implemented in P0-16.
- The export shim in `sim-wasm` is the one module allowed `unsafe` code, because the raw ABI needs it. P0-50 lists it in the `unsafe` allow-list with its reviewer; every other crate forbids `unsafe`.

**6. JSON first.** A hand-written compact writer emits the trace, so no large serialiser is pulled into WASM. A binary encoding is allowed later behind the same schema version, if measurements justify it.

**7. Versioning.** The trace carries `schema_version` as `major.minor`.

- An additive change (new optional field, new event kind that old players can ignore) raises the minor version. Old traces stay valid.
- A breaking change raises the major version and ships with a migration in `sdc` that rewrites committed golden traces in the same pull request. Each breaking change is recorded here as a dated amendment line or in a superseding ADR.
- The player refuses a trace whose major version it does not know, and falls back to the lesson's default trace.

**8. Golden traces.** One golden trace per authored scenario is committed and reviewed like code. A golden trace changes only in a pull request that states why behaviour changed; refactors must leave goldens byte-identical (plan: "Golden trace and schema policy").

**9. Determinism rules for producers.** Seeded PRNG only; ordered maps only; integer time; no reading of wall-clock time or environment. No floating point in any path that affects the trace, not only money paths, because float maths and NaN bits can differ between native and wasm32; if a model ever needs a float function, only a pinned pure-Rust `libm` is allowed, through a new ADR. No `usize` or `isize` in serialised values or trace-affecting arithmetic, because its width differs between native (64-bit) and wasm32 (32-bit); use fixed-width integers. Two runs with the same request produce byte-identical traces on every platform, and P0-42 checks this by comparing native `sdc` output with the WASM build for every golden scenario.

## Options considered

| Option                                        | For                                                           | Against                                                           | Verdict                           |
| --------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------- |
| Whole trace per run, raw C ABI, JSON          | One crossing; no imports; tiny glue; easy to inspect and diff | JSON is larger than binary                                        | **Chosen**                        |
| `wasm-bindgen` with per-step calls            | Ergonomic                                                     | Thousands of crossings; JS glue; imports widen the attack surface | Rejected                          |
| Component model / WIT                         | Typed interface                                               | Toolchain and browser support still uneven; heavier glue          | Revisit at review date            |
| Binary trace (CBOR, FlatBuffers) from day one | Smaller, faster parse                                         | Harder to review goldens; extra dependency in WASM                | Deferred behind the version field |
| Streaming events to the player                | Lower first-event latency                                     | Breaks scrubbing and compare mode; more crossings                 | Rejected                          |

## Consequences

- Easier: scrubbing and compare mode are pure functions of a trace; transcripts and tests read the same data; WASM can be fuzzed with a single entry point (P0-56); the player works without WASM by playing default traces.
- Harder: very long scenarios produce large traces; budgets in P0-41 keep them in check.
- Follow-up: P0-10 (trace schema and JSON Schema), P0-16 (`sim-wasm` export and writer), P0-29 (loader with fallback), P0-42 (golden-trace harness), P0-56 (fuzzing untrusted inputs).

## Compatibility

Version 1.0 is the first schema. All later changes follow rule 7.

## Open points

- Field names, the error object and size limits for input and output: P0-10.
- Whether `run` returns a packed `u64` or writes the length to a caller-supplied slot: P0-10, with the choice recorded there.
