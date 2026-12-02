#!/usr/bin/env bash
# Byte-identity check for goldens (P0-42). A refactor must leave every golden trace byte for byte
# the same. Print one sha256 line per file under lessons/*/golden/, sorted by path, then a final
# digest of that list.
#
#   tools/ci/golden-digest.sh                 print the digests
#   tools/ci/golden-digest.sh --save FILE     write them to FILE (run before the refactor)
#   tools/ci/golden-digest.sh --check FILE    fail with a diff if they differ from FILE (run after)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

digests() {
  local files
  if [[ -n "$(find lessons \( -path 'lessons/*/golden' -o -path 'lessons/*/golden/*' \) -type l)" ]]; then
    echo "golden-digest: a symlink under lessons/*/golden/ is not allowed" >&2; return 1
  fi
  files="$(find lessons -path 'lessons/*/golden/*' -type f | LC_ALL=C sort)"
  [[ -n "$files" ]] || { echo "golden-digest: no golden files found" >&2; return 1; }
  # Hash the working-tree bytes, so an uncommitted change is seen too.
  local list
  list="$(while IFS= read -r f; do sha256sum -- "$f"; done <<<"$files")"
  printf '%s\n' "$list"
  printf 'all  %s\n' "$(printf '%s\n' "$list" | sha256sum | cut -d' ' -f1)"
}

case "${1:-}" in
  "") digests ;;
  --save) digests > "${2:?usage: --save FILE}" ;;
  --check)
    want="${2:?usage: --check FILE}"
    if diff -u -- "$want" <(digests); then echo "golden digests identical"; else
      echo "golden-digest: goldens are not byte-identical to $want" >&2; exit 1; fi ;;
  *) echo "usage: $0 [--save FILE | --check FILE]" >&2; exit 2 ;;
esac
