# Authoring guide

Owner: P0-22 (Fintech Domain SME and Content Author) for lessons and notes; this first version holds the Guides section, added by P0-70 (Solution Architect), and the lesson card titles and outcomes, added by P0-82 (Solution Architect). Formats: [ADR-003](adr/ADR-003-content-formats.md). Lesson fields: [`docs/lesson-format.md`](lesson-format.md). Note vocabulary: [`docs/knowledge-model.md`](knowledge-model.md). Error codes: [`docs/sdc-errors.md`](sdc-errors.md).

## Lessons: card titles and outcomes

Lesson schema 1.1 (P0-82) lets a lesson name each step card and list what the learner will be able to do. Both are optional, and both need `schema_version = "1.1"`. The format is in [`docs/lesson-format.md`](lesson-format.md#the-steps-file); the toy lesson ([`lessons/toy-request-response/`](../lessons/toy-request-response/)) uses both.

### Card titles

Write the title after the step id in the section heading: `## reply-lost: The reply is lost`.

- Say what happens at this step, in a few plain words. The body below it says how and why.
- Plain text only, at most 80 characters. The title does not count toward the 60-word body.
- A step without a title shows "Step n". Give every step a title or none.

### Outcomes

The checklist under the card reads "You will be able to", then one item per outcome. An item ticks when the step that teaches it completes.

1. In `lesson.toml`, add one `[[outcomes]]` table per item, with a stable `id` and the `step` that teaches it. At most eight.
2. In each `steps.<lang>.md`, add one `## Outcomes` section, best at the end, with a bulleted list: `- <outcome-id>: <text>`.

Write each text as something a reader can do at work, starting with a verb: "Explain how a retry after a lost reply can charge a customer twice." Keep it under 160 characters and under 25 words. Plain text only. Do not rename an outcome id once the lesson is published: stored progress keys on it.

## Guides

A guide is for an architecture team that has to make a decision on its own system this week. It gives them a method, one worked case and a blank form. It does not animate anything: when the point is to watch a design fail, write a lesson.

The file layout and every field are in [`guides/README.md`](../guides/README.md). This section is about what to put in the four parts.

### Choosing the content type

| You want the reader to          | Write    |
| ------------------------------- | -------- |
| see one design break, then hold | a lesson |
| look up a pattern or a failure  | a note   |
| size, cost or decide something  | a guide  |

### The four parts

1. **stakes.** Say what it costs to skip the method, in money, with a currency and a period. Use a situation a bank or a wallet has: a payday peak, a settlement cut-off, a reconciliation break. When you name one amount, put it in `[parts.stakes] amount` as well, so that the site can show it.
2. **worked-example.** Work one realistic case from its inputs to its result. Show every step of the sum. State each assumption next to the number it produces, because the assumption is what a reader's own system will change. Put every input and every result in `figures`.
3. **template.** Give the blank form: the same inputs with empty values, and the formula or the decision table. A reader should be able to copy it into a design document unchanged.
4. **checklist.** Write one check per list item, each one a thing the reader can verify. For a decision guide, name the trade-off the reader accepts: what the chosen option costs, and which failure modes (`mf-NN` notes) it leaves open.

### Trade-offs, not answers

A decision-toolkit guide must leave the decision with the reader. For each option it compares, say what it is good at, what it costs to run, and when it is the wrong choice. Link the notes that carry the detail through `notes`: the pattern or technology notes, their `alternatives`, and the failure modes they mitigate or expose. A guide that recommends one technology with no stated cost fails review.

### Numbers and money

- Money is always minor units in a string plus a currency: `{ minor = "250000000", currency = "PHP" }`. A float or a bare integer is an error (SDC011).
- A figure is never a bare number. Use `{ qty = "186", unit = "payments-per-second" }`, `{ rate = "8" }` or `{ ms = "250" }`.
- Round in the safe direction and say so: capacity up, budget down.
- Give a result a `check` name when a formula can reproduce it. P1-84 recomputes checked figures, so a worked example cannot drift from its own arithmetic.
- In prose, write amounts the way a reader says them, with the currency code: "PHP 2,500,000.00".

### Prose rules

- Sentences under 25 words. Plain words. No raw HTML.
- Paragraphs, emphasis, headings from level 3, lists, code, links and tables only. Images, block quotes, thematic breaks and hard line breaks are errors in a guide (SDC068).
- Titles and figure values are plain text, never Markdown.

### Review

A guide starts as `draft` and passes the same SME gate as a lesson. Set `status = "verified"` and `verified_on` together, once the gate has passed.

Before opening a pull request:

```sh
cargo run -p sdc -- check
cargo run -p sdc -- build
```
