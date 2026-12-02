# Lesson format, schema version 1.0

Owner: P0-18 (Solution Architect). Decision record: [ADR-003](adr/ADR-003-content-formats.md). Types: [`crates/lesson-schema`](../crates/lesson-schema/src/lib.rs). Fixtures: [`crates/lesson-schema/tests/`](../crates/lesson-schema/tests/).

A lesson is a folder `lessons/<lesson-id>-<slug>/` with `lesson.toml` (structure), `steps.<lang>.md` (prose, one section per step id) and `golden/` (traces). This page is the field reference for `lesson.toml`. The Rust types are the source of truth; the JSON Schema and the TypeScript types are generated from them at build time and never committed.

## How a lesson is read

1. **Shape.** The `toml` crate reads the file into the types. Wrong types, unknown fields, money written as a number, values out of range and lists that are too long or too short fail here. The error carries the line and column.
2. **Rules.** `Lesson::validate` checks what a type cannot state. Each failure has a stable code and a dotted path such as `scenarios[1].faults[0].target`.

| Rule code           | Fails when                                                                                       | Also in the JSON Schema |
| ------------------- | ------------------------------------------------------------------------------------------------ | ----------------------- |
| `missing-part`      | the kind requires a part that has no `[parts.<name>]` table                                      | yes                     |
| `naive-form`        | part 2 is not a `scenario` (design, concept) or not a `link` (application)                       | yes                     |
| `verified-date`     | `verified_on` is missing for a `verified` lesson, or present for another state                   | yes                     |
| `duplicate-id`      | two actors or edges, scenarios, invariants, steps, alternatives, questions or faults share an id | for plain id lists      |
| `unknown-reference` | an edge, fault target, part, step or answer names something the lesson does not declare          | no                      |
| `self-edge`         | an edge starts and ends at the same actor                                                        | no                      |
| `unsupported-fault` | a scenario uses a fault that `supported_faults` does not list                                    | no                      |
| `empty-part`        | a present part has no step                                                                       | no                      |
| `step-order`        | a step comes after a step of a later part                                                        | no                      |

Content rules that need the prose are not types. `lesson_schema::limits` carries their constants, and `sdc check` (P0-19) enforces them. They are: 60 words per step card, sentences under 25 words, no raw HTML, and 20 KB of gzipped lesson data.

## Example

```toml
schema_version = "1.0"          # the lesson schema version, separate from the trace contract
id = "b1"                       # lower-case letters and digits; the folder is b1-idempotency-keys
slug = "idempotency-keys"
title = "Idempotency keys"      # 1 to 80 characters
kind = "design"                 # design | concept | application
status = "draft"                # draft | unreviewed | sme-reviewed | verified
# verified_on = "2027-01-31"    # a quoted date, exactly when status = "verified"
duration_minutes = 12           # 1 to 90
difficulty = "intermediate"     # introductory | intermediate | advanced
prerequisites = ["a2"]          # lesson ids
mitigates = ["duplicate-charge"]  # kb failure-mode note ids
notes = ["idempotency-key"]     # kb note ids
supported_faults = ["drop", "duplicate", "delay"]

[scene]                         # 1 to 9 actors, 0 to 12 edges
actors = [
  { id = "client", name = "Mobile app", icon = "mobile-app", zone = "customer", x = 96, y = 96 },
  { id = "api", name = "Payments API", icon = "payments-service", zone = "services", x = 600, y = 336 },
]
edges = [
  { id = "client-to-api", from = "client", to = "api", style = "sync" },   # the request
  { id = "api-to-client", from = "api", to = "client", style = "sync" },   # the reply
]

[[scenarios]]                   # 1 to 16
id = "naive-response-lost"
model = "idempotency"           # a sim-models model id
seed = "42"                     # a u64 as a string
params = { amount = { minor = "12000", currency = "EUR" }, timeout = { qty = "1000", unit = "milliseconds" } }
faults = [{ id = "lose-reply", kind = "drop", target = "api-to-client" }]  # drop the reply

[[invariants]]                  # 1 to 4
id = "charged-once"
label = "Customer charged exactly once"

[parts.stakes]
amount = { minor = "12000", currency = "EUR" }

[parts.naive]
scenario = "naive-happy"        # an application lesson writes link = "<lesson id>" instead

[parts.break]
scenario = "naive-response-lost"

[parts.fix]
scenario = "keyed-response-lost"

[parts.alternatives]            # 2 to 4 designs
designs = [
  { id = "unique-constraint", scenario = "unique-constraint" },
  { id = "dedupe-window", scenario = "dedupe-window" },
]

[parts.trade-offs]              # prose only: the empty table marks the part present

[parts.when-not]

[parts.compliance]
controls = ["audit-trail"]      # kb control note ids

[parts.decide]                  # 3 to 5 questions, each with 2 to 5 options
questions = [{ id = "retry-safe", options = ["key", "none"], answer = "key" }]

[[steps]]                       # 1 to 64, in anatomy order
id = "reply-lost"               # also the section id in steps.<lang>.md
part = "break"
card = "failure"                # situation | failure | mechanism | trade-off | decision | evidence
marker = "reply-lost"           # the trace marker the step binds to
```

The example is shortened: a real `design` lesson has every scenario the parts name and at least one step per part. [`design-full.toml`](../crates/lesson-schema/tests/valid/design-full.toml) is a complete one.

## Fields

| Field            | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money            | `{ minor = "<integer string>", currency = "<ISO 4217>" }`. A TOML float or integer is an error. At most 18 digits; no `X` codes.                                                                                                                                                                                                                                                                                                          |
| Parameter values | text, a boolean, money, a rate `{ rate = "0.0025" }` or a quantity `{ qty = "3", unit = "attempts" }`. Never a bare number.                                                                                                                                                                                                                                                                                                               |
| Seed             | an unsigned 64-bit integer as a string (0 to 18446744073709551615, no leading zeros), as in the trace contract.                                                                                                                                                                                                                                                                                                                           |
| Slugs and ids    | lower-case letters, digits and single hyphens, starting with a letter, at most 64 characters. Lesson ids have no hyphen.                                                                                                                                                                                                                                                                                                                  |
| Positions        | the node's centre in px, on the 8 px grid, within 1200 by 675.                                                                                                                                                                                                                                                                                                                                                                            |
| Icons            | the 21 actor icons: `customer`, `mobile-app`, `third-party-provider`, `api-gateway`, `payments-service`, `ledger`, `fraud-engine`, `message-broker`, `database`, `core-banking`, `card-network`, `regulator`, `scheduler`, `rail-switch`, `settlement-bank`, `merchant-device`, `acquirer`, `issuer`, `cache`, `worker`, `hsm`.                                                                                                           |
| Zones            | `customer`, `edge`, `services`, `data`, `external`.                                                                                                                                                                                                                                                                                                                                                                                       |
| Edge styles      | `sync` (solid), `async` (dashed), `replication` (double line).                                                                                                                                                                                                                                                                                                                                                                            |
| Faults           | `drop`, `delay`, `duplicate`, `reorder`, `crash-before-commit`, `crash-after-commit`, `dependency-slow`, `dependency-down`, `partition`, `clock-skew`, `inject-message`, `replica-lag`, `policy-bypass`, `concurrent-pair`, `late-return`, `file-replay`. Shape as in the trace contract: `id`, `kind`, `target` (an actor or edge id) and optional `params`. P0-13 owns the fault identifiers and must reconcile its list with this one. |
| Parts by kind    | `design`: all nine. `concept`: `stakes`, `alternatives`, `trade-offs`, `when-not`, `compliance`, `decide`; parts 2 to 4 optional. `application`: all nine, with `[parts.naive] link`.                                                                                                                                                                                                                                                     |
| Step count       | derived from `[[steps]]`; not written in the file.                                                                                                                                                                                                                                                                                                                                                                                        |
| Unknown fields   | an error everywhere.                                                                                                                                                                                                                                                                                                                                                                                                                      |

## Build outputs

- `pnpm lesson:types` emits the JSON Schema with `cargo run -p lesson-schema --bin emit-schema` and writes `packages/player/src/generated/lesson-v1.ts`. The root `typecheck`, `lint` and `test` scripts run it first.
- `pnpm lesson:check` runs every fixture through the emitted schema and fails if it judges one differently from the Rust types. `make web` runs it.
- `emit-schema --out <file>` writes the schema to a file for other tools.

## Versioning

The schema version is `major.minor`. An additive change raises the minor version. A breaking change raises the major version and ships an `sdc` migration that rewrites every lesson in the same pull request (ADR-003, Compatibility). This reader accepts exactly `1.0`; a lesson that claims a later minor version is an error until a reader that knows that version ships.

A new fault kind is additive and raises the minor version. Renaming or removing a fault kind after the first lesson ships is a major version, with an `sdc` migration.
