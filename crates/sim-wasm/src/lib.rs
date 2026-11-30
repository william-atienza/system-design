//! `sim-wasm`: stub created by P0-01. Real code arrives in later Phase 0 tasks.
#![no_std]
// `deny`, not `forbid`: the ABI shim module (P0-16) may `#[allow(unsafe_code, reason = "...")]` under the unsafe policy.
#![deny(unsafe_code)]

extern crate alloc;

/// Crate name, used by the stub test until real code lands.
pub const NAME: &str = "sim-wasm";

#[cfg(test)]
mod tests {
    #[test]
    fn stub_compiles() {
        assert_eq!(super::NAME, "sim-wasm");
    }
}
