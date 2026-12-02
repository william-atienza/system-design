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
  cp target/wasm32-unknown-unknown/release/sim_wasm_abi.wasm "$out/$m.wasm"
  if command -v wasm-opt >/dev/null; then
    wasm-opt -Oz --strip-debug --strip-producers "$out/$m.wasm" -o "$out/$m.wasm"
  fi
  echo "built $out/$m.wasm ($(wc -c <"$out/$m.wasm") bytes)"
done
node tools/wasm/parity.mjs "$out"/*.wasm
