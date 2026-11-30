#!/usr/bin/env bash
# Enforce the unsafe policy (P0-50):
# 1. No `unsafe` token or allow/expect(unsafe_code) in any tracked file under crates/ (any
#    extension) outside the files in tools/ci/unsafe-allowlist.txt, and no `include` or `path =`
#    in any .rs file at all (tools/ci/unsafe-scan.pl).
# 2. Every workspace member is in crates/, path dependencies stay in crates/, build scripts and
#    proc macros need an allow-list entry, and every target root forbids unsafe code (an
#    allow-listed crate's roots deny it).
# 3. Every `unsafe` block in an allow-listed file has a SAFETY: comment in the comment block above.
# 4. An allow-listed crate's [lints] copy matches the workspace and denies unsafe_code and
#    undocumented_unsafe_blocks.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
allow="$(grep -vE '^\s*(#|$)' tools/ci/unsafe-allowlist.txt | cut -d'|' -f1 | sed 's/[[:space:]]*$//')"
status=0

# 1. Token scan of every tracked file under crates/ (any extension: a file can be compiled in from
#    anywhere). tools/ci/unsafe-scan.pl reports the `unsafe` token (blocks, fns, impls, traits,
#    extern blocks, attributes such as #[unsafe(no_mangle)]) and any allow/expect of unsafe_code,
#    which only an allow-listed file may hold, and, in .rs files, the identifier `include` and any
#    `path =`, which no file may hold. Comments are stripped first, failing closed.
while IFS= read -r hit; do
  [[ -z "$hit" ]] && continue
  file="${hit%%:*}"
  rule="$(cut -d: -f3 <<<"$hit")"
  if [[ "$rule" == include || "$rule" == path-attr ]]; then
    echo "include!/path attribute (can compile in code from outside the scan): $hit"; status=1
  elif ! grep -qxF "$file" <<<"$allow"; then
    echo "unsafe outside the allow-list: $hit"; status=1
  fi
done < <(git ls-files -z -- 'crates/**' | xargs -0 -r perl tools/ci/unsafe-scan.pl || echo "scan:0:scan-failed: unsafe-scan.pl failed")

# 2. Workspace shape, from cargo metadata (so `members`, `[lib] path` and auto-discovered targets
#    cannot hide a crate root): every member lives in crates/<name>/; every path dependency points
#    into crates/; no build script or proc-macro target unless its file is allow-listed; and every
#    lib, bin, test, bench and example root forbids unsafe code (an allow-listed crate denies it).
if ! meta="$(cargo metadata --no-deps --format-version 1 2>/dev/null)"; then
  echo "cargo metadata failed: cannot check workspace members"; status=1; meta='{"packages":[]}'
fi
while IFS=$'\t' read -r kind pkg path; do
  rel="${path#"$root"/}"
  case "$kind" in
    member)
      [[ "$rel" =~ ^crates/[^/]+/Cargo.toml$ ]] || { echo "$rel: workspace member outside crates/<name>/"; status=1; } ;;
    pathdep)
      [[ "$rel" =~ ^crates/[^/]+$ ]] || { echo "$pkg: path dependency outside crates/: $path"; status=1; } ;;
    lib | bin | test | bench | example)
      crate_dir="$(cut -d/ -f1-2 <<<"$rel")"
      if grep -q "^$crate_dir/" <<<"$allow"; then
        grep -q '^#!\[deny(unsafe_code)\]' "$rel" || { echo "$rel: allow-listed crate must #![deny(unsafe_code)]"; status=1; }
      else
        grep -q '^#!\[forbid(unsafe_code)\]' "$rel" || { echo "$rel: missing #![forbid(unsafe_code)]"; status=1; }
      fi ;;
    *)
      grep -qxF "$rel" <<<"$allow" || { echo "$rel: $kind target in $pkg needs an allow-list entry and review"; status=1; } ;;
  esac
done < <(jq -r '.packages[] | .name as $n
  | ["member", $n, .manifest_path],
    (.dependencies[] | select(.path) | ["pathdep", $n, .path]),
    (.targets[] | [(.kind | join(",")), $n, .src_path])
  | @tsv' <<<"$meta")

# 3. Every unsafe block in an allow-listed file is preceded by a comment block that contains
#    `SAFETY:` (the contiguous `//` lines directly above it, as clippy::undocumented_unsafe_blocks reads it).
while IFS= read -r file; do
  [[ -f "$file" ]] || continue
  awk -v f="$file" '
    /^[[:space:]]*\/\// { block = block $0 "\n"; next }
    /unsafe[[:space:]]*\{/ && block !~ /SAFETY:/ { printf "%s:%d: unsafe block without a // SAFETY: comment\n", f, NR; bad = 1 }
    { block = "" }
    END { exit bad }' "$file" || status=1
done <<<"$allow"

# 4. An allow-listed crate copies the workspace lints (it cannot inherit them); the copy
#    may differ only in unsafe_code and undocumented_unsafe_blocks.
lint_lines() { # file table-prefix: the lint lines of [<prefix>lints.rust] and [<prefix>lints.clippy]
  awk -v p="$2" '
    /^\[/ { on = ($0 == "[" p "lints.rust]" || $0 == "[" p "lints.clippy]") ; next }
    on && /^[a-z_]+ *=/ && !/^(unsafe_code|undocumented_unsafe_blocks) *=/ { print }
  ' "$1" | sort
}
want="$(lint_lines Cargo.toml workspace.)"
while IFS= read -r dir; do
  if [[ "$(lint_lines "$dir/Cargo.toml" "")" != "$want" ]]; then
    echo "$dir/Cargo.toml: [lints] copy differs from [workspace.lints] (only unsafe_code may change):"
    diff <(echo "$want") <(lint_lines "$dir/Cargo.toml" "") || true
    status=1
  fi
  for lint in 'unsafe_code = "deny"' 'undocumented_unsafe_blocks = "deny"'; do
    grep -qxF "$lint" "$dir/Cargo.toml" || { echo "$dir/Cargo.toml: must set $lint"; status=1; }
  done
done < <(cut -d/ -f1-2 <<<"$allow" | sort -u)

if [[ $status -eq 0 ]]; then echo "unsafe policy holds"; fi
exit "$status"
