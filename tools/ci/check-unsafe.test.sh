#!/usr/bin/env bash
# Regression tests for check-unsafe.sh (P0-50; VERBOSE=1 prints every verdict): each case copies the workspace into a scratch git
# repo, applies one change and checks the verdict. Needs cargo (for cargo metadata), jq and perl.
set -euo pipefail
src="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
fail=0
base="$tmp/base"
mkdir -p "$base/tools/ci"
cp -r "$src/crates" "$src/Cargo.toml" "$src/Cargo.lock" "$src/rust-toolchain.toml" "$base/"
cp "$src"/tools/ci/{check-unsafe.sh,unsafe-scan.pl,check-lints.py,unsafe-allowlist.txt} "$base/tools/ci/"
rm -rf "$base/crates"/*/target
git init -q "$base" && git -C "$base" add -A

case_() { # description, expected exit code (0 holds, 1 fails), then a shell snippet run in the copy
  local what="$1" want="$2" change="$3" got=0 dir="$tmp/case"
  rm -rf "$dir" && cp -r "$base" "$dir"
  (cd "$dir" && eval "$change")
  (cd "$dir" && tools/ci/check-unsafe.sh) >"$tmp/out" 2>&1 || got=$?
  if [[ "$got" == "$want" ]]; then echo "ok   $what"; if [[ -n "${VERBOSE:-}" ]]; then sed "s/^/     /" "$tmp/out"; fi; else
    echo "FAIL $what (exit $got, want $want)"; sed 's/^/     /' "$tmp/out"; fail=1; fi
}
wasm=crates/sim-wasm/src/lib.rs
core=crates/sim-core/src/lib.rs
shim=crates/sim-wasm-abi/src/lib.rs

case_ "the workspace as it is" 0 ':'
case_ "macro in another crate that include!s a file (expands in the shim)" 1 \
  "printf '%s\n' '#[macro_export] macro_rules! helpers { () => { include!(\"helpers.rs\"); } }' >> $wasm
   printf '%s\n' 'sim_wasm::helpers!();' >> $shim"
case_ "include! with brackets in an ordinary crate" 1 "printf '%s\n' 'const X: &str = include_str![\"a\"]; include![\"b.rs\"];' >> $core"
case_ "non-Rust file under crates/" 1 "echo 'pub fn f() {}' > crates/sim-wasm/src/helpers.in"
case_ "#[path] attribute in an ordinary crate" 1 "printf '%s\n' '#[path = \"x.rs\"] mod x;' >> $core"
case_ "cfg_attr(path) in an ordinary crate" 1 "printf '%s\n' '#[cfg_attr(test, path = \"x.rs\")] mod x;' >> $core"
case_ "let path = ... in an ordinary crate is fine" 0 "printf '%s\n' 'fn f() -> u8 { let path = 1; path }' >> $core"
case_ "prose about unsafe and include in a comment is fine" 0 "printf '%s\n' '// unsafe to retry; include the fee' >> $core"
case_ "a lifetime before a trailing comment makes the comment code (fails closed)" 1 \
  "printf '%s\n' 'pub fn g<'\"'\"'a>(x: &'\"'\"'a str) -> &'\"'\"'a str { x } // unsafe to retry' >> $core"
case_ "unsafe outside the allow-list" 1 "printf '%s\n' 'pub fn f() { unsafe {} }' >> $core"
case_ "lints.workspace under [package.metadata] instead of [lints]" 1 \
  "sed -i 's/^\[lints\]$/[package.metadata]\nlints.workspace = true\n[x]/' crates/sim-wasm/Cargo.toml"
case_ "no [lints] table" 1 "sed -i '/^\[lints\]$/,\$d' crates/sim-wasm/Cargo.toml"
case_ "[lints] with an extra override (cargo rejects it too)" 1 "sed -i 's/^workspace = true$/workspace = true\nrust = { unsafe_code = \"allow\" }/' crates/sim-wasm/Cargo.toml"
case_ "inline lints.workspace = true is fine" 0 \
  "sed -i '/^\[lints\]$/,\$d' crates/sim-wasm/Cargo.toml && sed -i 's/^\[package\]$/lints.workspace = true\n[package]/' crates/sim-wasm/Cargo.toml"
case_ "shim lint copy drifts" 1 "sed -i 's/^indexing_slicing = \"deny\"/indexing_slicing = \"warn\"/' crates/sim-wasm-abi/Cargo.toml"
case_ "workspace stops forbidding unsafe_code" 1 "sed -i 's/^unsafe_code = \"forbid\"/unsafe_code = \"deny\"/' Cargo.toml"
case_ "unlisted workspace member" 1 \
  "mkdir -p crates/extra/src && printf '[package]\nname = \"extra\"\nversion = \"0.0.0\"\nedition = \"2024\"\n[lints]\nworkspace = true\n' > crates/extra/Cargo.toml
   printf '#![forbid(unsafe_code)]\n' > crates/extra/src/lib.rs
   printf '%s\n' '[dependencies]' 'extra = { path = \"../extra\", version = \"=0.0.0\" }' >> crates/sim-core/Cargo.toml"
case_ "build script" 1 "echo 'fn main() {}' > crates/sim-core/build.rs"
case_ "symlink under crates/" 1 "ln -s ../../Cargo.toml crates/sim-core/src/link.rs"
exit "$fail"
