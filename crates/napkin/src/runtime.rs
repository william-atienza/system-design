//! Runtime efficiency: what a workload needs on a runtime, as ranges in and ranges out.
//!
//! The caller supplies every figure as a range with its own source; the crate holds no vendor
//! or runtime figure. `cores = requests/s × CPU ms/request ÷ 1,000`, rounded up, and
//! `memory at rest = instances × memory per instance`. The low end of each result comes from
//! the low ends of its inputs and the high end from the high ends.

use crate::error::Error;
use crate::fixed::{UP, mul};
use crate::working::{Kind, Range, Sheet, Unit, Value, Working};
use sim_core::money::rounding::div_round;

/// CPU milliseconds in one core-second.
pub const MS_PER_SECOND: i128 = 1_000;

/// Label of the request rate input line.
pub const RATE: &str = "Requests per second";
/// Label of the CPU cost input line.
pub const CPU: &str = "CPU per request";
/// Label of the memory input line.
pub const MEMORY: &str = "Memory at rest per instance";
/// Label of the instance count input line.
pub const INSTANCES: &str = "Instances";
/// Label of the cold start input line.
pub const COLD_START: &str = "Cold start";
/// Label of the cores result line.
pub const CORES: &str = "CPU cores kept busy (requests/s × CPU ms ÷ 1,000, rounded up)";
/// Label of the memory result line.
pub const MEMORY_TOTAL: &str = "Memory at rest, all instances";
/// Label of the cold start result line.
pub const COLD_START_RESULT: &str = "Cold start per new instance";

/// Inputs to the runtime efficiency sheet. Every field is an inclusive range of whole numbers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RuntimeEfficiency {
    /// Requests per second the service must serve.
    pub requests_per_second: Range,
    /// CPU milliseconds one request costs on this runtime.
    pub cpu_ms_per_request: Range,
    /// Mebibytes one idle instance holds.
    pub memory_mib_at_rest: Range,
    /// Instances running.
    pub instances: Range,
    /// Milliseconds from start to first request served.
    pub cold_start_ms: Range,
}

fn non_negative(r: Range, field: &'static str) -> Result<Range, Error> {
    if r.low() < 0 {
        Err(Error::InvalidInput(field))
    } else {
        Ok(r)
    }
}

/// The runtime efficiency working.
///
/// # Errors
/// [`Error::InvalidInput`] for a negative range end; [`Error::Overflow`].
pub fn runtime_efficiency(input: &RuntimeEfficiency) -> Result<Working, Error> {
    let rps = non_negative(input.requests_per_second, "requests_per_second")?;
    let cpu = non_negative(input.cpu_ms_per_request, "cpu_ms_per_request")?;
    let memory = non_negative(input.memory_mib_at_rest, "memory_mib_at_rest")?;
    let instances = non_negative(input.instances, "instances")?;
    let cold = non_negative(input.cold_start_ms, "cold_start_ms")?;

    let mut w = Working::new(Sheet::RuntimeEfficiency);
    for (label, range, unit) in [
        (RATE, rps, Unit::RequestsPerSecond),
        (CPU, cpu, Unit::CpuMsPerRequest),
        (MEMORY, memory, Unit::Mebibytes),
        (INSTANCES, instances, Unit::Instances),
        (COLD_START, cold, Unit::Milliseconds),
    ] {
        w.push(Kind::Input, label, Value::Range(range), unit, None);
    }
    let cores_at =
        |r: i128, c: i128| -> Result<i128, Error> { Ok(div_round(mul(r, c)?, MS_PER_SECOND, UP)?) };
    let cores = Range::new(
        cores_at(rps.low(), cpu.low())?,
        cores_at(rps.high(), cpu.high())?,
        "cores",
    )?;
    w.push(
        Kind::Result,
        CORES,
        Value::Range(cores),
        Unit::Cores,
        Some(UP),
    );
    let total = Range::new(
        mul(instances.low(), memory.low())?,
        mul(instances.high(), memory.high())?,
        "memory",
    )?;
    w.push(
        Kind::Result,
        MEMORY_TOTAL,
        Value::Range(total),
        Unit::Mebibytes,
        None,
    );
    w.push(
        Kind::Result,
        COLD_START_RESULT,
        Value::Range(cold),
        Unit::Milliseconds,
        None,
    );
    Ok(w)
}
