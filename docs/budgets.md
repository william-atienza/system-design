# Budgets

The limits of the plan's [performance budget](plan/full-plan.md#performance-budget), and how CI checks them. P0-41 delivers this in two slices. This page holds the size part (slice 1). The performance checks (frame work, idle, heap, simulation run, scene complexity) arrive with slice 2.

## One source of limits

`tools/budget/budgets.json` is the only place a limit is written. The size check, this page's tables and every report read it or cite it. A limit changes only by a reviewed edit to that file that cites the plan. A check that fails is fixed in the code, never by raising the limit.

## Size check

Run `cargo run -p sdc -- build && pnpm --filter site build && pnpm wasm:build && pnpm budget:size`, or `make budget-size`, which also runs the check's own tests. The `sdc build` step matters: without it the site build reads the toy fixture and the published lessons are not measured. CI runs the same in the required job `budget-size`. It runs when web or Rust paths change, because a model change moves the WASM bundles.

**Method.** Every size is the gzip size at level 9 of the built file. One KB is 1000 bytes. The check reads `packages/site/dist` and `target/wasm`, never the source.

| Artefact          | Limit  | What is counted                                                                                                       |
| ----------------- | ------ | --------------------------------------------------------------------------------------------------------------------- |
| Player JavaScript | 60 KB  | Every script a page with a player mount loads: its `<script>` and `modulepreload` tags, and the files those import    |
| Page transfer     | 300 KB | That page's HTML, stylesheets, scripts and images. Fonts are left out                                                 |
| WASM              | 150 KB | Each bundle in `target/wasm`, one per module                                                                          |
| Lesson data       | 20 KB  | The data attributes of the player mount (lesson, traces, scenarios), gzipped together. The icon sprite is not counted |
| Fonts             | 70 KB  | Font files the page's stylesheets name. Reported on their own, and not part of the page limit                         |

The check finds the player from the built page. It looks for the element with `data-player-mount` and follows what the page loads, so a renamed or split chunk is still counted. It does not read file names. Imports are followed when the specifier is a literal string, as `csp:check` requires. Scripts that the page shell loads (theme, offline indicator) are counted with the player, which makes the player figure a little larger than the player alone. That error is on the safe side.

WASM is measured by bundle and not through the page, because a lesson page does not name a module yet ([#145](https://github.com/william-atienza/system-design/issues/145)).

## Reading a report

Each line shows the artefact, its size, its limit and the headroom, then `ok` or `OVER`. Below the table the check lists every file with its size, so the part that grew is easy to find. In CI the same table goes to the job summary.

```text
ok   en/lessons/toy-request-response/index.html: player JavaScript (6 files)   42308 B  limit   60000 B  headroom   17692 B (17.7 KB)
```

When a line says `OVER`:

1. Read the file list below the table and find the file that grew.
2. Check what the change imported. A dependency pulled into the player is the usual cause.
3. Remove or split the code. Never raise the limit. If the budget cannot be met, escalate with `needs:arch`.

The check also fails when it cannot measure: no built site, no page with a player mount, a page that loads no script, or no WASM bundle. A check that cannot run is a failure.

## History

Before P0-41 a source test, `packages/player/test/size.test.ts`, stood in for the player limit. It transpiled every source file, took out indentation and gzipped the result against 60 KiB (61,440 bytes). It counted source that no build ships and was 94 bytes from its limit. The built-output check replaced it in the same pull request, so one budget has one method.
