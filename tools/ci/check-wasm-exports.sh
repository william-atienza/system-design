#!/usr/bin/env bash
# WASM export gate (P0-50, ADR-002 rule 5). A semantic check that text tricks cannot beat: build
# the shim's WebAssembly module and require that its exports are exactly the ADR-002 ABI in
# tools/ci/wasm-abi.txt and that it has no imports. Until P0-16 gives the shim a cdylib target,
# no module is built, so nothing can be exported; the gate says so and passes. Only the shim may
# build a cdylib (check-unsafe.sh).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
command -v jq >/dev/null || { echo "jq is not installed"; exit 1; }
meta="$(cargo metadata --no-deps --format-version 1 --locked)"
kinds="$(jq -r '.packages[] | select(.name == "sim-wasm-abi") | .targets[].kind[]' <<<"$meta")"
[[ -n "$kinds" ]] || { echo "sim-wasm-abi is not a workspace member"; exit 1; }
if ! grep -qx cdylib <<<"$kinds"; then
  echo "no WASM module is built yet (sim-wasm-abi has no cdylib target until P0-16): nothing is exported"
  exit 0
fi
cargo build --quiet --locked --release -p sim-wasm-abi --target wasm32-unknown-unknown
dir="$(jq -r .target_directory <<<"$meta")/wasm32-unknown-unknown/release"
got="$(python3 tools/ci/wasm-exports.py "$dir/sim_wasm_abi.wasm")"
if [[ "$got" != "$(sort tools/ci/wasm-abi.txt)" ]]; then
  echo "sim-wasm-abi exports or imports differ from tools/ci/wasm-abi.txt (ADR-002 rule 5):"
  diff <(sort tools/ci/wasm-abi.txt) <(echo "$got") || true
  exit 1
fi
echo "WASM exports match the ADR-002 ABI; no imports"
