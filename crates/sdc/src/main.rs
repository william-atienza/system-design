//! `sdc`: the content compiler. Stub created by P0-01; `check`, `build` and `graph` arrive in P0-19, P0-20 and P0-36.
#![forbid(unsafe_code)]

use std::process::ExitCode;

fn main() -> ExitCode {
    let command = std::env::args().nth(1).unwrap_or_default();
    match command.as_str() {
        "check" | "build" | "graph" | "parity" => {
            eprintln!("sdc {command}: not implemented yet (stub from P0-01)");
            ExitCode::SUCCESS
        }
        _ => {
            eprintln!("usage: sdc <check|build|graph|parity>");
            ExitCode::from(2)
        }
    }
}
