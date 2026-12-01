#!/usr/bin/env bash
# Validate .github/settings/ before it is applied (P0-48, docs/security/repo-settings.md).
# Runs on pull requests (apply-settings.yml `check` job) and in `make ci-lint`. Fails when:
# a file is not valid JSON; a ruleset has bypass actors or is not active; the `main` ruleset lacks
# deletion, force-push, linear-history, signed-commit, squash-only or pull-request rules; a
# required check names no job in .github/workflows/; merge methods other than squash are allowed.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
dir=.github/settings
status=0
fail() { echo "$*"; status=1; }
command -v jq >/dev/null || { echo "jq is not installed"; exit 1; }

for f in "$dir"/repository.json "$dir"/actions.json "$dir"/rulesets/*.json "$dir"/planned/*.json; do
  jq -e . "$f" >/dev/null 2>&1 || fail "$f: not valid JSON"
done
[[ $status -eq 0 ]] || exit 1

jq -e '.allow_squash_merge == true and .allow_merge_commit == false and .allow_rebase_merge == false
  and .security_and_analysis.secret_scanning.status == "enabled"
  and .security_and_analysis.secret_scanning_push_protection.status == "enabled"' \
  "$dir/repository.json" >/dev/null || fail "$dir/repository.json: must allow squash only and enable secret scanning with push protection"

jq -e '.fork_pr_contributor_approval.approval_policy == "all_external_contributors"
  and .workflow.default_workflow_permissions == "read" and .workflow.can_approve_pull_request_reviews == false' \
  "$dir/actions.json" >/dev/null || fail "$dir/actions.json: outside contributors need approval; the default token is read-only and cannot approve"

for f in "$dir"/rulesets/*.json "$dir"/planned/*.json; do
  jq -e '.bypass_actors == [] and .enforcement == "active" and .target == "branch"' "$f" >/dev/null \
    || fail "$f: rulesets are active branch rulesets with no bypass actors"
done

jobs="$(grep -hE '^    name: ' .github/workflows/*.yml | sed -E 's/^    name: //; s/ *#.*$//')"
languages="$(grep -hE '^\s+language: \[' .github/workflows/static-analysis.yml | sed -E 's/.*\[(.*)\].*/\1/' | tr -d ' ' | tr ',' '\n')"
for f in "$dir/rulesets/main.json" "$dir/planned/main.after-P0-75.json"; do
  for rule in deletion non_fast_forward required_linear_history required_signatures pull_request required_status_checks; do
    jq -e --arg r "$rule" 'any(.rules[]; .type == $r)' "$f" >/dev/null || fail "$f: missing rule $rule"
  done
  jq -e '.conditions.ref_name.include == ["~DEFAULT_BRANCH"]' "$f" >/dev/null || fail "$f: must target the default branch"
  jq -e '.rules[] | select(.type == "pull_request") | .parameters.allowed_merge_methods == ["squash"]' "$f" >/dev/null \
    || fail "$f: squash must be the only merge method"
  while IFS= read -r check; do
    if [[ "$check" =~ ^codeql\ \((.+)\)$ ]]; then
      grep -qxF "${BASH_REMATCH[1]}" <<<"$languages" || fail "$f: required check '$check' has no CodeQL matrix language"
    else
      grep -qxF "$check" <<<"$jobs" || fail "$f: required check '$check' is not a job name in .github/workflows/"
    fi
  done < <(jq -r '.rules[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context' "$f")
done
jq -e '(.rules[] | select(.type == "pull_request") | .parameters) as $p
  | $p.required_approving_review_count >= 1 and $p.require_code_owner_review and $p.require_last_push_approval
    and $p.dismiss_stale_reviews_on_push' "$dir/planned/main.after-P0-75.json" >/dev/null \
  || fail "$dir/planned/main.after-P0-75.json: the target ruleset needs one approval, code-owner review, last-push approval and stale-review dismissal"

[[ $status -eq 0 ]] && echo "settings files are valid"
exit "$status"
