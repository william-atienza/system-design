# `sdc` error codes

Owner: P0-19 (Product Engineer); note codes SDC043 to SDC051 added by P0-34; guide codes SDC060 to SDC070 added by P0-70; build codes SDC071 to SDC076 added by P0-20; graph codes SDC080 to SDC084 added by P0-36. Source: [`crates/sdc/src/diag.rs`](../crates/sdc/src/diag.rs). Lesson fields: [`docs/lesson-format.md`](lesson-format.md).

`sdc check` validates every lesson under `lessons/`, every note under `kb/` and every guide under `guides/`. Each problem is one diagnostic with a file, a line, a column, a stable code, a message and a one-line fix hint:

```text
lessons/b1-idempotency-keys/lesson.toml:72:20: error[SDC011]: parts.stakes.amount.minor: invalid type: floating point `120.0`, expected a string of integer minor units, such as minor = "12000" (never a number)
  hint: write money as { minor = "12000", currency = "EUR" }: minor units in a string
```

`sdc check --format json` prints the same diagnostics as one JSON array of objects with `file`, `line`, `column`, `code`, `message` and `hint`, for CI annotations. `--root <dir>` checks another tree; the default is the current directory. Exit status: 0 with no problems, 1 with any problem, 2 on a usage error. Output is sorted by file, line, column and code, so the same tree always gives the same bytes.

A code never changes meaning. A retired code is not reused.

## Files and folders

| Code   | Meaning                                                                                                                                                                          | Fix                                                              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| SDC001 | A file or folder cannot be read, or a file is not UTF-8.                                                                                                                         | Save the file as UTF-8 text.                                     |
| SDC002 | A content file is larger than 256 KiB.                                                                                                                                           | Split the content.                                               |
| SDC003 | A symbolic link (`lessons/` and `kb/` themselves included), a path outside `--root`, a folder more than 8 levels under `kb/`, or more than 20,000 entries (hidden ones counted). | Use real files inside the repository; keep folders shallow.      |
| SDC004 | A lesson folder is not `<lesson-id>-<slug>` in lower case, or does not match `lesson.toml`.                                                                                      | Rename the folder to the `id` and `slug` in `lesson.toml`.       |
| SDC005 | A lesson folder has no `lesson.toml` or no `steps.en.md`.                                                                                                                        | Add the file.                                                    |
| SDC006 | Two lesson folders declare the same lesson id.                                                                                                                                   | Give each lesson its own id.                                     |
| SDC007 | `lesson.toml` and its steps files together exceed 64 KiB. Reading stops at the cap.                                                                                              | Shorten the lesson. `sdc build` checks the 20 KB gzipped budget. |

## `lesson.toml` shape

These come from reading the file into the `lesson-schema` types. The message starts with the path of the offending field, such as `scene.actors`, followed by the reader's message; the position is the offending value's.

| Code   | Meaning                                                                                                       | Fix                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| SDC010 | The file is not valid TOML.                                                                                   | Fix the syntax at the position shown.                                                                |
| SDC011 | Money written as a number, or malformed: a float, an integer, a decimal string or an `X` currency.            | Write `{ minor = "12000", currency = "EUR" }`.                                                       |
| SDC012 | A field the schema does not define.                                                                           | Remove it or fix its spelling.                                                                       |
| SDC013 | A value or list outside its limit. Examples: over 9 nodes, 12 edges or 4 invariants; a position off the grid. | Stay within the limit for the field named in the message; `docs/lesson-format.md` lists every limit. |
| SDC014 | Any other shape error: a wrong type, a missing field, an unknown enum value, a bad slug or seed.              | Match the type shown.                                                                                |

## Lesson rules

These come from `Lesson::validate`. The message starts with the rule path, such as `scenarios[1].faults[0].target`, and ends with the rule code from `lesson-schema`. The position is the value at that path. When the value is missing, the position is its nearest parent.

| Code   | Rule                | Meaning                                                                                                            |
| ------ | ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| SDC020 | `missing-part`      | The kind requires a part that has no `[parts.<name>]` table.                                                       |
| SDC021 | `naive-form`        | Part 2 is not a `scenario` (design, concept) or a `link` (application).                                            |
| SDC022 | `verified-date`     | `verified_on` is missing for a `verified` lesson, or set for another state.                                        |
| SDC023 | `duplicate-id`      | Two entries share an id.                                                                                           |
| SDC024 | `unknown-reference` | An id names something the lesson does not declare.                                                                 |
| SDC025 | `self-edge`         | An edge starts and ends at the same actor.                                                                         |
| SDC026 | `unsupported-fault` | A scenario uses a fault that `supported_faults` does not list.                                                     |
| SDC027 | `empty-part`        | A present part has no step.                                                                                        |
| SDC028 | `step-order`        | Steps are not in anatomy order.                                                                                    |
| SDC029 | any other rule      | A rule added to `lesson-schema` after this version of `sdc`. Cannot fire yet: every current rule has its own code. |

## Lesson prose

`steps.<lang>.md` has one section per step, headed `## <step-id>`. The heading text is the step id; the body is the card text. Text before the first section, such as a title, belongs to no step.

| Code   | Meaning                                                                       | Fix                                      |
| ------ | ----------------------------------------------------------------------------- | ---------------------------------------- |
| SDC030 | A step in `lesson.toml` has no section in a steps file. Reported at the step. | Add a `## <step-id>` section.            |
| SDC031 | A section matches no step in `lesson.toml`.                                   | Rename it to a step id, or add the step. |
| SDC032 | Two sections in one steps file have the same id.                              | Keep one.                                |
| SDC033 | A step card body has more than 60 words.                                      | Cut it to 60 words or fewer.             |

## Markdown in lessons and notes

| Code   | Meaning                                                                                                                                                                                                | Fix                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| SDC034 | Raw HTML: any HTML block or inline HTML (a tag, a closing tag, a comment, a declaration) outside code (ADR-003 rule 4).                                                                                | Use Markdown.                                                              |
| SDC035 | A link, image, link definition (used or not) or autolink whose destination has a scheme other than `https`, `http` or `mailto`, or starts with `//` (protocol-relative). The message names the scheme. | Link to an `https://`, `http://` or `mailto:` address, or a relative path. |

### Parser

The Markdown checks parse each file with a real CommonMark parser, not a line scanner. The parser is the [`pulldown-cmark`](https://crates.io/crates/pulldown-cmark) crate, version `=0.13.6`, with default features off, and these options: `ENABLE_TABLES` only (CommonMark plus GFM tables; no HTML renderer, footnotes, strikethrough, task lists, math, wikilinks or metadata blocks). The options live in `options()` in [`crates/sdc/src/check/prose.rs`](../crates/sdc/src/check/prose.rs). Markdown is parsed once, in Rust (ADR-003 amendment). `sdc build` (P0-20) uses the same crate, version and `options()`, and emits the prose as a typed node structure, never HTML text. The step card (P0-26) and the site (P0-30) render that structure with DOM nodes or Astro components and never parse Markdown, so what `sdc check` accepts is exactly what the reader sees: no parser differential.

How parity is kept, for P0-20 and P0-30:

- A shared prose fixture corpus is run by both `sdc check` and `sdc build`. Every accepted fixture must emit a structure with no raw HTML and only allowed schemes; every rejected fixture must fail both.
- `packages/site` and `packages/player` take no Markdown-parser dependency (remark, micromark, markdown-it, marked); P0-30 adds a check for this.
- Images, block quotes, thematic breaks and hard breaks are parsed but are outside rule 4's list. In guides they are errors already (SDC068), because `sdc build` compiles guide prose today. In lessons and notes authors should not use them yet: `sdc check` accepts them today, but `sdc build` may refuse them. `sdc build` refuses them in lessons (SDC076); an image destination is never fetched off-site (CSP `img-src`, P0-51).

- Every `Html` and `InlineHtml` event is SDC034. Code spans and code blocks are code by the CommonMark rules (matched backtick runs, fence info strings), so examples of HTML stay possible inside code.
- Every link, image and autolink destination, and every reference definition, is checked after the parser decodes entities and backslash escapes and joins continuation lines. Definitions inside block quotes and list items count.
- The scheme is taken the WHATWG way: leading C0 controls and spaces are stripped, tabs and newlines removed, and the scheme lower-cased. Only `https`, `http` and `mailto` are allowed; a destination with no scheme (a relative path or `#fragment`) is allowed. Percent-encoding stays encoded (`javascript%3A` is a relative path to a browser).
- Email autolinks (`<a@example.org>`) are allowed; `sdc build` adds `mailto:` to the emitted destination, so no consumer rewrites links.
- Note frontmatter, `lesson.toml` and `guide.toml` strings are not Markdown and do not go through these rules. Every consumer (P0-20, P0-26, P0-30) must show them strictly as text.

## Notes

Every Markdown file under `kb/`, except `README.md` files and hidden folders such as `.obsidian/`, is a note. The note types, properties, relations and id rules are in [`docs/knowledge-model.md`](knowledge-model.md); the rules live in `lesson-schema` (`parse_note`), and `sdc check` maps each to a code. Note types plug in through the `NoteType` registry in [`crates/sdc/src/check/notes.rs`](../crates/sdc/src/check/notes.rs), so a new type needs no CLI change.

| Code   | Meaning                                                                                                                                                                                                                                 | Fix                                                   |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| SDC040 | The note does not start with a closed `---` frontmatter block of at most 200 lines.                                                                                                                                                     | Start with `---`, the YAML properties, then `---`.    |
| SDC041 | A money property (`minor`, or a key ending in `amount` or `balance`) is a number.                                                                                                                                                       | Write `{ minor: "12000", currency: "EUR" }`.          |
| SDC042 | The note's `type` is missing or is not a registered note type. The message lists the types.                                                                                                                                             | Set `type` to one of the note types.                  |
| SDC043 | The frontmatter is outside the supported YAML subset: an unquoted `[[link]]`, a map, a nested list, multi-line text, an anchor, a tag, a tab, a comment after a value, or a key written twice.                                          | Use `key: value`, quoted strings and one-level lists. |
| SDC044 | A property, or relation name, that the vocabulary does not define for this note type. The vocabulary is closed.                                                                                                                         | Remove it or fix its spelling.                        |
| SDC045 | A required property is missing or empty, such as `cons` on a design or `evidence` on a fit. Reported at the property when it is present but empty, otherwise at line 1.                                                                 | Add the property.                                     |
| SDC046 | A value has the wrong form: text that YAML reads as a number or boolean, a word outside its list, a `level` outside 0 to 4, a date that is not `YYYY-MM-DD`, text over its limit, or a malformed link.                                  | Match the form in the message.                        |
| SDC047 | The filename is not a valid id for the note's type: not lower-case with hyphens, a failure mode not named `mf-NN`, another note named `mf-NN`, or a fit not named `<design>--<target>` from its links.                                  | Rename the file.                                      |
| SDC048 | The note is not directly in its type's folder, such as a `design` note outside `kb/designs/`.                                                                                                                                           | Move the note.                                        |
| SDC049 | A link points at something it may not: `mitigates` or `exposes_to` at a note that is not a failure mode, another relation at a failure mode, the note itself, one target twice, or one target in two relations that exclude each other. | Link only what the relation allows.                   |
| SDC050 | `reviewed_by` and `reviewed_on` do not match the review state: one without the other, or missing on a note that is `sme-reviewed` or `verified`, or on a fit note that is not `draft`.                                                  | Write both, once a reviewer has passed the note.      |
| SDC051 | Two notes share an id (a filename), in any folders. Reported at the later path.                                                                                                                                                         | Rename one of them.                                   |

SDC043 to SDC050 carry the position of the offending property or value inside the frontmatter. A syntax error (SDC043) or an unknown type (SDC042) is reported alone for its note, because nothing else can be checked without them. A UTF-8 byte order mark before the frontmatter is ignored.

Frontmatter strings are plain text and are not checked as Markdown; see [Parser](#parser) and [`docs/knowledge-model.md`](knowledge-model.md#text-is-text). The body of a note goes through SDC034 and SDC035.

What needs the whole vault, apart from SDC051, is checked by `sdc graph --check` (P0-36): broken links, the type of each link's target, symmetry and orphans.

## Guides

Every folder under `guides/` is a guide: `guide.toml` plus `guide.<lang>.md` ([`guides/README.md`](../guides/README.md)). Plain files in `guides/` are skipped. The types and rules live in `lesson-schema` (`Guide`); the checks are in [`crates/sdc/src/check/guide.rs`](../crates/sdc/src/check/guide.rs).

Codes from other sections apply to guides unchanged: SDC001 to SDC003 for files and folders, SDC010 (TOML syntax) and SDC011 (money) for `guide.toml`, and SDC034 and SDC035 for guide prose, which goes through the same parser and `options()` as lessons and notes.

| Code   | Meaning                                                                                                                                                                                                                                                                                                                                              | Fix                                                                             |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| SDC060 | A guide folder is not `<guide-id>-<slug>` in lower case, or does not match the `id` and `slug` in `guide.toml`.                                                                                                                                                                                                                                      | Rename the folder.                                                              |
| SDC061 | A guide folder has no `guide.toml` or no `guide.en.md`.                                                                                                                                                                                                                                                                                              | Add the file.                                                                   |
| SDC062 | Two guide folders declare the same guide id. Reported at the later path.                                                                                                                                                                                                                                                                             | Give each guide its own id.                                                     |
| SDC063 | `guide.toml` has a simulation field, at any depth: `scene`, `scenarios`, `scenario`, `invariants`, `steps`, `supported_faults`, `faults`, `marker`, `seed`, `model` or `trace`. A guide has no simulation.                                                                                                                                           | Remove the field; use a lesson for an animation.                                |
| SDC064 | Any other shape error in `guide.toml`: a bad guide id, an unknown field or set, a wrong type, a value outside its limit, a schema version other than `1.1`. The message starts with the field's path.                                                                                                                                                | Match the type shown.                                                           |
| SDC065 | A part is missing: `guide.toml` lacks a `[parts.<name>]` table, or a prose file lacks a `## <name>` section. All four parts are required.                                                                                                                                                                                                            | Add the table and the section.                                                  |
| SDC066 | A level-2 section of a prose file is not a part, appears twice, or is out of order.                                                                                                                                                                                                                                                                  | Keep the four sections, in order.                                               |
| SDC067 | A rule across fields: `set` is not the set of `id`, `verified_on` does not match `status`, two figures share an id, or a guide lists itself. The message ends with the rule code in brackets.                                                                                                                                                        | See the message.                                                                |
| SDC068 | Markdown outside the subset that `sdc build` can emit: an image, a block quote, a thematic break, a hard line break, a second level-1 heading, a level-2 heading inside a list, text before the first section, a list nested more than 8 levels deep, or emphasis and links nested more than 8 deep. The content of a refused container is not read. | Use headings from level 3, paragraphs, emphasis, lists, code, links and tables. |
| SDC069 | A part has no text, or the checklist has no list.                                                                                                                                                                                                                                                                                                    | Write the part; one list item per check.                                        |
| SDC070 | `guide.toml` and its prose files together exceed 64 KiB. Reading stops at the cap.                                                                                                                                                                                                                                                                   | Shorten the guide.                                                              |
| SDC071 | `sdc build`: a step's marker is not in the trace of a scenario. The message names the lesson, scenario and step, and lists the markers the trace has.                                                                                                                                                                                                | Give the step a marker every scenario reaches.                                  |
| SDC072 | `sdc build`: a scenario names a model that `sim-models` does not build in.                                                                                                                                                                                                                                                                           | Use a built-in model id.                                                        |
| SDC073 | `sdc build`: a scenario's run was refused or failed: a parameter, seed or fault the engine rejects, or a limit.                                                                                                                                                                                                                                      | Fix the scenario as the message says.                                           |
| SDC074 | `sdc build`: a fault of a scenario took no effect, so the lesson would show a fault that never happens.                                                                                                                                                                                                                                              | Aim the fault at a message the run sends.                                       |
| SDC075 | `sdc build`: a lesson's compiled data (`lesson.json`, traces excluded) is over 20 KB gzipped.                                                                                                                                                                                                                                                        | Shorten the lesson.                                                             |
| SDC076 | `sdc build`: Markdown in a lesson that has no node: an image, a block quote, a thematic break, a hard line break, text before the first section, or nesting deeper than 8. The same subset as SDC068.                                                                                                                                                | Use headings from level 3, paragraphs, emphasis, lists, code, links and tables. |
| SDC080 | `sdc graph`: a link in note frontmatter, or the `design` or `target` of a fit, names no note.                                                                                                                                                                                                                                                        | Fix the id or add the note.                                                     |
| SDC081 | `sdc graph`: a link points at a note type the relation does not allow, or a fit does not link a design to a technology or language.                                                                                                                                                                                                                  | Point the relation at an allowed type.                                          |
| SDC082 | `sdc graph`: `alternatives` or `composes_with` is written on one note only. The message names the other file.                                                                                                                                                                                                                                        | Write the relation on both notes.                                               |
| SDC083 | `sdc graph`: a published note has no typed edge in or out.                                                                                                                                                                                                                                                                                           | Link it, write a fit, or keep it a draft.                                       |
| SDC084 | `sdc graph`: a fit note has no `evidence`. A backstop: the note reader already refuses empty evidence (SDC045), so this fires only if that rule is ever relaxed.                                                                                                                                                                                     | List the sources for the level.                                                 |

SDC063 to SDC065 and SDC067 carry the position of the offending field or table in `guide.toml`. A shape error (SDC010, SDC011, SDC063 to SDC065 in `guide.toml`) is reported alone for its guide, because the rules and the prose cannot be matched to parts without the shape.

## `sdc build`

`sdc build [--root <dir>] [--out <dir>]` runs every check first, then compiles the tree. It writes nothing unless the whole tree compiles; any problem is reported with the codes above and the exit status is 1. `--out` defaults to `target/sdc` under the root (not committed).

Lessons are run natively. Each authored scenario goes through `sim-models` with its declared parameters, faults and seed; the engine is the one the WASM entry point uses. Then the binding rule applies: every step's `marker` must exist in the trace of every scenario of the lesson (SDC071). A fault that took no effect (SDC074) and a refused run (SDC072, SDC073) stop the build too. `sdc build` does not draw SVG and does not build the search index.

Output layout, for P0-21, P0-29 and P0-30:

| File                                    | Content                                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lessons/<lesson-id>/lesson.json`       | The `lesson.toml` fields (sorted keys); `prose.<lang>.<step-id>` as typed nodes; `traces.<scenario-id>` as the path of the default trace, relative to the output folder. |
| `traces/<lesson-id>/<scenario-id>.json` | The default trace of one scenario: trace contract v1.0, compact JSON, keys in the schema's order, no trailing newline. The player works from it without WASM.            |
| `guides/<guide-id>/guide.json`          | A compiled guide (P0-70).                                                                                                                                                |

Traces are under `traces/<lesson-id>/`, not `traces/<scenario-id>.json`, because scenario ids are unique only within a lesson. The lesson `toy` (`lessons/toy-request-response/`) is the walking skeleton. It is not in the curriculum: lesson counts and the catalogue skip the id `toy`.

The size check measures `lesson.json` gzipped against the 20 KB budget (SDC075) and prints each lesson's size. `sdc` has no compression crate, so it prices an LZ77 match list at the fixed Huffman code of RFC 1951. That is never smaller than what `gzip -9` gives, so the figure errs high, and a lesson under the budget here is under it on the wire.

Tolerance of the estimate: it never comes out below the real `gzip -9` size for lessons of 2 KB or more, but it runs about 21% high at the median and up to 44% high near the budget on low-redundancy text. The effective limit on the wire is therefore about 14 to 17 KB, and a lesson that fails SDC075 may still be under 20 KB when gzipped for real. Write lessons with that margin.

The output is deterministic: sorted keys, no timestamps and no absolute paths, so two builds of one tree give the same bytes. The nesting limits of SDC068 bound the depth of the tree, so the size of the output and the work of every consumer are bounded by the input caps. Prose is emitted as typed nodes (`paragraph`, `heading`, `list`, `code-block`, `table`; `text`, `emphasis`, `strong`, `code`, `link`), never as Markdown or HTML text. The shape of a guide is `$defs/guideJson` of the guide schema (`emit-schema --guide`); `pnpm lesson:check` validates the emitted guide files against it.
