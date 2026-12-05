# Lesson format, schema version 1.1

Owner: P0-18 (Solution Architect); schema 1.1 by P0-82, under the [ruling on #103](https://github.com/william-atienza/system-design/issues/103#issuecomment-7330239730). Decision record: [ADR-003](adr/ADR-003-content-formats.md). Types: [`crates/lesson-schema`](../crates/lesson-schema/src/lib.rs). Fixtures: [`crates/lesson-schema/tests/`](../crates/lesson-schema/tests/).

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
| `schema-version`    | a `1.0` lesson has `[[outcomes]]` (schema 1.1)                                                   | yes                     |
| `outcome-step`      | an outcome names a step the lesson does not declare                                              | no                      |
| `duplicate-outcome` | two outcomes share an id                                                                         | no                      |

Content rules that need the prose are not types. `lesson_schema::limits` carries their constants, and `sdc check` (P0-19) enforces them. They are: 60 words per step card, no raw HTML, and 20 KB of gzipped lesson data. The limit of 25 words per sentence is a Vale warning, not an `sdc` rule.

## Example

```toml
schema_version = "1.1"          # "1.0" or "1.1"; separate from the trace contract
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
scenario = "naive-happy"        # optional on every part: the run its steps play (see below)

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
marker = "reply-lost"           # a marker in the trace of the scenario this part plays

[[outcomes]]                    # schema 1.1, optional, at most 8; the text is in steps.<lang>.md
id = "explain-the-retry"        # stable: stored progress keys on it
step = "reply-lost"             # the step that teaches it; the checklist ticks it there

[[run_values]]                  # optional, at most 8: a value the cards quote and the run decides
name = "idempotency-key"        # a slug, unique
literal = "k-1578"              # the text the cards use at the default seed (4 to 40 characters)
scenario = "keyed-reply-lost"   # the trace that carries it ...
marker = "start"                # ... in the first event with this marker ...
field = "key"                   # ... in this text field of its payload
```

The example is shortened: a real `design` lesson has every scenario the parts name and at least one step per part. [`design-full.toml`](../crates/lesson-schema/tests/valid/design-full.toml) is a complete one.

## Fields

| Field            | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money            | `{ minor = "<integer string>", currency = "<ISO 4217>" }`. A TOML float or integer is an error. At most 18 digits; no `X` codes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Parameter values | text, a boolean, money, a rate `{ rate = "0.0025" }` or a quantity `{ qty = "3", unit = "attempts" }`. Never a bare number.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Seed             | an unsigned 64-bit integer as a string (0 to 18446744073709551615, no leading zeros), as in the trace contract.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Slugs and ids    | lower-case letters, digits and single hyphens, starting with a letter, at most 64 characters. Lesson ids have no hyphen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Positions        | the node's centre in px, on the 8 px grid, within 1200 by 675.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Icons            | the 21 actor icons: `customer`, `mobile-app`, `third-party-provider`, `api-gateway`, `payments-service`, `ledger`, `fraud-engine`, `message-broker`, `database`, `core-banking`, `card-network`, `regulator`, `scheduler`, `rail-switch`, `settlement-bank`, `merchant-device`, `acquirer`, `issuer`, `cache`, `worker`, `hsm`.                                                                                                                                                                                                                                                                                                              |
| Zones            | `customer`, `edge`, `services`, `data`, `external`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Edge styles      | `sync` (solid), `async` (dashed), `replication` (double line).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Faults           | `drop`, `delay`, `duplicate`, `reorder`, `crash-before-commit`, `crash-after-commit`, `dependency-slow`, `dependency-down`, `partition`, `clock-skew`, `inject-message`, `replica-lag`, `policy-bypass`, `concurrent-pair`, `late-return`, `file-replay`. Shape as in the trace contract: `id`, `kind`, `target` (an actor or edge id) and optional `params`. P0-13 owns the fault identifiers and must reconcile its list with this one.                                                                                                                                                                                                    |
| Parts by kind    | `design`: all nine. `concept`: `stakes`, `alternatives`, `trade-offs`, `when-not`, `compliance`, `decide`; parts 2 to 4 optional. `application`: all nine, with `[parts.naive] link`.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Part scenario    | `scenario` is required on `break` and `fix`, optional on `naive` (unless it links) and, additively (P0-82, #161), on `stakes`, `alternatives`, `trade-offs`, `when-not`, `compliance` and `decide`. It must be declared in `[[scenarios]]`. A part with none plays the fix scenario; with no fix part, the break scenario, then the first scenario by id.                                                                                                                                                                                                                                                                                    |
| Step marker      | must exist in the trace of the scenario the step's part plays: `parts.<part>.scenario`, else the fix scenario (rule above). It need not exist in other scenarios. Checked by `sdc build` (SDC071). `sdc build` writes the resolved scenario into `lesson.json` as `steps[].scenario` and `default_scenario`; the lesson page and the player read them and apply no rule of their own.                                                                                                                                                                                                                                                        |
| Step count       | derived from `[[steps]]`; not written in the file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Outcomes         | schema 1.1 only, optional, at most 8. `id` is unique and stable (renaming one resets stored progress); `step` is a step id. No text in `lesson.toml`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Run values       | optional, any schema version, at most 8 (P0-82, #173). `[[run_values]]` has `name` (a slug, unique), `literal` (4 to 40 letters, digits, hyphens or underscores, unique), `scenario` (declared in `[[scenarios]]`), `marker` and `field` (slugs): the literal is the text the cards use at the default seed, and the value is the text field `field` of the payload of the first event with `marker` in the trace of `scenario`. `sdc check` proves the literal against `golden/<scenario>.snap.json` (SDC100) and refuses another spelling of it in a steps file (SDC101). `sdc build` writes the table into `lesson.json` as `run_values`. |
| Unknown fields   | an error everywhere.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## The steps file

`steps.<lang>.md` holds the prose of one language: a `# <title>` line, then one `## <step-id>` section per step, whose text is the card body (60 words or fewer). Schema 1.1 adds two things, both optional and both plain text:

```markdown
## reply-lost: The reply is lost

The service charges the customer. Then its reply is lost.

## Outcomes

- explain-the-retry: Explain how a retry after a lost reply can charge a customer twice.
```

- **Card title.** Write it after the step id and a colon. It has 1 to 80 characters and does not count toward the 60 words. A step without a colon has no title, and the card shows "Step n".
- **Outcome texts.** One `## Outcomes` section holds a bulleted list with one `<outcome-id>: <text>` item for each `[[outcomes]]` entry, at most 160 characters each. Every outcome needs a text in every steps file, and every item needs an outcome.
- Titles and outcome texts are plain text: no emphasis, code, links or HTML, and no control, bidirectional or invisible characters. `sdc check` reports each problem (SDC077 to SDC079 and SDC085 to SDC089, [`docs/sdc-errors.md`](sdc-errors.md#lesson-schema-11-card-text)). A `1.0` lesson may use neither.

`sdc build` writes them into `lesson.json` beside the step bodies: `prose.<lang>.<step-id>` (typed nodes, as before), `titles.<lang>.<step-id>` and `outcome_texts.<lang>.<outcome-id>` (plain strings), and `outcomes` as in `lesson.toml`. The shape is `$defs/lessonJson` of the emitted schema.

## Build outputs

- `pnpm lesson:types` emits the JSON Schema with `cargo run -p lesson-schema --bin emit-schema` and writes `packages/player/src/generated/lesson-v1.ts`. The root `typecheck`, `lint` and `test` scripts run it first.
- `pnpm lesson:check` runs every fixture through the emitted schema and fails if it judges one differently from the Rust types. `make web` runs it.
- `emit-schema --out <file>` writes the schema to a file for other tools.

## Versioning

The schema version is `major.minor`. An additive change raises the minor version. A breaking change raises the major version and ships an `sdc` migration that rewrites every lesson in the same pull request (ADR-003, Compatibility). This reader accepts `1.0` and `1.1`; a lesson that claims a later minor version is an error until a reader that knows that version ships. A `1.0` lesson compiles to the same `lesson.json` as before 1.1, and a `1.0` lesson that uses a 1.1 addition is an error, so no reader sees half a feature.

| Version | Adds                                                                                             |
| ------- | ------------------------------------------------------------------------------------------------ |
| 1.0     | The lesson (P0-18).                                                                              |
| 1.1     | `[[outcomes]]`; card titles and outcome texts in `steps.<lang>.md` (P0-82). Guides are also 1.1. |

The optional `[[run_values]]` table (#173) is additive and needs no version: any 1.0 or 1.1 lesson may use it.

A new fault kind is additive and raises the minor version. Renaming or removing a fault kind after the first lesson ships is a major version, with an `sdc` migration.
