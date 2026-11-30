#!/usr/bin/env bash
# DCO check (P0-02, CONTRIBUTING.md). Every commit in BASE..HEAD, merge commits included, needs a
# `Signed-off-by:` trailer whose email matches the commit's author email, with two exceptions:
# - Commits listed in EXEMPT_FILE are skipped. The dco workflow lists commits whose GitHub author
#   is dependabot[bot] or github-actions[bot] AND whose signature GitHub verified, from the commits
#   API. GitHub writes and signs those commits, and their sign-off email never matches the author
#   email. Neither the author email nor the login alone is trusted: both can be spoofed.
# - A commit is remediated, without rewriting history, by a later signed-off commit in the range
#   from the same author whose message holds the line
#   `I, <name> <email>, hereby add my Signed-off-by to this commit: <full sha>`.
# Usage: check-dco.sh BASE HEAD [EXEMPT_FILE]
set -euo pipefail
[[ $# -eq 2 || $# -eq 3 ]] || { echo "usage: $0 BASE HEAD [EXEMPT_FILE]" >&2; exit 2; }
base="$(git rev-parse --verify --quiet "${1:-missing}^{commit}")" || { echo "::error::BASE is not a commit: '$1'"; exit 1; }
head="$(git rev-parse --verify --quiet "${2:-missing}^{commit}")" || { echo "::error::HEAD is not a commit: '$2'"; exit 1; }
exempt=""
if [[ $# -eq 3 ]]; then exempt="$(grep -E '^[0-9a-f]{40}$' "$3" || true)"; fi
commits="$(git rev-list "$base..$head")"
[[ -n "$commits" ]] || { echo "::error::no commits in $base..$head"; exit 1; }

signed() { # sha: is it signed off by its own author?
  local author
  author="$(git log -1 --format='%ae' "$1")"
  [[ -n "$author" ]] || return 1
  git log -1 --format='%(trailers:key=Signed-off-by,valueonly,unfold)' "$1" | grep -qiF "<$author>"
}

# Remediations: "<author email lower-case> <sha>" from signed-off commits in the range.
remediated=""
while IFS= read -r sha; do
  signed "$sha" || continue
  author="$(git log -1 --format='%ae' "$sha" | tr '[:upper:]' '[:lower:]')"
  while IFS= read -r target; do
    [[ -n "$target" ]] && remediated+="$author $target"$'\n'
  done < <(git log -1 --format='%B' "$sha" \
    | sed -nE "s/^I, .* <([^>]+)>, hereby add my Signed-off-by to this commit: ([0-9a-f]{40})[[:space:]]*$/\1 \2/p" \
    | awk -v a="$author" 'tolower($1) == a { print $2 }')
done <<<"$commits"

status=0
while IFS= read -r sha; do
  author="$(git log -1 --format='%ae' "$sha")"
  if grep -qxF "$sha" <<<"$exempt"; then
    echo "${sha:0:12}: verified GitHub bot commit, exempt"
    continue
  fi
  if [[ -z "$author" ]]; then
    echo "::error::${sha:0:12}: the commit has no author email"; status=1; continue
  fi
  signed "$sha" && continue
  if grep -qxF "$(tr '[:upper:]' '[:lower:]' <<<"$author") $sha" <<<"$remediated"; then
    echo "${sha:0:12}: signed off by a later remediation commit"
    continue
  fi
  echo "::error::${sha:0:12} $(git log -1 --format='%s' "$sha"): no Signed-off-by for the author <$author>. Add a signed-off remediation commit (CONTRIBUTING.md)."
  status=1
done <<<"$commits"
[[ $status -eq 0 ]] && echo "every commit in $base..$head is signed off by its author"
exit "$status"
