#!/usr/bin/env bash
# Tests for check-dependency-issue.sh and check-action-pins.sh (P0-49), in a scratch git repo.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dep="$here/check-dependency-issue.sh"
pins="$here/check-action-pins.sh"
tmp="$(mktemp -d)"
trap 'rm -r -- "$tmp"' EXIT
fail=0
expect() { # description, expected exit code, command...
  local what="$1" want="$2"; shift 2
  local got=0
  "$@" >"$tmp/out" 2>&1 || got=$?
  if [[ "$got" == "$want" ]]; then echo "ok   $what"; else echo "FAIL $what (exit $got, want $want)"; sed 's/^/     /' "$tmp/out"; fail=1; fi
}

repo="$tmp/repo"
git init -q "$repo"
cd "$repo"
git config user.email t@example.invalid
git config user.name t
lock() { # writes a pnpm v9 lockfile with the given package keys
  { echo "lockfileVersion: '9.0'"; echo; echo "packages:"; echo
    for k in "$@"; do echo "  $k:"; echo "    resolution: {integrity: sha512-x}"; echo; done
    echo "snapshots:"; echo
    for k in "$@"; do echo "  $k: {}"; echo; done; } > pnpm-lock.yaml
}
printf '[[package]]\nname = "serde"\nversion = "1.0.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n' > Cargo.lock
lock "'@scope/pkg@1.0.0'" "left-pad@1.0.0"
git add -A && git commit -qm base && base="$(git rev-parse HEAD)"

lock "'@scope/pkg@1.1.0'" "left-pad@1.0.1"
expect "pnpm version bumps (incl. quoted scoped) are not new" 0 env PR_BODY= "$dep" "$base"
lock "'@scope/pkg@1.1.0'" "left-pad@1.0.1" "'@evil/new@0.0.1'"
expect "new quoted scoped pnpm package without issue fails" 1 env PR_BODY= "$dep" "$base"
expect "new pnpm package with linked issue passes" 0 env PR_BODY="Dependency issue: #12" "$dep" "$base"
lock "'@scope/pkg@1.1.0(peer@2.0.0)'" "left-pad@1.0.1"
expect "peer-suffixed snapshot key is not new" 0 env PR_BODY= "$dep" "$base"
lock "'@scope/pkg@1.0.0'" "left-pad@1.0.0"
reg='source = "registry+https://github.com/rust-lang/crates.io-index"'
printf '[[package]]\nname = "serde"\nversion = "1.0.1"\n%s\n' "$reg" > Cargo.lock
expect "cargo version bump is not new" 0 env PR_BODY= "$dep" "$base"
printf '[[package]]\nname = "serde"\nversion = "1.0.1"\n%s\n\n[[package]]\nname = "rand"\nversion = "0.9.0"\n%s\n' "$reg" "$reg" > Cargo.lock
expect "new cargo crate without issue fails" 1 env PR_BODY= "$dep" "$base"
printf '[[package]]\nname = "my-crate"\nversion = "0.0.0"\ndependencies = [\n "serde",\n]\n\n[[package]]\nname = "serde"\nversion = "1.0.1"\n%s\n' "$reg" > Cargo.lock
expect "new workspace crate (no source) needs no issue" 0 env PR_BODY= "$dep" "$base"
printf '[[package]]\nname = "evil"\nversion = "0.1.0"\nsource = "git+https://example.invalid/evil#abc"\n\n[[package]]\nname = "serde"\nversion = "1.0.1"\n%s\n' "$reg" > Cargo.lock
expect "new git crate without issue fails" 1 env PR_BODY= "$dep" "$base"

mkdir -p "$tmp/wf/.github/workflows"
w="$tmp/wf/.github/workflows/w.yml"
good='name: w
on: push
permissions:
  contents: read
jobs:
  build: # the build
    runs-on: ubuntu-24.04
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1'
printf '%s\n' "$good" > "$w"
expect "pinned, scoped, timed workflow passes (job key with comment)" 0 "$pins" "$tmp/wf"
printf '%s\n' "${good/@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1/@v7}" > "$w"
expect "tag-pinned action fails" 1 "$pins" "$tmp/wf"
printf '%s\n' "$good" | sed 's/^permissions:$/permissions: write-all/; /^  contents: read$/d' > "$w"
expect "permissions: write-all fails" 1 "$pins" "$tmp/wf"
sed '/timeout-minutes/d' <<<"$good" > "$w"
expect "job (key with trailing comment) without timeout fails" 1 "$pins" "$tmp/wf"
sed '/^permissions:/d; /^  contents: read$/d' <<<"$good" > "$w"
expect "missing top-level permissions fails" 1 "$pins" "$tmp/wf"

exit "$fail"
