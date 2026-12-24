# Trace contract, version 1.3

Owner: P0-10 (Solution Architect). Decision records: [ADR-002](adr/ADR-002-trace-contract-and-wasm-abi.md) and, for message content, [ADR-016](adr/ADR-016-message-content-in-the-trace.md). Schema: [`docs/contracts/trace-v1.schema.json`](contracts/trace-v1.schema.json). Examples: [`docs/contracts/examples/`](contracts/examples/).

A run of a model produces one trace: the models, the player, the transcript, golden tests and parity checks all read it and nothing else (ADR-002 rule 1). This page is the field-by-field reference. Version 1.1 (issue #156) adds one thing to 1.0: an `invariant` event's amounts may be quantities ([`invariant`](#events)). Version 1.2 adds one more: an invariant on quantities may be an "at most" bound instead of an equality (`bound`). Version 1.3 adds [message content and links](#message-content) to a `send`. A trace of an older minor version is a valid trace of each newer one. The JSON Schema is the source of truth for shapes; the checker adds the rules a schema cannot state.

## The three documents

| Document | Who writes it                                 | Shape                                                                                   | Size limit    |
| -------- | --------------------------------------------- | --------------------------------------------------------------------------------------- | ------------- |
| Request  | The player, for `run`                         | `schema_version`, `model`, `scenario`, `seed`, `params`, `faults`                       | 64 KiB        |
| Trace    | The engine, as the result of `run`            | `schema_version`, `model`, `scenario`, `seed`, `faults`, `actors`, `edges`, `events`    | 16 MiB        |
| Error    | The engine, instead of a trace, when it can't | `schema_version` and `error` with `code`, `message` and an optional JSON Pointer `path` | inside 16 MiB |

Error codes: `invalid-json`, `invalid-request`, `unsupported-version`, `unknown-model`, `unknown-scenario`, `limit-exceeded`, `internal`. The engine returns one of these and never traps (ADR-002 rule 5).

Other limits: nesting depth 10; at most 64 actors, 256 edges, 32 faults, 32 fields in a row, a parameter map or a part of `content`, and 100,000 events. A slug is at most 64 characters, free text at most 256.

## How a reader checks a document

Every reader applies the same three layers, in this order, and accepts a document only if all three pass. `tools/contracts/validate.mjs` is the reference implementation; the Rust writer (P0-16) and the player's loader (P0-29) apply the same rules. The one difference is a trace with a newer minor version, described under [Versioning and migration](#versioning-and-migration).

1. **Raw bounds.** Byte size; nesting depth; no duplicate keys (a normal JSON parser silently keeps the last one), no `__proto__` key, no string with a lone surrogate and no string with a [forbidden character](#forbidden-characters); every number is a plain integer, with no fraction, exponent or `-0`.
2. **Schema.** JSON Schema draft 2020-12. Unknown fields are errors everywhere.
3. **Rules the schema can't state:**
   - `seq` is 0 for the first event and goes up by 1; `t` never goes down.
   - Every actor, edge and fault target is declared; ids are unique.
   - A `send` starts at its edge's `from` actor; a `receive` ends at its edge's `to` actor and names a message sent earlier on the same edge; a `drop` or `timeout` names a message sent earlier.
   - A message id is sent once. A copy a fault sends gets its own id and `duplicate_of`.
   - A message id is received once per edge. A second `receive` of the same id on the same edge is allowed only when its payload has `duplicate: true` (a later delivery of the same message); without it, it is an error. A first `receive` may carry `duplicate: true` only when that message's `send` had `duplicate_of` (a copy a fault made); on the first delivery of an original message it is an error. The Rust recorder enforces both rules. Each fault kind has one trace form, listed under [Fault kinds](#fault-kinds).
   - A marker is used once. A `concurrent` group has at least two events.
   - An `invariant`'s three amounts are all money in one currency or, since 1.1, all quantities in one unit; `discrepancy` equals `measured` minus `expected`, and `status` is `holds` exactly when the discrepancy is zero. A quantity amount needs `schema_version` 1.1 or later (`invalid/invariant-quantity-in-1-0.json`).
   - Since 1.2, an `invariant` on quantities may say `"bound": "at-most"`: `discrepancy` is then the overrun, `max(0, measured - expected)`, so the invariant holds exactly when `measured <= expected` (`invalid/invariant-bound-arithmetic-wrong.json`). `"exact"` is the default and the rule above; writers leave it out. `"at-most"` applies to quantities only (`invalid/invariant-bound-on-money.json`), and any `bound` needs `schema_version` 1.2 or later (`invalid/invariant-bound-in-1-1.json`).
   - Since 1.3, a `send` may carry `reply_to`, `made_from` and `content`. Their rules are under [Message content](#message-content).
   - No currency without a minor unit (`XAU`, `XXX` and the other `X` codes).
     - Known difference, settled by P0-12: `validate.mjs` rejects by denylist (the `X` codes), while the player's `parseMoney` accepts by allowlist (the codes in `money.ts`). P0-12 adopts one pinned ISO 4217 table with its exponents, and the checker, the Rust writer and the player all read that table, so the three agree on every code.
   - Keys appear in the fixed order of the schema, so one trace has one spelling and golden files compare byte for byte.

## Values

| Type     | Example                                   | Rule                                                                                                |
| -------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Money    | `{"minor": "12000", "currency": "EUR"}`   | Integer minor units as a canonical string (`^(0\|-?[1-9][0-9]*)$`, no `-0`), plus an ISO 4217 code. |
| Rate     | `{"rate": "0.0025"}`                      | A decimal string with at most 18 fractional digits. Interest, FX and fee rates.                     |
| Quantity | `{"qty": "1000", "unit": "milliseconds"}` | An integer string and a unit slug.                                                                  |
| Seed     | `"42"`                                    | An unsigned 64-bit integer as a string, so JavaScript never rounds it.                              |
| Time     | `1031`                                    | Integer simulated milliseconds since the run started.                                               |
| Slug     | `"client-to-api"`                         | Lower case letters, digits and single hyphens, starting with a letter.                              |
| Text     | `"tr-1"`                                  | Free text, never rendered as HTML, with no [forbidden character](#forbidden-characters).            |

A field value in a store row, a parameter map or a part of `content` is text, a boolean, null, money, a rate or a quantity. An object with `minor` is money, one with `rate` is a rate, and any other object is a quantity. An `invariant` amount (schema `amount`) is money or, since 1.1, a quantity: an object with `minor` is money and any other object is a quantity.

### Forbidden characters

No string in a request, a trace or an error object may contain these characters, in any form, including as a JSON escape (issue #89, ASP-58). They hide or reorder text when a person reviews it ("Trojan Source"):

- control characters (general category Cc): U+0000 to U+001F and U+007F to U+009F;
- every format character (Cf) except U+200C (zero-width non-joiner) and U+200D (zero-width joiner): among them U+00AD, U+061C, U+200B, U+200E and U+200F, the bidirectional controls U+202A to U+202E and U+2066 to U+2069, U+2060 to U+2064, U+FEFF and the tag characters U+E0001 and U+E0020 to U+E007F;
- the line and paragraph separators U+2028 and U+2029;
- noncharacters: U+FDD0 to U+FDEF, and U+FFFE and U+FFFF of every plane.

U+200C and U+200D stay allowed because scripts such as Persian and Hindi need them, and the player keeps them when it renders text. The checker, the engine's `Text` type and the lesson schema's `Text` apply this list, and so does the WASM input parser, which builds `Text` values. The list is the Unicode 16 set; a later Unicode version that adds a format character needs the three copies updated together.

## Events

Every event has `seq`, `t`, `kind` and `payload`. Most have `actor`, and the message kinds have `edge`. `marker` names a narration point a lesson step binds to; `concurrent` groups events the timeline draws in one bracket. The examples below come from [`idempotent-retry.json`](contracts/examples/idempotent-retry.json) and [`toy-request-response.json`](contracts/examples/toy-request-response.json).

**`send`.** An actor sends a message on an edge. `op` is the operation; `ref`, `key`, `amount` and `attempt` are optional. `injected` marks a message a fault created; `duplicate_of` marks a copy. Since 1.3, `reply_to`, `made_from` and `content` show the message on the wire ([Message content](#message-content)).

```json
{
  "seq": 1,
  "t": 0,
  "kind": "send",
  "actor": "client",
  "edge": "client-to-api",
  "marker": "first-attempt",
  "payload": {
    "msg": "m1",
    "op": "pay",
    "ref": "tr-1",
    "key": "k-7f3a",
    "amount": { "minor": "12000", "currency": "EUR" },
    "attempt": 1
  }
}
```

**`receive`.** An actor receives a message. Optional `delayed_by`, `duplicate` and `reordered` show what a fault did to it. `duplicate: true` marks a second or later delivery of the same `msg` on the same edge, and is required on it, as [`duplicate-without-key.json`](contracts/examples/duplicate-without-key.json) and [`duplicate-delivery.json`](contracts/examples/duplicate-delivery.json) show. On a first delivery it is allowed only for a copy a fault made (a `msg` sent with `duplicate_of`), as [`large-values.json`](contracts/examples/large-values.json) shows; the engine always sets it there. The first delivery of an original message never carries it (`invalid/duplicate-flag-on-original.json`).

```json
{
  "seq": 2,
  "t": 30,
  "kind": "receive",
  "actor": "api",
  "edge": "client-to-api",
  "payload": { "msg": "m1" }
}
```

**`drop`.** A message is lost on an edge. `reason` is `fault`, `partition`, `crash` or `overflow`.

```json
{
  "seq": 9,
  "t": 33,
  "kind": "drop",
  "edge": "api-to-client",
  "marker": "reply-lost",
  "payload": { "msg": "m2", "reason": "fault" }
}
```

**`timeout`.** An actor stops waiting for the reply to a message.

```json
{
  "seq": 10,
  "t": 1000,
  "kind": "timeout",
  "actor": "client",
  "marker": "client-gives-up",
  "payload": { "msg": "m1", "after": 1000 }
}
```

**`state`.** An actor, or the entity named by `ref` or `key`, moves between states. A crash is a move to `crashed` with `cause: "fault"`.

```json
{
  "seq": 13,
  "t": 1031,
  "kind": "state",
  "actor": "api",
  "marker": "key-found",
  "payload": { "from": "checking-key", "to": "replaying", "key": "k-7f3a" }
}
```

**`row-insert`.** A store inserts a row.

```json
{
  "seq": 3,
  "t": 31,
  "kind": "row-insert",
  "actor": "keys",
  "payload": {
    "table": "idempotency-keys",
    "key": "k-7f3a",
    "row": {
      "status": "in-progress",
      "amount": { "minor": "12000", "currency": "EUR" },
      "fee-rate": { "rate": "0.0025" }
    }
  }
}
```

**`row-update`.** A store changes fields of a row; each change has `field`, `from` and `to`.

```json
{
  "seq": 7,
  "t": 33,
  "kind": "row-update",
  "actor": "keys",
  "payload": {
    "table": "idempotency-keys",
    "key": "k-7f3a",
    "changes": [{ "field": "status", "from": "in-progress", "to": "done" }]
  }
}
```

**`post-entry`.** A ledger posts one side (`Dr` or `Cr`) of a journal entry. The two sides of one entry share a `concurrent` group.

```json
{
  "seq": 4,
  "t": 32,
  "kind": "post-entry",
  "actor": "ledger",
  "concurrent": "post-e1",
  "payload": {
    "entry": "e1",
    "transfer": "tr-1",
    "account": "customer-deposit",
    "side": "Dr",
    "amount": { "minor": "12000", "currency": "EUR" }
  }
}
```

**`invariant`.** A rule is checked after an event. The engine's evaluator (P0-14) checks a model's one to four invariants after every simulation event and records this event for each invariant on the first check and whenever its outcome changes (status, `measured`, `expected` or `discrepancy`), at most once per invariant per check. The latest event for an id therefore always carries its current amounts. The [duplicate-without-key](contracts/examples/duplicate-without-key.json) example shows one `violated`.

```json
{
  "seq": 6,
  "t": 32,
  "kind": "invariant",
  "payload": {
    "id": "debits-equal-credits",
    "status": "holds",
    "measured": { "minor": "12000", "currency": "EUR" },
    "expected": { "minor": "12000", "currency": "EUR" },
    "discrepancy": { "minor": "0", "currency": "EUR" }
  }
}
```

Since 1.1 the three amounts may be quantities with a unit instead, for a rule that is not about money. All three are then quantities in one unit, with the same arithmetic and status rule; [`latency-budget.json`](contracts/examples/latency-budget.json) shows one. A trace that carries one says `"schema_version": "1.1"`.

```json
{
  "seq": 8,
  "t": 95,
  "kind": "invariant",
  "payload": {
    "id": "answer-latency",
    "status": "violated",
    "measured": { "qty": "45", "unit": "milliseconds" },
    "expected": { "qty": "0", "unit": "milliseconds" },
    "discrepancy": { "qty": "45", "unit": "milliseconds" }
  }
}
```

Since 1.2 a rule on quantities may be a bound, such as a latency budget: `"bound": "at-most"` says `measured` may be at most `expected`. The discrepancy is the overrun, `max(0, measured - expected)`, and the status follows it as always. An answer in 95 ms against a 100 ms budget holds with a discrepancy of 0; against a 50 ms budget it is violated, 45 ms over. Without `bound` (or with `"exact"`, which writers leave out) the 1.0 rule applies. Money keeps the equality rule: a bound on money is refused until a lesson needs one. [`latency-bound.json`](contracts/examples/latency-bound.json) shows both cases. A trace that carries a `bound` says `"schema_version": "1.2"`.

```json
{
  "seq": 10,
  "t": 95,
  "kind": "invariant",
  "payload": {
    "id": "answer-latency-tight",
    "status": "violated",
    "bound": "at-most",
    "measured": { "qty": "95", "unit": "milliseconds" },
    "expected": { "qty": "50", "unit": "milliseconds" },
    "discrepancy": { "qty": "45", "unit": "milliseconds" }
  }
}
```

**`marker`.** A narration point with no other effect; `marker` is required and the payload is empty.

```json
{ "seq": 0, "t": 0, "kind": "marker", "actor": "client", "marker": "intro", "payload": {} }
```

## Message content

Since 1.3 the payload of a `send` may carry three more fields. Each is optional. A model writes them only for a message whose payload teaches something. The reasons are in [ADR-016](adr/ADR-016-message-content-in-the-trace.md). The examples are [`message-content.json`](contracts/examples/message-content.json) and [`message-content-formats.json`](contracts/examples/message-content-formats.json).

| Field       | Type       | Meaning                                                          |
| ----------- | ---------- | ---------------------------------------------------------------- |
| `reply_to`  | Message id | This message is the response to that request.                    |
| `made_from` | Message id | The sender received that message and made this message from it.  |
| `content`   | Object     | The message on the wire: `format`, `line`, `headers` and `body`. |

```json
{
  "msg": "m2",
  "op": "pay",
  "key": "k-7f3a",
  "amount": { "minor": "12000", "currency": "EUR" },
  "made_from": "m1",
  "content": {
    "format": "http-request",
    "line": { "method": "POST", "path": "/payments" },
    "headers": { "Idempotency-Key": "k-7f3a", "X-Customer-Id": "c-481" },
    "body": {
      "amount": { "minor": "12000", "currency": "EUR" },
      "creditor.account": "acc-merchant-7"
    }
  }
}
```

**Formats.** One list applies to all models. A new format is a new value and needs no new version. The usual fields of `line` are a convention, not a rule.

| `format`        | Usual fields of `line`   |
| --------------- | ------------------------ |
| `http-request`  | `method`, `path`         |
| `http-response` | `status`                 |
| `queue-message` | `topic`, `key`, `offset` |
| `file-record`   | `file`, `record`         |

**Rules for the links.**

- The message was sent before, and the sender of this message received it (`invalid/made-from-not-received.json`).
- A reply goes back to the actor that sent the request (`invalid/reply-to-wrong-actor.json`).
- `made_from` never names the first attempt, because the sender of a retry did not receive that message. So a retry by the app has no `made_from`. A service that sends its call again names the request that it received. `attempt` shows the retry.

**Rules for the content.**

- `line`, `headers` and `body` are flat maps with 1 to 32 fields each. A map with no field is left out.
- A name has at most 64 ASCII characters: letters, digits, `_`, `-`, and dots between levels. It starts with a letter.
- The names of a map are in ascending order of ASCII code, so capital letters come before small letters.
- Header names compare without case. `Traceparent` and `traceparent` are one header, and a message has it one time only. A reader that compares two messages does not show a change of case as a change. The trace keeps the case that the sender wrote.
- A header that the sender repeats is one field. Its values are in the order that they were sent, with a comma and a space between them. `Set-Cookie` does not permit this, so a message shows at most one.
- In a body name, a dot separates two levels, and a number after a dot is a position in a list, from 0. A field is not a value and a level at the same time. A body key that itself contains a dot has no form in 1.3, and a model does not write one.
- When both exist, `key` is equal to the header `Idempotency-Key` and to the body field `key`, and `amount` is equal to the body field `amount`.
- The `key` in the `line` of a `queue-message` is the key that selects the partition of the topic. It is not the idempotency key. Many messages can have the same partition key, for example all events of one payment. So it can differ from `key`, and no check compares the two. A model that shows the idempotency key of a queue message writes it as the header `Idempotency-Key` or the body field `key`.
- Each value is made up. A secret shows as a placeholder in round brackets, such as `Bearer (token)`. `sdc check` reports a value that looks like a card number or a token ([SDC113](sdc-errors.md#message-content)). `validate.mjs` does not.

A reader that looks up a field must look at the own keys of the map only (`Object.hasOwn` in JavaScript), because `constructor` is a legal name.

## Fault kinds

A request's `faults` list is the fault plan, and the trace echoes it unchanged. The engine (P0-13, `crates/sim-core/src/fault/`) defines the standard kinds below; the names match `lesson-schema`'s `FaultKind`. Each kind has exactly one trace form, so one plan and seed can never give two different valid traces, which golden traces (P0-42) and lab parity (P4-04) rely on. A fault the run never applied is reported by the engine, not hidden. Kinds and parameter names are stable identifiers; a plan whose kind the model does not support is an error.

| Kind                  | Target        | Trace form                                                                                                                                                                                                                |
| --------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `drop`                | edge          | `send`, then `drop` with `reason: "fault"` at the same time.                                                                                                                                                              |
| `delay`               | edge          | `receive` with `delayed_by`.                                                                                                                                                                                              |
| `duplicate`           | edge          | A same-id redelivery: no second `send`; a second `receive` of the same `msg` with `duplicate: true`.                                                                                                                      |
| `reorder`             | edge          | The held message's `receive` comes after the later message's, with `reordered: true`.                                                                                                                                     |
| `crash-before-commit` | actor         | `state` from `up` to `crashed`, `cause: "fault"`, before the commit; later arrivals `drop` with `reason: "crash"`; a restart is `crashed` to `up`.                                                                        |
| `crash-after-commit`  | actor         | The same, after the commit and before the reply.                                                                                                                                                                          |
| `dependency-slow`     | actor         | `state` `up` to `slow` and back; what the actor sends arrives with `delayed_by`.                                                                                                                                          |
| `dependency-down`     | actor         | `state` `up` to `down` and back; what arrives meanwhile is a `drop` with `reason: "fault"`.                                                                                                                               |
| `partition`           | actor or edge | `drop` with `reason: "partition"` for each message in transit; an actor also gets `state` `connected` to `partitioned` and back.                                                                                          |
| `clock-skew`          | actor         | `state` `in-sync` to `skewed` and back.                                                                                                                                                                                   |
| `inject-message`      | edge          | A forged `send` with `injected: true` and a fresh id; or, with `replay`, a copy with its own id, `injected: true` and `duplicate_of`.                                                                                     |
| `replica-lag`         | actor         | `state` `in-sync` to `lagging` and back.                                                                                                                                                                                  |
| `policy-bypass`       | actor         | `state` `enforcing` to `bypassed` and back.                                                                                                                                                                               |
| `late-return`         | edge          | `state` on the rail actor for the item's `ref`, `settled` to `returned`, `cause: "fault"`, `after` milliseconds after the item was due; then the return message the adapter sends.                                        |
| `file-replay`         | edge          | A copy of the file: `send` with `injected: true`, its own id, `duplicate_of`, and the same `ref` (file identifier) and `amount` (control total); its `receive` has `duplicate: true`.                                     |
| `concurrent-pair`     | actor         | Two `state` events, one per request (`ref`), `queued` to `processing`, `cause: "fault"`, sharing the `concurrent` group named by the fault id; then the model's own events, one atomic step at a time, in schedule order. |

Every `state` a fault causes carries `cause: "fault"`. The parameters (`nth`, `count`, `op`, `chance`, `by`, `after`, `hold`, `at`, `for`, `restart-after`, `latency`, `replay`, `ref`, `key`, `amount`, `schedule`) and their ranges are documented in the engine's rustdoc for `sim_core::fault`.

## Versioning and migration

`schema_version` is `major.minor`; version 1.3 is this page.

- **1.1** (2026-12-05, issue #156 slice 1): `invariant` amounts may be quantities. Additive: every 1.0 trace stays valid.
- **1.2** (2026-12-05, issue #156 slice 2): an `invariant` on quantities may carry `"bound": "at-most"`. Additive: the field is optional, its default is the earlier rule, and every 1.0 and 1.1 trace stays valid.
- **1.3** (2026-12-24, P1-282): the payload of a `send` may carry `reply_to`, `made_from` and `content`. Additive: the fields are optional, and every older trace stays valid.

- **Minor (additive).** A new optional field, or a new event kind an old player can skip. Old traces stay valid.
- **Producers are strict.** A writer (the engine's `sim-wasm` writer and `sdc`) stamps a trace with the lowest version whose schema it meets, never newer than the version it was built for: a trace with no later addition says 1.0 and is byte for byte what a 1.0 writer made, a trace with a quantity and no later addition says 1.1, a trace with a `bound` and no later addition says 1.2, and only a trace with `reply_to`, `made_from` or `content` says 1.3, so golden traces do not change when the minor version rises. An error object has no later addition and says 1.0. `validate.mjs` checks traces against the version it was built for: a newer minor is refused (`invalid/newer-minor.json`).
- **Players are tolerant of a newer minor of a known major.** A player built for 1.N that reads 1.M, with M greater than N, still applies the raw bounds and every rule to the kinds and fields it knows. It skips an event of an unknown kind, and says so in the transcript, and it ignores an unknown field on a known object. Everything else stays strict: a known field with a bad value, an unknown required field or a broken rule still rejects the trace. This is how ADR-002 rule 7 lets an old player read a newer additive trace. A 1.0 player reading a 1.1 trace whose invariant carries a quantity rejects it (a known field with a bad value) and plays the lesson's default trace. A 1.1 player reading a 1.2 trace ignores `bound`, an unknown field, and so reads an "at most" invariant by the 1.1 rule; it does not re-check the arithmetic, so it shows the status the trace states. A 1.2 player reading a 1.3 trace ignores the three new fields and shows the same scene. A 1.2 player re-checks the arithmetic and the status of every invariant, money included, under the bound the event names. The engine and player ship together, so in practice this happens only with a cached or embedded trace from a newer build.
- **Major (breaking).** Anything else, including any change to the WASM ABI (ADR-002 rule 5). It ships in one pull request with: the new schema file (`trace-v2.schema.json`, the old one kept), a migration in `sdc` that rewrites every committed golden trace, the regenerated types, and a dated amendment line in ADR-002.
- A reader refuses a major version it doesn't know: the engine answers `unsupported-version`, and the player falls back to the lesson's default trace (P0-29).
- The engine is strict about requests too. A request whose `schema_version` has a newer minor than the engine's (for example 1.4 sent to an engine built for 1.3) gets the error `unsupported-version`, not a best-effort run. Only players are tolerant, and only of traces.
- **How planned work lands as minor versions.** Each item below adds optional fields, new event kinds or new slug values, so it ships as a minor version with a schema change, a valid example and the regenerated types (see "Changing the contract"). A change to a rule or field above, or to an ABI export, is a major version instead.
  - Lab parity (P4-04). The parity checker compares a lab's event log with a trace on the trace fields in this list. It does not read `reply_to`, `made_from` or `content` (ADR-016). The fields are: `kind`, `actor`, the transfer reference (`ref`, or `transfer` on `post-entry`) or idempotency `key`, the `from` and `to` of a `state` event, and for each `post-entry` its `account`, `side`, `amount.minor` and `amount.currency`. It compares order per actor, ignores `t`, `seq`, `msg` ids and log text, and allows no money tolerance. These fields exist in 1.0, so parity needs no version change. A lab-specific field would be a minor addition.
  - P0-59 (interleaving enumerator). Its per-schedule summary is a new document type, and a request for one full trace by schedule index is a new optional request field. Both are additive. A new WASM export would be an ABI change and so a major version; the architecture gate decides in P0-59 whether the summary goes through `run`, which keeps the five exports and the version minor.
  - P0-60 (late-return and file-replay faults). Fault `kind` is a free slug in the schema (P0-13 defines the standard kinds under [Fault kinds](#fault-kinds)), so the two new kinds need no schema change. Any new payload field they need, such as a file identifier and control total, is optional and additive.
  - P1-48 (threat grammar). New actor kinds and any threat or approval markers are new slug values, or new optional fields, or new event kinds an old player skips.
  - P5-01 (block composition). Block identity on actors and edges is an optional field. The spike records any change that is not additive as a major version proposal.
- `version()` in the WASM module returns `(major << 16) | minor`.
- `run` returns a packed `u64`, `(ptr << 32) | len`, which JavaScript receives as a `BigInt`. Split it before converting: `Number(r >> 32n)` and `Number(r & 0xffffffffn)`. `Number(r)` loses precision once the pointer reaches 2^21.

### Pre-release corrections

Until the window closes, a rule of 1.0 that was wrong can be corrected without a version change, because no producer has shipped and no committed trace breaks. The window closes at the first of two events: the first golden trace committed under `lessons/` (P0-42), or the first tagged release. After that, every rule change follows the version rules above. Each correction is listed here and gets a dated amendment line in ADR-002.

- 2026-12-01: a second `receive` of one `msg` on one edge needs `duplicate: true` (`invalid/receive-twice.json`). The checker and the engine's recorder apply the same rule.
- 2026-12-01 (P0-13): a first `receive` may carry `duplicate: true` only when that message's `send` had `duplicate_of` (`invalid/duplicate-flag-on-original.json`); the checker and the recorder apply it. Each fault kind has one trace form ([Fault kinds](#fault-kinds)): `duplicate` is a same-id redelivery, and a replay is a copy with its own id and `duplicate_of`. The examples `duplicate-without-key.json` and `large-values.json` now use those forms and the standard kind names.
- 2026-12-01 (#89): no string may contain a control, bidirectional, other format (except U+200C and U+200D), U+2028, U+2029 or noncharacter code point ([Forbidden characters](#forbidden-characters)); examples `invalid/bidi-in-text.json` and its five siblings, and the valid `text-with-zwj-and-zwnj.json`. No committed trace or producer was affected.

## TypeScript types

`pnpm contracts:types` generates `packages/player/src/generated/trace-v1.ts` from the schema. The file is git-ignored, like every generated file (AGENTS.md), and the root `typecheck`, `lint` and `test` scripts generate it first. Wire money is `WireMoney`: its `minor` is the player's `MinorUnits` brand, and the other integer strings are branded too, so a plain string or a number can't take their place. The loader turns `WireMoney` into the player's `Money` with `parseMoney`, which also checks the currency. [`large-values.json`](contracts/examples/large-values.json) carries the largest seed and amounts above 2^53, so the examples show that no reader rounds them. `pnpm contracts:check` runs the checker on every example, and it runs in the web CI job.

## Changing the contract

1. Change the schema and, if needed, the rules in `tools/contracts/validate.mjs`.
2. Add a valid example, and an invalid one in `examples/invalid/` with its expected reason in `reasons.tsv`. An invalid example must fail for that reason, not any reason.
3. Run `pnpm contracts:check` and `pnpm typecheck`, which regenerates the types.
4. Raise `schema_version` by the rules above. A contract change needs the architecture gate (Solution Architect), and a major version also needs the ADR-002 amendment line.
