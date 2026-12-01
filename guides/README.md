# Guides

Owner: P0-70 (Solution Architect). Decision record: [ADR-003](../docs/adr/ADR-003-content-formats.md). Types: [`crates/lesson-schema/src/guide.rs`](../crates/lesson-schema/src/guide.rs). How to write one: [`docs/authoring-guide.md`](../docs/authoring-guide.md#guides).

A guide teaches a method a team applies to its own system: a sizing sum, a cost estimate, a decision record. It has four parts and no simulation. A lesson shows one design breaking and being fixed; a guide gives the reader a template to fill in for their own payment flow, ledger or core-banking integration.

| Set  | Ids         | Topic                                                            |
| ---- | ----------- | ---------------------------------------------------------------- |
| `nm` | `nm1`–`nm4` | Napkin math and cost: peak load, storage, latency budgets, spend |
| `tk` | `tk1`–`tk6` | Decision toolkit: comparing options and recording the trade-off  |

## Layout

```text
guides/
  nm1-peak-traffic/        <guide-id>-<slug>, lower case
    guide.toml             metadata, the stake and the figures of the worked example
    guide.en.md            the prose of the four parts; translations add guide.<lang>.md
```

The folder name is the `id` and the `slug` of `guide.toml`, joined by a hyphen. A plain file in `guides/`, such as this one, is not a guide.

## `guide.toml`

```toml
schema_version = "1.1"          # the schema version that introduced guides
id = "nm1"                      # nm1 to nm4, or tk1 to tk6, in lower case
slug = "peak-traffic"
title = "Size the payday peak"
set = "nm"                      # must be the set of the id
status = "draft"                # draft, unreviewed, sme-reviewed, verified
duration_minutes = 15           # 1 to 90
prerequisites = ["a3"]          # lesson ids to read first
lessons = ["a3", "b1"]          # lessons the guide links to
notes = ["postgresql", "mf-17"] # kb/ note ids the guide links to

[parts.stakes]
amount = { minor = "250000000", currency = "PHP" }   # optional: the money at stake

[parts.worked-example]
figures = [
  { id = "daily-payments", value = { qty = "2000000", unit = "payments" } },
  { id = "peak-factor", value = { rate = "8" } },
  { id = "peak-tps", value = { qty = "186", unit = "payments-per-second" }, check = "peak-tps" },
]

[parts.template]

[parts.checklist]
```

| Field                      | Required | Rule                                                                                    |
| -------------------------- | -------- | --------------------------------------------------------------------------------------- |
| `schema_version`           | yes      | `"1.1"`.                                                                                |
| `id`                       | yes      | `nm1` to `nm4` or `tk1` to `tk6`. A new set is a new prefix; existing ids never change. |
| `slug`                     | yes      | Lower-case words joined by hyphens.                                                     |
| `title`                    | yes      | Plain text, 1 to 80 characters.                                                         |
| `set`                      | yes      | `nm` or `tk`, and the set of `id`.                                                      |
| `status`                   | yes      | The review state. Guides pass the SME gate like lessons.                                |
| `verified_on`              | see rule | `YYYY-MM-DD`. Required when `status = "verified"`, refused otherwise.                   |
| `duration_minutes`         | yes      | 1 to 90.                                                                                |
| `prerequisites`, `lessons` | no       | Lesson ids, at most 32 each. A guide cannot list its own id.                            |
| `notes`                    | no       | Note ids (filenames under `kb/` without `.md`), at most 32.                             |
| `[parts.stakes]`           | yes      | The table may be empty. `amount` is money: minor units in a string, plus a currency.    |
| `[parts.worked-example]`   | yes      | The table may be empty. `figures` holds at most 16 entries.                             |
| `[parts.template]`         | yes      | Empty: the template is prose.                                                           |
| `[parts.checklist]`        | yes      | Empty: the checklist is prose.                                                          |

All four part tables are required, even when empty, so a missing part is an error in the file that declares the guide, with a line.

A figure is one input or result of the worked example: an `id`, a `value` in the same forms as lesson parameters (`{ minor, currency }`, `{ qty, unit }`, `{ rate }`, `{ ms }`, a string or a boolean; never a bare number), and an optional `check`. `check` names the formula that must reproduce the figure. Nothing recomputes it yet: P1-84 does, through the `napkin` crate. Write every number the prose depends on as a figure, so that the check has something to hold on to.

There is no `scene`, `scenarios`, `invariants`, `steps`, `supported_faults`, `faults`, `seed`, `model`, `trace` or `marker`, at any depth. Each is an error (SDC063). Any other unknown field, such as a lesson's `kind` or `difficulty`, is an error too (SDC064).

## `guide.en.md`

```markdown
# Size the payday peak

## stakes

What goes wrong, and what it costs, when the number is not known.

## worked-example

One realistic case, worked from the inputs to the result.

## template

The blank form the reader fills in for their own system.

## checklist

- One check per list item.
```

- One optional level-1 title, then exactly four level-2 sections named `stakes`, `worked-example`, `template` and `checklist`, in that order.
- Every part has text. The checklist has at least one list.
- Inside a part: paragraphs, emphasis, headings of level 3 and deeper, lists, code, links and tables. Images, block quotes, thematic breaks, hard line breaks and raw HTML are errors.
- Lists nest at most 8 levels deep, and so do emphasis and links. A numbered list that does not start at 1 keeps its first number (`start` in the compiled list node).
- Links use `https`, `http`, `mailto` or a relative path, as in lessons and notes.
- `guide.toml` and its prose files together stay under 64 KiB.

## What `sdc` does

- `sdc check` reads every guide folder. The codes are SDC060 to SDC070 in [`docs/sdc-errors.md`](../docs/sdc-errors.md#guides); the TOML, money and Markdown codes of lessons apply too.
- `sdc build` writes one `guides/<id>/guide.json` per guide under `--out` (default `target/sdc`). It holds the `guide.toml` fields, plus `prose.<lang>.<part>` as typed nodes: each node is an object with a `kind`. The site renders the nodes with its own elements and never parses Markdown, so what the checker accepted is what the reader sees. Title and figure strings are plain text.
- The JSON Schema (`emit-schema --guide`) and the TypeScript types (`packages/player/src/generated/guide-v1.ts`) are generated from the Rust types and never committed.

## Rules for later tasks

- **P0-26 and P0-30: never put `guide.json` inside a `<script>` element unescaped.** The file is JSON for `fetch` and `JSON.parse`. JSON escaping leaves `<`, `>`, `/`, U+2028 and U+2029 as they are, so prose that contains `</script>` would end the element. Load the file, or escape `<` as `\u003c` (and U+2028, U+2029) when it must be inlined.
- **P0-36: resolve the ids.** `sdc check` types `prerequisites`, `lessons` and `notes` but does not test that each id exists, because that needs the whole tree. `sdc graph --check` owns that check.
