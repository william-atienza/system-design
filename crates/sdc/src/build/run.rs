//! Runs one authored scenario natively through `sim-models` (P0-20).
//!
//! The scenario is turned into the engine's run request the same way the WASM entry point
//! turns a request into one: the model id, the seed, the parameters and the fault plan,
//! exactly as authored. The run uses only the simulated clock and the seeded generator, so
//! the trace is the same on every machine.

use lesson_schema::Scenario;
use serde_json::Value as Json;
use sim_core::trace::{CurrencyCode, FaultEcho};
use sim_core::trace::{Fields, Quantity, Value, WireMoney, WireRate};
use sim_core::{Error, Request, Run, Slug, Text};

/// Why a scenario could not be run.
#[derive(Debug)]
pub enum Failure {
    /// No built-in model has the scenario's model id.
    UnknownModel(String),
    /// The scenario could not be turned into a request, or the engine refused or failed it.
    Run(String),
    /// A fault of the plan matched nothing, so the lesson would show a fault that never happens.
    UnmatchedFault(String),
}

fn bad(e: Error) -> Failure {
    Failure::Run(e.to_string())
}

pub(super) fn value(v: &Json) -> Result<Value, Failure> {
    let text = |j: &Json| j.as_str().map(str::to_owned);
    Ok(match v {
        Json::String(s) => Value::Text(Text::new(s).map_err(bad)?),
        Json::Bool(b) => Value::Bool(*b),
        Json::Null => Value::Null,
        Json::Object(o) => {
            if let Some(minor) = o.get("minor").and_then(text) {
                let currency = o.get("currency").and_then(text).unwrap_or_default();
                let minor = minor
                    .parse::<i128>()
                    .map_err(|_| Failure::Run(format!("`{minor}` is not minor units")))?;
                let code = CurrencyCode::new(&currency).map_err(bad)?;
                Value::Money(WireMoney::new(minor, code))
            } else if let Some(rate) = o.get("rate").and_then(text) {
                Value::Rate(WireRate::new(&rate).map_err(bad)?)
            } else {
                let qty = o.get("qty").and_then(text).unwrap_or_default();
                let unit = o.get("unit").and_then(text).unwrap_or_default();
                Value::Quantity(Quantity {
                    qty: qty
                        .parse::<i128>()
                        .map_err(|_| Failure::Run(format!("`{qty}` is not a quantity")))?,
                    unit: Slug::new(&unit).map_err(bad)?,
                })
            }
        }
        Json::Number(_) | Json::Array(_) => {
            return Err(Failure::Run(
                "a value must be text, a flag or a table".into(),
            ));
        }
    })
}

fn fields(v: Option<&Json>) -> Result<Fields, Failure> {
    let mut out = Fields::new();
    if let Some(Json::Object(map)) = v {
        for (k, item) in map {
            out.insert(Slug::new(k).map_err(bad)?, value(item)?)
                .map_err(bad)?;
        }
    }
    Ok(out)
}

/// The engine's request for `scenario`.
fn request(scenario: &Scenario) -> Result<Request, Failure> {
    // `Scenario` serialises in the contract's request shapes, so the conversion reads the
    // same keys a run request carries.
    let doc = serde_json::to_value(scenario).map_err(|e| Failure::Run(e.to_string()))?;
    let id = Slug::new(scenario.id.as_str()).map_err(bad)?;
    let mut req = Request::new(id, scenario.seed.get());
    req.params = fields(doc.get("params"))?;
    if let Some(Json::Array(faults)) = doc.get("faults") {
        for f in faults {
            let text = |k: &str| f.get(k).and_then(Json::as_str).unwrap_or_default();
            let params = fields(f.get("params"))?;
            req.faults
                .push(FaultEcho {
                    id: Slug::new(text("id")).map_err(bad)?,
                    kind: Slug::new(text("kind")).map_err(bad)?,
                    target: Slug::new(text("target")).map_err(bad)?,
                    params: (!params.is_empty()).then_some(params),
                })
                .map_err(bad)?;
        }
    }
    Ok(req)
}

/// Runs `scenario` on its model.
///
/// # Errors
///
/// [`Failure`] when the model is unknown, the request or the run is refused, or a fault never
/// took effect.
pub fn scenario(scenario: &Scenario) -> Result<Run, Failure> {
    let model = sim_models::find(scenario.model.as_str())
        .ok_or_else(|| Failure::UnknownModel(scenario.model.as_str().to_owned()))?;
    let run = model.run_request(&request(scenario)?).map_err(bad)?;
    let unmatched: Vec<&str> = run.faults.unmatched().map(|o| o.id.as_str()).collect();
    if unmatched.is_empty() {
        Ok(run)
    } else {
        Err(Failure::UnmatchedFault(unmatched.join("`, `")))
    }
}
