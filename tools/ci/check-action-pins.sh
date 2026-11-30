#!/usr/bin/env bash
# Fail when a workflow uses an action by tag or branch instead of a full commit SHA,
# when a workflow does not declare top-level permissions, or when a job has no
# timeout-minutes (P0-49, P0-39).
set -euo pipefail
root="${1:-$(git rev-parse --show-toplevel)}" # optional root, used by the tests
status=0
shopt -s nullglob
for f in "$root"/.github/workflows/*.yml "$root"/.github/workflows/*.yaml; do
  rel="${f#"$root"/}"
  while IFS= read -r hit; do
    echo "$rel: action not pinned to a commit SHA: $hit"; status=1
  done < <(grep -nE '^\s*-?\s*uses:\s*[^./][^@]*@' "$f" | grep -vE '@([0-9a-f]{40}|sha256:[0-9a-f]{64})(\s|$)' || true)
  if ! grep -qE '^permissions:' "$f"; then
    echo "$rel: no top-level permissions block"; status=1
  fi
  # Broad grants are never allowed: name each scope (docs/security/supply-chain.md).
  while IFS= read -r hit; do
    echo "$rel: broad permissions grant: $hit"; status=1
  done < <(grep -nE '^\s*permissions:\s*(write-all|read-all)\s*(#.*)?$' "$f" || true)
  # Jobs are the two-space-indented keys under `jobs:`; each needs a timeout-minutes line.
  while IFS= read -r job; do
    echo "$rel: job '$job' has no timeout-minutes"; status=1
  done < <(awk '
    /^jobs:/ { injobs = 1; next }
    injobs && /^[^ #]/ { injobs = 0 }
    injobs && /^  [A-Za-z0-9_-]+:[[:space:]]*(#.*)?$/ { if (job != "" && !t) print job; job = $1; sub(":", "", job); t = 0; next }
    injobs && /^    timeout-minutes:/ { t = 1 }
    injobs && /^    uses:/ { t = 1 } # reusable-workflow calls cannot set a timeout; the callee does
    END { if (job != "" && !t) print job }
  ' "$f")
done
if [[ $status -eq 0 ]]; then echo "all actions pinned by SHA; every workflow declares permissions; every job has a timeout"; fi
exit "$status"
