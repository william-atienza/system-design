# ADR-003: Content formats

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** Solution Architect (author), Fintech Domain SME and Content Author, Knowledge Curator
- **Task:** P0-04
- **Review date:** 2027-05-31
- **Supersedes / Superseded by:** none
- **Amendments:**
  - 2026-12-01 (P0-18): fills the open point for lessons; note properties stay with P0-34. The final `lesson.toml` shape is lesson schema version 1.0, defined by the types in [`crates/lesson-schema`](../../crates/lesson-schema/src/lib.rs) and described field by field in [`docs/lesson-format.md`](../lesson-format.md). Plain keys `schema_version`, `id`, `slug`, `title`, `kind`, `status`, `verified_on`, `duration_minutes`, `difficulty`, `prerequisites`, `mitigates`, `notes`, `supported_faults`; tables `[scene]` (actors with icon, zone and grid position; edges with style), `[[scenarios]]` (model, string seed, params and faults in the trace contract's shapes), `[[invariants]]`, `[parts.<part>]` (one table per anatomy part present: `stakes`, `naive`, `break`, `fix`, `alternatives`, `trade-offs`, `when-not`, `compliance`, `decide`) and `[[steps]]` (id, part, card, marker; the step id is the prose section id). The step count is derived, not written. Rule 5's JSON Schema is emitted at build time by the crate's `emit-schema` binary and not committed; the TypeScript types are generated from it. Unknown fields are errors, and the schema version is separate from the trace contract version.
  - 2026-12-01 (P0-19): records where rule 4's fixed Markdown subset is implemented: Markdown is parsed exactly once, in Rust, by `sdc`. `sdc check` and `sdc build` (P0-20) share one parser, `pulldown-cmark` `=0.13.6` with default features off and option `ENABLE_TABLES` only, and one `options()` function. `sdc build` emits prose as the compiler's safe structure (typed nodes from the allowed subset, destinations already checked, never HTML text). The step card (P0-26) and the site (P0-30) render that structure and never parse Markdown themselves, so the checker and what readers see cannot disagree. Raw HTML is any HTML event the parser emits; link, image, autolink and definition destinations are checked after decoding against an allow-list (`https`, `http`, `mailto`, relative). Details, and the rule that frontmatter and `lesson.toml` strings render as text only, are in [`docs/sdc-errors.md`](../sdc-errors.md#parser).
  - 2026-12-01 (P0-34): fills the open point for notes. The note properties are the knowledge-note vocabulary defined by the types in [`crates/lesson-schema`](../../crates/lesson-schema/src/note.rs) and described in [`docs/knowledge-model.md`](../knowledge-model.md): seven note types, one folder each; a closed property list per type (`type`, `status`, `title`, `summary`, `category`, `pros`, `cons`, the relations of ADR-004, `reviewed_by`, `reviewed_on`, and the fit properties); ids are the filenames (`mf-NN` for failure modes, `<design>--<target>` for fits). Frontmatter is read as a closed subset of YAML (one `key: value` per line, quoted strings, one-level lists), fail-closed, by a reader in `lesson-schema`; anything outside the subset is an `sdc check` error. Rule 5's JSON Schema for notes is emitted by `emit-schema --note` and not committed. Note frontmatter carries no money property yet; rule 3's YAML form applies when one is added.
  - 2026-12-01 (P0-70): adds the `guide` content type. A guide is a folder `guides/<guide-id>-<slug>/` with `guide.toml` and `guide.<lang>.md`, defined by the types in [`crates/lesson-schema`](../../crates/lesson-schema/src/guide.rs) and described in [`guides/README.md`](../../guides/README.md). Ids are `nm1` to `nm4` and `tk1` to `tk6`; a later set adds a prefix and renumbers nothing. Plain keys `schema_version`, `id`, `slug`, `title`, `set`, `status`, `verified_on`, `duration_minutes`, `prerequisites`, `lessons`, `notes`; exactly four required tables `[parts.stakes]`, `[parts.worked-example]`, `[parts.template]`, `[parts.checklist]`; prose is one `## <part>` section per part. A guide has no scene, scenario, step, invariant, trace or marker, and each is an error. Worked-example figures use the parameter value forms of rule 3 and carry an optional `check` name for P1-84. Compatibility: the change is additive and is schema version 1.1. Only `guide.toml` carries `1.1`; `lesson.toml` stays `1.0`, and the lesson types, the lesson JSON Schema, the generated lesson TypeScript and every golden are byte-identical. A 1.0 reader that never opens `guides/` is unaffected. Rule 5's JSON Schema for guides is emitted by `emit-schema --guide` and not committed; it also defines the compiled `guide.json` that `sdc build` writes, with prose as the typed nodes of the P0-19 amendment. Guide prose is held to the node subset at check time: images, block quotes, thematic breaks and hard breaks are errors in a guide.
  - 2026-12-02 (P0-82): lesson schema 1.1, step card titles and learning-checklist outcomes, under the Solution Architect's ruling on issue #103 (issue comment 7330239730), which is binding where the batch plan or the P0-82 spec differ. `lesson.toml` gains an optional `[[outcomes]]` table with only `id` (unique in the lesson, stable: the player, stored progress and `sd-outcome` events key on it) and `step` (an existing step id), at most 8; it holds no text, so rule 1's split stays: structure in TOML, prose in Markdown. The card title is localised prose in `steps.<lang>.md`: the step heading becomes `## <step-id>: <title>`, plain text of 1 to 80 characters that does not count toward the 60-word body; a step with no colon has no title and the card shows "Step n". The outcome texts are one `## Outcomes` section of `steps.<lang>.md`, a bulleted list of `<outcome-id>: <text>` items, plain text of at most 160 characters; `Outcomes` can never be a step id, because step ids are lower case. Both are read from the one `pulldown-cmark` parse of the P0-19 amendment, pass SDC034 and SDC035 like the step prose, and must be plain text. `sdc build` emits them next to `prose`, as `titles.<lang>.<step-id>` and `outcome_texts.<lang>.<outcome-id>`, plain strings that consumers set with `textContent`; the step body stays `prose.<lang>.<step-id>` and there is no `steps[].body`. New codes: SDC077 (a 1.1 addition in a 1.0 lesson), SDC078 (an outcome names an unknown step), SDC079 (duplicate outcome id), SDC085 and SDC086 (an outcome with no text in a steps file, and text with no outcome), SDC087 (a title that is too long, empty or not plain text), SDC088 (an outcome text that is too long, empty or not plain text, or a malformed `Outcomes` section) and SDC089 (a control, bidirectional or invisible format character in lesson prose, #113's list); SDC080 to SDC084 were already taken by `sdc graph`. Too many outcomes is SDC013, as for every list limit. Compatibility: the change is additive and version-gated. The reader accepts `1.0` and `1.1`; every 1.0 lesson validates and compiles to the same bytes as before; a 1.0 file that uses a 1.1 addition is an error, so a reader never sees half the feature. Titles and outcome texts count toward the SDC075 budget, with no change to it. The trace contract, the WASM ABI, every trace and every golden are unchanged, so ADR-002 gets no amendment. Rule 5's JSON Schema gains `$defs/lessonJson`, the compiled `lesson.json`, which `pnpm lesson:check` validates the build against; the generated TypeScript gains the matching `LessonJson` type.
  - 2026-12-05 (P0-82, #161, #166 item 1): every anatomy part may name the scenario its steps play. `[parts.stakes]`, `[parts.alternatives]`, `[parts.trade-offs]`, `[parts.when-not]`, `[parts.compliance]` and `[parts.decide]` gain an optional `scenario` (a slug declared in `[[scenarios]]`; an unknown one is `unknown-reference`), like `naive`, `break` and `fix` already have. A part that names none plays the fix scenario, else the break scenario, else the lesson's first scenario by id, as before. `sdc build` is now the single source of that rule: `lesson.json` gains `steps[].scenario`, the scenario each step plays, and `default_scenario`, the fallback (the run the lesson page loads as its default trace); `$defs/lessonJson` requires both and the generated `LessonJson` type gains `StepJson`. The site loader (`lib/lessons.ts`) and the player (`scheduler/scenarios.ts`) read those fields, and their two hand-kept copies of the fallback are deleted. Compatibility: the change is additive and needs no version bump. The key is optional and accepted in 1.0 and 1.1 lessons; a lesson that uses none builds to the same traces, and its `lesson.json` differs only by the two new fields. The trace contract, the WASM ABI, every trace and every golden are unchanged, so ADR-002 gets no amendment.

## Context

Content is written mostly by agents and reviewed by other agents, then compiled by `sdc` (ADR-001) into lesson JSON, default traces and the knowledge graph (ADR-004). Formats must be diff-friendly, unambiguous, safe to render under a strict CSP, and must carry money exactly.

## Decision

**1. Lessons: TOML for structure, Markdown for prose.**

- One folder per lesson, named `<lesson-id>-<slug>` in lower case, for example `lessons/b1-idempotency-keys/`.
- `lesson.toml` holds the scene, actors, scenarios, faults, invariants and step bindings to trace markers.
- `steps.<lang>.md` holds step prose, one section per step id. English is `steps.en.md`; translations add files per language.
- `golden/` holds the committed traces (ADR-002).

**2. Knowledge notes: Markdown with YAML frontmatter** in the Obsidian vault `kb/`, one note per design, technology, language, pattern, failure mode, control and fit. The filename is the note's stable id. Typed relations are frontmatter lists of `[[wikilinks]]`; body links add context but never create typed edges. Fit edges with attributes are their own notes in `kb/fits/`, named `<design>--<technology>.md`.

**3. Money in content.** An amount is always a minor-unit string plus a currency code:

```toml
amount = { minor = "12000", currency = "EUR" }
```

In YAML frontmatter: `amount: { minor: "12000", currency: "EUR" }`. The schema rejects TOML floats, TOML integers and JSON or YAML numbers for money. Rates and quantities use their own typed fields.

**4. No raw HTML** in lesson Markdown or notes. `sdc check` rejects HTML tags, inline event handlers and `javascript:` links. Rendering uses a fixed Markdown subset (headings, paragraphs, emphasis, lists, code, links, tables) so output passes the CSP with no inline script or style.

**5. Schemas live in `lesson-schema`.** It defines the Rust types for lessons, scenes, notes and fit edges, emits JSON Schema, and the TypeScript types are generated from that schema. `sdc check` validates every file against it.

**6. Prose rules** are checked by `sdc check` and Vale: sentences under 25 words, step text within word limits, "commonly mapped to" and never "compliant" in regulatory content, and the "(verify with SME)" tag on unverified regulatory claims (plan: "Content status").

**7. Encoding.** UTF-8, LF line endings, one trailing newline. Dates are ISO 8601. Identifiers are lower-case ASCII with hyphens.

## Options considered

| Option                             | For                                                                    | Against                                                                  | Verdict                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| TOML structure plus Markdown prose | Unambiguous, no indentation traps, diff-friendly; prose stays readable | Two files per lesson                                                     | **Chosen**                                                                  |
| YAML for lessons                   | Familiar                                                               | Indentation traps, implicit typing (`no` becomes false, numbers coerced) | Rejected for lessons; kept for note frontmatter, where Obsidian requires it |
| MDX                                | Rich components                                                        | Allows arbitrary JS and HTML; breaks the strict CSP                      | Rejected                                                                    |
| JSON                               | Strict                                                                 | Poor for humans and agents to edit; no comments                          | Used only as compiled output                                                |

## Consequences

- Easier: one validator (`sdc check`) for everything; agents get precise errors; the shipped HTML stays CSP-clean.
- Harder: authors cannot drop in custom widgets; any new visual must go through the design language (P0-05) and the player.
- Follow-up: P0-18 (`lesson-schema`), P0-19 (`sdc check`), P0-20 (`sdc build`), P0-22 (authoring guide), P0-34 and P0-55 (note types).

## Compatibility

New project. Format changes follow the same rule as traces: additive changes keep old files valid; a breaking change ships with an `sdc` migration that rewrites the files in the same pull request.

## Open points

- The exact TOML tables and note properties: P0-18 and P0-34.
