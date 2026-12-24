//! The payload inspector switch (schema 1.3, P1-279): SDC111.
//!
//! A step with `inspect = true` shows the messages that it sends. The check runs the scenario
//! that the step plays, as `sdc build` does, and reports a marked step with no `send` event.
//! The panel reads its fields from that event, so a step that only receives a message has
//! nothing to show.
//!
//! The events of a step are those of the player (`partition` in
//! `packages/player/src/scheduler/timeline.ts`): from the first event with its marker to the
//! marker of the next step that plays the scenario, and the first step starts at the first
//! event. A step whose marker an earlier step has, or whose marker comes too early in the run,
//! has no events. A scenario that cannot run (SDC072 to SDC074) and a marker that is not in the
//! run (SDC071) are problems of `sdc build`: here they are skipped.

use lesson_schema::{Lesson, Step};
use sim_core::Trace;
use sim_core::trace::Payload;
use toml::Spanned;
use toml::de::DeTable;

use super::lesson::locate;
use crate::build::{bind, run};
use crate::diag::{Code, Diag, line_col};

/// How many messages one step sends.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Sends {
    /// The marker is not in the run.
    NoMarker,
    /// The step plays no events of its own.
    NoEvents,
    /// The step plays events, this many of them `send`.
    Count(usize),
}

/// The sends of each step of `steps` in `trace`, in order. Every step plays this trace.
fn sends(steps: &[&Step], trace: &Trace) -> Vec<Sends> {
    let events = trace.events();
    let at = |step: &Step| {
        events.iter().position(|e| {
            e.annotations
                .marker
                .as_ref()
                .is_some_and(|m| m.as_str() == step.marker.as_str())
        })
    };
    // Where each step starts, when it plays events of its own.
    let mut last = None;
    let starts: Vec<Option<usize>> = steps
        .iter()
        .enumerate()
        .map(|(n, step)| {
            let start = if n == 0 { Some(0) } else { at(step) };
            let again = steps.iter().take(n).any(|s| s.marker == step.marker);
            let usable = start.filter(|s| !again && last.is_none_or(|l| *s > l));
            last = usable.or(last);
            usable
        })
        .collect();
    steps
        .iter()
        .enumerate()
        .map(|(n, step)| {
            if at(step).is_none() {
                return Sends::NoMarker;
            }
            let Some(start) = starts.get(n).copied().flatten() else {
                return Sends::NoEvents;
            };
            let end = starts
                .iter()
                .skip(n.saturating_add(1))
                .find_map(|s| *s)
                .unwrap_or(events.len());
            let own = events.get(start..end).unwrap_or_default();
            Sends::Count(
                own.iter()
                    .filter(|e| matches!(e.payload, Payload::Send(_)))
                    .count(),
            )
        })
        .collect()
}

/// Reports each step of `lesson` that has `inspect = true` and sends no message, at the switch
/// in `lesson.toml`. It runs only the scenarios of marked steps.
pub(super) fn check(
    toml_rel: &str,
    src: &str,
    table: &Spanned<DeTable<'_>>,
    lesson: &Lesson,
    out: &mut Vec<Diag>,
) {
    for scenario in &lesson.scenarios {
        let id = scenario.id.as_str();
        let (places, steps): (Vec<usize>, Vec<&Step>) = lesson
            .steps
            .iter()
            .enumerate()
            .filter(|(_, s)| bind::played_scenario(lesson, s.part) == Some(id))
            .unzip();
        if !steps.iter().any(|s| s.inspect) {
            continue;
        }
        let Ok(played) = run::scenario(scenario) else {
            continue;
        };
        for ((n, step), sent) in places
            .iter()
            .zip(&steps)
            .zip(sends(&steps, &played.trace))
            .filter(|((_, step), _)| step.inspect)
        {
            let why = match sent {
                Sends::NoEvents => format!(
                    "plays no events of its own: an earlier step of scenario `{id}` shows marker `{}` or a later one",
                    step.marker
                ),
                Sends::Count(0) => format!("sends no message in scenario `{id}`"),
                Sends::Count(_) | Sends::NoMarker => continue,
            };
            let path = format!("steps[{n}].inspect");
            let at = locate(table, &path).map_or((1, 1), |s| line_col(src, s.start));
            out.push(Diag::at(
                toml_rel,
                at,
                Code::InspectNoMessage,
                format!(
                    "{path}: step `{}` has `inspect = true`, but it {why}",
                    step.id
                ),
            ));
        }
    }
}
