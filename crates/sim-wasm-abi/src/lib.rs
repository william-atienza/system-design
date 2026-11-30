//! `sim-wasm-abi`: the raw pointer-and-length WebAssembly exports (ADR-002 rule 5, P0-16).
//! It is the only crate that may hold `unsafe` code, and only in this one file, under
//! `docs/security/unsafe-policy.md`. Everything else lives in the safe `sim-wasm` crate.
#![no_std]
#![deny(unsafe_code)]

/// Crate name, used by the stub test until the exports land in P0-16.
pub const NAME: &str = "sim-wasm-abi";

/// The safe crate this shim exposes.
pub const WRAPS: &str = sim_wasm::NAME;

#[cfg(test)]
mod tests {
    #[test]
    fn stub_compiles() {
        assert_eq!(super::NAME, "sim-wasm-abi");
        assert_eq!(super::WRAPS, "sim-wasm");
    }
}
