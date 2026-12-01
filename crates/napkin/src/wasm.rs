//! The JSON boundary for the calculator's WebAssembly module (feature `wasm`).
//!
//! [`run`] takes one UTF-8 JSON request and returns one UTF-8 JSON response; it never panics.
//! The raw pointer-and-length exports that carry these bytes live in the allow-listed shim
//! crate (ADR-002 rule 5, and the policy in `docs/security/`), not here.
//!
//! Request: `{"sheet": "<slug>", "inputs": {...}}`. Integers are decimal strings, rates are
//! `{"rate": "0.999"}`, money is `{"minor": "12000", "currency": "EUR"}`, ranges are
//! `{"low": "1", "high": "5"}`. Unknown fields are refused.
//!
//! Response: `{"sheet": "<slug>", "lines": [{"kind", "label", "value", "unit", "rounding"}]}`
//! where `value` is `{"qty": "<integer>"}`, `{"rate": "<decimal>"}`, a money object or a
//! range, and `rounding` is a mode slug or `null`. A failure is
//! `{"error": {"code": "<slug>", "field": "<name or null>"}}`.

mod json;

use alloc::string::{String, ToString};
use alloc::vec::Vec;

use sim_core::{Currency, Money, Rate};

use crate::availability::{Availability, Stage, availability};
use crate::cost::{CostPerTransaction, Fee, PercentFee, cost_per_transaction};
use crate::error::Error;
use crate::latency::{Hop, LatencyBudget, latency_budget};
use crate::runtime::{RuntimeEfficiency, runtime_efficiency};
use crate::storage::{StorageGrowth, storage_growth};
use crate::tps::{PeakTps, peak_tps};
use crate::working::{Range, Sheet, Value, Working};
use json::{Json, ParseError};

/// Largest request accepted, in bytes.
pub const MAX_REQUEST: usize = 64 * 1024;
/// Most entries in any list (hops, stages, fees).
pub const MAX_ITEMS: usize = 64;
/// Longest label, in characters.
pub const MAX_LABEL: usize = 120;

/// A boundary failure: a stable code and, when known, the field at fault.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Failure {
    code: &'static str,
    field: Option<&'static str>,
}

const fn request(field: &'static str) -> Failure {
    Failure {
        code: "invalid-request",
        field: Some(field),
    }
}

impl From<Error> for Failure {
    fn from(e: Error) -> Self {
        let field = match e {
            Error::InvalidInput(f) | Error::InvalidRange(f) => Some(f),
            _ => None,
        };
        Self {
            code: e.code(),
            field,
        }
    }
}

/// Evaluates one request and returns the response document.
#[must_use]
pub fn run(request_bytes: &[u8]) -> String {
    match evaluate(request_bytes) {
        Ok(w) => write_working(&w),
        Err(f) => write_failure(f),
    }
}

fn evaluate(bytes: &[u8]) -> Result<Working, Failure> {
    if bytes.len() > MAX_REQUEST {
        return Err(Failure {
            code: "limit-exceeded",
            field: None,
        });
    }
    let text = core::str::from_utf8(bytes).map_err(|_| Failure {
        code: "invalid-json",
        field: None,
    })?;
    let doc = json::parse(text).map_err(|e| Failure {
        code: match e {
            ParseError::TooDeep => "limit-exceeded",
            ParseError::Number => "invalid-request",
            ParseError::Syntax | ParseError::DuplicateKey => "invalid-json",
        },
        field: None,
    })?;
    let mut top = Fields::new(doc, "request")?;
    let slug = string(top.take("sheet")?, "sheet")?;
    let sheet = Sheet::from_slug(&slug).ok_or(Failure {
        code: "unknown-sheet",
        field: Some("sheet"),
    })?;
    let inputs = Fields::new(top.take("inputs")?, "inputs")?;
    top.finish()?;
    Ok(match sheet {
        Sheet::PeakTps => peak_tps(&decode_peak_tps(inputs)?),
        Sheet::StorageGrowth => storage_growth(&decode_storage(inputs)?),
        Sheet::LatencyBudget => latency_budget(&decode_latency(inputs)?),
        Sheet::Availability => availability(&decode_availability(inputs)?),
        Sheet::CostPerTransaction => cost_per_transaction(&decode_cost(inputs)?),
        Sheet::RuntimeEfficiency => runtime_efficiency(&decode_runtime(inputs)?),
    }?)
}

fn decode_peak_tps(mut f: Fields) -> Result<PeakTps, Failure> {
    let input = PeakTps {
        daily_transactions: uint(f.take("daily_transactions")?, "daily_transactions")?,
        peak_hour_factor: rate(f.take("peak_hour_factor")?, "peak_hour_factor")?,
        payday_factor: rate(f.take("payday_factor")?, "payday_factor")?,
        cutoff_factor: rate(f.take("cutoff_factor")?, "cutoff_factor")?,
    };
    f.finish()?;
    Ok(input)
}

fn decode_storage(mut f: Fields) -> Result<StorageGrowth, Failure> {
    let input = StorageGrowth {
        records_per_day: uint(f.take("records_per_day")?, "records_per_day")?,
        bytes_per_record: uint(f.take("bytes_per_record")?, "bytes_per_record")?,
        retention_days: uint(f.take("retention_days")?, "retention_days")?,
        overhead: rate(f.take("overhead")?, "overhead")?,
        copies: uint(f.take("copies")?, "copies")?,
    };
    f.finish()?;
    Ok(input)
}

fn decode_latency(mut f: Fields) -> Result<LatencyBudget, Failure> {
    let budget_ms = uint(f.take("budget_ms")?, "budget_ms")?;
    let hops = list(f.take("hops")?, "hops", |item| {
        let mut h = Fields::new(item, "hops")?;
        let hop = Hop {
            label: label(h.take("label")?)?,
            ms: uint(h.take("ms")?, "ms")?,
            calls: uint(h.take("calls")?, "calls")?,
        };
        h.finish()?;
        Ok(hop)
    })?;
    f.finish()?;
    Ok(LatencyBudget { budget_ms, hops })
}

fn decode_availability(mut f: Fields) -> Result<Availability, Failure> {
    let stages = list(f.take("stages")?, "stages", |item| {
        let mut s = Fields::new(item, "stages")?;
        let stage = Stage {
            label: label(s.take("label")?)?,
            availability: rate(s.take("availability")?, "availability")?,
            replicas: uint(s.take("replicas")?, "replicas")?,
        };
        s.finish()?;
        Ok(stage)
    })?;
    f.finish()?;
    Ok(Availability { stages })
}

fn decode_fees(value: Json, field: &'static str) -> Result<Vec<Fee>, Failure> {
    list(value, field, |item| {
        let mut e = Fields::new(item, field)?;
        let fee = Fee {
            label: label(e.take("label")?)?,
            amount: money(e.take("amount")?, field)?,
        };
        e.finish()?;
        Ok(fee)
    })
}

fn decode_cost(mut f: Fields) -> Result<CostPerTransaction, Failure> {
    let code = string(f.take("currency")?, "currency")?;
    let currency = Currency::from_code(&code).map_err(|_| request("currency"))?;
    let input = CostPerTransaction {
        currency,
        monthly_transactions: uint(f.take("monthly_transactions")?, "monthly_transactions")?,
        fixed_monthly: decode_fees(f.take("fixed_monthly")?, "fixed_monthly")?,
        per_transaction: decode_fees(f.take("per_transaction")?, "per_transaction")?,
        percentage: list(f.take("percentage")?, "percentage", |item| {
            let mut e = Fields::new(item, "percentage")?;
            let fee = PercentFee {
                label: label(e.take("label")?)?,
                rate: rate(e.take("rate")?, "percentage")?,
            };
            e.finish()?;
            Ok(fee)
        })?,
        average_amount: money(f.take("average_amount")?, "average_amount")?,
    };
    f.finish()?;
    Ok(input)
}

fn decode_runtime(mut f: Fields) -> Result<RuntimeEfficiency, Failure> {
    let input = RuntimeEfficiency {
        requests_per_second: range(f.take("requests_per_second")?, "requests_per_second")?,
        cpu_ms_per_request: range(f.take("cpu_ms_per_request")?, "cpu_ms_per_request")?,
        memory_mib_at_rest: range(f.take("memory_mib_at_rest")?, "memory_mib_at_rest")?,
        instances: range(f.take("instances")?, "instances")?,
        cold_start_ms: range(f.take("cold_start_ms")?, "cold_start_ms")?,
    };
    f.finish()?;
    Ok(input)
}

/// An object's fields, taken one by one; [`Fields::finish`] refuses any left over.
struct Fields {
    fields: Vec<(String, Json)>,
    name: &'static str,
}

impl Fields {
    fn new(value: Json, name: &'static str) -> Result<Self, Failure> {
        match value {
            Json::Obj(fields) => Ok(Self { fields, name }),
            _ => Err(request(name)),
        }
    }

    fn take(&mut self, key: &'static str) -> Result<Json, Failure> {
        let index = self
            .fields
            .iter()
            .position(|(k, _)| k == key)
            .ok_or(request(key))?;
        Ok(self.fields.swap_remove(index).1)
    }

    fn finish(self) -> Result<(), Failure> {
        if self.fields.is_empty() {
            Ok(())
        } else {
            Err(request(self.name))
        }
    }
}

fn string(value: Json, field: &'static str) -> Result<String, Failure> {
    match value {
        Json::Str(s) => Ok(s),
        _ => Err(request(field)),
    }
}

fn label(value: Json) -> Result<String, Failure> {
    let s = string(value, "label")?;
    if s.chars().count() > MAX_LABEL || s.chars().any(char::is_control) {
        Err(request("label"))
    } else {
        Ok(s)
    }
}

/// A canonical non-negative integer string: `0` or digits without a leading zero.
fn uint<T: TryFrom<u128>>(value: Json, field: &'static str) -> Result<T, Failure> {
    let s = string(value, field)?;
    let canonical = s == "0"
        || (s.len() <= 39
            && matches!(s.as_bytes().first(), Some(b'1'..=b'9'))
            && s.bytes().all(|b| b.is_ascii_digit()));
    if !canonical {
        return Err(request(field));
    }
    let n = s.parse::<u128>().map_err(|_| request(field))?;
    T::try_from(n).map_err(|_| Failure {
        code: "invalid-input",
        field: Some(field),
    })
}

fn rate(value: Json, field: &'static str) -> Result<Rate, Failure> {
    let mut f = Fields::new(value, field)?;
    let text = string(f.take("rate")?, field)?;
    f.finish()?;
    Rate::parse(&text).map_err(|_| request(field))
}

fn money(value: Json, field: &'static str) -> Result<Money, Failure> {
    let mut f = Fields::new(value, field)?;
    let minor = string(f.take("minor")?, field)?;
    let currency = string(f.take("currency")?, field)?;
    f.finish()?;
    Money::parse(&minor, &currency).map_err(|_| request(field))
}

fn range(value: Json, field: &'static str) -> Result<Range, Failure> {
    let mut f = Fields::new(value, field)?;
    let low: u64 = uint(f.take("low")?, field)?;
    let high: u64 = uint(f.take("high")?, field)?;
    f.finish()?;
    Ok(Range::new(i128::from(low), i128::from(high), field)?)
}

fn list<T>(
    value: Json,
    field: &'static str,
    mut item: impl FnMut(Json) -> Result<T, Failure>,
) -> Result<Vec<T>, Failure> {
    let Json::Arr(items) = value else {
        return Err(request(field));
    };
    if items.len() > MAX_ITEMS {
        return Err(Failure {
            code: "limit-exceeded",
            field: Some(field),
        });
    }
    items.into_iter().map(&mut item).collect()
}

fn write_value(out: &mut String, value: &Value) {
    match value {
        Value::Integer(n) => {
            out.push_str("{\"qty\":");
            json::write_str(out, &n.to_string());
            out.push('}');
        }
        Value::Decimal(r) => {
            out.push_str("{\"rate\":");
            json::write_str(out, &r.to_string());
            out.push('}');
        }
        Value::Money(m) => {
            out.push_str("{\"minor\":");
            json::write_str(out, &m.minor().to_string());
            out.push_str(",\"currency\":");
            json::write_str(out, m.currency().code().as_str());
            out.push('}');
        }
        Value::Range(r) => {
            out.push_str("{\"low\":");
            json::write_str(out, &r.low().to_string());
            out.push_str(",\"high\":");
            json::write_str(out, &r.high().to_string());
            out.push('}');
        }
    }
}

fn write_working(w: &Working) -> String {
    let mut out = String::from("{\"sheet\":");
    json::write_str(&mut out, w.sheet.as_str());
    out.push_str(",\"lines\":[");
    for (i, line) in w.lines.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str("{\"kind\":");
        json::write_str(&mut out, line.kind.as_str());
        out.push_str(",\"label\":");
        json::write_str(&mut out, &line.label);
        out.push_str(",\"value\":");
        write_value(&mut out, &line.value);
        out.push_str(",\"unit\":");
        json::write_str(&mut out, line.unit.as_str());
        out.push_str(",\"rounding\":");
        match line.rounding {
            Some(mode) => json::write_str(&mut out, mode.as_str()),
            None => out.push_str("null"),
        }
        out.push('}');
    }
    out.push_str("]}");
    out
}

fn write_failure(f: Failure) -> String {
    let mut out = String::from("{\"error\":{\"code\":");
    json::write_str(&mut out, f.code);
    out.push_str(",\"field\":");
    match f.field {
        Some(field) => json::write_str(&mut out, field),
        None => out.push_str("null"),
    }
    out.push_str("}}");
    out
}
