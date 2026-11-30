#!/usr/bin/env bash
# DCO check (P0-02, CONTRIBUTING.md). Every commit in the range, merge commits included, needs a
# `Signed-off-by:` trailer whose email matches the commit's author email, with two exceptions:
# - Commits listed in EXEMPT_FILE are skipped. The dco workflow builds it with
#   tools/ci/dco-exempt.jq from the commits API: commits GitHub itself wrote and signed for
#   dependabot[bot] or github-actions[bot] in a pull request opened by that bot. Their sign-off
#   email never matches the author email. No field a contributor controls is enough on its own.
# - A commit is remediated, without rewriting history, by a later signed-off commit in the range
#   from the same author whose message holds the line
#   `I, <name> <email>, hereby add my Signed-off-by to this commit: <full sha>`.
#
# Two modes read the same fields (author email and full message) and share every rule below:
#   check-dco.sh BASE HEAD [EXEMPT_FILE]          commits in BASE..HEAD of the local repository
#   check-dco.sh --api COMMITS_JSON [EXEMPT_FILE] a pull request's commits from the REST API
#                                                 (repos/{o}/{r}/pulls/{n}/commits, pages joined)
# The dco workflow uses --api, so nothing from the pull request reaches the runner's git store.
# The API lists at most 250 commits, so --api fails closed at 250 or more.
set -euo pipefail
usage() { echo "usage: $0 BASE HEAD [EXEMPT_FILE] | $0 --api COMMITS_JSON [EXEMPT_FILE]" >&2; exit 2; }
mode=git
if [[ "${1:-}" == --api ]]; then
  mode=api; shift
  [[ $# -eq 1 || $# -eq 2 ]] || usage
  api_file="$1"; shift
  jq -e 'type == "array" and all(.[]; (.sha | type == "string" and test("^[0-9a-f]{40}$")))' "$api_file" >/dev/null 2>&1 \
    || { echo "::error::COMMITS_JSON is not a list of commits from the API"; exit 1; }
  count="$(jq 'length' "$api_file")"
  ((count < 250)) || { echo "::error::$count commits: the API lists at most 250, so the check cannot see them all. Split the pull request."; exit 1; }
  commits="$(jq -r '.[].sha' "$api_file")"
  range="the pull request"
else
  [[ $# -eq 2 || $# -eq 3 ]] || usage
  base="$(git rev-parse --verify --quiet "${1:-missing}^{commit}")" || { echo "::error::BASE is not a commit: '$1'"; exit 1; }
  head="$(git rev-parse --verify --quiet "${2:-missing}^{commit}")" || { echo "::error::HEAD is not a commit: '$2'"; exit 1; }
  shift 2
  commits="$(git rev-list "$base..$head")"
  range="$base..$head"
fi
exempt=""
if [[ $# -eq 1 ]]; then exempt="$(grep -E '^[0-9a-f]{40}$' "$1" || true)"; fi
[[ -n "$commits" ]] || { echo "::error::no commits in $range"; exit 1; }

author_of() { # sha -> author email
  if [[ $mode == api ]]; then jq -r --arg s "$1" '.[] | select(.sha == $s) | .commit.author.email // ""' "$api_file"
  else git log -1 --format='%ae' "$1"; fi
}
message_of() { # sha -> full message
  if [[ $mode == api ]]; then jq -r --arg s "$1" '.[] | select(.sha == $s) | .commit.message // ""' "$api_file"
  else git log -1 --format='%B' "$1"; fi
}
signed() { # sha: is it signed off by its own author?
  local author
  author="$(author_of "$1")"
  [[ -n "$author" ]] || return 1
  message_of "$1" | git interpret-trailers --parse \
    | sed -nE 's/^[Ss]igned-[Oo]ff-[Bb]y:[[:space:]]*//p' | grep -qiF "<$author>"
}

# Remediations: "<author email lower-case> <sha>" from signed-off commits in the range.
remediated=""
while IFS= read -r sha; do
  signed "$sha" || continue
  author="$(author_of "$sha" | tr '[:upper:]' '[:lower:]')"
  while IFS= read -r target; do
    [[ -n "$target" ]] && remediated+="$author $target"$'\n'
  done < <(message_of "$sha" \
    | sed -nE "s/^I, [^<]+ <([^>]+)>, hereby add my Signed-off-by to this commit: ([0-9a-f]{40})[[:space:]]*$/\1 \2/p" \
    | awk -v a="$author" 'tolower($1) == a { print $2 }')
done <<<"$commits"

status=0
while IFS= read -r sha; do
  author="$(author_of "$sha")"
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
  echo "::error::${sha:0:12} $(message_of "$sha" | head -n1): no Signed-off-by for the author <$author>. Add a signed-off remediation commit (CONTRIBUTING.md)."
  status=1
done <<<"$commits"
[[ $status -eq 0 ]] && echo "every commit in $range is signed off by its author"
exit "$status"
