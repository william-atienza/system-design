#!/usr/bin/env bash
# Fail when a workflow uses an action by tag or branch instead of a full commit SHA,
# or when a workflow does not declare top-level permissions (P0-49).
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
status=0
shopt -s nullglob
for f in "$root"/.github/workflows/*.yml "$root"/.github/workflows/*.yaml; do
  rel="${f#"$root"/}"
  while IFS= read -r hit; do
    echo "$rel: action not pinned to a commit SHA: $hit"; status=1
  done < <(grep -nE '^\s*-?\s*uses:\s*[^./][^@]*@' "$f" | grep -vE '@[0-9a-f]{40}(\s|$)' || true)
  if ! grep -qE '^permissions:' "$f"; then
    echo "$rel: no top-level permissions block"; status=1
  fi
done
if [[ $status -eq 0 ]]; then echo "all actions pinned by SHA; every workflow declares permissions"; fi
exit "$status"
