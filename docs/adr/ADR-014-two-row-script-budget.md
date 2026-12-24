# ADR-014: Script budget with two rows

- **Status:** Accepted (from the merge of its pull request, with the architecture gate passed; see [README](README.md))
- **Date:** 2026-12-24
- **Deciders:** the planning lead (Fable; recommendation, under the owner's standing rule), Principal Software Engineer (author). The gate reviews are on the pull request.
- **Task:** P0-96
- **Review date:** 2027-06-24
- **Supersedes / Superseded by:** none. It adds a row to the size budget of the plan. It does not change ADR-009 or ADR-010.
- **Amendments:** none (dated lines only; see README)

## Context

The plan has one limit for player JavaScript: 60 KB (60,000 B) of gzip for each page. On `b21ccd4` the largest lesson pages have 59,991 B. They have 9 B of room.

The payload inspector (P1-278 to P1-288) needs about 4,000 B. This is an estimate. A reader can see the first frame and play the lesson with this panel closed.

The size check followed each `import()` and counted it in the one limit. A script that loads later thus cost the same as a script of the first load.

**How this was decided.** The owner has a standing rule: Fable's recommendation decides such questions ([ADR-007](ADR-007-adopted-owner-defaults.md), "Context"). The planning lead recommended this budget on 2026-12-24. The owner can change it. A change needs a new ADR.

## Decision

1. **Each page with a player has two script rows.** Sizes are gzip level 9 of each built file, as before.

   | Row           | What it counts                                                              | Limit    |
   | ------------- | --------------------------------------------------------------------------- | -------- |
   | 1. First load | Each script that the page loads at the start                                | 60,000 B |
   | 2. All script | Row 1, plus each script that the page loads when the reader opens a feature | 75,000 B |

2. **Row 1 is the old limit.** Its value does not change.
3. **The page limit stays 300,000 B.** It counts the scripts of row 2.
4. **A feature script loads through `import()` with a literal path, and only after the reader opens the feature.** A page that also loads the file at the start counts it in row 1.
5. **Code that the first frame or the play of a step needs stays in row 1.** A lesson must be complete for a reader who opens no feature.
6. **The room in row 2 is not a grant.** The spec of each feature sets a ceiling for its script. A lead rules on the ceiling.
7. **The page links the style sheet of a feature.** The page limit then counts it.
8. **Two checks hold the rows.** `pnpm budget:size` reads the built files and prints the two rows for each page. A browser test loads each page and compares the scripts it asks for with row 1. The size check cannot see when an `import()` runs, but the browser test can.

## Options considered

| Option                                   | For                                                  | Against                                                                 | Verdict    |
| ---------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- | ---------- |
| Two rows: 60,000 B and 75,000 B          | The first load stays as small as today; features fit | A second limit to check                                                 | **Chosen** |
| Keep one row                             | No change                                            | The player must lose about 4,000 B; the last full lane got 1,500 B back | Rejected   |
| Raise the one limit                      | Simple                                               | The first load can grow for each reader                                 | Rejected   |
| Count only the first load, with no row 2 | Simple                                               | Later scripts have no limit                                             | Rejected   |

## Consequences

- Easier: a feature that the reader opens has up to 15,000 B on a page that is at the limit of row 1.
- Harder: a feature must work with a load that takes time or fails. Its spec says what the reader sees then.
- The service worker stores the files of `_astro/` for offline use. It does this after the page load, in the background. Row 1 does not count it.
- The digest of a page's script tag does not cover a script that `import()` loads. The policy `script-src 'self'` and `pnpm csp:check` apply. The review of the first feature script checks this.
- Follow-up: P1-280 adds the first feature script.

## Compatibility

No page changes. No page has a feature script today, so the two rows of each page are equal. The rule of P0-84 changes in one point: an `import()` now takes a script out of row 1. It is still no saving in row 2.

## Open points

- The ceiling of the payload inspector: P1-278 proposes it, and a lead rules on it.
- The plan also uses the name "two-row budget" for a separate limit on lesson pages that run the simulation again (P1-175). This ADR does not decide that point.
