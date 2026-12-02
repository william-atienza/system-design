//! The binding rule (trace contract, "Trace contract"): every step's marker must exist in the
//! trace of every authored scenario. A narration step that names a marker a run never
//! reaches would leave the player with nothing to show, so the build fails instead.

use std::collections::BTreeSet;

use lesson_schema::Lesson;
use sim_core::Trace;

use crate::diag::{Code, Diag};

/// The markers a trace carries.
fn markers(trace: &Trace) -> BTreeSet<&str> {
    trace
        .events()
        .iter()
        .filter_map(|e| e.annotations.marker.as_ref().map(sim_core::Slug::as_str))
        .collect()
}

/// One diagnostic for each (scenario, step) pair whose marker the scenario's trace lacks, in
/// scenario then step order. `traces` holds one trace per scenario, in scenario order.
pub fn check(file: &str, lesson: &Lesson, traces: &[(&str, &Trace)]) -> Vec<Diag> {
    let mut out = Vec::new();
    for (scenario, trace) in traces {
        let have = markers(trace);
        for step in &lesson.steps {
            if !have.contains(step.marker.as_str()) {
                out.push(Diag::file(
                    file,
                    Code::UnboundMarker,
                    format!(
                        "lesson `{}`, scenario `{scenario}`, step `{}`: marker `{}` is not in the trace; the trace has {}",
                        lesson.id,
                        step.id,
                        step.marker,
                        list(&have)
                    ),
                ));
            }
        }
    }
    out
}

fn list(have: &BTreeSet<&str>) -> String {
    if have.is_empty() {
        "no markers".to_owned()
    } else {
        have.iter()
            .map(|m| format!("`{m}`"))
            .collect::<Vec<_>>()
            .join(", ")
    }
}
