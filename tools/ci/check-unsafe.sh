#!/usr/bin/env bash
# Enforce the unsafe policy (P0-50):
# 1. No `unsafe` token, allow/expect(unsafe_code), include! or #[path] in any tracked file under
#    crates/ (any extension) outside the files in tools/ci/unsafe-allowlist.txt.
# 2. Every crate root forbids unsafe code, except crates that hold an allow-listed file,
#    whose root must deny it.
# 3. Every `unsafe` block in an allow-listed file has a SAFETY: comment in the comment block above.
# 4. An allow-listed crate's [lints] copy matches the workspace and denies unsafe_code and
#    undocumented_unsafe_blocks.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
allow="$(grep -vE '^\s*(#|$)' tools/ci/unsafe-allowlist.txt | cut -d'|' -f1 | sed 's/[[:space:]]*$//')"
status=0

# 1. Any `unsafe` token (blocks, fns, impls, traits, extern blocks and unsafe attributes such as
#    #[unsafe(no_mangle)]) and any allow/expect of unsafe_code, outside allow-listed files.
#    Line comments are stripped first, so prose that mentions the word does not count.
code_hits() { # pattern: grep every text file under crates/ with `//` comments (and `#` comments in TOML) removed
  # Every tracked file under crates/, not only *.rs: include! and #[path] can pull in any file.
  git ls-files -z -- 'crates/**' | while IFS= read -r -d '' f; do
    grep -Iq . "$f" 2>/dev/null || continue # skip binary files
    if [[ "$f" == *.toml ]]; then strip='s/(^|[[:space:]])#.*$//'; else strip='s#//.*$##'; fi
    sed -E "$strip" "$f" | grep -nE "$1" | sed "s#^#$f:#" || true
  done
}
while IFS= read -r hit; do
  [[ -z "$hit" ]] && continue
  file="${hit%%:*}"
  if ! grep -qxF "$file" <<<"$allow"; then
    echo "unsafe outside the allow-list: $hit"; status=1
  fi
done < <(code_hits '(^|[^[:alnum:]_])unsafe([^[:alnum:]_]|$)'; code_hits '(allow|expect)[[:space:]]*\([^)]*unsafe_code'
  code_hits '(^|[^[:alnum:]_])include![[:space:]]*\(|#!?[[:space:]]*\[[[:space:]]*path[[:space:]]*=')

for manifest in crates/*/Cargo.toml; do
  dir="${manifest%/Cargo.toml}"
  lib="$dir/src/lib.rs"; [[ -f "$lib" ]] || lib="$dir/src/main.rs"
  if grep -q "^$dir/" <<<"$allow"; then
    grep -q '^#!\[deny(unsafe_code)\]' "$lib" || { echo "$lib: allow-listed crate must #![deny(unsafe_code)]"; status=1; }
  else
    grep -q '^#!\[forbid(unsafe_code)\]' "$lib" || { echo "$lib: missing #![forbid(unsafe_code)]"; status=1; }
  fi
done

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
