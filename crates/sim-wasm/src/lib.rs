//! `sim-wasm`: stub created by P0-01. Real code arrives in later Phase 0 tasks.
//! The safe side of the WebAssembly boundary. The raw exports live in `sim-wasm-abi`.
#![no_std]
#![forbid(unsafe_code)]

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
