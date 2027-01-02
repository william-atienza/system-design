# WebAssembly ABI

Owner: P0-16. Decision record: [ADR-002](adr/ADR-002-trace-contract-and-wasm-abi.md), rule 5. Documents: [trace contract](trace-contract.md). Code: `crates/sim-wasm-abi/src/lib.rs` (the raw exports, the one allow-listed file for code the compiler cannot check; see the [unsafe policy](security/unsafe-policy.md)) and `crates/sim-wasm/` (everything else, safe).

One bundle per curriculum module exposes one `run` function. The module has no imports: no WASI, no JavaScript glue, no `wasm-bindgen`. It cannot reach the DOM, the network or the clock.

## Exports

| Export    | Signature                     | What it does                                                                                           |
| --------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `memory`  | linear memory                 | Where the request and the result live.                                                                 |
| `alloc`   | `(len: u32) -> ptr`           | Returns a zero-filled buffer of `len` bytes, or `0` if `len` is zero, over 64 KiB, or memory is short. |
| `dealloc` | `(ptr: ptr, len: u32)`        | Frees a buffer from `alloc` or a result from `run`. `len` must be the exact length.                    |
| `run`     | `(ptr: ptr, len: u32) -> u64` | Runs the request and returns `(out_ptr << 32) \| out_len`.                                             |
| `version` | `() -> u32`                   | `(major << 16) \| minor` of the trace schema: `65536` for 1.0.                                         |

`tools/ci/wasm-abi.txt` lists the same names, and `tools/ci/check-wasm-exports.sh` fails the build if the module exports anything else or imports anything.

## Calling `run`

1. `ptr = alloc(bytes.length)`. A result of `0` means failure: send nothing.
2. Write the UTF-8 request into `memory` at `ptr`.
3. `r = run(ptr, bytes.length)`. `run` owns the input and frees it on every path; never free it yourself.
4. Split `r` as BigInt: `outPtr = Number(r >> 32n)` and `outLen = Number(r & 0xffffffffn)`. `Number(r)` loses precision once the pointer reaches 2^21.
5. Read `outLen` bytes at `outPtr` (copy them out, since memory can grow), then `dealloc(outPtr, outLen)`.

Build the typed array view after `alloc` and after `run`, never before: either call can grow memory and detach older views.

## Result

The result is always one JSON document, in UTF-8: a trace (up to 16 MiB), or an error object `{"schema_version":"1.0","error":{"code":"...","message":"...","path":"/..."}}`. It is compact, with the keys in the order of `docs/contracts/trace-v1.schema.json`, money as strings, and the seed as a string. The same request bytes always give the same result bytes, natively and in the module.

Error codes: `invalid-json` (not JSON, or a raw bound broken: duplicate key, `__proto__`, lone surrogate, a number that is not a plain integer, invalid UTF-8), `invalid-request` (a field is wrong; unknown fields are errors), `unsupported-version`, `unknown-model` (the model is not in this bundle), `limit-exceeded`, `internal`. `path` is a JSON Pointer to the offending field when there is one. Messages are fixed text and never echo the input.

A result of `0` from `run` means the address did not fit in 32 bits, which cannot happen in WebAssembly. A trap is a bug.

## Bounds

| Limit            | Value                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Request          | 64 KiB. `alloc` refuses more; `run` answers a fixed `limit-exceeded` object for a longer length (it does not read the buffer, which the caller frees). |
| Nesting depth    | 10 (the root is depth 1).                                                                                                                              |
| Faults           | 32, with at most 16 parameters each; 32 fields in a parameter map.                                                                                     |
| Events and steps | 100,000 events and 1,000,000 queue items per run, from the engine.                                                                                     |
| Trace            | 16 MiB; a longer trace is answered with `limit-exceeded`.                                                                                              |

The parser is hand-written and linear in the input. A 1 MB garbage buffer cannot be handed to the module (`alloc` returns `0`), and 64 KiB of garbage is refused in microseconds.

## Ownership and soundness notes

- Buffers are byte arrays with alignment 1. `alloc` and the output of `run` use the global allocator with layout `(len, 1)`, and `dealloc` rebuilds exactly that layout. The output is a boxed slice, whose capacity equals its length.
- `alloc` zero-fills, so `run` never reads memory the caller did not write.
- A zero length is never allocated. `run` with a null pointer or a zero length answers with an error object and frees nothing.
- Everything the module does is bounded, so memory use is a small multiple of the request plus the trace.
- On WebAssembly the module links the Rust standard library, which supplies the allocator and the panic path; the release profile aborts on panic and the workspace lints deny every panicking construct in the engine. An out-of-memory abort is a trap, as in any WebAssembly module.

## Building and size

`pnpm wasm:build` builds one bundle per module with `--no-default-features --features <module>` into `target/wasm/<module>.wasm`, runs `wasm-opt -Oz` when it is installed, and then runs `tools/wasm/parity.mjs`. The parity check runs each bundle through this ABI on its own request fixtures in `crates/sim-wasm/tests/fixtures/`, requires the output to match the native output byte for byte and to pass the contract checker, and checks the exports and the empty import section. A bundle's own fixtures are those whose name starts with its module name and a hyphen, such as `module-a-happy.request.json` for `module-a.wasm`, and each bundle needs at least one. The match is a plain prefix, so no module name may start with another module's name and a hyphen (`module-a` and `module-a-x` would share fixtures). `pnpm budget:size` requires every bundle to be at most 150 KB (150,000 bytes) gzipped.

Eleven bundles exist: `toy` (the M0 walking skeleton), `module-a` (the payment path, P1-01), `module-b` (the idempotency model, P1-02, which builds the payment path in without registering it), `module-b3` (the isolation model, P1-04, which builds the ledger in without registering it), `module-b5` (the holds model, P1-39, which builds the ledger in without registering it), `module-c` (the replication and consistency models, P1-36, and the caching model, P1-38), `module-d` (the outbox and saga models, P1-05 and P1-06, which build the ledger in without registering it, and the event format model, P1-270), `module-d4` (the inbox model, P1-100, which builds the ledger in without registering it) and `module-e` (the rate limiter, P1-08, the circuit breaker, P1-07, and the stand-in and backpressure models, P1-101, which build the ledger in without registering it). The tenth is `module-g` (the reconciliation model, P1-09, which builds the ledger in too, and the two disaster recovery models, P1-36). The eleventh is `module-g5` (the schema migration model, P1-40, which builds the ledger in without registering it). Add a module by adding a Cargo feature to `sim-models`, `sim-wasm` and `sim-wasm-abi`, its name to the list in `tools/wasm/build.sh`, and at least one `<module>-*.request.json` fixture with its expected output.
