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

**The two script rows** ([ADR-014](adr/ADR-014-two-row-script-budget.md)). A static import counts in row 1. A file that only an `import()` reaches counts in row 2. A file that the page loads in the two ways counts in row 1. There are two feature scripts. The message inspector (P1-280) is on a lesson with a step that has `inspect = true`. Compare mode (P0-84) is on a lesson with two designs or more. On a page with neither, the two rows are equal. The room in row 2 is not a grant: the spec of each feature sets the ceiling of its script.

The size check reads files, so it cannot see when an `import()` runs. The browser test `packages/site/e2e/a11y/script-rows.spec.ts` loads each page with a player and does nothing more. The scripts that the page asks for must be the files of row 1.

**Negative tests of the rows** (`node --test tools/budget/size.test.mjs`). A page over row 1 fails. A page over row 2 fails. A feature script in the first load counts in row 1.

WASM is measured by bundle and not through the page, because a lesson page does not name a module yet ([#145](https://github.com/william-atienza/system-design/issues/145)).

## Performance checks

Two CI jobs run the performance checks, for the same changes as `budget-size`:

- `budget-perf` (`make budget-perf`, `pnpm budget:perf`) runs the scene lint, idle, heap and simulation run. It is required: it is in `ci-ok` and must be green.
- `budget-perf-frame` (`make budget-perf-frame`, `pnpm budget:perf:frame`) runs the frame rows in fourteen shards (`PERF_SHARD=i/n`). Each row is in one shard only (see Shards). On a pull request, a row whose bytes passed on `main` does not play (see Which rows play). There are two kinds of row (see Two kinds of frame row). Ten rows are for the toy lesson, B1, A1, A2 and compare mode. The others are for the full play of each published lesson, at 1x and at 4x. The job prints the worst frame and the 95th percentile of each row, then a profile of the frames over the limit (see Profile). It is required: it is in `ci-ok`. The ten rows, and 21 of the full plays at 1x, are judged on a ratchet (see Ratchet). The other full plays are report only (see Report-only rows). All rows print their absolute verdict. Issue [#188](https://github.com/william-atienza/system-design/issues/188) (P0-41 slice 3, batch 10 lane B) took the worst frame at 1x from 9.5 to between 5.1 and 6.4 ms (toy) and from 14.5 to between 7.6 and 9.1 ms (B1), and at 4x from 55 to between 21 and 27 ms (toy) and from 72 to between 31 and 42 ms (B1), over six hosted runs. The rest of a step change is the scene's own staging script, which no further split can spread, so the architecture work moves to P0-41 slice 4. Issue [#234](https://github.com/william-atienza/system-design/issues/234) (batch 12 lane B) took B1 at 1x to between 5.2 and 8.8 ms (eight hosted runs, see Ratchet) and the toy lesson to between 4.0 and 4.5 ms over six hosted runs at 4138774. The limits of 8 ms and 16 ms do not move. It needs Playwright's Chromium (`pnpm --filter @sda/site exec playwright install --with-deps --only-shell chromium`), or `E2E_CHROMIUM` set to a browser you have. `pnpm budget:perf --only frame-work|idle|heap|sim-run` runs one check.
- Compare mode (P1-24, [#226](https://github.com/william-atienza/system-design/issues/226)) is measured on B1, naive against fixed, with both scenes on the page. `budget-perf-frame` adds the rows `b1-idempotency-keys-compare` at 1x and 4x, on the ratchet with a baseline no higher than B1's at 1x (batch 12 ruling 2), and a row per rate that counts the steps whose two commits fell in one frame: side B commits each step three frames after side A (the per-step hold of #234; one frame let two commits start in one 1/60 s window, see Reading a report; the second frame draws side A's bar and the timeline), so any such step fails the run. `budget-perf` watches compare mode in the idle check (entered, paused mid-step, finished) and adds a heap row for ten replays of B1 in compare mode, on the same 50 MB limit. The 400-element scene limit applies per scene; the frame budget applies to the page.

### Shards

The frame rows play in real time, so CI runs them in fourteen shards side by side. Each shard runs on its own machine.

- **One build.** The job `preview` builds the site one time. Each shard downloads that `site-preview` artefact, as the `e2e` job does. A shard does not install Rust and does not build.
- **Balance by play time.** `tools/budget/frame-times.json` gives the seconds of each row on the hosted runner: its six plays, and the profile runs of the toy lesson and B1. `shardOf` gives the longest rows out first, each to the shard with the least time. Each row is in one shard only, and `perf.test.mjs` tests that. Each shard prints its rows and their planned seconds.
- **A new row** has no figure. It takes the largest figure of its kind (full play, compare mode or other). No step is necessary when a lesson is added.
- **The figures are not limits.** They change no verdict. A wrong figure only makes the shards less equal.
- **A change of the figures.** Measure them again when a shard is near 15 minutes. Take the time between the last line of one row and the last line of the next row in the job log. Use the median of six hosted runs, and name the runs in the file.
- **Limit.** The limit of a shard is 25 minutes. When the longest shard takes more than 15 minutes, add a shard to the `ci.yml` list. A row that is alone in its shard is an exception (E5, 860 s). More shards do not make it shorter.

With ten shards, the figures of the six runs gave these times. They do not include job setup.

| Rows                                      | Longest shard, s | Shortest shard, s |
| ----------------------------------------- | ---------------- | ----------------- |
| All rows of today                         | 647              | 561               |
| With B5 and E5, full play                 | 793              | 479               |
| With B5 and E5, full play and compare row | 802              | 716               |

The last two lines are a dry run. B5 plays as D2 (556 s), E5 as E1 (345 s), and each compare row as that of B1 (144 s). The new rows have no figure, so the division uses the largest figure of their kind. Before this division, the longest job took 1,246 s in the same six runs.

**After B5 and E5.** The real figures are 410 s for B5 and 860 s for E5, which has the longest play (143 s). With ten shards, E5 was alone with 860 s, and the next shard had 783 s. Two more lesson rows with no figure gave a longest shard of 972 s. So CI has twelve shards (P0-41 slice 11). For the rows of today, E5 is alone with 860 s, and the next shard has 641 s. With two more lesson rows with no figure, three shards have 860 s each. Each of those rows is alone. A job with this row takes about 16 minutes with its setup. The limit is 25 minutes.

**After C4 and D4.** Their figures are 525 s for C4 and 302 s for D4 (P0-41 slice 12). The measurement run 51984753540 made the three plays at 1x only. So each figure is two times the median of its six machines. The longest planned shard is still E5, alone with 860 s.

**Fourteen shards (P0-41 slice 13).** They are for the full plays of two new lessons. The table gives the planned seconds.

| Rows                                     | Shards | Longest shard, s | Shortest shard, s |
| ---------------------------------------- | ------ | ---------------- | ----------------- |
| The rows of today                        | 12     | 860              | 647               |
| The rows of today                        | 14     | 860              | 517               |
| With two more lesson rows with no figure | 12     | 860              | 794               |
| With two more lesson rows with no figure | 14     | 860              | 647               |

With the two new rows, the fourth longest shard goes from 846 s to 719 s. The three longest shards have one row each.

Before a change of the rows, run `node --test tools/budget/perf.test.mjs tools/budget/row-key.test.mjs`. They run in `budget-perf`, on the same changes as the frame shards.

### Which rows play

P0-41 slice 13. Before it, each pull request played each row again, also the rows that it did not change. Each play is a new chance of a false alarm ([#234](https://github.com/william-atienza/system-design/issues/234)). Now a row plays only when something that its verdict comes from changed. **This changes no rule of a row that plays:** the limit, the baseline, the tolerance and the three runs are as before. It is no retry: a row that failed has no pass.

| Run                                                                                           | Rows that play                                |
| --------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `main` and the merge queue                                                                    | Each row                                      |
| A pull request that changes CI, the harness, a lock file, `.nvmrc` or the root `package.json` | Each row                                      |
| Each other pull request                                                                       | Each row whose key has no stored pass         |
| `make budget-perf-frame` and `pnpm budget:perf:frame` on your machine                         | Each row, because there is no plan of the run |

**The key.** `tools/budget/row-key.mjs` makes one SHA-256 hash for each row. The hash is of these parts:

- The name of the row, its page and how it plays.
- The built page, with the lesson data and the icon sprite that are in it.
- Each file that the page loads: the scripts of row 2, the styles, the fonts, the images and the WASM bundle. Today only the toy lesson loads a bundle.
- The `kill` value of `version.json`. The build id in that file does not count, because it changes with each change of the site.
- The harness: `tools/budget/`, `packages/site/e2e/perf/`, `playwright.perf.config.ts`, and the repository files whose code the frame spec imports, also through an `import()`.
- The name and the version of each package that this code imports. An import that the key cannot hold is an error: an `import()` with a computed name, or a package of this repository by its name.
- The lines of the row in `frame-baseline.json`, and the tolerance.
- The version of Playwright and its Chromium builds.

**A file that the key does not hold.** Each play also lists the files that the page asked for. When one of them is not in the key, the job prints a warning and the row has no pass. So the row plays on each pull request until the key is correct.

**The plan.** The job `frame-plan` makes the keys from the `site-preview` artefact, one time for each run. It prints one line for each row. For a row that does not play, the line is "same bytes as `main` at `<sha>`, passed in run `<id>`". All shards use this one plan, and they divide only the rows that play. A shard with no row passes and installs no browser.

**The diff decides for CI and the harness.** The flag `frames` of `tools/ci/changed-paths.sh` is true when a path changes in `.github/`, `tools/ci/`, `tools/budget/` or `packages/site/e2e/perf/`, or when a lock file, `.nvmrc` or the root `package.json` changes. Then each row plays, whatever its key is.

**The store.** A push to `main` uploads the artefacts `frame-passes-<shard>`, with the key of each row that played, and if it passed. They stay for 90 days. Only the first attempt of a run stores them, so a second play of a failed row cannot give a pass. The newest run of `main` that played the same bytes decides: when the row failed there, an older pass does not count. A pull request reads the last five runs of `ci.yml` on `main`. When it cannot read them, each row plays.

**Why a pull request cannot write a pass that a different branch reads.**

1. An artefact belongs to the run that uploaded it. A run cannot add an artefact to a different run.
2. The reader takes only a run with these facts: the event is `push`, the branch is `main`, the workflow is `ci.yml`, and the head repository is this one. GitHub sets these facts, and a run cannot change them.
3. The commit of the run must be one of the last 100 commits of `main`. So a tag or a changed workflow on a different branch gives no pass, also when its name is `main`.
4. The printed commit and run number come from GitHub, not from the artefact.
5. The token of the job is read only (`contents: read`, `actions: read`). The actions cache is not used, because a pull request can write to its own cache.

**What it does not do.**

- A change of the player code changes the scripts of each page, so each row plays.
- A new lesson adds its link to each lesson page, so each row plays.
- An old row with the same bytes is measured again only on `main`. Before, each pull request measured it too. So a slow-down that passed one time by chance can stay hidden longer on pull requests. A red row on `main` goes to #234, as before.
- A shard that stops before its end, for example at its time limit, stores nothing. Then the next older run of `main` decides for its rows.

**Weak point: the runner image.** The key does not hold the image of the hosted runner (`ubuntu-24.04`). GitHub changes this image with no change in this repository. So a pass from an older image counts on a newer image. The machine of the runner is not in the key for the same reason. `main` plays each row on each push, so it measures the new image, and a row that fails there has no pass.

**Method.** The site is served from `packages/site/dist` on the loopback address, and no request leaves it. The viewport is fixed at 1200 by 800 and motion is full. The page is the toy lesson, nine steps over three scenarios. The frame rows also play B1, A1 and A2, and each published lesson to its end (see Two kinds of frame row). A fresh browser context makes each run. Each figure is the median of three runs. Each job fails when a median is over its limit, when a measurement is unstable (see Variance), when a ratchet row is more than 20% worse than its baseline (see Ratchet), or when a check could not run. The Playwright specs under `packages/site/e2e/perf/` measure and record into `target/perf/`, and `tools/budget/perf.mjs` reads the records and judges them with the same code (`perf-lib.mjs`), so a spec run alone gives the same verdict.

**Two kinds of frame row.** The name of a row tells what it plays.

- **A row with the name of a lesson plays as a reader does.** The play stops at the first predict question. So these rows of A1, A2 and B1 measure 3, 4 and 4 steps of 17, 19 and 19. **They do not see the later steps.** The questions came with #272 and #274. The baselines are older: they are from full plays. The rows keep the play and the baseline that they have on `main`.
- **A row with a name that ends in `-full` plays the lesson to its end.** The harness turns the hold of the questions off, and a play that stops before the end is an error. Each published lesson has this row, and a new lesson gets it at once. It is report only until it has a record. At 4x it is always report only (see Report-only rows).
- **The toy lesson and compare mode have no question.** Their rows are full plays, so they have no second row.

To know how a lesson is for its reader, read the `-full` row.

| Check            | Limit                                         | What is measured                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frame work, 1x   | 8 ms                                          | Each lesson plays once at 1x speed under a Chromium trace of the `toplevel` category. A frame is a 1/60 s window. Its work is the sum of the renderer main thread's task durations that start in it, without the time the thread was off the CPU for more than 1 ms (see Time off the CPU). The first frame is discarded. The worst frame of the rest is the figure, and the 95th percentile is reported                                                                                                                                                                             |
| Frame work, 4x   | 16 ms                                         | The same, with `Emulation.setCPUThrottlingRate` at 4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Idle             | no timer, frame callback or running animation | `setTimeout`, `setInterval` and `requestAnimationFrame` are wrapped before the page's scripts run. In three resting states (loaded and never played, paused in the middle of a step with the transport's Pause button, finished) the page is watched for 1.5 s. Any request for a timer or an animation frame, any callback that runs, any interval still set and any running entry of `document.getAnimations()` fails. Any problem in the run fails, with no median                                                                                                                |
| Heap             | 50 MB (50,000,000 bytes)                      | The toy lesson plays through ten times at 2x speed, each from the first frame. The collector then runs twice and `Runtime.getHeapUsage` gives the bytes in use. The three runs play side by side in separate browser contexts                                                                                                                                                                                                                                                                                                                                                        |
| Simulation run   | 50 ms                                         | Every request fixture of `crates/sim-wasm/tests/fixtures` runs on its bundle from `target/wasm`, in Chromium, across the real ABI (write the request, `run`, copy the result out, free both). A run is the mean of 200 calls, each on a fresh instance. The result must be a trace. Compile time is reported apart. The same spec times the page's re-run on the toy lesson (the seed control's call: every scenario the steps use, through the loader, then every timeline and the first frame), as the mean of 20 warm calls, row `toy/page re-run` ([url-state.md](url-state.md)) |
| Scene complexity | 400 SVG elements, 12 animating at once        | `tools/budget/scene.mjs`, in Node with no browser: for each lesson page it builds the player's own timelines from the page's data, renders every frame and every step's staging with the player's renderer, in full and in reduced motion, and takes the largest scene and the most elements animating at once                                                                                                                                                                                                                                                                       |

The player's own limits (`SVG_ELEMENTS_MAX` and `ANIMATING_MAX`) must equal the file's, and the scene lint fails when they differ, so the runtime guard and the lint cannot drift apart.

**Manual release checks.** Two checks run by hand before a release, on the reference machine, and are not CI gates. The reference machine is the plan's 2019 mid-range laptop. The release record names its exact model, its browser version and the figures.

- **Frame rate:** 60 fps.
- **Frame work at 4x CPU throttle:** the absolute 16 ms, for the toy lesson and the full play of each published lesson, measured with `pnpm budget:perf:frame` on that machine. CI judges 4x on the ratchet only, and the full plays at 4x are report only, because a shared hosted runner moves the 4x figure by up to 47% within one job. Most rows are above 16 ms at 4x, and this is open ([#234](https://github.com/william-atienza/system-design/issues/234)). In the last hosted run of #370, at 3ba7cab, four of the five rows were above it: toy 16.53 ms, A2 17.60 ms, B1 18.98 ms and B1 in compare mode 21.66 ms. A1 had 13.30 ms. In the run before it, all five rows were above 16 ms. B1 in compare mode also failed its 4x ratchet on `main` at 86c9b9e: 41.74 ms, and the row fails above 40.48 ms. The two runs of #370 gave 33.42 and 21.66 ms, and they pass.
- **Frame work at 1x:** the absolute 8 ms, for the toy lesson and the full play of each published lesson, on that machine, while each lesson's row is on the ratchet (see Ratchet). A2 had 13.6 to 18.3 ms on the hosted runner, from a garbage-collector sweep ([#250](https://github.com/william-atienza/system-design/issues/250)). Later hosted runs of the row give 3.69 to 5.48 ms, but they stop at the first predict question, before the sweep. In a full play the sweep is still there (see Full collections in a full play). B1 in compare mode failed its ratchet after [#365](https://github.com/william-atienza/system-design/pull/365). At 1x, `main` had 9.20 ms at 548282a, and the row fails above 9.18 ms. The next run of `main`, at 86c9b9e, had 8.29 ms: it passed the ratchet, but it was over 8 ms. [#370](https://github.com/william-atienza/system-design/pull/370) corrects the cause, which was camera work in the frame of a step change. Its two hosted runs gave 6.09 and 5.11 ms. A later run on the same player code failed with 10.58 ms at 98e6c14; [#371](https://github.com/william-atienza/system-design/pull/371) then changed the measure (see Time off the CPU). The toy lesson failed its ratchet one time, with 6.09 ms at af96270 (it fails above 5.45 ms). The two runs of #370 gave 4.39 and 4.01 ms.

**First render** is the build's own prerender.

### Negative tests

Both are run by `node --test tools/budget/perf.test.mjs`, and both must fail.

- A `setInterval` while paused. `PERF_NEGATIVE=interval pnpm budget:perf --only idle` starts a 50 ms interval right after the pause. The check then fails with `interval(s) still set while paused` and `timer callback(s) ran while paused`.
- A tightened scene limit. `SCENE_LIMIT_ELEMENTS=10 node tools/budget/scene.mjs` fails. The variables `SCENE_LIMIT_ELEMENTS` and `SCENE_LIMIT_ANIMATING` can only lower a limit.

### Ratchet

Batch 10 ruling 1 on [#198](https://github.com/william-atienza/system-design/pull/198), as amended the same day, judges the frame rows against a stored baseline and not against their limit. The baseline is in `tools/budget/frame-baseline.json`. It is the highest of six hosted `budget-perf-frame` medians on the same code, so that a run as slow as the slowest of the six passes and a run 20% slower than it fails. The file names each run. [#234](https://github.com/william-atienza/system-design/issues/234) (batch 12 lane B) re-recorded every row downward at 4138774, run 48922979367 attempts 2 to 7 (attempt 1 failed to install its browser and measured nothing), and batch 12 ruling 8 added A1 and A2 from the same runs. A1 at 4x failed its first ratchet on the next run (20.63 ms at 6933a19, run 48933429492), so lead ruling 1 on #234 re-recorded it as a first record from seven hosted runs: those six and that one, highest median. It is not a rise against main, which never measured A1. The row names its seven runs. B1 at 1x went the same way on PR #248: its run at 6933a19 measured 5.66 ms and its run at 69f1080, on unchanged player code, 8.83 ms (the timeline rebuild two frames after a scenario switch and a collector sweep, which stay with [#250](https://github.com/william-atienza/system-design/issues/250)). The lead ruling on #248 re-recorded the row as the highest median of eight hosted runs on this player code: the six, 6933a19 and 69f1080. 8.83 ms is below main's 9.13 ms, so it is a lowering, not a rise. The row names its eight runs. Compare mode (P1-24, #226) added the two B1 compare rows as a first record from six hosted runs at b0d0242, run 48954217215 attempts 2 to 7 (attempt 1 failed to install its browser). Batch 12 ruling 2 caps the 1x baseline at B1's 8.83 ms, and 7.65 ms is within that cap. The limits do not move.

| Row              | Hosted medians, ms                              | Baseline, ms | Fails above, ms | Absolute verdict, owner                                      |
| ---------------- | ----------------------------------------------- | ------------ | --------------- | ------------------------------------------------------------ |
| toy at 1x        | 4.44, 4.02, 3.96, 4.12, 3.98, 4.54              | 4.54         | 5.45            | within 8 ms; spread over 20% on one of six; #234             |
| B1 at 1x         | 6.83, 5.23, 5.82, 6.22, 5.41, 6.94, 5.66, 8.83  | 8.83         | 10.60           | over 8 ms on one of eight; #234, #248                        |
| A1 at 1x         | 3.60, 2.70, 4.00, 3.33, 3.56, 3.55              | 4.00         | 4.80            | within 8 ms; spread over 20% on two of six; #234             |
| A2 at 1x         | 14.42, 13.59, 17.39, 14.17, 17.52, 18.34        | 18.34        | 22.01           | over 8 ms: collector sweep after step 16, on main too; #250  |
| toy at 4x        | 18.10, 19.24, 17.33, 18.50, 16.72, 21.49        | 21.49        | 25.79           | over 16 ms; #234                                             |
| B1 at 4x         | 31.24, 22.25, 27.19, 32.36, 24.61, 39.17        | 39.17        | 47.00           | over 16 ms; #234                                             |
| A1 at 4x         | 14.44, 11.62, 13.81, 15.46, 14.18, 16.22, 20.63 | 20.63        | 24.76           | over 16 ms on two of seven; first record of seven runs; #234 |
| A2 at 4x         | 31.22, 30.98, 36.33, 36.82, 35.60, 32.71        | 36.82        | 44.18           | over 16 ms; #234                                             |
| B1 compare at 1x | 4.93, 6.25, 5.80, 7.52, 5.83, 7.65              | 7.65         | 9.18            | within 8 ms; first record; #226                              |
| B1 compare at 4x | 20.99, 24.51, 24.96, 31.50, 22.89, 33.73        | 33.73        | 40.48           | over 16 ms; first record; #226                               |

P0-41 slice 6 ([#387](https://github.com/william-atienza/system-design/pull/387)) added the full plays as new rows. No row above changed. The full-play records of A1, A2 and B1 are from before their messages got content (#401). They stay, because a record may only go down: the plays of #401 pass against them. 14 of the new rows gate, all at 1x. Their figures are the first record: the highest of six hosted medians at b8d14b2, run 51627735896 attempts 1 to 6. The player code there is that of `main` at 2ceecf2. A pass on the ratchet is not a pass on the limit: `OVER` means that the row is over its limit.

| Row           | Hosted medians, ms                       | Baseline, ms | Fails above, ms | Absolute verdict, owner |
| ------------- | ---------------------------------------- | ------------ | --------------- | ----------------------- |
| A1 full at 1x | 6.88, 7.25, 6.00, 4.67, 6.57, 5.35       | 7.25         | 8.70            | within 8 ms; #234       |
| A2 full at 1x | 15.97, 13.03, 16.73, 14.89, 13.66, 15.26 | 16.73        | 20.08           | OVER 8 ms; #250         |
| B1 full at 1x | 14.34, 14.99, 13.60, 12.74, 14.64, 18.43 | 18.43        | 22.12           | OVER 8 ms; #250         |
| B2 full at 1x | 4.95, 6.84, 5.43, 5.71, 6.60, 6.86       | 6.86         | 8.23            | within 8 ms; #234       |
| B3 full at 1x | 16.27, 21.26, 17.72, 14.76, 15.67, 16.70 | 21.26        | 25.51           | OVER 8 ms; #250         |
| B7 full at 1x | 14.69, 20.02, 15.68, 18.98, 15.69, 15.26 | 20.02        | 24.02           | OVER 8 ms; #250         |
| C1 full at 1x | 16.09, 16.77, 16.01, 15.34, 16.45, 17.07 | 17.07        | 20.48           | OVER 8 ms; #250         |
| C2 full at 1x | 18.87, 16.34, 17.53, 15.56, 17.42, 16.28 | 18.87        | 22.64           | OVER 8 ms; #250         |
| D1 full at 1x | 16.76, 15.21, 13.10, 12.36, 15.84, 14.48 | 16.76        | 20.11           | OVER 8 ms; #250         |
| D3 full at 1x | 16.72, 23.20, 17.98, 21.87, 16.37, 11.97 | 23.20        | 27.84           | OVER 8 ms; #250         |
| D7 full at 1x | 15.37, 16.74, 15.96, 15.17, 16.36, 14.14 | 16.74        | 20.09           | OVER 8 ms; #250         |
| E1 full at 1x | 15.81, 18.05, 16.88, 16.72, 16.95, 18.30 | 18.30        | 21.96           | OVER 8 ms; #250         |
| E2 full at 1x | 16.56, 15.75, 14.81, 14.34, 14.97, 13.32 | 16.56        | 19.87           | OVER 8 ms; #250         |
| G1 full at 1x | 16.60, 16.03, 17.55, 15.36, 15.43, 16.61 | 17.55        | 21.06           | OVER 8 ms; #250         |

P0-41 slice 10 gives five more full plays their first record at 1x, in the same way: B5, D2 and E5 are new lessons, and #398 changed the data of G3 and G4. The figures are from six machines of run 51929218413. That run measured the site of `main` at d7ff0c9 with the harness of the gate, but at 1x only. Its commit is c5e105d, on a branch that never merges. Before the record, the gate job had measured these rows 33 times. Those are seven runs at the heads of batch 26. The runs are 51902384753, 51908172158, 51919252894, 51922762404, 51922791883, 51926415487 and 51929127932. Each of the 33 medians passes.

| Row           | Hosted medians, ms                       | Baseline, ms | Fails above, ms | Absolute verdict, owner |
| ------------- | ---------------------------------------- | ------------ | --------------- | ----------------------- |
| B5 full at 1x | 16.43, 16.71, 15.67, 16.72, 14.90, 16.07 | 16.72        | 20.06           | OVER 8 ms; #250         |
| D2 full at 1x | 16.46, 18.11, 14.44, 17.01, 15.64, 14.91 | 18.11        | 21.73           | OVER 8 ms; #250         |
| E5 full at 1x | 16.04, 15.75, 18.42, 16.19, 16.60, 13.17 | 18.42        | 22.10           | OVER 8 ms; #250         |
| G3 full at 1x | 17.21, 16.44, 15.43, 16.07, 16.92, 13.84 | 17.21        | 20.65           | OVER 8 ms; #250         |
| G4 full at 1x | 14.37, 15.13, 14.25, 16.13, 15.49, 12.89 | 16.13        | 19.36           | OVER 8 ms; #250         |

P0-41 slice 12 gives C4 and D4 their first record at 1x, in the same way. The figures are from the six machines of one run, 51984753540, attempt 1. Each figure is the median of the three plays of one machine. That run measured the site at the head of lesson D4 (#439, b281f6f). It used the harness of the gate, at 1x only. Its commit is 508a4c7, on a branch that never merges. Before the record, the gate job had measured C4 five times and D4 one time. The runs are 51976664131, 51979490280, 51983993462, 51984006877 and 51984619334. D4 is in the last one only. Each of these six medians passes. In C4, the garbage collector sets the worst frame. The highest median, 24.76 ms, has a sweep in the frames after step 20.

| Row           | Hosted medians, ms                       | Baseline, ms | Fails above, ms | Absolute verdict, owner |
| ------------- | ---------------------------------------- | ------------ | --------------- | ----------------------- |
| C4 full at 1x | 17.15, 14.31, 16.19, 24.76, 14.73, 19.31 | 24.76        | 29.71           | OVER 8 ms; #250         |
| D4 full at 1x | 16.10, 15.15, 15.55, 16.69, 15.73, 16.97 | 16.97        | 20.36           | OVER 8 ms; #250         |

### Report-only rows

Ruling of the Solution Architect, 2026-12-24, on [#387](https://github.com/william-atienza/system-design/pull/387). A report-only row prints its figure and its absolute verdict (`ok` or `OVER`). It has no baseline and **no gate**: the job does not fail when the row gets worse. These rows are report only:

- **Each full play at 4x.** The figures are not stable on the hosted runner. On the same player code, the runs of one row differ by up to 2 times, and sometimes by more. A baseline of six runs did not hold. D3 had 34.09 ms as its highest median, and the next run had 57.57 ms. G1 had 30.67 ms, and a later run had 36.92 ms. A gate on such figures fails at random, and a baseline high enough to stop that catches little.
- **A full play at 1x that has no record.** This is a new lesson, or a lesson whose data changed after its record. Now there is no such row (P0-41 slice 12). The row of a new lesson gates when six hosted runs give it a record.

**What this does not change.** `main` never measured a full play, so this removes no gate that `main` has. The ten rows of the first table play as on `main`, with the same baselines and the same gate. An earlier head of #387 had baselines for all 32 full plays, and a record of seven runs for D3 at 4x. The 16 at 4x, and G3 and G4 at 1x, are gone.

**What CI does not catch.** CI does not fail when a full play gets slower at 4x. The manual release check has the absolute 16 ms at 4x. A full play that stops before its end still fails the job, in each row.

**One long frame or many.** For each full play at 1x, the job prints how many frames are over 8 ms and over 16 ms, one figure for each of the three plays. The counts do not gate.

The hosted medians of the full plays at 4x, for information. The first six are from the runs of the 1x record. The seventh of D3 is from 30b8e19, and the seventh of G1 is from a2c7c2a.

| Row           | Hosted medians, ms                              |
| ------------- | ----------------------------------------------- |
| A1 full at 4x | 28.43, 33.61, 25.05, 18.07, 27.66, 22.09        |
| A2 full at 4x | 37.87, 29.66, 37.37, 38.81, 39.19, 22.87        |
| B1 full at 4x | 26.96, 30.26, 34.35, 33.77, 26.32, 39.23        |
| B2 full at 4x | 19.75, 27.19, 23.29, 21.65, 28.65, 33.44        |
| B3 full at 4x | 49.77, 39.96, 32.31, 36.16, 31.13, 48.33        |
| B7 full at 4x | 32.47, 29.23, 21.87, 22.38, 39.13, 27.93        |
| C1 full at 4x | 24.32, 39.71, 20.46, 21.22, 25.06, 26.28        |
| C2 full at 4x | 26.11, 34.08, 31.43, 21.76, 30.84, 22.14        |
| D1 full at 4x | 29.67, 30.90, 23.59, 20.20, 29.06, 24.53        |
| D3 full at 4x | 32.40, 29.65, 34.09, 33.99, 30.58, 21.13, 57.57 |
| D7 full at 4x | 23.15, 20.62, 33.65, 42.62, 25.86, 36.66        |
| E1 full at 4x | 23.66, 29.51, 27.07, 26.23, 30.06, 31.97        |
| E2 full at 4x | 28.29, 51.49, 25.86, 25.07, 23.36, 27.24        |
| G1 full at 4x | 30.67, 30.48, 22.09, 23.20, 25.09, 27.81, 36.92 |
| G3 full at 4x | 27.99, 43.52, 23.35, 22.81, 22.62, 27.02        |
| G4 full at 4x | 28.01, 27.68, 29.11, 25.30, 27.73, 24.63        |

### Rules of the ratchet

- **The rule.** A ratchet row fails when its median is more than 20% worse than its baseline. A full play that is not in the file is report only. Any other frame row that is not in the file is judged absolutely: its limit, with the spread rule of Variance.
- **The absolute verdict stays.** Each ratchet row prints `ok` or `OVER` against its limit in budgets.json, then a `ratchet` line with the change on the baseline and the owner of an over-limit row. The job summary shows both.
- **The spread.** On a ratchet row the spread is printed and does not gate. The baseline holds the runner's run-to-run variance, which is the "baseline relative to a reference run" option of Variance.
- **No retries and no averaging.** A ratchet row that fails is a failure, like any other. Do not re-run the job to get a pass, do not average runs or jobs, and do not raise a baseline to get a pass. Lower a baseline, with the runs that show it, when the code gets faster. P0-41 slice 4 (#201) may not raise one.
- **A workload change re-records.** A change to a lesson's event workload re-records that lesson's rows in the same change, from six hosted runs at its head, and names those runs in the rows' own `runs`. This is the only way a baseline goes up. A lesson the job did not measure before gets its first rows the same way. A full play at 1x may leave the file until it has its new record. It is then report only, and the change says so.
- **Each lesson at 1x becomes absolute** when P0-41 slice 4 brings its worst frame to 6.5 ms or less on the hosted runner. Its row then leaves the file and is judged on 8 ms. This is for the rows that play as a reader does. A full-play row stays in the file. P1-18.B1 is not Done until B1's row has left. At 4138774 the toy lesson and A1 qualify on their medians, but an absolute row is also gated by the spread rule of Variance, which a collector sweep in one run breaks on a 3 to 5 ms figure (toy 72% on one of six runs, A1 37% and 32% on two). So both stay on the ratchet, by lead ruling 2 on #234, which does not change how the spread rule judges stability. B1 is at or under 6.5 ms on five of eight runs (6.83, 6.94 and 8.83 ms are over), so it stays as well.
- **4x stays on the ratchet in CI**, for the five old rows. The absolute 16 ms at 4x is the manual release check above.

### Variance

A measurement that is unstable counts as a failing one: the report says `UNSTABLE` and the command fails. Do not retry it, and do not widen the window until it passes. Escalate with `needs:arch` and these options: a self-hosted runner, a baseline relative to a reference run, or wider sampling. The Solution Architect's ruling of 2026-12-24 added a fourth and chose it for the frame rows: do not count time off the CPU (see Time off the CPU). What "unstable" means depends on the row, and the spread is printed for every row either way.

- **Frame rows (worst frame at 1x and 4x).** The three runs differ by more than 20% of their median (largest minus smallest, over the median). A noisy run can flip a verdict that sits near its limit, which is what the rule guards against. It gates a frame row that is judged absolutely; now every frame row is on the ratchet or report only, so none is. A ratchet row prints its spread and is gated by the ratchet (see Ratchet).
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

When a line of the size check says `OVER`:

1. Read the file list below the table and find the file that grew.
2. Check what the change imported. A dependency pulled into the player is the usual cause.
3. Remove or split the code. Never raise the limit. If the budget cannot be met, escalate with `needs:arch`.

The check also fails when it cannot measure: no built site, no page with a player mount, a page that loads no script, or no WASM bundle. A check that cannot run is a failure.

A performance line has the same shape, with the median and the spread of the runs. A ratchet row adds a second line with the verdict that gates:

```text
OVER frame work at 1x CPU, b1-idempotency-keys, worst frame: 9.13 ms  limit 8.00 ms  (spread 6%)  [p95 1.28 ms, wall-clock 9.13 ms]
     ratchet pass: 9.13 ms is +0% on the baseline 9.13 ms (fails above 10.96 ms); over limit, owned by #201 (P0-41 slice 4); absolute once its worst frame is 6.5 ms or less
```

A full play at 1x adds a line with its frame counts. A report-only row has no `ratchet` line:

```text
OVER frame work at 1x CPU, g4-active-active-regions-full, worst frame: 14.94 ms  limit 8.00 ms  (spread 6%)  [p95 1.80 ms, wall-clock 16.81 ms]
     report only: no baseline and no gate
     frames over 8 ms: 5, 6, 5; over 16 ms: 0, 0, 0 (one figure for each play)
```

In this local run, each play has 5 or 6 frames over 8 ms, and not one.

The `wall-clock` figure is the median of the runs' worst frames with the time off the CPU counted. It is printed and never gated (see Time off the CPU). When it is far over the gated figure, another process took the CPU.

When a performance line says `OVER`, find which frame. The p95 tells whether one step or all of them are slow. Fix the code, never the limit.

**Which frame is the worst.** Each gated run prints whether its worst frame is a step change (the commit frame, marked from the player's `step-start`). A worst frame that is not one is placed: how many frames after which step change it falls (the card draws 1 frame after, the timeline and the bar 2, the prefetch units from `PREFETCH_DELAY`, 3, on; a commit that runs long pushes each a frame later), and how many ms of it are the garbage collector's own tasks, by where Chromium says they were posted (for example Oilpan's incremental sweep, which runs in steps of up to 5 ms). The line also gives the collector's total for the run, the wall-clock worst frame with the part of it that was off the CPU, and the number of frames off the CPU for more than 1 ms. A frame is a 1/60 s window counted from the first task, not a vsync interval, so one window can hold the start of two frames' tasks; the report shows where that happens and the method does not change.

**Full collections in compare mode.** Two scenes at once could end in a full collection of 10 to 16 ms, in about one hosted run of three ([#250](https://github.com/william-atienza/system-design/issues/250)). The heap limit was the trigger here: Chromium starts a full collection when the heap of the page, script and DOM together, is near 64 MB. It is not the only trigger (see Full collections in a full play). Almost all of that heap was not script. The step clock was an active animation, so the page made a main-thread frame at every refresh. Each such frame sampled, laid out and painted the moving packets again, and left garbage in the DOM heap. The clock now waits in the delay of its animation, which needs no frame. Keep it so: a target-less animation with a duration, or a `requestAnimationFrame` loop, brings the frames back. Parts of a scene that do not change are also drawn once and used again (`render/svg/reuse.ts`).

**Full collections in a full play.** In a full play, 14 of the 16 published lessons have a worst frame of 12 to 23 ms from a sweep ([#250](https://github.com/william-atienza/system-design/issues/250)). A1 and B2 have none. Chromium has two triggers for a full collection here:

1. **The heap limit.** The heap comes near 64 MB. The page starts at about 8 MB in the DOM heap. Most plays have 5 to 7 of these collections.
2. **"Reduce memory".** Chromium starts a full collection of its own, one time in a play. The trace names it `V8.GCFinalizeMCReduceMemory`. The heap does not have to be near 64 MB.

**Less garbage does not correct the long frame.** A trial made the DOM heap growth about half as large in B1, B7, D3, D7 and E1. No lesson came to 8 ms at 1x, and four of the five got worse at 4x. With all player motion off, D3 grew by 22 MB only, and the long frame stayed: B7 12.4, D3 14.2, D7 19.9 and E1 17.9 ms at 1x. The "reduce memory" collection came at 29 s. These are local figures, one run each, on Chromium 159.

**Ruling of 2026-12-24:** the work on garbage stops for now. #250 stays open with these facts.

A heap trace of B1 and D3 names the sources. Each line is the growth of the DOM heap in one full play that goes away when the part is off. The machine is local, 2026-12-24, with Chromium 159:

| Source                                                       | B1, MB | D3, MB |
| ------------------------------------------------------------ | ------ | ------ |
| Full play                                                    | 118.5  | 133.2  |
| Motion accents: rail fill, flow dashes, ring                 | 63     | 71     |
| Other motion: packets, meters, badges, camera                | 33     | 35     |
| Step changes in the scene, the bar, the transport and script | 19     | 24     |
| Step card                                                    | 3      | 4      |
| Timeline                                                     | 0      | 0      |

- **The timeline and the card are not the cause.** The timeline already changes in place. It is built again only when the scenario changes. With the two removed from the page of `main`, the sweep stays: 19.45 ms in B1 and 17.71 ms in D3 (one local run each).
- **Most of the garbage comes from the main-thread frames while something moves.** Each one samples, lays out and paints the scene again, and leaves about 40 to 75 KB of garbage.
- **The accents on the compositor were tried and taken out.** At 7e564fb the growth was 55.7 MB in B1 and 62.4 MB in D3, and the sweep was gone from A2 only. The table below gives the median and the range of six hosted medians for each build, in ms. At 4x, B3, B7, C2, D3, D7 and G3 got worse. In local traces of B7, D3 and D7 the sweep comes in one block at 4x. The script was also 33 B over its ceiling of 5,900 B.
- **One local run had no sweep.** With the accents on the compositor and the motion of the bar gauges and the run meters off, B1 had 6.31 ms at 1x and no sweep (one local run). D3 still had 19.24 ms.

| Lesson | 1x, `main`          | 1x, compositor      | 4x, `main`          | 4x, compositor      |
| ------ | ------------------- | ------------------- | ------------------- | ------------------- |
| A1     | 6.3 (4.7 to 7.2)    | 6.6 (5.5 to 7.4)    | 26.4 (18.1 to 33.6) | 27.7 (21.4 to 36.5) |
| A2     | 15.1 (13.0 to 16.7) | 8.3 (7.8 to 8.8)    | 37.6 (22.9 to 39.2) | 35.0 (33.0 to 38.8) |
| B1     | 14.5 (12.7 to 18.4) | 16.0 (14.9 to 17.9) | 32.0 (26.3 to 39.2) | 31.8 (25.8 to 35.0) |
| B2     | 6.2 (5.0 to 6.9)    | 5.9 (4.9 to 7.2)    | 25.2 (19.8 to 33.4) | 25.6 (20.6 to 34.5) |
| B3     | 16.5 (14.8 to 21.3) | 16.4 (15.9 to 18.1) | 38.1 (31.1 to 49.8) | 48.5 (38.4 to 58.0) |
| B7     | 15.7 (14.7 to 20.0) | 18.4 (16.8 to 21.5) | 28.6 (21.9 to 39.1) | 55.1 (41.1 to 58.3) |
| C1     | 16.3 (15.3 to 17.1) | 16.4 (14.7 to 18.6) | 24.7 (20.5 to 39.7) | 26.5 (22.0 to 28.2) |
| C2     | 16.9 (15.6 to 18.9) | 17.2 (15.3 to 18.9) | 28.5 (21.8 to 34.1) | 37.9 (31.5 to 47.7) |
| D1     | 14.8 (12.4 to 16.8) | 15.7 (15.2 to 17.4) | 26.8 (20.2 to 30.9) | 27.5 (25.4 to 31.9) |
| D3     | 17.4 (12.0 to 23.2) | 18.0 (16.1 to 21.1) | 31.5 (21.1 to 34.1) | 50.5 (33.8 to 67.8) |
| D7     | 15.7 (14.1 to 16.7) | 17.2 (15.6 to 18.3) | 29.8 (20.6 to 42.6) | 46.1 (36.6 to 49.1) |
| E1     | 16.9 (15.8 to 18.3) | 16.1 (13.8 to 18.5) | 28.3 (23.7 to 32.0) | 29.5 (22.8 to 49.0) |
| E2     | 14.9 (13.3 to 16.6) | 15.8 (14.2 to 20.2) | 26.5 (23.4 to 51.5) | 30.2 (20.8 to 39.7) |
| G1     | 16.3 (15.4 to 17.6) | 15.9 (14.4 to 17.3) | 26.4 (22.1 to 30.7) | 28.3 (22.4 to 36.4) |
| G3     | 15.2 (14.1 to 16.8) | 16.0 (14.5 to 23.2) | 25.2 (22.6 to 43.5) | 42.6 (33.8 to 48.7) |
| G4     | 16.5 (14.0 to 17.0) | 16.5 (15.1 to 17.5) | 27.7 (24.6 to 29.1) | 26.2 (21.4 to 28.8) |

**Profile.** After the gated runs, `frame-work.spec.ts` traces the toy lesson and B1 twice more, outside the verdict (the other rows are gated only, to keep the job in its time). The first trace, at 1x and at 4x, splits each frame over the limit into self time by kind of work: script, style, layout, paint and other, with style and layout forced by script shown apart. The second, at 1x with Chromium's invalidation tracking, splits the style, layout and paint of the heaviest frames by player region (bar, scene, card, transport, timeline, live region) and lists what invalidated them. Invalidation tracking slows the page, so its frame figures are larger than the gated ones and only its proportions count. Both print after the verdict and go to the job summary:

```text
frame 397 (+6617 ms): 10.08 ms = script 6.55, style 0.87, layout 0.72, paint 1.43, other 0.52; forced style 0.00, forced layout 0.00
  style:  scene 100%
```

**Step changes.** A step change touches four regions, and while the player plays they draw in different frames: the scene at once, the step card one frame later, the timeline and the bar two frames later (`STEP_FRAMES` in `packages/player/src/player/frames.ts`). The frames come from the document timeline, not from a timer or an animation-frame callback. Any other player event, a pause, a seek or the end of play draws every waiting region at once, so no frame is left pending and the idle check stays clean. The end frame of a step is not drawn when the next step starts at once in full motion. The bar and the timeline have `contain: layout style`. The scene and the card do not, because containment there moves text by a sub-pixel.

## History

Before P0-41 a source test, `packages/player/test/size.test.ts`, stood in for the player limit. It transpiled every source file, took out indentation and gzipped the result against 60 KiB (61,440 bytes). It counted source that no build ships and was 94 bytes from its limit. The built-output check replaced it in the same pull request, so one budget has one method.
