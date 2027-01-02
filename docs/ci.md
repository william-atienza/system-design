# Continuous integration

Workflow: `.github/workflows/ci.yml` (P0-39). It runs on every pull request, in the merge queue and on pushes to `main`. Each job runs a `make` target, so an agent reproduces any job locally with the same command.

## One path classifier

`tools/ci/changed-paths.sh` decides which checks a change needs. CI calls it with the base SHA, and `make verify` pipes the locally changed paths into it with `--stdin`, so the two can never disagree. `tools/ci/changed-paths.test.sh` holds one test case per rule and runs in `make ci-lint`. With no usable base (first push, new branch, all-zero SHA) every flag is true.

| Flag     | Set when these paths change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rust`   | `crates/`, Cargo files, Rust configs, `lessons/`, `kb/`, `guides/`                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `web`    | every changed path except a short skip list of types Prettier never formats (Rust sources, TOML, images, fonts, `LICENSE`); `tools/`, `crates/lesson-schema/`, `crates/sdc/`, `lessons/` and `Cargo.lock` always (the TypeScript lesson types are generated from the crate, the site loader and its test read what `sdc build` writes from the lessons, and a lock change can change what it emits). Fail closed: a new file type runs the web job. `changed-paths.test.sh` checks every type from `prettier.getSupportInfo()` |
| `docs`   | any Markdown file, `docs/`, `tools/plan-site/`, `.vale.ini`, `styles/`, `lychee.toml`                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `plan`   | `docs/plan/`, `tools/plan-site/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `frames` | `.github/`, `tools/budget/`, `packages/site/e2e/perf/`, `packages/site/playwright.perf.config.ts`, `pnpm-lock.yaml`, `Cargo.lock`. It selects no job: when it is true, each frame row plays ([which rows play](budgets.md#which-rows-play))                                                                                                                                                                                                                                                                                    |
| `lint`   | `.github/workflows/`, `.github/actions/`, any `*.sh`                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

Changes to `Makefile`, `.github/workflows/`, `.github/actions/`, `tools/ci/`, `.devcontainer/` or `.editorconfig` set every flag.

## Job map

| Job                 | Runs when        | Local command                                                                                                                                                                            | Budget | Owner of later additions                                |
| ------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------- |
| `changes`           | always           | `tools/ci/changed-paths.sh <base-sha>`                                                                                                                                                   | 5 min  | P0-39                                                   |
| `rust`              | `rust`           | `make rust` (fmt, clippy `-D warnings`, tests, WASM build)                                                                                                                               | 30 min | later tasks                                             |
| `content`           | `rust` or `docs` | `make content` (`sdc check`, `sdc build`, `sdc graph --check`)                                                                                                                           | 20 min | P0-19, P0-20, P0-36 replace the stubs                   |
| `golden`            | `rust`           | `make golden` (`cargo insta test --check`, byte-identity digests); on pull requests also `tools/ci/check-golden-reason.sh`                                                               | 20 min | P0-42; see [golden traces](golden-traces.md)            |
| `web`               | `web`            | `make web` (Prettier, typecheck, ESLint, `node:test`, `sdc build`, site build, WASM build)                                                                                               | 20 min | later tasks                                             |
| `budget-size`       | `web` or `rust`  | `make budget-size` (`sdc build`, site build, WASM build, `pnpm budget:size`; [budgets](budgets.md))                                                                                      | 20 min | P0-41 slice 2 added `budget-perf` (next row)            |
| `budget-perf`       | `web` or `rust`  | `make budget-perf` (site and WASM build, scene lint, idle, heap, simulation run; [budgets](budgets.md))                                                                                  | 25 min | P0-41 slice 2                                           |
| `frame-plan`        | `web` or `rust`  | `node tools/budget/frame-plan.mjs` on the `site-preview` artefact: [which frame rows play](budgets.md#which-rows-play)                                                                   | 10 min | P0-41 slice 13                                          |
| `budget-perf-frame` | `web` or `rust`  | `pnpm budget:perf:frame` on the `site-preview` artefact (the [frame rows](budgets.md#ratchet), some [report only](budgets.md#report-only-rows)), in fourteen [shards](budgets.md#shards) | 25 min | P0-41 slice 4: B1 at 1x goes absolute at 6.5 ms or less |
| `docs`              | `docs` or `plan` | `make plan-check` (when `plan`), `make docs-lint` (when `docs`: Vale, lychee offline)                                                                                                    | 15 min | P0-32 adds Pagefind once the site builds                |
| `ci-lint`           | `lint`           | `make ci-lint` (actionlint, shellcheck, classifier tests)                                                                                                                                | 10 min | P0-50 adds the unsafe-code policy check                 |
| `preview`           | every run        | `tools/preview/build-site.sh preview`                                                                                                                                                    | 20 min | e2e and the frame shards use the artefact               |
| `e2e`               | pull requests    | `pnpm e2e` on the downloaded `site-preview` artefact (Playwright, axe WCAG 2.2 AA, [screenshots](visual-testing.md)), in twelve shards                                                   | 20 min | P0-43 slice 1; local: build, then `pnpm e2e`            |
| `lighthouse`        | pull requests    | `make lighthouse` on the downloaded `site-preview` artefact ([Lighthouse](#lighthouse)); not in `ci-ok` yet                                                                              | 15 min | P0-97                                                   |
| `ci-ok`             | always           | none                                                                                                                                                                                     | 5 min  | the single required status check                        |

**Hidden characters (ASP-58).** The `changes` job also runs `python3 tools/ci/check-chars.py` on every change, whatever paths it touches. It fails on control, bidirectional, zero-width, tag and other format characters in any tracked text file (U+200C and U+200D are allowed only under `lessons/`, `kb/` and `guides/`), and on any file that is not valid UTF-8 unless it is binary by an explicit rule. Every file whose bytes decode is scanned, whatever its name or attributes say, and a NUL byte counts as a control character, so a file cannot hide text by looking binary. Only a file that does not decode is checked against the binary rules: a known binary extension (the two PNGs under `docs/assets/`) or the `binary` attribute in `.gitattributes`, read from the base commit (`origin/main`), so a pull request cannot exempt its own files. `.gitattributes` is a code-owner path. `tools/ci/check-chars.test.sh` runs in `make ci-lint`.

**Required check.** From this workflow, the `main` ruleset ([repository settings](security/repo-settings.md#required-checks), P0-48) requires only `ci-ok`. It fails when any job failed or was cancelled, and passes when a job was skipped only because none of its paths changed. On a pull request, `preview` and `e2e` must pass: a skip of one of them is a failure. The job `preview` runs on each event, because the frame shards use its artefact. When it or `frame-plan` fails, the shards are skipped and `ci-ok` is red. A check that cannot run is a failure, never a skip: `make docs-lint` and `make ci-lint` stop with an error when a tool is missing.

**Frame rows (batch 10 ruling 1).** `budget-perf-frame` is in `ci-ok`. The ten rows of `main` before #387, and 21 full plays at 1x, are a ratchet (the toy lesson at 1x joined by the ruling's amendment, after #192 changed its workload): each fails when its median is more than 20% worse than its baseline in `tools/budget/frame-baseline.json`, which names its hosted runs. The other full plays at 1x, and all full plays at 4x, are [report only](budgets.md#report-only-rows): they have no baseline and no gate. Every row still prints its absolute verdict against budgets.json, and an over-limit row names its owner (#201 (P0-41 slice 4)). The absolute 8 ms at 1x and 16 ms at 4x are manual release checks on the reference machine, beside the 60 fps check. Each lesson at 1x becomes absolute again when P0-41 slice 4 brings its worst frame to 6.5 ms or less. On a pull request, a row does not play when its page, its files and the harness have the bytes that passed on `main` ([which rows play](budgets.md#which-rows-play)). On `main` each row plays. The shards use the one `site-preview` artefact and are balanced by play time ([shards](budgets.md#shards)). Locally, `make budget-perf-frame` builds the site and runs all rows. A failing frame row is never re-run, retried or averaged to get a pass ([budgets](budgets.md#ratchet)). A frame's work does not count the time its thread was off the CPU for more than 1 ms, and the wall-clock figure is printed beside it (ruling of 2026-12-24, [budgets](budgets.md#time-off-the-cpu)).

**E2e shards (P0-94).** The `e2e` job is a matrix of twelve shards. All shards use the one `site-preview` artefact, so the site is built once. Playwright puts each test in one shard only (`--shard`). The shard total comes from the matrix, so an edit of the list cannot leave tests out. Each shard has the full time limit of 20 minutes. `ci-ok` is red if one shard fails, stops at its limit or is cancelled. To run one shard locally: `pnpm e2e --shard=2/12`. If a shard takes more than 10 minutes, add a shard to the list.

### Lighthouse

The `lighthouse` job (P0-97) measures the home page (`/en/`) and lesson B1 with the phone preset of Lighthouse. It uses the Playwright Chromium of the e2e suite and the site from the `site-preview` artefact.

| Category       | Lowest score |
| -------------- | ------------ |
| Performance    | 90           |
| Accessibility  | 100          |
| Best practices | 95           |

The server compresses text files with gzip, as the public host does.

Each score is the median of three runs, each in a new browser. A line changes only by a reviewed edit of `tools/ci/lighthouse-lib.mjs`.

**No data out.** The browser can reach only the loopback address, and the script fails on a request to another origin. The script uses the Node API of Lighthouse, so error reporting does not start. The job has a read-only token and no secret.

**Browser sandbox off.** The script keeps the Playwright default, so the Chromium sandbox is off in this job. This is acceptable for four reasons. The browser loads only the build of the same pull request. It reaches only the loopback address. The runner is discarded after the job. The token is read-only, and the job has no secret.

**Not required yet.** The job is not in `ci-ok`. It enters `ci-ok` after six green hosted runs. A red run does not block a merge, but do not run it again to get a pass.

To run it locally: `tools/preview/build-site.sh preview`, then `make lighthouse`. Set `E2E_CHROMIUM` to use an installed browser.

**Cancellation.** A new push to a pull request cancels the superseded run. Runs on `main` and in the merge queue are never cancelled, so `ci-ok` on `main` reflects every merge.

## Scope wired now and scope owned by later tasks

| P0-39 scope item                           | State                                                                                                                                                                                 | Owner        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| fmt, clippy, tests, WASM target build      | wired (`make rust`)                                                                                                                                                                   | P0-39        |
| `sdc check`, `build`, `graph --check`      | `check` is real (P0-19, [error codes](sdc-errors.md)); `build` compiles guides (P0-70) and not yet lessons; `graph --check` is a stub                                                 | P0-20, P0-36 |
| Prettier, typecheck, ESLint, unit test     | wired (`make web`)                                                                                                                                                                    | P0-39        |
| `pnpm --filter site build`                 | wired; stub until the Astro shell lands                                                                                                                                               | P0-30        |
| `pnpm wasm:build`, `pnpm budget:size`      | wired (P0-16): build the bundles, check parity, and `pnpm budget:size` measures the built site and the bundles against `tools/budget/budgets.json` (job `budget-size`, P0-41 slice 1) | P0-16, P0-41 |
| Golden traces (`cargo insta test --check`) | wired (`make golden`, job `golden`): snapshots, byte-identity script, and a reason in the pull request body for a changed golden ([policy](golden-traces.md))                         | P0-42        |
| e2e (Playwright, axe)                      | wired (job `e2e`, P0-43 slice 1; twelve shards, P0-94; screenshot baselines since slice 2, [visual testing](visual-testing.md)); the Playwright browser cache is deferred             | P0-43        |
| Pagefind index check                       | deferred until the site builds                                                                                                                                                        | P0-32        |

## Toolchain in CI

**Decision record (P0-39 escalate-if, `needs:arch`).** The task prefers running jobs inside the dev container image. That image is not published yet, so the two options were:

- Option A: run jobs with `container:` on the dev container image. Blocked until P0-52 publishes the image to GHCR with a digest.
- Option B: setup steps with the same pins as the dev container, then switch to option A when the image is published.

Option B is in use now and option A is the target. The Solution Architect agent signs off on this record in the review of P0-39; P0-52 carries the switch to `container:` with the image digest.

Pins used by the setup steps:

- Rust: `rust-toolchain.toml` (1.100.1) via the runner's `rustup`.
- Node and pnpm: `.nvmrc` (24.22.3) and `packageManager` (pnpm 10.34.9).
- Vale 3.29.0, lychee 0.24.2 and actionlint 1.7.12: release binaries installed by `tools/ci/install-doc-tools.sh`, each checked against a sha256 pinned in that script.
- shellcheck: the version preinstalled on the `ubuntu-24.04` runner image; pandoc: the Ubuntu 24.04 archive version. Both move with the runner image and are pinned in the dev container.

## Caches

| Cache                             | Key includes                         | Holds                                                       | Saved on        |
| --------------------------------- | ------------------------------------ | ----------------------------------------------------------- | --------------- |
| Cargo (`Swatinem/rust-cache`)     | `Cargo.lock`, toolchain version, job | registry and git dependencies only (`cache-targets: false`) | `main` only     |
| pnpm store (`actions/setup-node`) | `pnpm-lock.yaml`                     | downloaded packages only                                    | on a cache miss |

Caches never hold our own build outputs, so a stale cache cannot hide a failure.

## Security rules for workflows

- Every action is pinned by full commit SHA with the version in a comment. `grep -nE "uses: [^@]+@(v|main|master)" .github/workflows/*.yml` must find nothing.
- `permissions: contents: read` at the top of every workflow. A job that needs more says why in a comment.
- `actions/checkout` runs with `persist-credentials: false`.
- The job `frame-plan` has `actions: read`, to read the passes of `main`. It can write nothing ([budgets](budgets.md#which-rows-play)).
- No `pull_request_target`. No secrets in pull-request jobs.
- Every job sets `timeout-minutes`.

## Deploy and preview (P0-40)

Two workflows build the site with one script, `tools/preview/build-site.sh`, so a preview and a deployment share every input. The script runs `sdc build` first: the site reads the compiled lessons in `target/sdc/lessons` (the toy fixture only when that folder is missing), so a lesson that is published (status `unreviewed` or higher, such as B1) gets its page only from a build that compiled it.

In `preview` mode the script also builds each `packages/site/fixtures/<name>/lessons` folder as a site of its own into `dist/_fixtures/<name>/` (a compiled lesson that uses a feature no published lesson uses yet, such as the schema 1.2 app pane of P1-144), so the e2e job can drive it. The deployment never carries them, and `pnpm csp:check` is run on the main build (`pnpm --filter site build`), not on a preview folder that holds fixture sites. One more site, `cloud-old`, is not a folder in the repository: the script compiles lesson E2 with a day after the limit of the cloud check dates, so the tests can open a page with no verified claim.

| Flow    | Workflow and trigger              | Base path                                                                                 | Output                                            |
| ------- | --------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Preview | `ci.yml` job `preview`, every run | `/` (so it serves from any local port)                                                    | workflow artefact `site-preview`, kept for 7 days |
| Deploy  | `deploy.yml`, push to `main`      | `BASE_PATH` and `SITE_URL` repository variables, else `https://<owner>.github.io/<repo>/` | the `github-pages` environment, through OIDC      |

**Preview.** Open the pull request's `ci` run, download `site-preview`, then serve it:

```sh
gh run download <run-id> -n site-preview -D /tmp/site-preview
tools/preview/serve.sh /tmp/site-preview        # or the downloaded zip; http://127.0.0.1:4321/
```

The preview job has the read-only token of every other pull-request job, no environment and no secret. A pull request from a fork gets the artefact and nothing else: it cannot start a deploy, because `deploy.yml` triggers only on pushes to `main`, and the job that holds `pages: write` and `id-token: write` is in that workflow only. The artefact holds the built `packages/site/dist` and nothing else: pages, hashed assets, `sw.js`, `version.json`, `_headers`, `csp-manifest.json` and `build.json`.

**Deploy.** `deploy.yml` has two jobs. `build` (read-only token) checks out the pushed commit, runs `tools/preview/build-site.sh deploy` and uploads the Pages artefact. `deploy` (the only job with `pages: write` and `id-token: write`, in the `github-pages` environment) publishes it with `actions/deploy-pages`. It checks out no code and runs no repository script. No long-lived token exists. The workflow does not run in the merge queue: it rebuilds the pushed commit from the same script, with the same lockfiles, rather than reusing a merge-queue artefact, because the commit that lands on `main` can differ from the merge-queue commit.

**Rollback.** Re-run the `deploy` workflow of an older commit (Actions, that run, "Re-run all jobs"). The re-run rebuilds that commit, so `build.json` shows its SHA. This works only within about 30 days of the original run, and the next push to `main` deploys over it. A lasting rollback is a revert commit on `main`.

**Deploy record.** `build.json` is generated before the build into `packages/site/public/` (git-ignored), so the CSP manifest lists it: `{"schema":1,"commit":"<40-digit SHA>","build":"<run id>","attempt":"<n>","mode":"preview|deploy","base":"<base path>"}`. In a preview, `commit` is the merge commit that GitHub builds for the pull request, not the head commit of the branch. It holds no secret and no timestamp. `check-dist` fails the build if it is malformed. After a deploy, `curl <site>/build.json` shows what is live.

**Headers.** GitHub Pages cannot set response headers. The portable `_headers` file (P0-51) is generated by the build and ships in the artefact for hosts that can use it.

**One-time owner setup.** In the repository settings, Pages "Build and deployment" source must be "GitHub Actions". The `github-pages` environment should allow deployments from `main` only. Neither is changed by a workflow.

## Reproduce locally

```sh
make verify          # only the checks for paths changed against origin/main (same classifier as CI)
make verify ALL=1    # everything
make docs-lint       # needs vale and lychee (dev container, or tools/ci/install-doc-tools.sh)
make ci-lint         # needs actionlint and shellcheck
```

## Timings

Measured on the first two runs of this workflow (pull request 6, `ubuntu-24.04`).

| Run                                                                                      | Commit    | Wall time | Slowest job   | Cache                                                                                  |
| ---------------------------------------------------------------------------------------- | --------- | --------- | ------------- | -------------------------------------------------------------------------------------- |
| [46499105401](https://github.com/william-atienza/system-design/actions/runs/46499105401) | `5e98e58` | 4m 08s    | `docs` 3m 48s | first run: Cargo and pnpm caches created                                               |
| [46500258063](https://github.com/william-atienza/system-design/actions/runs/46500258063) | `97ee7c8` | 3m 29s    | `docs` 3m 02s | unchanged lockfiles: Cargo cache full match (`rust` job), pnpm store cache hit (`web`) |

In both runs `rust`, `content` and `web` finished in under 30 seconds. Building lychee from source took 2m 30s to 3m 13s of the `docs` job; the job now installs the pinned release binary instead, which removes that time from the critical path.

Deliberate-failure check (draft pull request #8, closed unmerged): a needless `return` in `sim-core` made the `rust` job and `ci-ok` fail in run [46502278468](https://github.com/william-atienza/system-design/actions/runs/46502278468), while every other job passed. Reverting it turned every job green in run [46502862279](https://github.com/william-atienza/system-design/actions/runs/46502862279).
