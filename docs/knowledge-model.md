# Knowledge model

Owner: P0-34 (Fintech Domain SME and Content Author). Source: [`crates/lesson-schema/src/note.rs`](../crates/lesson-schema/src/note.rs), [`relation.rs`](../crates/lesson-schema/src/relation.rs), [`fit.rs`](../crates/lesson-schema/src/fit.rs) and [`frontmatter.rs`](../crates/lesson-schema/src/frontmatter.rs). Decisions: [ADR-003](adr/ADR-003-content-formats.md) rule 2 and [ADR-004](adr/ADR-004-deterministic-graph.md).

The vault `kb/` is the source of truth for the knowledge graph. Each note is one Markdown file. Its filename is its stable id, and its YAML frontmatter holds typed properties. `sdc graph` (P0-36) builds the shipped graph from that frontmatter and from nothing else.

The model exists to state design trade-offs to bank and fintech architecture teams. For each design it records what else could be used and what the design needs. It records which money failures the design removes and which it brings with it. It also records how well the design fits each technology.

The Rust types are the definition. This page describes them; where the two differ, the types win and this page is fixed. The emitted JSON Schema and `sdc check` come from the same types.

Contents: [Note types](#note-types) · [Ids](#ids) · [Frontmatter form](#frontmatter-form) · [Properties](#properties) · [Relations](#relations) · [Fit notes](#fit-notes) · [Review state](#review-state) · [Text is text](#text-is-text) · [Wording rules](#wording-rules) · [Checks](#checks) · [What later tasks add](#what-later-tasks-add)

## Note types

There are seven types. Each has one folder under `kb/`, and a note sits directly in its type's folder.

| `type`         | Folder              | What one note is                                                         | Example                            |
| -------------- | ------------------- | ------------------------------------------------------------------------ | ---------------------------------- |
| `design`       | `kb/designs/`       | A system design that a lesson studies.                                   | `transactional-outbox`             |
| `pattern`      | `kb/patterns/`      | A building block used inside designs.                                    | `conditional-update`               |
| `technology`   | `kb/technologies/`  | A product or platform a team runs: a database, a broker, a cache.        | `postgresql`                       |
| `language`     | `kb/languages/`     | A programming language used by the labs.                                 | `java`                             |
| `failure-mode` | `kb/failure-modes/` | One way money is lost, created or stuck: an entry of the catalogue.      | `mf-01`                            |
| `control`      | `kb/controls/`      | An operational or governance safeguard.                                  | `maker-checker`                    |
| `fit`          | `kb/fits/`          | How well one design fits one technology or language, with its reasoning. | `transactional-outbox--postgresql` |

A design and a pattern differ in size, not in kind. A design is what a lesson teaches as "the fix". A pattern is a smaller mechanism that several designs reuse. Both carry the same properties and relations.

## Ids

The filename without `.md` is the note's id. An id is never renumbered and never reused. Renaming a note is a breaking change to every note that links to it, so the display name lives in `title`, which may change freely.

| Note type      | Id form                                                                                       | Example                            |
| -------------- | --------------------------------------------------------------------------------------------- | ---------------------------------- |
| `failure-mode` | `mf-` and the catalogue number in two or three digits. No other note may use this form.       | `mf-01` for MF-01                  |
| `fit`          | `<design>--<target>`: the ids in the note's own `design` and `target` links.                  | `transactional-outbox--postgresql` |
| every other    | Lower-case letters, digits and single hyphens, starting with a letter, 64 characters at most. | `idempotency-keys`                 |

- An id is unique across the whole vault, not only inside its folder. A link names a note by its id alone.
- Failure-mode ids align with the money failure catalogue: `mf-01` is entry MF-01. The lower-case form follows ADR-003 rule 7. A lesson lists the same ids in `mitigates` in `lesson.toml`.
- The catalogue's retired numbers (MF-49 and MF-56) are refused by P0-58, which owns the catalogue entry type.

## Frontmatter form

Frontmatter is YAML, because Obsidian requires it. Notes use a small, closed subset of YAML, and `sdc check` refuses anything outside it (SDC043). Every accepted block is valid YAML with the same meaning in Obsidian.

```yaml
---
# A comment sits on its own line.
type: design
status: unreviewed
title: 'Idempotency keys'
summary: 'The client sends one stable key per payment intent.'
pros:
  - 'A retry after a timeout cannot move the money twice.'
cons: ['The server stores every key for longer than the longest retry.']
composes_with:
  - '[[transactional-outbox]]'
mitigates: ['[[mf-01]]']
---
```

- One `key: value` per line. Keys are lower-case letters, digits and `_`. A key appears once.
- A value is one scalar, a one-line list `[a, b]`, or a block list of `- item` lines. Nothing nests: no maps, no lists inside lists.
- A scalar is single-quoted, double-quoted or plain. Prettier writes single quotes, and Obsidian reads both. A double-quoted string supports only the escapes `\"` and `\\`; a single-quoted string writes a quote as `''`.
- **Quote every text value and every link.** An unquoted `[[link]]` is a nested list in YAML, and an unquoted `yes`, `no`, `null` or number is not text. The reader reports each of these.
- Anchors, tags, multi-line text (`|`, `>`), tabs and comments after a value are refused.
- An optional list may be left out, written as `[]`, or written as a key with no value. A required list has at least one entry.

The subset is read by a small reader in `lesson-schema`, not by a YAML library. The reader fails closed: a form it does not know is an error, never a guess. This keeps implicit typing, which ADR-003 rejected for lessons, out of notes as well.

## Properties

The vocabulary is closed. A property that is not in this table, or that the table does not give to the note's type, is an error (SDC044). Authors cannot add a property or a relation by writing one.

R means required, O means optional, and a dash means not allowed.

| Property        | Form                                 | design | pattern | technology | language | failure-mode | control | fit |
| --------------- | ------------------------------------ | :----: | :-----: | :--------: | :------: | :----------: | :-----: | :-: |
| `type`          | one of the seven types               |   R    |    R    |     R      |    R     |      R       |    R    |  R  |
| `status`        | review state                         |   R    |    R    |     R      |    R     |      R       |    R    |  R  |
| `title`         | text, 80 characters at most          |   R    |    R    |     R      |    R     |      R       |    R    |  -  |
| `summary`       | text, 240 characters at most         |   R    |    R    |     R      |    R     |      R       |    R    |  -  |
| `category`      | one word from the category list      |   -    |    -    |     R      |    -     |      -       |    -    |  -  |
| `pros`          | list of text, 8 entries at most      |   R    |    R    |     O      |    O     |      -       |    O    |  -  |
| `cons`          | list of text, 8 entries at most      |   R    |    R    |     O      |    O     |      -       |    O    |  -  |
| `alternatives`  | relation                             |   O    |    O    |     O      |    O     |      -       |    O    |  -  |
| `requires`      | relation                             |   O    |    O    |     O      |    -     |      -       |    -    |  -  |
| `composes_with` | relation                             |   O    |    O    |     -      |    -     |      -       |    -    |  -  |
| `mitigates`     | relation                             |   O    |    O    |     -      |    -     |      -       |    O    |  -  |
| `exposes_to`    | relation                             |   O    |    O    |     O      |    -     |      -       |    -    |  -  |
| `reviewed_by`   | one persona from the persona list    |   O    |    O    |     O      |    O     |      O       |    O    |  O  |
| `reviewed_on`   | date, `YYYY-MM-DD`                   |   O    |    O    |     O      |    O     |      O       |    O    |  O  |
| `design`        | one link                             |   -    |    -    |     -      |    -     |      -       |    -    |  R  |
| `target`        | one link                             |   -    |    -    |     -      |    -     |      -       |    -    |  R  |
| `level`         | a number from 0 to 4, without quotes |   -    |    -    |     -      |    -     |      -       |    -    |  R  |
| `why`           | text, 400 characters at most         |   -    |    -    |     -      |    -     |      -       |    -    |  R  |
| `caveats`       | list of text, 1 to 8 entries         |   -    |    -    |     -      |    -     |      -       |    -    |  R  |
| `evidence`      | list of text, 1 to 8 entries         |   -    |    -    |     -      |    -     |      -       |    -    |  R  |
| `ops_cost`      | `low`, `medium` or `high`            |   -    |    -    |     -      |    -     |      -       |    -    |  R  |

Notes on single properties:

- **`title`** is the display name. The plan's property list has no title, because Obsidian shows the filename. A failure mode's filename is `mf-01`, so a readable name needs its own property.
- **`pros` and `cons`** state the trade-off in words: what the design gives a team and what it costs. A design or pattern must state both. A note with a benefit and no cost is refused (SDC045). Each entry is one plain sentence of 240 characters at most.
- **`category`** is one of `database`, `broker`, `cache`, `gateway`, `runtime`, `framework`, `cloud`, `security-product`. This is the plan's Phase 2 taxonomy, with frameworks added for P2-03.
- **Text** is one line, with no control character and no space at either end.
- **A link** is `'[[note-id]]'`, in quotes: the id and nothing else. An alias (`[[id|name]]`), a heading, a folder or `.md` is refused (SDC046). A relation holds at most 32 links.

## Relations

A relation is a frontmatter list of links. It is the only way to create a typed edge. A link in the body of a note adds context for the reader and never creates an edge.

| Relation        | Direction | Read as                                                                           | Written on                                     | May point at                                                                                                   |
| --------------- | --------- | --------------------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `alternatives`  | symmetric | Solves the same problem as the target. A team picks one of them for a given need. | design, pattern, technology, language, control | design and pattern: a design or a pattern. technology: a technology. language: a language. control: a control. |
| `requires`      | directed  | Cannot work, or cannot be operated safely, without the target.                    | design, pattern, technology                    | design and pattern: a design, a pattern or a control. technology: a technology.                                |
| `composes_with` | symmetric | Is commonly combined with the target. Neither needs the other.                    | design, pattern                                | a design or a pattern                                                                                          |
| `mitigates`     | directed  | Prevents, contains or detects the target failure mode.                            | design, pattern, control                       | a failure mode                                                                                                 |
| `exposes_to`    | directed  | Brings the target failure mode with it. Whoever adopts the source must handle it. | design, pattern, technology                    | a failure mode                                                                                                 |

How well a design fits a technology or a language is not a simple relation. That edge carries a level and its reasons, so it is a [fit note](#fit-notes).

**Symmetry.** `alternatives` and `composes_with` are symmetric: when A lists B, B lists A. `sdc graph` reports a one-way entry with both file paths. `requires`, `mitigates` and `exposes_to` are directed: only the source writes them. The reverse views, such as "which designs mitigate MF-21", are derived by `sdc graph` and never written by hand.

**How the relations state a trade-off.** Each relation answers one question an architecture team asks about a design.

| Question                                                    | Where the answer is                                 |
| ----------------------------------------------------------- | --------------------------------------------------- |
| What else could we use?                                     | `alternatives`                                      |
| What does it give us, and what does it cost?                | `pros` and `cons`                                   |
| Which money failures does it remove?                        | `mitigates`, to MF-01 to MF-72                      |
| Which money failures does it bring that we must then solve? | `exposes_to`                                        |
| What else must we build or run for it to work?              | `requires`                                          |
| What is it usually paired with?                             | `composes_with`                                     |
| Does it fit the technology we run?                          | the fit note for the design and that technology     |
| What does our technology do to us by default?               | `exposes_to` on the technology note, and its `cons` |

Example: `row-lock` and `conditional-update` are `alternatives`. Both `mitigates` MF-09, the lost update. Only `row-lock` also `exposes_to` MF-16, the deadlock between opposite transfers. That one extra edge is the trade-off between them, and the shortlist and compare views can show it without any prose.

`exposes_to` is the fifth relation; the plan and ADR-004 name the first four. It is added here because a graph that records only what a design fixes cannot show why a team would choose its alternative. ADR-004 treats a new edge type as additive.

A technology never `mitigates` a failure mode. A database does not remove a lost update; a design built on it does. A technology can only state what it exposes its users to.

**Rules inside one note** (SDC049):

- A note never links to itself, and a relation never lists one target twice.
- `mitigates` and `exposes_to` point only at failure-mode ids (`mf-01`). The other relations never point at one.
- No relation points at a fit note.
- One target appears in at most one of `alternatives` and `requires`, and at most one of `alternatives` and `composes_with`. A note is not an alternative to something it needs or is paired with.
- One failure mode appears in at most one of `mitigates` and `exposes_to`.

**Rules across notes** belong to `sdc graph` (P0-36). Every link resolves, and its target has a type the table allows. Symmetric relations are written on both sides. The allowed types are data in `lesson-schema` (`Relation::allows`, `Relation::is_symmetric`), so P0-36 reads the same table as this page. A failure-mode id is recognisable by its form, which is why that one target rule can be checked on a single note.

## Fit notes

A fit note rates one design against one technology or language. Phases 2 and 3 read the same notes in both directions: "which designs fit our stack" and "what should we build this design with".

```yaml
---
type: fit
status: draft
design: '[[transactional-outbox]]'
target: '[[postgresql]]'
level: 3
why: 'The outbox row commits in the same transaction as the ledger change. The team adds the relay that publishes the rows.'
caveats:
  - 'Published rows must be deleted or archived, or the outbox table grows without bound.'
evidence:
  - 'PostgreSQL documentation, Logical Decoding: https://www.postgresql.org/docs/current/logicaldecoding.html'
ops_cost: medium
---
```

- `design` links to a design note. `target` links to a technology or a language note. The filename is `<design>--<target>.md`, from those two links.
- A fit carries none of the simple relations, and no `title` or `summary`: `why` is its summary.
- **A fit without `why`, `caveats` and `evidence` is invalid.** Each list needs at least one entry. A rating a bank team cannot check is not shipped (ADR-004 rule 3).
- `evidence` says where a reader can check the claim: product documentation, a lab, a lesson. It is plain text. An address in it is shown as text.
- `ops_cost` is the cost of operating the design on the target, beyond building it.

| `ops_cost` | Meaning                                                                                |
| ---------- | -------------------------------------------------------------------------------------- |
| `low`      | Little beyond what the target already needs.                                           |
| `medium`   | A component or routine the team must own, such as a relay, a sweeper or a cleanup job. |
| `high`     | Dedicated operational work: capacity planning, manual repair or specialist skills.     |

**Levels.** `level` is a number, so that fits sort and compare. The plan names five levels and fixes the range 0 to 4. This is the recorded mapping:

| `level` | Name       | Meaning                                                                       |
| ------- | ---------- | ----------------------------------------------------------------------------- |
| 0       | avoid      | The target works against the design. Do not build it there.                   |
| 1       | fights you | Possible, but the target's own model works against the design at every step.  |
| 2       | workable   | Can be built, with notable extra work or caveats.                             |
| 3       | good       | Fits well. The team adds a small, known amount.                               |
| 4       | native     | The target provides the design, or its core mechanism, as a built-in feature. |

The one-line meanings are working definitions. P2-01 writes the fit rubric and may refine the wording; it does not change the numbers.

A level rates one design on one target. It is never a ranking of products: two technologies are compared only through their fits for the same design.

## Review state

`status` is the content review state of the plan's "Content status": `draft`, `unreviewed`, `sme-reviewed` or `verified`. It is separate from task status.

`reviewed_by` names the persona that last passed the note, and `reviewed_on` the date. The rules (SDC050):

- The two properties go together: both or neither.
- `sme-reviewed` and `verified` need both, for every note type.
- A fit note needs both in every state but `draft`. ADR-004 rule 3 ships no fit edge without a reviewer.
- `reviewed_by` is one persona from a closed list, written in lower case with hyphens: for example `fintech-sme-reviewer`, `sme-verifier`, `payments-operations-reviewer`, `security-and-compliance-reviewer`, `knowledge-curator`. The full list is the plan's persona table, in `Persona` in `note.rs`. A person's name cannot be written here, because the vault holds no personal data.

A `draft` note is checked like any other, and contributes no edge to the site.

## Text is text

Every frontmatter string is plain text: `title`, `summary`, `pros`, `cons`, `why`, `caveats` and `evidence`. No consumer reads one as Markdown or HTML. `sdc build`, the site and the map show them through text nodes only, so a `<` or a `[link](...)` in a summary appears as those characters.

Only the body of a note is Markdown. `sdc` parses it once, with the parser and rules in [`docs/sdc-errors.md`](sdc-errors.md#parser): no raw HTML (SDC034) and no link outside the allowed schemes (SDC035).

## Wording rules

- Keep wording neutral. A note describes behaviour and cost. It does not rank vendors or call a product better than another.
- Never write "compliant", and never state that a design satisfies a regulation. Regulatory mapping arrives with P0-55 as "commonly mapped to".
- A note that states a regulatory fact, or a rule of one payment rail, tags it "(verify with SME)" until the SME Verifier clears it.
- `kb/` holds no secrets and no personal data. Graphify sends vault content to a model provider (ADR-004 rule 7).
- Seed notes stay `unreviewed` until the SME Verifier signs.

## Checks

`cargo run -p sdc -- check` reads every Markdown file under `kb/`, except `README.md` files and hidden folders such as `.obsidian/`. The codes are in [`docs/sdc-errors.md`](sdc-errors.md#notes).

| Code   | Rule here                                                                |
| ------ | ------------------------------------------------------------------------ |
| SDC040 | The note starts with a closed frontmatter block.                         |
| SDC042 | `type` is one of the seven types.                                        |
| SDC043 | The frontmatter stays inside the [subset](#frontmatter-form).            |
| SDC044 | Every property belongs to the note's type.                               |
| SDC045 | Every required property is present and not empty.                        |
| SDC046 | Every value has its form.                                                |
| SDC047 | The filename is a valid [id](#ids) for the type.                         |
| SDC048 | The note sits directly in its type's folder.                             |
| SDC049 | Links follow the [rules inside one note](#relations).                    |
| SDC050 | `reviewed_by` and `reviewed_on` match the [review state](#review-state). |
| SDC051 | No two notes share an id.                                                |

The JSON Schema of the frontmatter is emitted at build time and not committed:

```sh
cargo run -p lesson-schema --bin emit-schema -- --note
```

`pnpm lesson:check` runs every note fixture and every seed note through that schema and compares the verdict with the Rust reader.

## The graph

`sdc graph [--check] [--root <dir>] [--out <dir>] [--today <date>]` (P0-36, ADR-004) builds the canonical typed graph from frontmatter alone. Body links, Graphify output and any inferred data are never read. It runs every `sdc check` first and stops on any problem. `--check` writes nothing; without it, `graph.json` and `fit-matrix.json` go to `--out` (default `target/sdc`, not committed). Two runs on one tree give the same bytes. Both files are validated against the schema from `emit-schema --graph`.

| Code   | The check                                                                                                                               |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| SDC080 | Every wikilink in a relation, and the `design` and `target` of a fit, names a note that exists.                                         |
| SDC081 | The linked note has a type the relation allows from the start note's type; a fit links a design to a technology or language.            |
| SDC082 | `alternatives` and `composes_with` are written on both notes. The message names both files.                                             |
| SDC083 | A published note has at least one typed edge in or out. A fit note is an edge between its design and its target, so it counts for both. |
| SDC084 | A fit has at least one `evidence` entry.                                                                                                |

A fit with no `reviewed_by` and `reviewed_on` outside `draft` is already SDC050. A fit whose `reviewed_on` is twelve months or more before today is a warning on standard error, not an error; `--today` fixes the date for tests, and no output file depends on it.

Only notes whose status is not `draft` are emitted. Draft notes are checked, so a broken link in a draft still fails. An edge ships only when the note that declares it and both ends are published; an edge to a draft note is left out and reported as a warning. `graph.json` holds the published notes as nodes (a fit note is an edge, not a node) and the edges sorted by relation, start and end; each edge names the note that declares it (`source`), and a fit edge carries its `level`. `fit-matrix.json` holds two matrices, designs by technologies and designs by languages, with one cell per published fit and the cell's level, ops cost, reason, caveats, evidence and review.

## What later tasks add

| Task  | Adds                                                                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------- |
| P0-35 | Vault settings, one template per type and the fit view. Templates sit outside the note walk or pass it.                 |
| P0-55 | `framework`, `regulation` and `methodology` types, the full `control` properties and the relation `commonly_mapped_to`. |
| P0-58 | The catalogue columns on `failure-mode` notes, and the `planned` and `reproducible` bindings.                           |
| P0-71 | Six extension types and their relations.                                                                                |
| P2-01 | The fit rubric text for the five levels.                                                                                |

Each of these is additive: a new type, property or relation. Renaming or removing one needs a migration of the vault in the same pull request (ADR-004, Compatibility).
