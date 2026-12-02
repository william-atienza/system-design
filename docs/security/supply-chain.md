# Supply-chain controls

Owner: P0-49. Plan reference: S8 (Rust dependencies, npm dependencies, Updates, Workflows). These checks run in `.github/workflows/supply-chain.yml` on every pull request, in the merge queue, on pushes to `main` and daily.

## Checks

| Check                                    | Command                                              | Fails when                                                                                                                                     |
| ---------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust licences, sources, bans, advisories | `cargo deny --locked check`                          | a licence is not on the allow-list, a crate comes from a git source or an unknown registry, a wildcard version is used, or an advisory matches |
| Rust advisories                          | `cargo audit --deny warnings`                        | any RustSec advisory, including unmaintained and yanked crates                                                                                 |
| npm advisories                           | `pnpm audit --prod`                                  | an advisory affects a production dependency                                                                                                    |
| Frozen lockfiles                         | `pnpm install --frozen-lockfile`, `cargo … --locked` | `package.json` or `Cargo.toml` changed without its lockfile                                                                                    |
| Dependency review                        | `actions/dependency-review-action`                   | a new or updated package has any known vulnerability, or a licence outside the allow-list                                                      |
| Dependency issue                         | `tools/ci/check-dependency-issue.sh`                 | a pull request adds a package to `Cargo.lock` or `pnpm-lock.yaml` without `Dependency issue: #<n>` in its body                                 |
| Action pins                              | `tools/ci/check-action-pins.sh`                      | a workflow uses an action by tag or branch, lacks a top-level `permissions` block, or has a job without `timeout-minutes`                      |

## Licence allow-list

Permissive licences compatible with MIT, the project's code licence (owner decision 1): MIT, Apache-2.0, Apache-2.0 WITH LLVM-exception, BSD-2-Clause, BSD-3-Clause, ISC, Unicode-3.0 and Zlib. Dependency review also allows 0BSD, BlueOak-1.0.0, CC0-1.0 and Python-2.0, which appear in common npm tooling. An unknown licence fails. An exception is granted per crate or package, with a reason, through a dependency issue.

Exceptions granted:

| Package                                                          | Licence | Reason                                                                                                                                                                                                                | Issue |
| ---------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `lightningcss` 1.33.0 and its `lightningcss-*` platform packages | MPL-2.0 | Vite's CSS transformer, a direct dependency of Vite 8 (Astro, P0-30), also used by the site's build guard to parse emitted CSS. Build time only; never modified, never shipped. The exception names this version only | #81   |
| `axe-core` 4.14.1 and `@axe-core/playwright` 4.14.1              | MPL-2.0 | The accessibility engine and its Playwright binding for the e2e suite (P0-43). Test time only; never modified, never shipped. The exception names these versions only                                                 | #133  |

Exceptions are listed in `allow-dependencies-licenses` of the dependency-review step in `.github/workflows/supply-chain.yml`.

## Sources

Only crates.io and the npm registry are allowed. Git dependencies are denied in `deny.toml`. npm install scripts are off (`ignore-scripts=true` in `.npmrc`); a package that needs one gets an explicit, reviewed allow-list entry.

## Adding a dependency

1. Open a dependency issue with the form: need, licence, maintenance health and the task that needs it.
2. Add `Dependency issue: #<n>` to the pull request body. The `dependency issue` workflow re-runs when the body is edited, so no new push is needed.
3. The product-security gate checks the issue and the lockfile diff. Lockfile changes also need two-key approval.

## Updates

Dependabot (`.github/dependabot.yml`) checks Cargo, npm and GitHub Actions weekly. It groups minor and patch updates and waits a 7-day cooling-off period before proposing a new release. It never auto-merges. Its pull requests carry `gate:security-product`.

A bump that pulls in a new transitive package counts as a new dependency: `check-dependency-issue.sh` fails until the pull request body links a dependency issue, including on Dependabot pull requests. To clear it, open the dependency issue and edit the Dependabot pull request's body to add `Dependency issue: #<n>`; the `edited` trigger re-runs the check, so no push or rebase is needed.

## Daily scan

The scheduled run repeats the Rust and npm checks. On a finding, it opens one issue titled "Supply-chain advisory scan failed" with `needs:security`, or comments on the open one. It never pushes changes. That job is the only one with a write permission (`issues: write`), and a comment says why.

## When an advisory blocks every pull request

`cargo audit --deny warnings` and `pnpm audit --prod` run on every pull request. A new advisory in a package already on `main` turns them red for everyone. To unblock:

1. Open a dependency issue under `gate:security-product` naming the advisory, why it does or does not affect this project, and the fix plan.
2. If a fixed version exists, open the bump pull request. That is the fix; no exception is needed.
3. If no fix exists and the code path is not used, add an exception with the advisory ID, a reason and an expiry date at most 30 days out: `[advisories] ignore = [{ id = "RUSTSEC-...", reason = "... (expires YYYY-MM-DD, issue #n)" }]` in `deny.toml` and the same ID in `.cargo/audit.toml`, or `pnpm.auditConfig.ignoreGhsas` in `package.json`. These are sensitive paths, so the change needs two reviews.
4. The daily scan keeps reporting until the exception is removed. Remove it when the fix ships or the date passes.

## Workflow permissions

Every workflow sets `permissions: contents: read` at the top. A job that needs more declares it on the job, with a comment saying why. `tools/ci/check-action-pins.sh` fails any workflow without a top-level `permissions` block.

## Required status checks

The `main` ruleset ([repository settings](repo-settings.md#required-checks), P0-48) requires these checks from this workflow: `actions pinned and permissions declared`, `cargo deny and cargo audit`, `pnpm audit and frozen lockfile` and `dependency review`, and `dependency issue linked` from `dependency-issue.yml`.

Prerequisite: `dependency review` needs **Dependency graph** turned on in the repository's code security settings (an owner setting). Without it, `actions/dependency-review-action` fails with 403 and the required check stays red. The `dependency issue linked` check is a separate workflow and does not depend on it.

## Tests

`tools/ci/check-dependency-issue.test.sh` runs both enforcement scripts against a scratch repository: pnpm v9 version bumps (quoted, scoped and peer-suffixed keys) and Cargo bumps pass; a new registry or git package without `Dependency issue: #<n>` fails, while a new workspace crate (a `Cargo.lock` entry with no `source`, kept inside `crates/` by `check-unsafe.sh`) needs no issue; a tag-pinned action, `permissions: write-all`, a missing top-level `permissions` block and a job without `timeout-minutes` each fail. `make ci-lint` runs it.
