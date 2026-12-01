//! Storage growth: what a retention period of records costs in bytes, with overhead and copies.
//!
//! `stored = records/day × bytes/record × retention days × (1 + overhead) × copies`. The
//! overhead (indexes, metadata, free space) is a fraction of the raw size. Each rounded line
//! rounds up to a whole byte.

use sim_core::Rate;
use sim_core::money::RATE_SCALE;

use crate::error::Error;
use crate::fixed::{UP, check_at_least, int_times_rate, mul};
use crate::working::{Kind, Sheet, Unit, Value, Working};

/// Label of the records-per-day input line.
pub const RECORDS: &str = "Records per day";
/// Label of the record size input line.
pub const RECORD_SIZE: &str = "Bytes per record";
/// Label of the retention input line.
pub const RETENTION: &str = "Retention";
/// Label of the overhead input line.
pub const OVERHEAD: &str = "Overhead (indexes, metadata, free space) as a fraction of raw";
/// Label of the copies input line.
pub const COPIES: &str = "Stored copies (replicas, including the primary)";
/// Label of the raw daily growth step.
pub const RAW_PER_DAY: &str = "Raw growth per day (records × bytes)";
/// Label of the daily growth step after overhead and copies.
pub const STORED_PER_DAY: &str = "Stored growth per day (× (1 + overhead) × copies)";
/// Label of the raw retained step.
pub const RAW_RETAINED: &str = "Raw data retained (per day × retention)";
/// Label of the retained-with-overhead step.
pub const WITH_OVERHEAD: &str = "Retained with overhead (× (1 + overhead))";
/// Label of the result line.
pub const STORED: &str = "Stored at steady state (× copies)";

/// Inputs to the storage growth sheet.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StorageGrowth {
    /// New records per day.
    pub records_per_day: u64,
    /// Average size of one record in bytes.
    pub bytes_per_record: u64,
    /// Days each record is kept.
    pub retention_days: u32,
    /// Overhead over the raw size, as a fraction; 0 or more.
    pub overhead: Rate,
    /// Copies stored, counting the primary; at least 1.
    pub copies: u32,
}

/// The storage growth working.
///
/// # Errors
/// [`Error::InvalidInput`] for a negative overhead or zero copies; [`Error::Overflow`].
pub fn storage_growth(input: &StorageGrowth) -> Result<Working, Error> {
    check_at_least(input.overhead, Rate::ZERO, "overhead")?;
    if input.copies == 0 {
        return Err(Error::InvalidInput("copies"));
    }
    let records = i128::from(input.records_per_day);
    let size = i128::from(input.bytes_per_record);
    let days = i128::from(input.retention_days);
    let copies = i128::from(input.copies);
    let grown = Rate::from_units(
        RATE_SCALE
            .checked_add(input.overhead.units())
            .ok_or(Error::Overflow)?,
    );

    let mut w = Working::new(Sheet::StorageGrowth);
    w.push(
        Kind::Input,
        RECORDS,
        Value::Integer(records),
        Unit::RecordsPerDay,
        None,
    );
    w.push(
        Kind::Input,
        RECORD_SIZE,
        Value::Integer(size),
        Unit::BytesPerRecord,
        None,
    );
    w.push(
        Kind::Input,
        RETENTION,
        Value::Integer(days),
        Unit::Days,
        None,
    );
    w.push(
        Kind::Input,
        OVERHEAD,
        Value::Decimal(input.overhead),
        Unit::Ratio,
        None,
    );
    w.push(
        Kind::Input,
        COPIES,
        Value::Integer(copies),
        Unit::Copies,
        None,
    );

    let raw_day = mul(records, size)?;
    w.push(
        Kind::Step,
        RAW_PER_DAY,
        Value::Integer(raw_day),
        Unit::BytesPerDay,
        None,
    );
    let stored_day = mul(int_times_rate(raw_day, grown, UP)?, copies)?;
    w.push(
        Kind::Step,
        STORED_PER_DAY,
        Value::Integer(stored_day),
        Unit::BytesPerDay,
        Some(UP),
    );
    let raw = mul(raw_day, days)?;
    w.push(
        Kind::Step,
        RAW_RETAINED,
        Value::Integer(raw),
        Unit::Bytes,
        None,
    );
    let with_overhead = int_times_rate(raw, grown, UP)?;
    w.push(
        Kind::Step,
        WITH_OVERHEAD,
        Value::Integer(with_overhead),
        Unit::Bytes,
        Some(UP),
    );
    let stored = mul(with_overhead, copies)?;
    w.push(
        Kind::Result,
        STORED,
        Value::Integer(stored),
        Unit::Bytes,
        None,
    );
    Ok(w)
}
