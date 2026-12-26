//! The age of a balance on an app screen (P1-144): a step with `screen = "balance"` may name
//! `as_of`, the marker of the event at which that balance was read or copied. The age is the time
//! from that event to the event of the run value, both in the run of the run value, so the run
//! gives it and no author writes it.
//!
//! **SDC122**: the run cannot give the age. `sdc check` reads the default golden, as it does for
//! the run value itself (SDC100); `sdc build` reads the same events from the trace that it writes.

use std::path::Path;

use lesson_schema::{Lesson, Money, RunContent, RunValue, Step};
use serde_json::Value as Json;
use toml::Spanned;
use toml::de::DeTable;

use super::lesson::locate;
use crate::diag::{Code, Diag, line_col};

/// The run value of the balance that step `s` shows, and its `as_of`, when the step has one.
fn aged<'a>(lesson: &'a Lesson, s: &'a Step) -> Option<(&'a RunValue, &'a str)> {
    let app = s.app.as_ref()?;
    let as_of = app.as_of.as_ref()?;
    let amount = app.amounts.as_slice().first()?;
    let value = lesson.run_values.iter().find(|v| v.name == amount.value)?;
    Some((value, as_of.as_str()))
}

/// Whether `value` has the amount `money` at any depth. The old value of a change (`from`) does
/// not count: after that event the balance is a different one.
fn holds(value: &Json, money: &Money) -> bool {
    match value {
        Json::Object(o) => {
            let text = |k| o.get(k).and_then(Json::as_str);
            (text("minor") == Some(money.minor.to_string().as_str())
                && text("currency") == Some(money.currency.as_str()))
                || o.iter().any(|(k, v)| k != "from" && holds(v, money))
        }
        Json::Array(a) => a.iter().any(|v| holds(v, money)),
        _ => false,
    }
}

/// The age in milliseconds of the balance `v` that was read at the marker `as_of`, from the trace
/// or golden `run` of its scenario, or why the run cannot give it.
fn age(run: &Json, v: &RunValue, as_of: &str) -> Result<u64, String> {
    let RunContent::Money(money) = &v.content else {
        return Err(format!("run value `{}` is not money", v.name));
    };
    let first = |marker: &str| {
        run.get("events")
            .and_then(Json::as_array)
            .and_then(|events| {
                events
                    .iter()
                    .find(|e| e.get("marker").and_then(Json::as_str) == Some(marker))
            })
            .and_then(|e| Some((e, e.get("t")?.as_u64()?)))
            .ok_or_else(|| {
                format!(
                    "no event of the run `{}` has the marker `{marker}`",
                    v.scenario
                )
            })
    };
    let (source, read) = first(as_of)?;
    let (_, shown) = first(v.marker.as_str())?;
    if !source.get("payload").is_some_and(|p| holds(p, money)) {
        return Err(format!(
            "the event marked `{as_of}` does not have the amount of run value `{}`",
            v.name
        ));
    }
    shown.checked_sub(read).ok_or_else(|| {
        format!(
            "the event marked `{as_of}` is at {read} ms, after the event of run value `{}` at {shown} ms",
            v.name
        )
    })
}

/// The age for each step of `lesson`, in step order: `None` where the step has no `as_of`. `runs`
/// has the trace of each scenario as JSON text.
pub(crate) fn ages<'a>(lesson: &Lesson, run: impl Fn(&str) -> Option<&'a str>) -> Vec<Option<u64>> {
    lesson
        .steps
        .iter()
        .map(|s| {
            let (v, as_of) = aged(lesson, s)?;
            let trace: Json = serde_json::from_str(run(v.scenario.as_str())?).ok()?;
            age(&trace, v, as_of).ok()
        })
        .collect()
}

/// Checks each `as_of` of `lesson` against the golden of its run value (`dir` is the lesson
/// folder). A golden that cannot be read has its own diagnostic (SDC100).
pub(super) fn check(
    root: &Path,
    dir: &str,
    lesson: &Lesson,
    toml: (&str, &str, &Spanned<DeTable<'_>>),
    out: &mut Vec<Diag>,
) {
    let (toml_rel, src, table) = toml;
    for (n, s) in lesson.steps.iter().enumerate() {
        let Some((v, as_of)) = aged(lesson, s) else {
            continue;
        };
        let rel = format!("{dir}/golden/{}.snap.json", v.scenario);
        let Some(golden) = super::read(root, &rel, &mut Vec::new())
            .and_then(|text| serde_json::from_str::<Json>(&text).ok())
        else {
            continue;
        };
        let why = match age(&golden, v, as_of) {
            // A present balance is the same fact in each run. An age belongs to one run only.
            Ok(ms) if ms > 0 && lesson.played_scenario(s.part) != Some(&v.scenario) => format!(
                "the age is from the run `{}`, but the step plays `{}`",
                v.scenario,
                lesson.played_scenario(s.part).map_or("", |id| id.as_str())
            ),
            Ok(_) => continue,
            Err(why) => why,
        };
        let at = locate(table, &format!("steps[{n}].app.as_of"))
            .map_or((1, 1), |p| line_col(src, p.start));
        out.push(Diag::at(
            toml_rel,
            at,
            Code::AppAge,
            format!("step `{}`: {why}", s.id),
        ));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_old_value_of_a_change_is_not_the_balance() {
        let money: Money =
            serde_json::from_value(serde_json::json!({ "minor": "50000", "currency": "EUR" }))
                .unwrap();
        let change = |from: &str, to: &str| {
            serde_json::json!({ "table": "wallets", "changes": [{
                "field": "balance",
                "from": { "minor": from, "currency": "EUR" },
                "to": { "minor": to, "currency": "EUR" },
            }] })
        };
        assert!(holds(&change("38000", "50000"), &money));
        assert!(!holds(&change("50000", "38000"), &money));
        let row =
            serde_json::json!({ "row": { "balance": { "minor": "50000", "currency": "USD" } } });
        assert!(!holds(&row, &money));
    }

    #[test]
    fn a_marker_names_its_first_event_and_equal_times_are_now() {
        let v: RunValue = serde_json::from_value(serde_json::json!({
            "name": "shown", "money": { "minor": "50000", "currency": "EUR" },
            "scenario": "herd", "marker": "shown", "field": "balance",
        }))
        .unwrap();
        let event = |t: u64, marker: &str| {
            serde_json::json!({ "t": t, "marker": marker,
                "payload": { "balance": { "minor": "50000", "currency": "EUR" } } })
        };
        let run = serde_json::json!({ "events": [
            event(10, "filled"), event(40, "filled"), event(90, "read"), event(90, "shown"),
            event(200, "shown"),
        ] });
        assert_eq!(age(&run, &v, "filled"), Ok(80));
        assert_eq!(age(&run, &v, "read"), Ok(0));
    }
}
