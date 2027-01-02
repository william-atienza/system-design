#!/usr/bin/env bash
# Build one WebAssembly bundle per curriculum module (P0-16, `pnpm wasm:build`).
#
# Each module is a Cargo feature of `sim-wasm-abi` (forwarded to `sim-models`), so a bundle
# carries only its own module's models:
#   toy        the M0 walking skeleton
#   module-a   the payment path (P1-01)
#   module-b   the idempotency model (P1-02), the ledger model (P1-03) and the decimals model
#              (P1-73)
#   module-b3  the isolation model (P1-04), lesson B3 only
#   module-b5  the holds model (P1-39), lesson B5 only
#   module-c   the replication and consistency models (P1-36) and the caching model (P1-38)
#   module-d   the outbox (P1-05), saga (P1-06), event format (P1-270) and queue and log (P1-100)
#              models
#   module-d4  the inbox model (P1-100), lesson D4 only
#   module-e   the rate limiter (P1-08), the circuit breaker (P1-07) and the stand-in and backpressure models (P1-101)
#   module-g   the reconciliation model (P1-09) and the two disaster recovery models (P1-36)
#   module-g5  the schema migration model (P1-40), lesson G5 only
# Output: target/wasm/<module>.wasm.
# `wasm-opt -Oz` runs when it is installed; the build is valid without it. Then the parity check
# runs the bundle on the committed fixtures and compares the bytes with the native output.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
modules=(toy module-a module-b module-b3 module-b5 module-c module-d module-d4 module-e module-g module-g5)
out=target/wasm
mkdir -p "$out"
# Remove a leftover temp file if a step fails; after a successful `mv` there is nothing to remove.
tmp=""
trap 'if [[ -n "$tmp" ]]; then rm -f "$tmp"; fi' EXIT
for m in "${modules[@]}"; do
  cargo build --quiet --locked --release -p sim-wasm-abi --target wasm32-unknown-unknown \
    --no-default-features --features "$m"
  # Write to a temp file in the same directory, then rename it into place, so a reader never
  # sees a partial bundle and two concurrent builds cannot clash on the destination.
  tmp="$(mktemp "$out/.$m.XXXXXX")"
  cp target/wasm32-unknown-unknown/release/sim_wasm_abi.wasm "$tmp"
  if command -v wasm-opt >/dev/null; then
    wasm-opt -Oz --strip-debug --strip-producers "$tmp" -o "$tmp"
  fi
  chmod 644 "$tmp" # mktemp creates 0600; keep the bundle world-readable like a plain cp
  mv -f "$tmp" "$out/$m.wasm"
  tmp=""
  echo "built $out/$m.wasm ($(wc -c <"$out/$m.wasm") bytes)"
done
node tools/wasm/parity.mjs "$out"/*.wasm
