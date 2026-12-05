# Budgets

The limits of the plan's [performance budget](plan/full-plan.md#performance-budget), and how CI checks them. P0-41 delivers this in two slices. Slice 1 is the size check. Slice 2 is the performance checks: frame work, idle, heap, simulation run and scene complexity. Both read their limits from one file.

## One source of limits

`tools/budget/budgets.json` is the only place a limit is written. The size check, the performance checks, this page's tables and every report read it or cite it. A limit changes only by a reviewed edit to that file that cites the plan. A check that fails is fixed in the code, never by raising the limit.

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

## Performance checks

Two CI jobs run the performance checks, for the same changes as `budget-size`:

- `budget-perf` (`make budget-perf`, `pnpm budget:perf`) runs the scene lint, idle, heap and simulation run. It is required: it is in `ci-ok` and must be green.
- `budget-perf-frame` (`make budget-perf-frame`, `pnpm budget:perf:frame`) runs the two frame rows on every pull request and prints the worst frame and the 95th percentile for each. It is **not in `ci-ok` yet**. This is a dated exception and not a relaxed limit: the toy lesson measures about 9.4 ms against 8 ms at 1x and 44.5 ms against 16 ms at 4x on the hosted runner, and the cost is style, layout and paint after a step change, not script. Issue [#188](https://github.com/william-atienza/system-design/issues/188) (P0-41 slice 3, batch 10 lane B) owns those red rows. Its pull request adds `budget-perf-frame` to `ci-ok`, after five recorded hosted runs show a stable verdict. If it cannot reach the 4x limit it returns with `needs:arch` and figures. The limits of 8 ms and 16 ms do not move. It needs Playwright's Chromium (`pnpm --filter @sda/site exec playwright install --with-deps --only-shell chromium`), or `E2E_CHROMIUM` set to a browser you have. `pnpm budget:perf --only frame-work|idle|heap|sim-run` runs one check.

**Method.** The site is served from `packages/site/dist` on the loopback address, and no request leaves it. The viewport is fixed at 1200 by 800 and motion is full. The page is the toy lesson, nine steps over three scenarios. A fresh browser context makes each run. Each figure is the median of three runs. Each job fails when a median is over its limit, when a measurement is unstable (see Variance), or when a check could not run. The Playwright specs under `packages/site/e2e/perf/` measure and record into `target/perf/`, and `tools/budget/perf.mjs` reads the records and judges them with the same code (`perf-lib.mjs`), so a spec run alone gives the same verdict.

| Check            | Limit                                         | What is measured                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frame work, 1x   | 8 ms                                          | The toy lesson plays through once at 1x speed under a Chromium trace of the `toplevel` category. A frame is a 1/60 s window. Its work is the sum of the renderer main thread's task durations that start in it. The first frame is discarded. The worst frame of the rest is the figure, and the 95th percentile is reported                                                                                                                                                                                                                                                         |
| Frame work, 4x   | 16 ms                                         | The same, with `Emulation.setCPUThrottlingRate` at 4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Idle             | no timer, frame callback or running animation | `setTimeout`, `setInterval` and `requestAnimationFrame` are wrapped before the page's scripts run. In three resting states (loaded and never played, paused in the middle of a step with the transport's Pause button, finished) the page is watched for 1.5 s. Any request for a timer or an animation frame, any callback that runs, any interval still set and any running entry of `document.getAnimations()` fails. Any problem in the run fails, with no median                                                                                                                |
| Heap             | 50 MB (50,000,000 bytes)                      | The toy lesson plays through ten times at 2x speed, each from the first frame. The collector then runs twice and `Runtime.getHeapUsage` gives the bytes in use. The three runs play side by side in separate browser contexts                                                                                                                                                                                                                                                                                                                                                        |
| Simulation run   | 50 ms                                         | Every request fixture of `crates/sim-wasm/tests/fixtures` runs on its bundle from `target/wasm`, in Chromium, across the real ABI (write the request, `run`, copy the result out, free both). A run is the mean of 200 calls, each on a fresh instance. The result must be a trace. Compile time is reported apart. The same spec times the page's re-run on the toy lesson (the seed control's call: every scenario the steps use, through the loader, then every timeline and the first frame), as the mean of 20 warm calls, row `toy/page re-run` ([url-state.md](url-state.md)) |
| Scene complexity | 400 SVG elements, 12 animating at once        | `tools/budget/scene.mjs`, in Node with no browser: for each lesson page it builds the player's own timelines from the page's data, renders every frame and every step's staging with the player's renderer, in full and in reduced motion, and takes the largest scene and the most elements animating at once                                                                                                                                                                                                                                                                       |

The player's own limits (`SVG_ELEMENTS_MAX` and `ANIMATING_MAX`) must equal the file's, and the scene lint fails when they differ, so the runtime guard and the lint cannot drift apart.

**Frame rate** (60 fps on a 2019 mid-range laptop) is a manual release check on reference hardware and not a CI gate. **First render** is the build's own prerender.

### Negative tests

Both are run by `node --test tools/budget/perf.test.mjs`, and both must fail.

- A `setInterval` while paused. `PERF_NEGATIVE=interval pnpm budget:perf --only idle` starts a 50 ms interval right after the pause. The check then fails with `interval(s) still set while paused` and `timer callback(s) ran while paused`.
- A tightened scene limit. `SCENE_LIMIT_ELEMENTS=10 node tools/budget/scene.mjs` fails. The variables `SCENE_LIMIT_ELEMENTS` and `SCENE_LIMIT_ANIMATING` can only lower a limit.

### Variance

A measurement that is unstable counts as a failing one: the report says `UNSTABLE` and the command fails. Do not retry it, and do not widen the window until it passes. Escalate with `needs:arch` and these options: a self-hosted runner, a baseline relative to a reference run, or wider sampling. What "unstable" means depends on the row, and the spread is printed for every row either way.

- **Frame rows (worst frame at 1x and 4x).** The three runs differ by more than 20% of their median (largest minus smallest, over the median). The rule is judged on hosted runners, on five recorded runs, before `budget-perf-frame` becomes required. A noisy run can flip a verdict that sits near its limit, which is what the rule guards against.
- **Every other timed row (simulation run).** The three runs are further apart than 20% of the limit (10 ms for a 50 ms simulation run). A run of 0.1 to 0.6 ms against a 50 ms limit cannot change the verdict, so timer noise on it is not instability.
- **Heap** is not a timed row and keeps the relative rule. **Idle** is a count of problems and has no spread.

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

A performance line has the same shape, with the median and the spread of the runs:

```text
OVER frame work at 1x CPU, worst frame: 9.38 ms  limit 8.00 ms  [p95 1.18 ms]
```

When a performance line says `OVER`, find which frame. The p95 tells whether one step or all of them are slow. A trace of one run (`browser.startTracing` in `frame-work.spec.ts` with more categories) shows the task. Fix the code, never the limit.

## History

Before P0-41 a source test, `packages/player/test/size.test.ts`, stood in for the player limit. It transpiled every source file, took out indentation and gzipped the result against 60 KiB (61,440 bytes). It counted source that no build ships and was 94 bytes from its limit. The built-output check replaced it in the same pull request, so one budget has one method.
