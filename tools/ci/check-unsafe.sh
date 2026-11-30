#!/usr/bin/env bash
# Enforce the unsafe policy (P0-50, docs/security/unsafe-policy.md). The compiler does the real
# work: only the shim crate is not forbid(unsafe_code). This script guards the shape around it:
# 1. No symlinks, binary or non-UTF-8 files under crates/; no `unsafe` token or
#    allow/expect(unsafe_code) outside tools/ci/unsafe-allowlist.txt; no `include` or `path =`
#    in the shim crate (tools/ci/unsafe-scan.pl).
# 2. Every workspace member and target file is in crates/<name>/, every member but the shim
#    inherits the workspace lints, path dependencies stay in crates/, there are no build scripts
#    or proc macros, and every target root forbids unsafe
#    code (the allow-listed crate's roots deny it, and its library root is src/lib.rs).
# 3. Every `unsafe` block in an allow-listed file has a SAFETY: comment in the comment block above.
# 4. An allow-listed crate's [lints] copy matches the workspace and denies unsafe_code and
#    undocumented_unsafe_blocks.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
allow="$(grep -vE '^\s*(#|$)' tools/ci/unsafe-allowlist.txt | cut -d'|' -f1 | sed 's/[[:space:]]*$//')"
status=0

# The compiler is the control: every crate root except the shim crate's forbids unsafe code, so
# rustc rejects it after expansion whatever include!, #[path], symlink or encoding trick is used.
# The checks below are a cheap, fail-closed guard around that, and around the one shim crate.

# 1. Files under crates/: no symlinks (git lists the link, not the files behind it), and a token
#    scan of every tracked or untracked-but-not-ignored file (tools/ci/unsafe-scan.pl): the
#    `unsafe` token and allow/expect(unsafe_code) only in allow-listed files; in the shim crate,
#    no `include` or `path =` at all and nothing stripped; NUL bytes and invalid UTF-8 nowhere.
while IFS= read -r link; do
  [[ -n "$link" ]] && { echo "symlink under crates/ (not allowed): $link"; status=1; }
done < <(git ls-files -s -- crates | awk '$1 == "120000" { print $4 }'; find crates -type l)
while IFS= read -r hit; do
  [[ -z "$hit" ]] && continue
  file="${hit%%:*}"
  rule="$(cut -d: -f3 <<<"$hit")"
  case "$rule" in
    include | path-attr) echo "include!/path attribute (can compile in code from outside the scan): $hit"; status=1 ;;
    binary) echo "binary or non-UTF-8 file under crates/ (not allowed): $hit"; status=1 ;;
    *) grep -qxF "$file" <<<"$allow" || { echo "unsafe outside the allow-list: $hit"; status=1; } ;;
  esac
done < <({ git ls-files -z -- crates; git ls-files -z --others --exclude-standard -- crates; } \
  | SHIM_DIRS="$(cut -d/ -f1-2 <<<"$allow" | sort -u | tr '\n' ' ')" xargs -0 -r perl tools/ci/unsafe-scan.pl \
  || echo "scan:0:scan-failed: unsafe-scan.pl failed")

# 2. Workspace shape, from cargo metadata (so `members`, `[lib] path`, `[[bin]] path` and
#    auto-discovered targets cannot hide a crate root). Paths are resolved with realpath first.
#    Every member lives in crates/<name>/ and every target file inside its own member's directory;
#    every path dependency points into crates/; no build script or proc-macro target anywhere;
#    every library (lib, rlib, cdylib, staticlib, dylib), bin, test, bench and example root forbids
#    unsafe code; an allow-listed crate's roots deny it, and its library root is src/lib.rs.
command -v jq >/dev/null || { echo "jq is not installed: cannot check workspace members"; exit 1; }
meta="$(cargo metadata --no-deps --format-version 1 2>/dev/null)" \
  || { echo "cargo metadata failed: cannot check workspace members"; exit 1; }
rows="$(jq -r '.packages[] | .name as $n | (.manifest_path | sub("/Cargo.toml$"; "")) as $d
  | ["member", $n, $d, .manifest_path],
    (.dependencies[] | select(.path) | ["pathdep", $n, $d, .path]),
    (.targets[] | [(.kind | join(",")), $n, $d, .src_path])
  | @tsv' <<<"$meta")" || { echo "jq failed on cargo metadata"; exit 1; }
[[ -n "$rows" ]] || { echo "cargo metadata listed no packages"; exit 1; }
# The workspace lists its members one by one, so a new crate edits the root Cargo.toml (two keys).
# Cargo still adds a path dependency inside the workspace as a member on its own; catch that here.
listed="$(awk '/^members *= *\[/ { on = 1 } on { print } on && /\]/ { exit }' Cargo.toml \
  | grep -oE '"[^"]+"' | tr -d '"' | sort)"
[[ -n "$listed" && "$listed" != *'*'* ]] || { echo "Cargo.toml: list workspace members one by one, without globs"; status=1; }
while IFS=$'\t' read -r kind pkg dir path; do
  dir_rel="$(realpath -m --relative-to="$root" "$dir")"
  rel="$(realpath -m --relative-to="$root" "$path")"
  [[ "$dir_rel" =~ ^crates/[^/]+$ ]] || { echo "$pkg: workspace member outside crates/<name>/: $dir_rel"; status=1; continue; }
  case "$kind" in
    member)
      grep -qxF "$dir_rel" <<<"$listed" || { echo "$dir_rel: workspace member not listed in Cargo.toml members"; status=1; }
      # Every member but the shim inherits the workspace lints (float, arithmetic, unwrap and
      # indexing denies as well as forbid(unsafe_code)); Cargo only warns when [lints] is missing.
      if ! grep -q "^$dir_rel/" <<<"$allow" \
        && ! awk '/^\[/ { on = ($0 == "[lints]") } on && /^workspace *= *true *$/ { found = 1 }
                   /^lints\.workspace *= *true *$/ { found = 1 } END { exit !found }' "$rel"; then
        echo "$rel: a workspace member must have [lints] workspace = true"; status=1
      fi ;;
    pathdep)
      [[ "$rel" =~ ^crates/[^/]+$ ]] || { echo "$pkg: path dependency outside crates/: $rel"; status=1; } ;;
    custom-build | *proc-macro*)
      echo "$rel: $kind target in $pkg (build scripts and proc macros are not allowed)"; status=1 ;;
    *)
      if [[ "$rel" != "$dir_rel"/* ]]; then
        echo "$rel: $kind target of $pkg lies outside $dir_rel/"; status=1; continue
      fi
      library=1
      for k in ${kind//,/ }; do
        case "$k" in lib | rlib | cdylib | staticlib | dylib) ;; bin | test | bench | example) library=0 ;;
          *) echo "$rel: unknown target kind $k in $pkg"; status=1 ;; esac
      done
      if grep -q "^$dir_rel/" <<<"$allow"; then
        grep -q '^#!\[deny(unsafe_code)\]' "$rel" || { echo "$rel: allow-listed crate must #![deny(unsafe_code)]"; status=1; }
        if [[ $library -eq 1 && "$rel" != "$dir_rel/src/lib.rs" ]]; then
          echo "$rel: the allow-listed crate's library root must be $dir_rel/src/lib.rs"; status=1
        fi
      else
        grep -q '^#!\[forbid(unsafe_code)\]' "$rel" || { echo "$rel: missing #![forbid(unsafe_code)]"; status=1; }
      fi ;;
  esac
done <<<"$rows"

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
