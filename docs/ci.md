# Continuous integration

Workflow: `.github/workflows/ci.yml` (P0-39). It runs on every pull request, in the merge queue and on pushes to `main`. Each job runs a `make` target, so an agent reproduces any job locally with the same command.

## Job map

| Job       | Runs when these paths change                           | Local command                                                  | Owner of later additions                 |
| --------- | ------------------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------- |
| `changes` | always                                                 | `tools/ci/changed-paths.sh <base-sha>`                         | P0-39                                    |
| `rust`    | `crates/`, Cargo files, Rust configs, content folders  | `make rust` (fmt, clippy `-D warnings`, tests, WASM build)     | P0-41 adds size budgets                  |
| `content` | as `rust`, plus docs                                   | `make content` (`sdc check`, `sdc build`, `sdc graph --check`) | P0-19, P0-20, P0-36 replace the stubs    |
| `web`     | `packages/`, pnpm and TypeScript configs               | `make web` (Prettier, typecheck, ESLint, `node:test`)          | P0-43 adds e2e, visual and accessibility |
| `docs`    | Markdown, `docs/`, plan tools, Vale and lychee configs | `make plan-check` then `make docs-lint` (Vale, lychee offline) | P0-32 adds Pagefind once the site builds |
| `ci-ok`   | always                                                 | none                                                           | the single required status check         |

Changes to `Makefile`, `.github/workflows/`, `tools/ci/` or `.devcontainer/` run every job.

**Required check.** Branch protection (P0-48) requires only `ci-ok`. It fails when any job failed or was cancelled, and passes when a job was skipped only because none of its paths changed. A check that cannot run is a failure, never a skip.

## Toolchain in CI

The plan prefers running jobs inside the dev container image. That image is not published yet, so CI uses setup steps with the same pins instead (the fallback named in P0-39):

- Rust: `rust-toolchain.toml` (1.100.1) via the runner's `rustup`.
- Node and pnpm: `.nvmrc` (24.22.3) and `packageManager` (pnpm 10.34.9).
- Vale 3.29.0 and lychee 0.24.2: `tools/ci/install-doc-tools.sh` (Vale checked against its release checksum file; lychee built with `cargo install --locked`).

When P0-81 or a later task publishes the dev container image, switch the jobs to `container:` with the image digest.

## Caches

| Cache                             | Key includes                         | Holds                                                       |
| --------------------------------- | ------------------------------------ | ----------------------------------------------------------- |
| Cargo (`Swatinem/rust-cache`)     | `Cargo.lock`, toolchain version, job | registry and git dependencies only (`cache-targets: false`) |
| pnpm store (`actions/setup-node`) | `pnpm-lock.yaml`                     | downloaded packages only                                    |

Caches never hold our own build outputs, so a stale cache cannot hide a failure.

## Security rules for workflows

- Every action is pinned by full commit SHA with the version in a comment. `grep -nE "uses: [^@]+@(v|main|master)" .github/workflows/*.yml` must find nothing.
- `permissions: contents: read` at the top of every workflow. A job that needs more says why in a comment.
- `actions/checkout` runs with `persist-credentials: false`.
- No `pull_request_target`. No secrets in pull-request jobs.

## Reproduce locally

```sh
make verify          # only the checks for paths changed against origin/main
make verify ALL=1    # everything that make verify can run
make docs-lint       # needs vale and lychee (in the dev container)
actionlint && shellcheck tools/ci/*.sh
```

## Timings

Wall time and cache-hit rates are recorded here after the first runs on GitHub.
