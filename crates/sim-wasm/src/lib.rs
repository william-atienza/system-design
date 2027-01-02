//! `sim-wasm`: the safe side of the WebAssembly boundary (ADR-002 rule 5, P0-16).
//!
//! One entry point, [`run_json`], turns request bytes into the bytes of a contract-valid
//! trace, or of an error object when it cannot: bad input, an unknown model, a limit, a
//! failed run. It never panics and never returns anything but a JSON document. The raw
//! pointer-and-length exports that hand it bytes live in `sim-wasm-abi`, the one crate that
//! may hold code the compiler cannot check; this crate forbids it, so it runs and tests natively with
//! byte-identical output.
//!
//! A bundle carries only the models of its curriculum module: Cargo features forward to
//! `sim-models`, and `toy`, `module-a`, `module-b`, `module-b3`, `module-b5`, `module-c`,
//! `module-c3`, `module-d`, `module-d4`, `module-e` and `module-g` exist so far. The ABI is in
//! `docs/wasm-abi.md`.
#![no_std]
#![forbid(unsafe_code)]

extern crate alloc;

use alloc::vec::Vec;

use sim_core::Error;

pub mod input;
pub mod json;

use input::{Code, Failure, MAX_REQUEST_BYTES};

/// Crate name.
pub const NAME: &str = "sim-wasm";

/// Largest trace, in bytes (`docs/trace-contract.md`). A run that would write more is
/// answered with a `limit-exceeded` error instead.
pub const MAX_TRACE_BYTES: usize = 16 * 1024 * 1024;

/// What `version()` returns: `(major << 16) | minor` of the trace schema (ADR-002 rule 5).
#[must_use]
pub fn version() -> u32 {
    let (major, minor) = sim_core::trace::SCHEMA_VERSION;
    u32::from(major)
        .checked_shl(16)
        .unwrap_or(0)
        .saturating_add(u32::from(minor))
}

/// Maps an engine error to a contract error code and a fixed message.
fn from_core(e: Error) -> Failure {
    match e {
        Error::Fault(f) => Failure::at(
            Code::InvalidRequest,
            f.problem.message(),
            &alloc::format!("/faults/{}", f.index),
        ),
        Error::Param(p) => Failure::at(Code::InvalidRequest, p.problem.message(), "/params"),
        Error::EventLimit
        | Error::StepLimit
        | Error::LimitTooHigh
        | Error::TooMany
        | Error::CounterOverflow => Failure::new(Code::LimitExceeded, e.message()),
        other => Failure::new(Code::Internal, other.message()),
    }
}

fn error_bytes(f: &Failure) -> Vec<u8> {
    let mut w = json::Writer::new();
    w.error(f.code.as_str(), f.message, f.path.as_deref());
    w.into_bytes()
}

fn try_run(request: &[u8]) -> Result<Vec<u8>, Failure> {
    let parsed = input::parse_request(request)?;
    let run = parsed
        .model
        .run_request(&parsed.request)
        .map_err(from_core)?;
    let mut w = json::Writer::new();
    w.trace(&run.trace);
    if w.len() > MAX_TRACE_BYTES {
        return Err(Failure::new(
            Code::LimitExceeded,
            "trace larger than 16 MiB",
        ));
    }
    Ok(w.into_bytes())
}

/// Runs the request in `request` (UTF-8 JSON, at most 64 KiB) and returns the trace JSON, or
/// an error object as JSON. The same bytes in always give the same bytes out.
#[must_use]
pub fn run_json(request: &[u8]) -> Vec<u8> {
    try_run(request).unwrap_or_else(|f| error_bytes(&f))
}

/// The answer for a request longer than [`MAX_INPUT`] bytes, which `alloc` never hands out: a
/// fixed `limit-exceeded` error object. The raw `run` export uses it when it is given a length
/// above the limit, so the answer is the same whatever the caller did.
#[must_use]
pub fn request_too_large() -> Vec<u8> {
    error_bytes(&Failure::new(
        Code::LimitExceeded,
        "request larger than 64 KiB",
    ))
}

/// The most request bytes `alloc` will hand out (the contract's 64 KiB).
pub const MAX_INPUT: usize = MAX_REQUEST_BYTES;

#[cfg(test)]
mod tests {
    #[test]
    fn version_is_one_three() {
        assert_eq!(super::version(), (1 << 16) | 3);
    }
}
