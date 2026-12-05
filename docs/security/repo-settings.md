# Repository settings

Owner: P0-48. Plan reference: "Merge authority", "Agent identities and token scopes", S8 (Repo and Secrets rows), S9. Settings are code: they live in [`.github/settings/`](../../.github/settings/) and change only through a pull request with two keys. The [`apply-settings`](../../.github/workflows/apply-settings.yml) workflow applies them from `main`. No agent changes a setting by hand (ASP-22).

## What is set

| File                                                                                    | Applies                                                                                                                                                                                                                                                                                                                                 | Why                                           |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| [`repository.json`](../../.github/settings/repository.json)                             | Squash merge only; the pull request title becomes the commit subject and the commit messages, `Signed-off-by` lines included, become its body; head branches deleted on merge; the "Update branch" button off (it makes an unsigned merge commit, CONTRIBUTING.md); web commits need a sign-off; secret scanning and push protection on | ASP-34, ASP-91 (DCO), ASP-70                  |
| [`actions.json`](../../.github/settings/actions.json)                                   | Workflows from outside contributors wait for approval; the default `GITHUB_TOKEN` is read-only and cannot approve pull requests                                                                                                                                                                                                         | ASP-84, ASP-80                                |
| [`rulesets/main.json`](../../.github/settings/rulesets/main.json)                       | On the default branch: no deletion, no force push, linear history, signed commits, a pull request for every change, squash only, the required checks below, no bypass actors (administrators included)                                                                                                                                  | ASP-20, ASP-90, ASP-34                        |
| [`rulesets/task-branches.json`](../../.github/settings/rulesets/task-branches.json)     | No force push on `task/**`                                                                                                                                                                                                                                                                                                              | ASP-27                                        |
| Private vulnerability reporting (no file; the workflow turns it on)                     | Reports arrive as private security advisories                                                                                                                                                                                                                                                                                           | Owner decision 10                             |
| [`CODEOWNERS`](../../.github/CODEOWNERS)                                                | The sensitive paths of ASP-35 have an owner, so a pull request touching them requests the two-key review                                                                                                                                                                                                                                | ASP-35                                        |
| [`planned/main.after-P0-75.json`](../../.github/settings/planned/main.after-P0-75.json) | Not applied. The target `main` ruleset once bot accounts exist                                                                                                                                                                                                                                                                          | See [Interim and target](#interim-and-target) |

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

`dco.yml` uses the safe `workflow_run` pattern (ASP-82). It starts when a `ci` run is requested for a pull request. GitHub always runs a `workflow_run` workflow from the default branch, so the workflow file, `check-dco.sh` and `dco-exempt.jq` come from `main`. The job checks out `main` only and finds the pull request for the head SHA through the REST API. It trusts the event's pull request number only if that pull request has the head SHA. A fork's pull request is not in the event, so the job finds it through `commits/{sha}/pulls`. It reads each commit's message and author email from the API as data (`check-dco.sh --api`). It posts the result as the commit status `dco` on the head SHA, and `failure` if no open pull request has that head. Nothing from the pull request is checked out, fetched or run. The workflow used `pull_request_target` until GitHub began to block that trigger in public repositories by default (2026-12-02). A retarget does not start `ci`. After a retarget, re-run the `dco` run for the head SHA, which reads the commit list again. The API lists at most 250 commits, so a larger pull request fails closed and must be split. `check-dco.test.sh` runs every case in both modes, so the API mode and the local git mode give the same verdicts. In a merge queue the job is skipped, and a skipped required check passes; confirm that when P0-75 turns the queue on.

A pull request that changes `dco.yml` is checked by the copy on `main`, not its own. So the pull request that introduced this pattern (P0-48) had no `dco` run, nor did the one that moved it to `workflow_run`. Their sign-offs were checked by hand, and the output is in their descriptions.

**Forged `dco` status (issue #21).** `rulesets/main.json` requires the context `dco` but names no app, and the statuses API accepts any SHA in the repository. So a workflow on a same-repository branch (an injected or faulty agent session) can post `dco: success` on the head of a different pull request, and a review of that pull request's diff would not show it. A job named `dco` in a branch workflow would match the required context in the same way, so turning `dco` into a check run does not fix it. Fork pull requests get a read-only token and cannot do this. The planned `two-key` and `merge-authority` checks have the same weakness while `github-actions` posts them. No ruleset is applied on `main` yet (P0-48 is not Done), so today the required `dco` context gates nothing, and the interim recompute below is the only DCO enforcement at merge.

- **Interim control (until P0-75).** The merging session does not trust the `dco` status. It recomputes the result with `check-dco.sh --api` from a clean checkout of `main` on the exact head SHA, and checks who posted the status ([Interim operation](agent-security-policy.md#interim-operation)). It builds the exempt list from the API commits with `jq -r --arg pr_author <PR author login> -f tools/ci/dco-exempt.jq`, and confirms that the head SHA is among the pull request's commits, as `dco.yml` does. A status forged from a branch workflow is also created by `github-actions[bot]`, so the creator check catches only statuses from other identities; the recompute is the real control.
- **Durable control (P0-75).** A gate GitHub App, installed on this repository only, posts the gate statuses. It needs commit statuses write, pull requests read and metadata read. Its key lives in an environment that allows `main` only, so a branch workflow cannot speak as the App. `planned/main.after-P0-75.json` then pins `dco`, `two-key` and `merge-authority` to the App with `integration_id`, applied through `apply-settings` with two keys. `merge-authority` also recomputes `dco` on the head SHA rather than trusting the status. The owner creates the App and stores its App ID and private key (one time).
- **Done when.** A forged `dco: success` posted from a scratch branch does not satisfy the merge gate, a `workflow_run` run (which runs from `main`) can read the `main`-only environment, and a branch run cannot.

## Interim and target

Until P0-75, every agent works through the owner's account, and GitHub does not let an account approve its own pull request. A rule requiring one approval would therefore block every merge, and no bypass actor is allowed. So `rulesets/main.json` requires a pull request with **zero** approvals (not yet applied; see P0-48), and the two-key rule stays the process rule in [Interim operation](agent-security-policy.md#interim-operation): counted `COMMENT` verdicts on the head SHA. CODEOWNERS names the owner's account for the same reason.

When P0-75 creates the bot accounts, it moves `planned/main.after-P0-75.json` to `rulesets/main.json`, which adds: one approval, code-owner review, approval of the most recent push, and dismissal of stale approvals. It replaces the owner in CODEOWNERS with the Maintainer agent and Application Security Engineer accounts, and adds the merge queue and the `two-key` and `merge-authority` checks (ASP-29, ASP-31, ASP-33).

## How commits are signed

Signed commits are required on `main` (ASP-90). Today every commit is pushed from the owner's account and signed with an SSH signing key registered to it; GitHub shows them as verified. Squash merges made by GitHub are signed by GitHub (`web-flow`). After P0-75, each bot account signs in one of two ways, recorded per account in P0-75: commits created through the API by a GitHub App are signed by GitHub, and a bot that pushes with git signs with its own SSH signing key registered to its account.

## The `apply-settings` workflow

- **Triggers.** A push to `main` that changes `.github/settings/` or the workflow, and manual dispatch. On pull requests only the `check` job runs (`tools/ci/check-settings.sh`), with no environment and no secrets.
- **Guard.** The `apply` job uses the `admin` environment, whose deployment-branch rule allows `main` only. GitHub refuses a run from any other ref before the job starts, so a branch, a pull request or an edited copy of the workflow never reaches the App key.
- **Token.** The job signs a JWT with the App's private key using `openssl` (no third-party action sees the key) and exchanges it for an installation token scoped to this repository with `administration: write`, for a dry run too, because a read-only token is not shown a ruleset's `bypass_actors` and every dry run would report false drift. The token lives at most an hour, is masked, is never printed and is revoked in the last step.
- **Dry run and drift check.** `apply-settings.sh --dry-run` sends no write request: it reads every live value and reports what applying would change, and fails if anything differs. The workflow runs it every Monday at 06:17 UTC as a drift check, and a manual dispatch is a dry run unless `dry_run` is unticked. A failed drift check means someone changed a setting by hand; the Maintainer agent opens an issue with the run summary. `apply-settings.test.sh` checks, against a stub `gh`, that a dry run writes nothing.
- **Apply and verify.** `tools/ci/apply-settings.sh` patches the repository, sets the Actions permissions, turns on private vulnerability reporting, and creates or updates each ruleset by name. It then reads every setting back and fails unless each value in the files matches the live value. It writes the result to the run summary, which is the evidence the Maintainer agent posts on the issue. A ruleset on the repository that no file declares is reported, not deleted.

## Rollback (break glass)

If an applied ruleset blocks every merge, for example a required check that no job reports, nothing an agent can do will unblock it, because the ruleset has no bypass actor. The owner, as the repository administrator, does this:

1. In **Settings → Rules → Rulesets**, open the ruleset and set **Enforcement status** to **Disabled**, then save. From a terminal the same is `gh api -X PUT repos/{owner}/{repo}/rulesets/{id} -f enforcement=disabled`; the ID is in the last apply-settings run summary. Disable it rather than delete it, so its history stays.
2. Merge the fix to `.github/settings/` through a normal pull request. It still needs the two keys, which is a process rule, not a ruleset rule.
3. The merge runs apply-settings, which sets the ruleset back to `active` from the file and verifies it. Record the incident on the P0-48 issue.

If the App's private key is leaked, the owner first suspends the App's installation on this repository (**Settings → GitHub Apps → Configure → Suspend**): that stops every installation token already minted from the key, which would otherwise stay valid for up to an hour. Then, in the App's settings, the owner deletes the key under **Private keys**, generates a new one, replaces the `SETTINGS_APP_PRIVATE_KEY` secret in the `admin` environment, and unsuspends the installation. If the key is only lost, not leaked, skip the suspension. If the App itself is gone, the owner repeats steps 1 to 4 of the checklist below and updates `SETTINGS_APP_ID`. The settings already on the repository stay in force meanwhile; only applying and the drift check stop.

After a leak, once the new key is in place, the owner also checks the audit log (**Settings → Audit log**, or the organization's) for changes made with the old key between the leak and the suspension: ruleset, repository, Actions-permission and App changes, filtered by the App's name. Then run **apply-settings** as a dry run (the workflow with `dry_run` ticked, or `tools/ci/apply-settings.sh --dry-run`): it reports every live setting that differs from the files, and an attacker's change to a ruleset or a setting shows up as drift. Fix real drift by applying the files, and record what the audit log showed in the incident issue.

A wrong `repository.json` or `actions.json` value is fixed the same way, by a pull request; the owner can also change it by hand in **Settings**, and the next drift check reports the difference until the files agree.

The owner rehearses the rollback once, as part of the verification below, because no agent holds the admin token: create a throwaway ruleset that targets only `refs/heads/scratch/**`, disable it with the command in step 1, set it back to `active` the same way, check that each state shows in **Settings → Rules**, then delete it. Until that is recorded on the P0-48 issue, the rollback is documented but not rehearsed.

## When your pull request is blocked

| What you see                                    | Why                                                                                                     | What to do                                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `dco` failing                                   | A commit has no `Signed-off-by` for its author                                                          | Add a signed-off remediation commit (CONTRIBUTING.md). Never force-push.                                        |
| `dco` missing ("Expected — Waiting for status") | The check did not run for this head, for example a pull request opened before the `workflow_run` switch | Push a new commit, or re-run the `dco` run for the head SHA                                                     |
| A workflow waits for approval                   | You are an outside contributor (`actions.json`)                                                         | The Maintainer agent reads the diff and approves the run; workflows never run with secrets on your pull request |
| `dependency issue linked` failing               | A new dependency has no linked issue (P0-49)                                                            | Open a dependency issue and put `Dependency issue: #N` in the body                                              |
| Every check green, but nobody merges            | The ruleset needs no approval, but the process needs two counted verdicts on the head SHA               | Wait for the reviewers; see [Interim operation](agent-security-policy.md#interim-operation)                     |
| Unsigned commit                                 | `main` requires signed commits                                                                          | Sign your commits, or let the squash merge (signed by GitHub) carry them                                        |

## Owner checklist (one time)

The owner does these once; no agent can (ASP-22). Until they are done, `apply-settings` fails at its first step and changes nothing.

1. Create a GitHub App owned by your account, named for example `sda-settings`. Repository permissions: **Administration: Read and write** only (metadata read is added automatically). No webhook. Install it on this repository only.
2. Generate a private key for the App.
3. In this repository's **Settings → Environments**, create `admin`. Under **Deployment branches and tags**, choose **Selected branches and tags** and add `main` only. Leave required reviewers off, or add yourself if you want to approve each run.
4. In `admin`, add the variable `SETTINGS_APP_ID` (the App ID) and the secret `SETTINGS_APP_PRIVATE_KEY` (the whole `.pem` file).
5. Once the P0-48 pull request is merged, run **Actions → apply-settings → Run workflow** on `main` with `dry_run` ticked (the default), and read the run summary: it lists every setting that would change. Then run it again with `dry_run` unticked to apply. Later changes to `.github/settings/` apply on merge.

## Verification

Record each result on the P0-48 issue.

| Check                                                                                                        | Expected                                                                                                   |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `actionlint .github/workflows/apply-settings.yml`                                                            | clean                                                                                                      |
| Run **apply-settings** by dispatch on `main` with `dry_run` ticked, before the first apply                   | the summary lists the changes; nothing changed on the repository                                           |
| Rollback rehearsal on a ruleset that targets `refs/heads/scratch/**` (see [Rollback](#rollback-break-glass)) | disabled and re-enabled as described; then deleted                                                         |
| Run **apply-settings** by dispatch on a `task/*` branch                                                      | the `apply` job is refused by the `admin` environment's branch rule                                        |
| The `apply-settings` run summary on `main`                                                                   | every setting "applied and matches"                                                                        |
| `gh api repos/{owner}/{repo}/rulesets/{id}` compared with `rulesets/main.json`                               | the same values (the run summary shows this comparison; attach it)                                         |
| `git push origin HEAD:main` from any session                                                                 | rejected by the ruleset                                                                                    |
| A pull request with an unsigned commit                                                                       | merge blocked (if GitHub allows the squash because it signs the result, record that and raise it in P0-75) |
| A pull request touching `.github/`                                                                           | CODEOWNERS requests review                                                                                 |
| Push a commit with a test credential pattern (a provider's documented example) to a scratch branch           | push protection blocks it                                                                                  |

If the repository's plan lacks rulesets, push protection or the merge queue, label the issue `needs:supervisor` with the options. Public repositories have all three.
