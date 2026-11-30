#!/usr/bin/env bash
# DCO check (P0-02): every commit in BASE..HEAD, merge commits included, carries a
# `Signed-off-by:` trailer whose email matches the commit's author email.
# Usage: check-dco.sh BASE HEAD
set -euo pipefail
[[ $# -eq 2 ]] || { echo "usage: $0 BASE HEAD" >&2; exit 2; }
base="$1" head="$2"
commits="$(git rev-list "$base..$head")"
[[ -n "$commits" ]] || { echo "no commits in $base..$head"; exit 0; }
status=0
while IFS= read -r sha; do
  author="$(git log -1 --format='%ae' "$sha")"
  signoffs="$(git log -1 --format='%(trailers:key=Signed-off-by,valueonly,unfold)' "$sha")"
  if ! grep -qiF "<$author>" <<<"$signoffs"; then
    echo "::error::${sha:0:12} $(git log -1 --format='%s' "$sha"): no Signed-off-by for the author <$author>. Use git commit -s."
    status=1
  fi
done <<<"$commits"
[[ $status -eq 0 ]] && echo "every commit in $base..$head is signed off by its author"
exit "$status"
