#!/usr/bin/env bash
# Build one WebAssembly bundle per curriculum module (P0-16, `pnpm wasm:build`).
#
# Each module is a Cargo feature of `sim-wasm-abi` (forwarded to `sim-models`), so a bundle
# carries only its own module's models. At M0 only `toy` exists. Output: target/wasm/<module>.wasm.
# `wasm-opt -Oz` runs when it is installed; the build is valid without it. Then the parity check
# runs the bundle on the committed fixtures and compares the bytes with the native output.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
modules=(toy)
out=target/wasm
mkdir -p "$out"
for m in "${modules[@]}"; do
  cargo build --quiet --locked --release -p sim-wasm-abi --target wasm32-unknown-unknown \
    --no-default-features --features "$m"
  # Write to a temp file in the same directory, then rename it into place, so a reader never
  # sees a partial bundle and two concurrent builds cannot clash on the destination.
  tmp="$out/.$m.$$.tmp"
  cp target/wasm32-unknown-unknown/release/sim_wasm_abi.wasm "$tmp"
  if command -v wasm-opt >/dev/null; then
    wasm-opt -Oz --strip-debug --strip-producers "$tmp" -o "$tmp"
  fi
  mv -f "$tmp" "$out/$m.wasm"
  echo "built $out/$m.wasm ($(wc -c <"$out/$m.wasm") bytes)"
done
node tools/wasm/parity.mjs "$out"/*.wasm
