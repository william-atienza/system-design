#!/usr/bin/env bash
# Enforce the unsafe policy (P0-50):
# 1. No `unsafe` block, fn, impl, trait or extern outside files in tools/ci/unsafe-allowlist.txt.
# 2. Every crate root forbids unsafe code, except crates that hold an allow-listed file,
#    whose root must deny it.
# 3. Every `unsafe` block in an allow-listed file has a `// SAFETY:` comment on the line above.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
allow="$(grep -vE '^\s*(#|$)' tools/ci/unsafe-allowlist.txt | cut -d'|' -f1 | sed 's/[[:space:]]*$//')"
status=0

while IFS= read -r hit; do
  file="${hit%%:*}"
  if ! grep -qxF "$file" <<<"$allow"; then
    echo "unsafe outside the allow-list: $hit"; status=1
  fi
done < <(git grep -nE '(^|[^[:alnum:]_"])unsafe[[:space:]]*(\{|fn|impl|trait|extern)' -- 'crates/**/*.rs' || true)

for manifest in crates/*/Cargo.toml; do
  dir="${manifest%/Cargo.toml}"
  lib="$dir/src/lib.rs"; [[ -f "$lib" ]] || lib="$dir/src/main.rs"
  if grep -q "^$dir/" <<<"$allow"; then
    grep -q '^#!\[deny(unsafe_code)\]' "$lib" || { echo "$lib: allow-listed crate must #![deny(unsafe_code)]"; status=1; }
  else
    grep -q '^#!\[forbid(unsafe_code)\]' "$lib" || { echo "$lib: missing #![forbid(unsafe_code)]"; status=1; }
  fi
done

while IFS= read -r file; do
  [[ -f "$file" ]] || continue
  awk -v f="$file" '
    /unsafe[[:space:]]*\{/ && prev !~ /SAFETY:/ { printf "%s:%d: unsafe block without a // SAFETY: comment\n", f, NR; bad = 1 }
    { prev = $0 }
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
done < <(cut -d/ -f1-2 <<<"$allow" | sort -u)

if [[ $status -eq 0 ]]; then echo "unsafe policy holds"; fi
exit "$status"
