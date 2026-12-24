# Budgets

The limits of the plan's [performance budget](plan/full-plan.md#performance-budget), and how CI checks them. P0-41 delivers this in two slices. Slice 1 is the size check. Slice 2 is the performance checks: frame work, idle, heap, simulation run and scene complexity. Both read their limits from one file.

## One source of limits

`tools/budget/budgets.json` is the only place a limit is written. The size check, the performance checks, this page's tables and every report read it or cite it. A limit changes only by a reviewed edit to that file that cites the plan. A check that fails is fixed in the code, never by raising the limit.

## Size check

Run `cargo run -p sdc -- build && pnpm --filter site build && pnpm wasm:build && pnpm budget:size`, or `make budget-size`, which also runs the check's own tests. The `sdc build` step matters: without it the site build reads the toy fixture and the published lessons are not measured. CI runs the same in the required job `budget-size`. It runs when web or Rust paths change, because a model change moves the WASM bundles.

**Method.** Every size is the gzip size at level 9 of the built file. One KB is 1000 bytes. The check reads `packages/site/dist` and `target/wasm`, never the source.

| Artefact                  | Limit  | What is counted                                                                                                                        |
| ------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Script, row 1, first load | 60 KB  | Each script a page with a player mount loads at the start: its `<script>` and `modulepreload` tags, and the files those import         |
| Script, row 2, all        | 75 KB  | Row 1, plus each script the page loads when the reader opens a feature: the files that an `import()` names, and the files those import |
| Page transfer             | 300 KB | That page's HTML, stylesheets, scripts of row 2 and images. Fonts are left out                                                         |
| WASM                      | 150 KB | Each bundle in `target/wasm`, one per module                                                                                           |
| Lesson data               | 20 KB  | The data attributes of the player mount (lesson, traces, scenarios), gzipped together. The icon sprite is not counted                  |
| Fonts                     | 70 KB  | Font files the page's stylesheets name. Reported on their own, and not part of the page limit                                          |

The check finds the player from the built page. It looks for the element with `data-player-mount` and follows what the page loads, so a renamed or split chunk is still counted. It does not read file names. Imports are followed when the specifier is a literal string, as `csp:check` requires. Scripts that the page shell loads (theme, offline indicator) are counted with the player, which makes the player figure a little larger than the player alone. That error is on the safe side.

**The two script rows** ([ADR-014](adr/ADR-014-two-row-script-budget.md)). A static import counts in row 1. A file that only an `import()` reaches counts in row 2. A file that the page loads in the two ways counts in row 1. The message inspector (P1-280) is the first feature script. A lesson has it only when a step has `inspect = true`. On each other page the two rows are equal. The room in row 2 is not a grant: the spec of each feature sets the ceiling of its script.

The size check reads files, so it cannot see when an `import()` runs. The browser test `packages/site/e2e/a11y/script-rows.spec.ts` loads each page with a player and does nothing more. The scripts that the page asks for must be the files of row 1.

**Negative tests of the rows** (`node --test tools/budget/size.test.mjs`). A page over row 1 fails. A page over row 2 fails. A feature script in the first load counts in row 1.

WASM is measured by bundle and not through the page, because a lesson page does not name a module yet ([#145](https://github.com/william-atienza/system-design/issues/145)).

## Performance checks

Two CI jobs run the performance checks, for the same changes as `budget-size`:

- `budget-perf` (`make budget-perf`, `pnpm budget:perf`) runs the scene lint, idle, heap and simulation run. It is required: it is in `ci-ok` and must be green.
- `budget-perf-frame` (`make budget-perf-frame`, `pnpm budget:perf:frame`) runs the two frame rows for the toy lesson and for each published lesson, in eight shards (`PERF_SHARD=i/n`). Each lesson is in one shard only. It prints the worst frame and the 95th percentile of each row, then a profile of the frames over the limit (see Profile). It is required: it is in `ci-ok`. All 36 rows are judged on a ratchet (three of them fail) (see Ratchet) and still print their absolute verdict. Issue [#188](https://github.com/william-atienza/system-design/issues/188) (P0-41 slice 3, batch 10 lane B) took the worst frame at 1x from 9.5 to between 5.1 and 6.4 ms (toy) and from 14.5 to between 7.6 and 9.1 ms (B1), and at 4x from 55 to between 21 and 27 ms (toy) and from 72 to between 31 and 42 ms (B1), over six hosted runs. The rest of a step change is the scene's own staging script, which no further split can spread, so the architecture work moves to P0-41 slice 4. Issue [#234](https://github.com/william-atienza/system-design/issues/234) (batch 12 lane B) took B1 at 1x to between 5.2 and 8.8 ms (eight hosted runs, see Ratchet) and the toy lesson to between 4.0 and 4.5 ms over six hosted runs at 4138774. The limits of 8 ms and 16 ms do not move. It needs Playwright's Chromium (`pnpm --filter @sda/site exec playwright install --with-deps --only-shell chromium`), or `E2E_CHROMIUM` set to a browser you have. `pnpm budget:perf --only frame-work|idle|heap|sim-run` runs one check.
- Compare mode (P1-24, [#226](https://github.com/william-atienza/system-design/issues/226)) is measured on B1, naive against fixed, with both scenes on the page. `budget-perf-frame` adds the rows `b1-idempotency-keys-compare` at 1x and 4x, on the ratchet with a baseline no higher than B1's at 1x (batch 12 ruling 2), and a row per rate that counts the steps whose two commits fell in one frame: side B commits each step three frames after side A (the per-step hold of #234; one frame let two commits start in one 1/60 s window, see Reading a report; the second frame draws side A's bar and the timeline), so any such step fails the run. `budget-perf` watches compare mode in the idle check (entered, paused mid-step, finished) and adds a heap row for ten replays of B1 in compare mode, on the same 50 MB limit. The 400-element scene limit applies per scene; the frame budget applies to the page.

**Method.** The site is served from `packages/site/dist` on the loopback address, and no request leaves it. The viewport is fixed at 1200 by 800 and motion is full. The page is the toy lesson, nine steps over three scenarios. The frame rows also play each published lesson. A play is always full: the harness turns the hold of the predict questions off, and a play that stops before the end is an error. From #274 to P0-41 slice 6 the hold was on. Then the rows of A1, A2 and B1 measured only 2 to 4 step changes. No figure from those short plays is on this page. A fresh browser context makes each run. Each figure is the median of three runs. Each job fails when a median is over its limit, when a measurement is unstable (see Variance), when a ratchet row is more than 20% worse than its baseline (see Ratchet), or when a check could not run. The Playwright specs under `packages/site/e2e/perf/` measure and record into `target/perf/`, and `tools/budget/perf.mjs` reads the records and judges them with the same code (`perf-lib.mjs`), so a spec run alone gives the same verdict.

| Check            | Limit                                         | What is measured                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frame work, 1x   | 8 ms                                          | Each lesson plays through once at 1x speed under a Chromium trace of the `toplevel` category. A frame is a 1/60 s window. Its work is the sum of the renderer main thread's task durations that start in it, without the time the thread was off the CPU for more than 1 ms (see Time off the CPU). The first frame is discarded. The worst frame of the rest is the figure, and the 95th percentile is reported                                                                                                                                                                     |
| Frame work, 4x   | 16 ms                                         | The same, with `Emulation.setCPUThrottlingRate` at 4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Idle             | no timer, frame callback or running animation | `setTimeout`, `setInterval` and `requestAnimationFrame` are wrapped before the page's scripts run. In three resting states (loaded and never played, paused in the middle of a step with the transport's Pause button, finished) the page is watched for 1.5 s. Any request for a timer or an animation frame, any callback that runs, any interval still set and any running entry of `document.getAnimations()` fails. Any problem in the run fails, with no median                                                                                                                |
| Heap             | 50 MB (50,000,000 bytes)                      | The toy lesson plays through ten times at 2x speed, each from the first frame. The collector then runs twice and `Runtime.getHeapUsage` gives the bytes in use. The three runs play side by side in separate browser contexts                                                                                                                                                                                                                                                                                                                                                        |
| Simulation run   | 50 ms                                         | Every request fixture of `crates/sim-wasm/tests/fixtures` runs on its bundle from `target/wasm`, in Chromium, across the real ABI (write the request, `run`, copy the result out, free both). A run is the mean of 200 calls, each on a fresh instance. The result must be a trace. Compile time is reported apart. The same spec times the page's re-run on the toy lesson (the seed control's call: every scenario the steps use, through the loader, then every timeline and the first frame), as the mean of 20 warm calls, row `toy/page re-run` ([url-state.md](url-state.md)) |
| Scene complexity | 400 SVG elements, 12 animating at once        | `tools/budget/scene.mjs`, in Node with no browser: for each lesson page it builds the player's own timelines from the page's data, renders every frame and every step's staging with the player's renderer, in full and in reduced motion, and takes the largest scene and the most elements animating at once                                                                                                                                                                                                                                                                       |

The player's own limits (`SVG_ELEMENTS_MAX` and `ANIMATING_MAX`) must equal the file's, and the scene lint fails when they differ, so the runtime guard and the lint cannot drift apart.

**Manual release checks.** Two checks run by hand before a release, on the reference machine, and are not CI gates. The reference machine is the plan's 2019 mid-range laptop. The release record names its exact model, its browser version and the figures.

- **Frame rate:** 60 fps.
- **Frame work at 4x CPU throttle:** the absolute 16 ms, for the toy lesson and each published lesson, measured with `pnpm budget:perf:frame` on that machine. CI judges 4x on the ratchet only, because a shared hosted runner moves the 4x figure by up to 47% within one job. Each row but the toy lesson is above 16 ms in all six hosted runs at 7e564fb, and the toy lesson is above it in five. This is open ([#234](https://github.com/william-atienza/system-design/issues/234)).
- **Frame work at 1x:** the absolute 8 ms, for the same lessons, on that machine, while each lesson's row is on the ratchet (see Ratchet). In the six hosted runs at 7e564fb the toy lesson, A1, B2 and B1 in compare mode are within 8 ms in each run. A2 is over it in four of six, with 7.78 to 8.82 ms. The other 13 lessons are over it in each run, with 13.75 to 23.18 ms, from a garbage-collector sweep ([#250](https://github.com/william-atienza/system-design/issues/250), see Full collections in a full play).

**First render** is the build's own prerender.

### Negative tests

Both are run by `node --test tools/budget/perf.test.mjs`, and both must fail.

- A `setInterval` while paused. `PERF_NEGATIVE=interval pnpm budget:perf --only idle` starts a 50 ms interval right after the pause. The check then fails with `interval(s) still set while paused` and `timer callback(s) ran while paused`.
- A tightened scene limit. `SCENE_LIMIT_ELEMENTS=10 node tools/budget/scene.mjs` fails. The variables `SCENE_LIMIT_ELEMENTS` and `SCENE_LIMIT_ANIMATING` can only lower a limit.

### Ratchet

Batch 10 ruling 1 on [#198](https://github.com/william-atienza/system-design/pull/198), as amended the same day, judges the frame rows against a stored baseline and not against their limit. The baseline is in `tools/budget/frame-baseline.json`. It is the highest of six hosted `budget-perf-frame` medians on the same code, so that a run as slow as the slowest of the six passes and a run 20% slower than it fails. The file names each run. [#234](https://github.com/william-atienza/system-design/issues/234) (batch 12 lane B) re-recorded every row downward at 4138774, run 48922979367 attempts 2 to 7 (attempt 1 failed to install its browser and measured nothing), and batch 12 ruling 8 added A1 and A2 from the same runs. A1 at 4x failed its first ratchet on the next run (20.63 ms at 6933a19, run 48933429492), so lead ruling 1 on #234 re-recorded it as a first record from seven hosted runs: those six and that one, highest median. It is not a rise against main, which never measured A1. The row names its seven runs. B1 at 1x went the same way on PR #248: its run at 6933a19 measured 5.66 ms and its run at 69f1080, on unchanged player code, 8.83 ms (the timeline rebuild two frames after a scenario switch and a collector sweep, which stay with [#250](https://github.com/william-atienza/system-design/issues/250)). The lead ruling on #248 re-recorded the row as the highest median of eight hosted runs on this player code: the six, 6933a19 and 69f1080. 8.83 ms is below main's 9.13 ms, so it is a lowering, not a rise. The row names its eight runs. Compare mode (P1-24, #226) added the two B1 compare rows as a first record from six hosted runs at b0d0242, run 48954217215 attempts 2 to 7 (attempt 1 failed to install its browser). Batch 12 ruling 2 caps the 1x baseline at B1's 8.83 ms, and 7.65 ms is within that cap. The limits do not move.

P0-41 slice 6 ([#387](https://github.com/william-atienza/system-design/pull/387)) made each play full again and added the 13 other published lessons. The new figures are from six hosted runs at 7e564fb: run 51592701046, attempts 1 to 6. Each of the 13 lessons gets a first record from them.

**Three rows fail, and a person must decide on them.** Their old records are full plays from before the predict questions (#272, #274). The player fix does not bring them under their ratchet. Their baselines stay as they are, so `budget-perf-frame` is red:

| Row      | Hosted medians at 7e564fb, ms            | Fails above, ms | Runs that fail | Cause                                                                     |
| -------- | ---------------------------------------- | --------------- | -------------- | ------------------------------------------------------------------------- |
| A1 at 1x | 5.51, 6.07, 6.05, 7.10, 7.41, 7.31       | 4.80            | 6 of 6         | the card's frame, 1 frame after the change to step 3; not corrected       |
| A1 at 4x | 21.40, 36.50, 22.36, 27.22, 28.80, 28.11 | 24.76           | 4 of 6         | card frames, 1 frame after the change to step 3 or step 10; not corrected |
| B1 at 1x | 16.49, 15.53, 17.89, 15.04, 17.11, 14.88 | 10.60           | 6 of 6         | the sweep of #250                                                         |

A2 at 1x goes down from 18.34 to 8.82 ms, because its sweep is gone. A2 at 4x, B1 at 4x, B1 compare and the toy lesson pass their ratchet in all six runs, so they keep their old record.

| Row              | Hosted medians, ms                              | Baseline, ms | Fails above, ms | Absolute verdict, owner                                                                    |
| ---------------- | ----------------------------------------------- | ------------ | --------------- | ------------------------------------------------------------------------------------------ |
| toy at 1x        | 4.44, 4.02, 3.96, 4.12, 3.98, 4.54              | 4.54         | 5.45            | within 8 ms; spread over 20% on one of six; #234                                           |
| A1 at 1x         | 3.60, 2.70, 4.00, 3.33, 3.56, 3.55              | 4.00         | 4.80            | within 8 ms; spread over 20% on two of six; #234; FAILS its ratchet at 7e564fb             |
| A2 at 1x         | 8.26, 8.82, 8.43, 7.78, 8.79, 7.88              | 8.82         | 10.58           | over 8 ms on 4 of 6; OVER; #250                                                            |
| B1 at 1x         | 6.83, 5.23, 5.82, 6.22, 5.41, 6.94, 5.66, 8.83  | 8.83         | 10.60           | over 8 ms on one of eight; #234, #248; FAILS its ratchet at 7e564fb, OVER, #250            |
| B1 compare at 1x | 4.93, 6.25, 5.80, 7.52, 5.83, 7.65              | 7.65         | 9.18            | within 8 ms; first record; #226                                                            |
| B2 at 1x         | 5.81, 5.73, 6.03, 7.23, 4.93, 6.36              | 7.23         | 8.68            | within 8 ms; first record; #234                                                            |
| B3 at 1x         | 15.87, 16.05, 15.93, 18.11, 17.67, 16.65        | 18.11        | 21.73           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| B7 at 1x         | 17.16, 21.48, 17.61, 19.44, 19.12, 16.84        | 21.48        | 25.78           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| C1 at 1x         | 15.66, 16.71, 16.13, 14.72, 18.61, 17.81        | 18.61        | 22.33           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| C2 at 1x         | 17.38, 18.90, 16.49, 18.72, 15.27, 17.05        | 18.90        | 22.68           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| D1 at 1x         | 15.16, 15.89, 17.44, 15.42, 15.47, 17.04        | 17.44        | 20.93           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| D3 at 1x         | 17.53, 19.60, 21.15, 17.55, 18.53, 16.12        | 21.15        | 25.38           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| D7 at 1x         | 17.72, 16.43, 18.33, 16.68, 18.29, 15.56        | 18.33        | 22.00           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| E1 at 1x         | 16.02, 18.48, 15.74, 16.83, 13.75, 16.27        | 18.48        | 22.18           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| E2 at 1x         | 14.18, 16.59, 15.04, 20.20, 14.66, 17.58        | 20.20        | 24.24           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| G1 at 1x         | 14.45, 15.91, 17.27, 15.94, 14.55, 16.65        | 17.27        | 20.72           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| G3 at 1x         | 16.22, 15.72, 23.18, 14.46, 14.94, 16.31        | 23.18        | 27.82           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| G4 at 1x         | 16.94, 17.51, 15.56, 15.14, 16.97, 16.08        | 17.51        | 21.01           | over 8 ms; first record; OVER, collector sweep; #250                                       |
| toy at 4x        | 18.10, 19.24, 17.33, 18.50, 16.72, 21.49        | 21.49        | 25.79           | over 16 ms; #234                                                                           |
| A1 at 4x         | 14.44, 11.62, 13.81, 15.46, 14.18, 16.22, 20.63 | 20.63        | 24.76           | over 16 ms on two of seven; first record of seven runs; #234; FAILS its ratchet at 7e564fb |
| A2 at 4x         | 31.22, 30.98, 36.33, 36.82, 35.60, 32.71        | 36.82        | 44.18           | over 16 ms; #234                                                                           |
| B1 at 4x         | 31.24, 22.25, 27.19, 32.36, 24.61, 39.17        | 39.17        | 47.00           | over 16 ms; #234                                                                           |
| B1 compare at 4x | 20.99, 24.51, 24.96, 31.50, 22.89, 33.73        | 33.73        | 40.48           | over 16 ms; first record; #226                                                             |
| B2 at 4x         | 27.14, 22.31, 24.00, 34.50, 20.57, 29.99        | 34.50        | 41.40           | over 16 ms; first record; #234                                                             |
| B3 at 4x         | 49.59, 52.30, 45.47, 47.51, 38.39, 57.96        | 57.96        | 69.55           | over 16 ms; first record; #234                                                             |
| B7 at 4x         | 41.08, 55.55, 54.74, 58.27, 50.41, 57.29        | 58.27        | 69.92           | over 16 ms; first record; #234                                                             |
| C1 at 4x         | 27.06, 22.90, 28.23, 21.98, 25.99, 27.51        | 28.23        | 33.88           | over 16 ms; first record; #234                                                             |
| C2 at 4x         | 45.44, 31.50, 38.86, 47.72, 36.85, 33.05        | 47.72        | 57.26           | over 16 ms; first record; #234                                                             |
| D1 at 4x         | 31.95, 25.37, 28.02, 30.57, 25.46, 26.94        | 31.95        | 38.34           | over 16 ms; first record; #234                                                             |
| D3 at 4x         | 33.79, 39.03, 51.14, 49.82, 65.31, 67.77        | 67.77        | 81.32           | over 16 ms; first record; #234                                                             |
| D7 at 4x         | 44.45, 42.20, 47.73, 49.14, 36.56, 48.84        | 49.14        | 58.97           | over 16 ms; first record; #234                                                             |
| E1 at 4x         | 49.01, 22.79, 27.16, 40.96, 30.01, 29.05        | 49.01        | 58.81           | over 16 ms; first record; #234                                                             |
| E2 at 4x         | 20.84, 39.66, 24.29, 32.11, 28.29, 35.21        | 39.66        | 47.59           | over 16 ms; first record; #234                                                             |
| G1 at 4x         | 22.38, 30.44, 25.51, 33.91, 26.11, 36.44        | 36.44        | 43.73           | over 16 ms; first record; #234                                                             |
| G3 at 4x         | 43.70, 41.75, 48.66, 33.84, 43.45, 38.99        | 48.66        | 58.39           | over 16 ms; first record; #234                                                             |
| G4 at 4x         | 27.03, 21.44, 27.18, 28.76, 25.46, 23.39        | 28.76        | 34.51           | over 16 ms; first record; #234                                                             |

- **The rule.** A ratchet row fails when its median is more than 20% worse than its baseline. A frame row not in the file is judged absolutely: its limit, with the spread rule of Variance.
- **The absolute verdict stays.** Each ratchet row prints `ok` or `OVER` against its limit in budgets.json, then a `ratchet` line with the change on the baseline and the owner of an over-limit row. The job summary shows both.
- **The spread.** On a ratchet row the spread is printed and does not gate. The baseline holds the runner's run-to-run variance, which is the "baseline relative to a reference run" option of Variance.
- **No retries and no averaging.** A ratchet row that fails is a failure, like any other. Do not re-run the job to get a pass, do not average runs or jobs, and do not raise a baseline to get a pass. Lower a baseline, with the runs that show it, when the code gets faster. P0-41 slice 4 (#201) may not raise one.
- **A workload change re-records.** A change to a lesson's event workload re-records that lesson's rows in the same change, from six hosted runs at its head, and names those runs in the rows' own `runs`. This is the only way a baseline goes up. A lesson the job did not measure before gets its first rows the same way.
- **Each lesson at 1x becomes absolute** when P0-41 slice 4 brings its worst frame to 6.5 ms or less on the hosted runner. Its row then leaves the file and is judged on 8 ms. P1-18.B1 is not Done until B1's row has left. At 4138774 the toy lesson and A1 qualified on their medians (A1 does not at 7e564fb), but an absolute row is also gated by the spread rule of Variance, which a collector sweep in one run breaks on a 3 to 5 ms figure (toy 72% on one of six runs, A1 37% and 32% on two). So both stay on the ratchet, by lead ruling 2 on #234, which does not change how the spread rule judges stability. B1 at 1x is over 6.5 ms in each run at 7e564fb, so it stays as well.
- **4x stays on the ratchet in CI.** The absolute 16 ms at 4x is the manual release check above.

### Variance

A measurement that is unstable counts as a failing one: the report says `UNSTABLE` and the command fails. Do not retry it, and do not widen the window until it passes. Escalate with `needs:arch` and these options: a self-hosted runner, a baseline relative to a reference run, or wider sampling. The Solution Architect's ruling of 2026-12-24 added a fourth and chose it for the frame rows: do not count time off the CPU (see Time off the CPU). What "unstable" means depends on the row, and the spread is printed for every row either way.

- **Frame rows (worst frame at 1x and 4x).** The three runs differ by more than 20% of their median (largest minus smallest, over the median). A noisy run can flip a verdict that sits near its limit, which is what the rule guards against. It gates a frame row that is judged absolutely; while every frame row is on the ratchet, none is. A ratchet row prints its spread and is gated by the ratchet (see Ratchet).
- **Every other timed row (simulation run).** The three runs are further apart than 20% of the limit (10 ms for a 50 ms simulation run). A run of 0.1 to 0.6 ms against a 50 ms limit cannot change the verdict, so timer noise on it is not instability.
- **Heap** is not a timed row and keeps the relative rule. **Idle** is a count of problems and has no spread.

### Time off the CPU

Ruling of the Solution Architect, 2026-12-24 (P0-41, the `needs:arch` path of Variance). It changes what a frame's work is. It changes no limit, no baseline and no tolerance.

**The problem.** The row B1 compare at 1x was not stable on code that did not change. Its first-run hosted medians were 6.09, 5.11, 6.69, 6.77 and 6.38 ms (PR 370 twice, 7fb9bc6, 7dd8ea1, 8ca321f). PR 351 at 98e6c14 has the same player code as 8ca321f. Its runs were 10.58, 12.94 and 6.60 ms, a ratchet failure. The 12.94 ms frame was 194 frames after a step change, where the page does little. The run at 8ca321f had one frame of 8.98 ms, 2 frames after a step change.

**The cause.** A task's duration in the trace is wall-clock time (`dur`). It holds the time the kernel ran another thread in place of the main thread. The trace also has the thread's CPU time (`tdur`). On a quiet machine the two agree. Under a competing load only the wall-clock time moves. Local traces, B1 in compare mode at 1x, 4 cores, 2026-12-24, worst frame of each run in ms:

| Code and load                          | Wall-clock        | CPU time         | Gated work       | Frames off the CPU for over 1 ms |
| -------------------------------------- | ----------------- | ---------------- | ---------------- | -------------------------------- |
| 8ca321f (main), quiet                  | 4.48, 4.07, 4.25  | 4.13, 4.08, 4.25 | 4.48, 4.07, 4.25 | 0, 0, 0                          |
| 8ca321f, four busy loops               | 10.19, 9.10, 7.87 | 4.10, 5.02, 4.43 | 4.72, 5.54, 4.77 | 27, 26, 26                       |
| 8ca321f, browser held to two cores     | 4.98, 4.39, 6.18  | 4.60, 4.39, 4.97 | 4.98, 4.39, 5.19 | 0, 1, 1                          |
| 8ca321f, browser held to one core      | 7.48, 8.07        | 3.78, 4.00       | 4.76, 5.00       | 47, 41                           |
| 548282a (step b5 regression), quiet    | 6.31, 6.59, 6.91  | 6.22, 6.54, 6.90 | 6.31, 6.59, 6.91 | 0, 0, 0                          |
| 86c9b9e (the same regression), quiet   | 6.97, 6.17, 6.90  | 6.89, 6.13, 6.89 | 6.97, 6.17, 6.90 | 0, 0, 1                          |
| d67a3b3 (before the regression), quiet | 5.38, 6.78, 5.77  | 5.38, 6.78, 5.77 | 5.38, 6.78, 5.77 | 0, 1, 0                          |

- The load does not add work. The main thread's CPU time for a whole run is 590, 591 and 678 ms when quiet and 593, 688 and 586 ms under the load.
- Under the load, the frames over 8 ms of wall-clock time have 2.5 to 4.5 ms of CPU time. They fall in no fixed place: on a step change, one frame after, and 109 and 187 frames after. PR 351's frames have this pattern.
- The page is not the cause. A run has eight scavenges, the longest 0.80 ms, and no full collection. No frame of main is over 4.5 ms when quiet. The frames after a step change, the prefetch and the two scenes do the same work in each run.
- The browser competes with itself. Headless Chromium draws in software, on its own threads. The pages of PR 365 show both scenes and the timeline at once, so the display compositor's CPU time for a run went from 298 to 366 ms (d67a3b3) to 748 to 792 ms (548282a and later), and the raster threads' from 162 to 185 ms to 273 to 289 ms. That is not main-thread work, but with few cores it takes the main thread off the CPU. A reader's device draws on its GPU.

**The rule.** A frame has two sums over its tasks: wall-clock time and CPU time. Its work is the wall-clock sum, but at most the CPU sum plus 1 ms (`OFF_CPU_MAX_MS` in `tools/budget/perf-lib.mjs`). A task with no CPU time in the trace counts its wall-clock time. Each run still prints its wall-clock worst frame, how much of that frame was off the CPU, and how many frames were off the CPU for more than 1 ms. Each row prints the wall-clock median.

**Why 1 ms and not CPU time alone.** The main thread also waits for work that the page caused: a scavenge waits for its helper threads, for 0.3 to 1.2 ms. That wait is page work, and CPU time alone does not count it. In the 12 quiet traces at 1x above, and in three at 4x, the worst frame's work equals its wall-clock time to 0.01 ms. So for a run that is not disturbed, the figure is the old figure.

**The gate is not weaker for page work.** The regression of 548282a (9.20 ms on the hosted runner, and 8.29 ms at 86c9b9e) is CPU work in the commit of step 5 on side B. In all six quiet traces of those commits the worst frame is that commit, and its work equals its wall-clock time. Its median is 55% over main's in the same session, in both measures. Work that keeps the CPU can never hide: the figure is never under the CPU time. The CPU throttle of the 4x rows is CPU time too (16.94 ms of both, 17.32 of both, 15.54 of both). `tools/budget/fixtures/` holds three of these runs, cut down to the main thread's tasks, and `perf.test.mjs` holds the rule to them.

**What it does not do.**

- A wait of more than 1 ms in one frame that the page causes counts as 1 ms. The page loads nothing and calls no blocking interface while it plays, and the wall-clock figure is printed, so a change there is visible.
- A hypervisor that takes the whole virtual machine off the CPU may count that time as the thread's CPU time. If a hosted run shows a frame that is over the limit in work and not only in wall-clock time, on unchanged code, the next options are a reference run in the same job or a self-hosted runner.
- No hosted trace before this ruling has CPU time, so the hosted runs above are explained by the local traces. From this change on, each hosted run prints both figures.
- The baselines stay as recorded, in wall-clock time. A baseline can be lowered from six hosted runs of the new figure (see Ratchet). It is never raised for this reason.

## Reading a report

Each line shows the artefact, its size, its limit and the headroom, then `ok` or `OVER`. Below the table the check lists every file with its size, so the part that grew is easy to find. A file with `(row 2 only)` is a feature script. In CI the same table goes to the job summary.

```text
ok   en/lessons/toy-request-response/index.html: script, row 1, first load (7 files)   58154 B  limit   60000 B  headroom    1846 B (1.8 KB)
ok   en/lessons/toy-request-response/index.html: script, row 2, all (7 files)          58154 B  limit   75000 B  headroom   16846 B (16.8 KB)
```

When a line says `OVER`:

1. Read the file list below the table and find the file that grew.
2. Check what the change imported. A dependency pulled into the player is the usual cause.
3. Remove or split the code. Never raise the limit. If the budget cannot be met, escalate with `needs:arch`.

The check also fails when it cannot measure: no built site, no page with a player mount, a page that loads no script, or no WASM bundle. A check that cannot run is a failure.

A performance line has the same shape, with the median and the spread of the runs. A ratchet row adds a second line with the verdict that gates:

```text
OVER frame work at 1x CPU, b1-idempotency-keys, worst frame: 9.13 ms  limit 8.00 ms  (spread 6%)  [p95 1.28 ms, wall-clock 9.13 ms]
     ratchet pass: 9.13 ms is +0% on the baseline 9.13 ms (fails above 10.96 ms); over limit, owned by #201 (P0-41 slice 4); absolute once its worst frame is 6.5 ms or less
```

The `wall-clock` figure is the median of the runs' worst frames with the time off the CPU counted. It is printed and never gated (see Time off the CPU). When it is far over the gated figure, another process took the CPU.

When a performance line says `OVER`, find which frame. The p95 tells whether one step or all of them are slow. Fix the code, never the limit.

**Which frame is the worst.** Each gated run prints whether its worst frame is a step change (the commit frame, marked from the player's `step-start`). A worst frame that is not one is placed: how many frames after which step change it falls (the card draws 1 frame after, the timeline and the bar 2, the prefetch units from `PREFETCH_DELAY`, 3, on; a commit that runs long pushes each a frame later), and how many ms of it are the garbage collector's own tasks, by where Chromium says they were posted (for example Oilpan's incremental sweep, which runs in steps of up to 5 ms). The line also gives the collector's total for the run, the wall-clock worst frame with the part of it that was off the CPU, and the number of frames off the CPU for more than 1 ms. A frame is a 1/60 s window counted from the first task, not a vsync interval, so one window can hold the start of two frames' tasks; the report shows where that happens and the method does not change.

**Full collections in compare mode.** Two scenes at once could end in a full collection of 10 to 16 ms, in about one hosted run of three ([#250](https://github.com/william-atienza/system-design/issues/250)). Chromium starts one when the heap of the page, script and DOM together, is near 64 MB. Almost all of that heap was not script. The step clock was an active animation, so the page made a main-thread frame at every refresh. Each such frame sampled, laid out and painted the moving packets again, and left garbage in the DOM heap. The clock now waits in the delay of its animation, which needs no frame. Keep it so: a target-less animation with a duration, or a `requestAnimationFrame` loop, brings the frames back. Parts of a scene that do not change are also drawn once and used again (`render/svg/reuse.ts`).

**Full collections in a full play.** With a full play, 14 of the 17 lessons had a sweep of 10 to 20 ms in one frame ([#250](https://github.com/william-atienza/system-design/issues/250)). Compare mode, A1, B2 and the toy lesson had none. The start is the same as above: the heap of the page comes near 64 MB. The page starts at about 12 MB, so a play that adds less than about 50 MB has no sweep.

The cause was the motion accents, which compare mode does not have. The rail fill scaled a `rect` in a `clipPath`, and the arrival ring had `vector-effect: non-scaling-stroke`. The browser can move neither on its compositor. So nearly each refresh had a main-thread frame, and each such frame left about 40 KB of garbage in the DOM heap. The clock of the hop list was also an active animation.

The accents now run on the compositor. The fill is a line that slides in a window, and the ring grows with its outline. Local growth of the DOM heap in one full play, in MB:

| Lesson | A1   | A2   | B1    | B2   | B3   | B7    | C1    | C2    | D1    | D3    | D7    | E1    | E2    | G1    | G3    | G4    |
| ------ | ---- | ---- | ----- | ---- | ---- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- |
| Before | 20.4 | 69.7 | 118.3 | 37.0 | 67.9 | 140.4 | 100.4 | 160.1 | 127.3 | 132.9 | 124.0 | 139.2 | 134.2 | 116.2 | 232.0 | 105.6 |
| After  | 15.8 | 39.3 | 54.5  | 30.2 | 57.0 | 61.8  | 52.3  | 74.4  | 56.8  | 59.7  | 62.3  | 61.5  | 55.1  | 62.6  | 97.5  | 51.3  |

- **What it gives.** A2 has no sweep now. In each of the other 13 lessons the collector's total for a play is lower at 1x (B1 59 to 27 ms, C2 118 to 73 ms), but one sweep stays, and it sets the worst frame. The worst frame at 1x is not better in those lessons.
- **What it costs.** At 4x the sweep of some lessons now comes in one block. B7 had 25.00 ms in the one hosted run before the change, and it has 41.08 to 58.27 ms after it. D3 had 22.45 ms and has 33.79 to 67.77 ms.
- **What was tried and did not help.** CSS containment on the scene, its scroll box and the stage. Hidden regions. No one animation that is left is a large part: on B1 the ring, the badges, the rows, the camera and the meters give 0 to 4 MB each. Together the accents give about 11 MB, and the packets of the core about 22 MB.
- **What is left.** An SVG child with a moving transform costs about 37 KB in each main-thread frame. The browser makes three or four such frames near the end of each animation.
- **Keep it so.** Do not animate a `clipPath`, or a line with `non-scaling-stroke`.

**Profile.** After the gated runs, `frame-work.spec.ts` traces the toy lesson and B1 twice more, outside the verdict (the other lessons are gated only, to keep the job in its time). The first trace, at 1x and at 4x, splits each frame over the limit into self time by kind of work: script, style, layout, paint and other, with style and layout forced by script shown apart. The second, at 1x with Chromium's invalidation tracking, splits the style, layout and paint of the heaviest frames by player region (bar, scene, card, transport, timeline, live region) and lists what invalidated them. Invalidation tracking slows the page, so its frame figures are larger than the gated ones and only its proportions count. Both print after the verdict and go to the job summary:

```text
frame 397 (+6617 ms): 10.08 ms = script 6.55, style 0.87, layout 0.72, paint 1.43, other 0.52; forced style 0.00, forced layout 0.00
  style:  scene 100%
```

**Step changes.** A step change touches four regions, and while the player plays they draw in different frames: the scene at once, the step card one frame later, the timeline and the bar two frames later (`STEP_FRAMES` in `packages/player/src/player/frames.ts`). The frames come from the document timeline, not from a timer or an animation-frame callback. Any other player event, a pause, a seek or the end of play draws every waiting region at once, so no frame is left pending and the idle check stays clean. The end frame of a step is not drawn when the next step starts at once in full motion. The bar and the timeline have `contain: layout style`. The scene and the card do not, because containment there moves text by a sub-pixel.

## History

Before P0-41 a source test, `packages/player/test/size.test.ts`, stood in for the player limit. It transpiled every source file, took out indentation and gzipped the result against 60 KiB (61,440 bytes). It counted source that no build ships and was 94 bytes from its limit. The built-output check replaced it in the same pull request, so one budget has one method.
