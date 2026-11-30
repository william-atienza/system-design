//! `sim-core`: stub created by P0-01. Real code arrives in later Phase 0 tasks.
#![no_std]
#![forbid(unsafe_code)]

extern crate alloc;

/// Crate name, used by the stub test until real code lands.
pub const NAME: &str = "sim-core";

#[cfg(test)]
mod tests {
    #[test]
    fn stub_compiles() {
        assert_eq!(super::NAME, "sim-core");
    }
}

/// Deliberate clippy warning for the P0-39 acceptance check. Never merge.
pub fn deliberate_warning(x: u32) -> bool {
    if x == 0 { return true } else { return false }
}
