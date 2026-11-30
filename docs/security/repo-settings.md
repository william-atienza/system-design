# Repository settings

Owner: P0-48. Plan reference: "Merge authority", "Agent identities and token scopes", S8 (Repo and Secrets rows), S9. Settings are code: they live in [`.github/settings/`](../../.github/settings/) and change only through a pull request with two keys. The [`apply-settings`](../../.github/workflows/apply-settings.yml) workflow applies them from `main`. No agent changes a setting by hand (ASP-22).

## What is set

| File                                                                                    | Applies                                                                                                                                                                                                                                            | Why                                           |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| [`repository.json`](../../.github/settings/repository.json)                             | Squash merge only; the pull request title becomes the commit subject and the commit messages, `Signed-off-by` lines included, become its body; head branches deleted on merge; web commits need a sign-off; secret scanning and push protection on | ASP-34, ASP-91 (DCO), ASP-70                  |
| [`actions.json`](../../.github/settings/actions.json)                                   | Workflows from outside contributors wait for approval; the default `GITHUB_TOKEN` is read-only and cannot approve pull requests                                                                                                                    | ASP-84, ASP-80                                |
| [`rulesets/main.json`](../../.github/settings/rulesets/main.json)                       | On the default branch: no deletion, no force push, linear history, signed commits, a pull request for every change, squash only, the required checks below, no bypass actors (administrators included)                                             | ASP-20, ASP-90, ASP-34                        |
| [`rulesets/task-branches.json`](../../.github/settings/rulesets/task-branches.json)     | No force push on `task/**`                                                                                                                                                                                                                         | ASP-27                                        |
| Private vulnerability reporting (no file; the workflow turns it on)                     | Reports arrive as private security advisories                                                                                                                                                                                                      | Owner decision 10                             |
| [`CODEOWNERS`](../../.github/CODEOWNERS)                                                | The sensitive paths of ASP-35 have an owner, so a pull request touching them requests the two-key review                                                                                                                                           | ASP-35                                        |
| [`planned/main.after-P0-75.json`](../../.github/settings/planned/main.after-P0-75.json) | Not applied. The target `main` ruleset once bot accounts exist                                                                                                                                                                                     | See [Interim and target](#interim-and-target) |

### Required checks

Named exactly as the jobs report them. `tools/ci/check-settings.sh` fails if one names no job in `.github/workflows/`. Later tasks add their jobs here.

| Check                                                                 | Workflow                                  |
| --------------------------------------------------------------------- | ----------------------------------------- |
| `ci-ok`                                                               | `ci.yml`                                  |
| `dco`                                                                 | `dco.yml` (commit status on the head SHA) |
| `actions pinned and permissions declared`                             | `supply-chain.yml`                        |
| `cargo deny and cargo audit`                                          | `supply-chain.yml`                        |
| `pnpm audit and frozen lockfile`                                      | `supply-chain.yml`                        |
| `dependency review`                                                   | `supply-chain.yml`                        |
| `dependency issue linked`                                             | `dependency-issue.yml`                    |
| `unsafe policy and suppressions`                                      | `static-analysis.yml`                     |
| `codeql (actions)`, `codeql (javascript-typescript)`, `codeql (rust)` | `static-analysis.yml`                     |

`strict_required_status_checks_policy` is off: a branch need not be up to date with `main` before it merges, because each "update branch" push would void the counted verdicts. The merge queue (P0-75) brings the same guarantee without that cost, by testing the merged result.

### The `dco` check

`dco.yml` uses the safe `pull_request_target` pattern (ASP-82): the workflow file, `check-dco.sh` and `dco-exempt.jq` come from `main`. It checks out the base commit only, fetches the pull request's commits into the object store as data, reads their messages and author fields, and posts the result as the commit status `dco` on the head SHA. Nothing from the pull request is checked out or run. In a merge queue the job is skipped, and a skipped required check passes; confirm that when P0-75 turns the queue on.

A pull request that changes `dco.yml` is checked by the copy on `main`, not its own. The pull request that introduced this pattern (P0-48) therefore had no `dco` run; its sign-offs were checked locally and the output is in its description.

## Interim and target

Until P0-75, every agent works through the owner's account, and GitHub does not let an account approve its own pull request. A rule requiring one approval would therefore block every merge, and no bypass actor is allowed. So the applied ruleset requires a pull request with **zero** approvals, and the two-key rule stays the process rule in [Interim operation](agent-security-policy.md#interim-operation): counted `COMMENT` verdicts on the head SHA. CODEOWNERS names the owner's account for the same reason.

When P0-75 creates the bot accounts, it moves `planned/main.after-P0-75.json` to `rulesets/main.json`, which adds: one approval, code-owner review, approval of the most recent push, and dismissal of stale approvals. It replaces the owner in CODEOWNERS with the Maintainer agent and Application Security Engineer accounts, and adds the merge queue and the `two-key` and `merge-authority` checks (ASP-29, ASP-31, ASP-33).

## How commits are signed

Signed commits are required on `main` (ASP-90). Today every commit is pushed from the owner's account and signed with an SSH signing key registered to it; GitHub shows them as verified. Squash merges made by GitHub are signed by GitHub (`web-flow`). After P0-75, each bot account signs in one of two ways, recorded per account in P0-75: commits created through the API by a GitHub App are signed by GitHub, and a bot that pushes with git signs with its own SSH signing key registered to its account.

## The `apply-settings` workflow

- **Triggers.** A push to `main` that changes `.github/settings/` or the workflow, and manual dispatch. On pull requests only the `check` job runs (`tools/ci/check-settings.sh`), with no environment and no secrets.
- **Guard.** The `apply` job uses the `admin` environment, whose deployment-branch rule allows `main` only. GitHub refuses a run from any other ref before the job starts, so a branch, a pull request or an edited copy of the workflow never reaches the App key.
- **Token.** The job signs a JWT with the App's private key using `openssl` (no third-party action sees the key) and exchanges it for an installation token scoped to this repository with `administration: write`. The token lives at most an hour, is masked, is never printed and is revoked in the last step.
- **Apply and verify.** `tools/ci/apply-settings.sh` patches the repository, sets the Actions permissions, turns on private vulnerability reporting, and creates or updates each ruleset by name. It then reads every setting back and fails unless each value in the files matches the live value. It writes the result to the run summary, which is the evidence the Maintainer agent posts on the issue. A ruleset on the repository that no file declares is reported, not deleted.

## Owner checklist (one time)

The owner does these once; no agent can (ASP-22). Until they are done, `apply-settings` fails at its first step and changes nothing.

1. Create a GitHub App owned by your account, named for example `sda-settings`. Repository permissions: **Administration: Read and write** only (metadata read is added automatically). No webhook. Install it on this repository only.
2. Generate a private key for the App.
3. In this repository's **Settings → Environments**, create `admin`. Under **Deployment branches and tags**, choose **Selected branches and tags** and add `main` only. Leave required reviewers off, or add yourself if you want to approve each run.
4. In `admin`, add the variable `SETTINGS_APP_ID` (the App ID) and the secret `SETTINGS_APP_PRIVATE_KEY` (the whole `.pem` file).
5. Once the P0-48 pull request is merged, run **Actions → apply-settings → Run workflow** on `main`. Later changes to `.github/settings/` apply on merge.

## Verification

Record each result on the P0-48 issue.

| Check                                                                                              | Expected                                                                                                   |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `actionlint .github/workflows/apply-settings.yml`                                                  | clean                                                                                                      |
| Run **apply-settings** by dispatch on a `task/*` branch                                            | the `apply` job is refused by the `admin` environment's branch rule                                        |
| The `apply-settings` run summary on `main`                                                         | every setting "applied and matches"                                                                        |
| `gh api repos/{owner}/{repo}/rulesets/{id}` compared with `rulesets/main.json`                     | the same values (the run summary shows this comparison; attach it)                                         |
| `git push origin HEAD:main` from any session                                                       | rejected by the ruleset                                                                                    |
| A pull request with an unsigned commit                                                             | merge blocked (if GitHub allows the squash because it signs the result, record that and raise it in P0-75) |
| A pull request touching `.github/`                                                                 | CODEOWNERS requests review                                                                                 |
| Push a commit with a test credential pattern (a provider's documented example) to a scratch branch | push protection blocks it                                                                                  |

If the repository's plan lacks rulesets, push protection or the merge queue, label the issue `needs:supervisor` with the options. Public repositories have all three.
