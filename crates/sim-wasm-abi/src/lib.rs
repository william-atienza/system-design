//! `sim-wasm-abi`: the raw pointer-and-length WebAssembly exports (ADR-002 rule 5, P0-16).
//! It is the only crate that may hold `unsafe` code, and only in this one file, under
//! `docs/security/unsafe-policy.md`. Everything else lives in the safe `sim-wasm` crate.
//!
//! The module exports `memory`, `alloc`, `dealloc`, `run` and `version`, and imports nothing.
//! The full contract, with the ownership rules, is in `docs/wasm-abi.md`.
#![deny(unsafe_code)]

/// Crate name.
pub const NAME: &str = "sim-wasm-abi";

/// The safe crate this shim exposes.
pub const WRAPS: &str = sim_wasm::NAME;

// A request buffer, or an output buffer, is a byte array with alignment 1. Both are made with
// the global allocator, and both are freed with the layout they were made with: `(len, 1)`.
// A boxed slice has capacity equal to its length, so the output's layout is `(len, 1)` too.
#[allow(
    unsafe_code,
    reason = "the raw WebAssembly exports need raw pointers; this is the one allow-listed file"
)]
mod exports {
    use std::alloc::{Layout, alloc_zeroed, dealloc as free};

    use sim_wasm::MAX_INPUT;

    /// The layout of a byte buffer of `len` bytes, or `None` for a length that is zero or
    /// larger than `limit`.
    fn layout(len: usize, limit: usize) -> Option<Layout> {
        if len == 0 || len > limit {
            return None;
        }
        Layout::from_size_align(len, 1).ok()
    }

    /// Hands the caller a zero-filled buffer of `len` bytes to write the request into.
    ///
    /// Returns 0, never a trap, when `len` is zero, larger than 64 KiB, or the allocation
    /// fails. A non-zero result must go to `run` (which frees it) or `dealloc(ptr, len)`.
    #[unsafe(no_mangle)]
    pub extern "C" fn alloc(len: u32) -> *mut u8 {
        let Some(layout) = usize::try_from(len).ok().and_then(|n| layout(n, MAX_INPUT)) else {
            return core::ptr::null_mut();
        };
        // SAFETY: `layout` has a non-zero size, as `alloc_zeroed` requires.
        unsafe { alloc_zeroed(layout) }
    }

    /// Frees a buffer from `alloc`, or an output buffer from `run`.
    ///
    /// # Safety contract (for the caller, in JavaScript)
    /// `ptr` and `len` must be exactly what `alloc` returned and was asked for, or what `run`
    /// returned, and each buffer may be freed once. Any other call is a bug in the caller. A
    /// null `ptr` or a zero `len` is ignored.
    #[unsafe(no_mangle)]
    pub extern "C" fn dealloc(ptr: *mut u8, len: u32) {
        if ptr.is_null() {
            return;
        }
        // The upper limit is the trace limit: output buffers are larger than input buffers.
        let Some(layout) = usize::try_from(len)
            .ok()
            .and_then(|n| layout(n, sim_wasm::MAX_TRACE_BYTES))
        else {
            return;
        };
        // SAFETY: by the caller's contract `ptr` came from the global allocator with this
        // exact layout (`(len, 1)`), and it has not been freed.
        unsafe { free(ptr, layout) }
    }

    /// Runs the request in the `len` bytes at `ptr` and returns `(out_ptr << 32) | out_len`.
    ///
    /// Takes ownership of the input and frees it on every path. The result is a trace, or an
    /// error object when the request cannot be run. The caller frees it with
    /// `dealloc(out_ptr, out_len)`. Returns 0 only when the result address does not fit in 32
    /// bits (never on WebAssembly). An empty or null input is answered with an error object.
    #[unsafe(no_mangle)]
    pub extern "C" fn run(ptr: *mut u8, len: u32) -> u64 {
        let out = match (ptr.is_null(), usize::try_from(len), len) {
            (false, Ok(n), 1..) if layout(n, MAX_INPUT).is_some() => {
                // SAFETY: by the caller's contract `ptr` came from `alloc(len)`, which zero-
                // filled it and handed out exactly `len` bytes, and nothing else refers to it.
                let input = unsafe { core::slice::from_raw_parts(ptr, n) };
                let out = sim_wasm::run_json(input);
                // Done with the input: free it now, with the layout `alloc` used.
                if let Some(layout) = layout(n, MAX_INPUT) {
                    // SAFETY: the same allocation, the same layout, freed once; `input` is
                    // not used after this point.
                    unsafe { free(ptr, layout) }
                }
                out
            }
            // Nothing to free: a length `alloc` never hands out cannot be a buffer of ours, so it is
            // not read, and the answer is the fixed `limit-exceeded` object.
            (false, Ok(n), 1..) if n > MAX_INPUT => sim_wasm::request_too_large(),
            // Nothing to free: no buffer, or an empty one.
            _ => sim_wasm::run_json(&[]),
        };
        pack(out.into_boxed_slice())
    }

    /// Leaks `out` to the caller and packs its address and length.
    fn pack(out: Box<[u8]>) -> u64 {
        let len = out.len();
        let ptr = Box::into_raw(out).cast::<u8>();
        let (Ok(addr), Ok(len32)) = (u32::try_from(ptr.addr()), u32::try_from(len)) else {
            // Cannot happen on WebAssembly (32-bit addresses, output at most 16 MiB). On a
            // 64-bit host there is no way to pack the address, so free the buffer.
            if let Some(layout) = layout(len, usize::MAX) {
                // SAFETY: `ptr` is the box just leaked, with layout `(len, 1)`, freed once.
                unsafe { free(ptr, layout) }
            }
            return 0;
        };
        u64::from(addr)
            .checked_shl(32)
            .map_or(0, |hi| hi | u64::from(len32))
    }

    /// The trace schema version, `(major << 16) | minor`.
    #[unsafe(no_mangle)]
    pub extern "C" fn version() -> u32 {
        sim_wasm::version()
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn names() {
        assert_eq!(super::NAME, "sim-wasm-abi");
        assert_eq!(super::WRAPS, "sim-wasm");
    }
}
