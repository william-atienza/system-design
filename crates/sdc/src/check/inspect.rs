//! The payload inspector switch (schema 1.3, P1-279): SDC111 and SDC116.
//!
//! A step with `inspect = true` shows the messages that it sends. The check runs the scenario
//! that the step plays, as `sdc build` does, and reports a marked step with no `send` event.
//! The panel reads its fields from that event, so a step that only receives a message has
//! nothing to show.
//!
//! From schema 1.4 one of those messages must have content (trace contract 1.3), so the panel can
//! show its headers, its body and its marks (SDC116). A 1.3 lesson can show the fields of the
//! `send` event only.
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
    /// The step plays events: how many of them are `send`, and how many of those have content.
    Count(usize, usize),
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
            let content = own.iter().filter_map(|e| match &e.payload {
                Payload::Send(p) => Some(p.content.is_some()),
                _ => None,
            });
            Sends::Count(content.clone().count(), content.filter(|has| *has).count())
        })
        .collect()
}

/// Reports each step of `lesson` that has `inspect = true` and sends no message, or no message
/// with content from schema 1.4, at the switch in `lesson.toml`. It runs only the scenarios of marked steps.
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
            let (code, why) = match sent {
                Sends::NoEvents => (
                    Code::InspectNoMessage,
                    format!(
                        "plays no events of its own: an earlier step of scenario `{id}` shows marker `{}` or a later one",
                        step.marker
                    ),
                ),
                Sends::Count(0, _) => (
                    Code::InspectNoMessage,
                    format!("sends no message in scenario `{id}`"),
                ),
                Sends::Count(_, 0) if lesson.schema_version.has_field_notes() => (
                    Code::InspectNoContent,
                    format!("sends no message with content in scenario `{id}`"),
                ),
                Sends::Count(..) | Sends::NoMarker => continue,
            };
            let path = format!("steps[{n}].inspect");
            let at = locate(table, &path).map_or((1, 1), |s| line_col(src, s.start));
            out.push(Diag::at(
                toml_rel,
                at,
                code,
                format!(
                    "{path}: step `{}` has `inspect = true`, but it {why}",
                    step.id
                ),
            ));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lesson_schema::parse_lesson;

    /// The sends of steps that show `markers`, in the toy lesson's run
    /// `fixed-reply-lost`: `start` 1, `charged` 5, `timeout` 11, `retry` 12, `replayed` 14 and
    /// `done` 16, with a `send` at 1, 8, 12 and 14.
    fn toy(markers: &[&str]) -> Vec<Sends> {
        let lesson = parse_lesson(include_str!(
            "../../../../lessons/toy-request-response/lesson.toml"
        ))
        .unwrap();
        let steps: Vec<Step> = markers
            .iter()
            .map(|m| {
                let mut step = lesson.steps.iter().next().unwrap().clone();
                step.marker = serde_json::from_value((*m).into()).unwrap();
                step
            })
            .collect();
        played(
            &lesson,
            "fixed-reply-lost",
            &steps.iter().collect::<Vec<_>>(),
        )
    }

    fn played(lesson: &Lesson, scenario: &str, steps: &[&Step]) -> Vec<Sends> {
        let scenario = lesson
            .scenarios
            .iter()
            .find(|s| s.id.as_str() == scenario)
            .unwrap();
        sends(steps, &run::scenario(scenario).unwrap().trace)
    }

    #[test]
    fn a_step_ends_at_the_next_marker() {
        use Sends::Count;
        assert_eq!(
            toy(&["start", "charged", "retry", "replayed", "done"]),
            [
                Count(1, 0),
                Count(1, 0),
                Count(1, 0),
                Count(1, 0),
                Count(0, 0)
            ]
        );
    }

    #[test]
    fn the_first_step_starts_at_the_first_event() {
        // The send at `start` comes before the marker of the step.
        assert_eq!(
            toy(&["charged", "retry"]),
            [Sends::Count(2, 0), Sends::Count(2, 0)]
        );
    }

    #[test]
    fn a_marker_that_comes_too_early_gives_no_events() {
        assert_eq!(
            toy(&["start", "retry", "charged", "replayed"]),
            [
                Sends::Count(2, 0),
                Sends::Count(1, 0),
                Sends::NoEvents,
                Sends::Count(1, 0)
            ]
        );
    }

    #[test]
    fn a_repeated_marker_gives_no_events() {
        // The first step starts at event 0, so the place of its marker is still free: only the
        // rule for a repeated marker refuses the second step.
        assert_eq!(
            toy(&["charged", "charged", "done"]),
            [Sends::Count(4, 0), Sends::NoEvents, Sends::Count(0, 0)]
        );
    }

    #[test]
    fn a_step_that_only_receives_sends_nothing() {
        let src = include_str!("../../../../lessons/g1-reconciliation/lesson.toml");
        let lesson = parse_lesson(src).unwrap();
        let id = "zero-tolerance-three-faults";
        let steps: Vec<&Step> = lesson
            .steps
            .iter()
            .filter(|s| bind::played_scenario(&lesson, s.part) == Some(id))
            .collect();
        let n = steps
            .iter()
            .position(|s| s.id.as_str() == "mismatch")
            .unwrap();
        // The step plays two `receive` events and no `send`.
        assert_eq!(
            played(&lesson, id, &steps).get(n),
            Some(&Sends::Count(0, 0))
        );
    }

    #[test]
    fn the_messages_with_content_are_counted() {
        let src = include_str!("../../../../lessons/b1-idempotency-keys/lesson.toml");
        let lesson = parse_lesson(src).unwrap();
        for step in lesson.steps.iter().filter(|s| s.inspect) {
            let id = bind::played_scenario(&lesson, step.part).unwrap();
            let steps: Vec<&Step> = lesson
                .steps
                .iter()
                .filter(|s| bind::played_scenario(&lesson, s.part) == Some(id))
                .collect();
            let n = steps.iter().position(|s| s.id == step.id).unwrap();
            let sent = played(&lesson, id, &steps).get(n).copied();
            assert!(
                matches!(sent, Some(Sends::Count(all, content)) if all > 0 && all == content),
                "{}: {sent:?}",
                step.id
            );
        }
    }
}
