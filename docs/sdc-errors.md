# `sdc` error codes

Owner: P0-19 (Product Engineer). Source: [`crates/sdc/src/diag.rs`](../crates/sdc/src/diag.rs). Lesson fields: [`docs/lesson-format.md`](lesson-format.md).

`sdc check` validates every lesson under `lessons/` and every note under `kb/`. Each problem is one diagnostic with a file, a line, a column, a stable code, a message and a one-line fix hint:

```text
lessons/b1-idempotency-keys/lesson.toml:72:20: error[SDC011]: invalid type: floating point `120.0`, expected a string of integer minor units, such as minor = "12000" (never a number)
  hint: write money as { minor = "12000", currency = "EUR" }: minor units in a string
```

`sdc check --format json` prints the same diagnostics as one JSON array of objects with `file`, `line`, `column`, `code`, `message` and `hint`, for CI annotations. `--root <dir>` checks another tree; the default is the current directory. Exit status: 0 with no problems, 1 with any problem, 2 on a usage error. Output is sorted by file, line, column and code, so the same tree always gives the same bytes.

A code never changes meaning. A retired code is not reused.

## Files and folders

| Code   | Meaning                                                                                     | Fix                                                              |
| ------ | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| SDC001 | A file or folder cannot be read, or a file is not UTF-8.                                    | Save the file as UTF-8 text.                                     |
| SDC002 | A content file is larger than 256 KiB.                                                      | Split the content.                                               |
| SDC003 | A symbolic link, a folder more than 8 levels under `kb/`, or more than 20,000 entries.      | Use real files inside the repository; keep folders shallow.      |
| SDC004 | A lesson folder is not `<lesson-id>-<slug>` in lower case, or does not match `lesson.toml`. | Rename the folder to the `id` and `slug` in `lesson.toml`.       |
| SDC005 | A lesson folder has no `lesson.toml` or no `steps.en.md`.                                   | Add the file.                                                    |
| SDC006 | Two lesson folders declare the same lesson id.                                              | Give each lesson its own id.                                     |
| SDC007 | `lesson.toml` and its steps files together exceed 64 KiB.                                   | Shorten the lesson. `sdc build` checks the 20 KB gzipped budget. |

## `lesson.toml` shape

These come from reading the file into the `lesson-schema` types. The message is the reader's, with the offending value's position.

| Code   | Meaning                                                                                                       | Fix                                                |
| ------ | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| SDC010 | The file is not valid TOML.                                                                                   | Fix the syntax at the position shown.              |
| SDC011 | Money written as a number, or malformed: a float, an integer, a decimal string or an `X` currency.            | Write `{ minor = "12000", currency = "EUR" }`.     |
| SDC012 | A field the schema does not define.                                                                           | Remove it or fix its spelling.                     |
| SDC013 | A value or list outside its limit. Examples: over 9 nodes, 12 edges or 4 invariants; a position off the grid. | Stay within the limits in `docs/lesson-format.md`. |
| SDC014 | Any other shape error: a wrong type, a missing field, an unknown enum value, a bad slug or seed.              | Match the type shown.                              |

## Lesson rules

These come from `Lesson::validate`. The message starts with the rule path, such as `scenarios[1].faults[0].target`, and ends with the rule code from `lesson-schema`. The position is the value at that path. When the value is missing, the position is its nearest parent.

| Code   | Rule                | Meaning                                                                     |
| ------ | ------------------- | --------------------------------------------------------------------------- |
| SDC020 | `missing-part`      | The kind requires a part that has no `[parts.<name>]` table.                |
| SDC021 | `naive-form`        | Part 2 is not a `scenario` (design, concept) or a `link` (application).     |
| SDC022 | `verified-date`     | `verified_on` is missing for a `verified` lesson, or set for another state. |
| SDC023 | `duplicate-id`      | Two entries share an id.                                                    |
| SDC024 | `unknown-reference` | An id names something the lesson does not declare.                          |
| SDC025 | `self-edge`         | An edge starts and ends at the same actor.                                  |
| SDC026 | `unsupported-fault` | A scenario uses a fault that `supported_faults` does not list.              |
| SDC027 | `empty-part`        | A present part has no step.                                                 |
| SDC028 | `step-order`        | Steps are not in anatomy order.                                             |
| SDC029 | any other rule      | A rule added to `lesson-schema` after this version of `sdc`.                |

## Lesson prose

`steps.<lang>.md` has one section per step, headed `## <step-id>`. The heading text is the step id; the body is the card text. Text before the first section, such as a title, belongs to no step.

| Code   | Meaning                                                                       | Fix                                      |
| ------ | ----------------------------------------------------------------------------- | ---------------------------------------- |
| SDC030 | A step in `lesson.toml` has no section in a steps file. Reported at the step. | Add a `## <step-id>` section.            |
| SDC031 | A section matches no step in `lesson.toml`.                                   | Rename it to a step id, or add the step. |
| SDC032 | Two sections in one steps file have the same id.                              | Keep one.                                |
| SDC033 | A step card body has more than 60 words.                                      | Cut it to 60 words or fewer.             |

## Markdown in lessons and notes

| Code   | Meaning                                                                                                                                  | Fix                                               |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| SDC034 | Raw HTML: a tag, a closing tag or a comment outside code (ADR-003 rule 4).                                                               | Use Markdown.                                     |
| SDC035 | A link, link definition or autolink with a `javascript:`, `vbscript:` or `data:` scheme, or an autolink that is not `https` or `mailto`. | Link to an `https://` address or a relative path. |

Code spans and fenced code blocks are not checked, so examples of HTML stay possible inside code.

## Notes

Every Markdown file under `kb/`, except `README.md` files and hidden folders such as `.obsidian/`, is a note.

| Code   | Meaning                                                                             | Fix                                                 |
| ------ | ----------------------------------------------------------------------------------- | --------------------------------------------------- |
| SDC040 | The note does not start with a closed `---` frontmatter block of at most 200 lines. | Start with `---`, the YAML properties, then `---`.  |
| SDC041 | A money property (`minor`, or a key ending in `amount` or `balance`) is a number.   | Write `{ minor: "12000", currency: "EUR" }`.        |
| SDC042 | The note's `type` is not a registered note type.                                    | Use a type defined in `lesson-schema` (from P0-34). |

Note types arrive with P0-34. Until then no type is registered, SDC042 cannot fire, and only the checks above apply.
