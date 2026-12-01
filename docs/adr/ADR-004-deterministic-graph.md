# ADR-004: Deterministic knowledge graph

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** Solution Architect (author), Knowledge Curator, Product and Team Lead
- **Task:** P0-04
- **Review date:** 2027-05-31
- **Supersedes / Superseded by:** none
- **Amendments:**
  - 2026-12-01 (P0-34): fills the open point on the relation vocabulary and property types. The vocabulary is closed and defined in [`crates/lesson-schema`](../../crates/lesson-schema/src/relation.rs), described in [`docs/knowledge-model.md`](../knowledge-model.md). Rule 2's four simple relations keep their names: `alternatives` and `composes_with` are symmetric, `requires` and `mitigates` are directed, and `mitigates` points only at `failure-mode` notes, whose ids are `mf-NN`. One relation is added, as the Compatibility section allows: `exposes_to`, directed, from a design, pattern or technology to the failure modes it brings with it. Each relation has a fixed list of source and target note types. A fit note's `level` maps 0 avoid, 1 fights you, 2 workable, 3 good, 4 native; `ops_cost` is `low`, `medium` or `high`; `reviewed_by` is a persona from a closed list and is required, with `reviewed_on`, on every fit that is not `draft` (rule 3).

## Context

Phases 2 and 3 are two views over the same typed edges between designs, technologies, languages and patterns: "which technology fits this design" and "which designs fit this technology". Banks will act on these fit ratings, so every shipped edge must trace back to a reviewed note. Graphify can infer a graph from the vault and labs with an LLM, which is useful for finding gaps but is not reproducible and is not reviewed.

## Decision

1. **The shipped graph comes only from reviewed frontmatter.** `sdc graph` reads `kb/` and derives the canonical typed graph, `graph.json`, and the fit matrices. Same input, byte-identical output.
2. **Edges are typed.** Simple relations (`alternatives`, `requires`, `composes_with`, `mitigates`) are frontmatter wikilink lists. A fit is its own note in `kb/fits/` with `design`, `target`, `level` (0 to 4), `why`, `caveats`, `evidence`, `ops_cost` and `reviewed_by`. Body links never create edges.
3. **Only reviewed edges ship.** A fit edge without `evidence` and `reviewed_by` fails `sdc graph --check`. Notes in status `draft` contribute no edges to the site.
4. **Graphify is advisory.** It runs over `kb/` and `labs/` on the maintainer runner (never in pull-request CI) and writes `graphify-graph.json`, deliberately named differently from `graph.json`. Its three uses: bootstrap candidate edges that authors confirm or reject in frontmatter; audit via `tools/graph-audit`, which files `kb:audit` issues for missing edges, orphans, one-way alternatives and contradictions; and discovery hints for authors. The audit never blocks a milestone on its own.
5. **`graphify-graph.json` never ships** and is git-ignored. Nothing from Graphify reaches the site, the map view or a fit matrix without a reviewed frontmatter change.
6. **Map layout is computed at build time** by `sdc graph`, deterministically from the graph. No force simulation runs in the browser.
7. **Vault hygiene.** Because Graphify sends vault content to a model provider, `kb/` holds no secrets and no personal data.

## Options considered

| Option                                                       | For                                                            | Against                                                              | Verdict    |
| ------------------------------------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------- | ---------- |
| Canonical graph from reviewed frontmatter; Graphify advisory | Reproducible, reviewable, traceable; Graphify still finds gaps | Authors must write frontmatter                                       | **Chosen** |
| Ship Graphify's inferred graph                               | Fast to populate                                               | Non-deterministic; unreviewed claims reach bank architects           | Rejected   |
| Graph database (Neo4j or similar)                            | Rich queries                                                   | Needs a server; breaks static hosting and local container simplicity | Rejected   |
| Hand-maintained `graph.json`                                 | Simple                                                         | Drifts from notes; two sources of truth                              | Rejected   |

## Consequences

- Easier: every fit rating has a source note, reviewer and evidence; graph diffs are reviewable in pull requests; the site needs no server.
- Harder: graph growth is bounded by review capacity; Graphify's value depends on its output format (assumptions and fallbacks are listed in the plan's "Tooling" section).
- Follow-up: P0-34 (note types), P0-35 (vault), P0-36 (`sdc graph`), P0-37 (Graphify spike), P0-38 (`tools/graph-audit`).

## Compatibility

New project. Adding an edge type is additive; renaming or removing one needs an `sdc` migration of the vault in the same pull request.

## Open points

- The exact relation vocabulary and property types: P0-34.
- Whether Graphify can run non-interactively: P0-37 decides; the fallback is a scheduled agent session that commits its report.
