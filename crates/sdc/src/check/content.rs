//! Content safety of what a lesson shows of a run (trace contract 1.3, ADR-016): SDC113.
//!
//! Each value is made up, and a secret shows as a placeholder in round brackets, such as
//! `Bearer (token)`. This check reads the content, the `ref` and the `key` of each message, the
//! rows of the stores, and the references of states and entries. It reports a value that looks
//! like a real card number or a real token (`secrets.rs`). The engine applies the other rules of
//! the content when the model records it.

use std::collections::BTreeSet;

use sim_core::Trace;
use sim_core::content::Part;
use sim_core::trace::{Event, Payload, Value};

use super::secrets;
use crate::diag::{Code, Diag};

/// Why the value of a field cannot stay, or `None` when it can.
fn problem(name: &str, value: &Value) -> Option<&'static str> {
    match value {
        Value::Null => None,
        Value::Text(t) => secrets::problem(name, t.as_str()),
        _ => (secrets::is_secret_name(name) || secrets::is_card_name(name))
            .then_some(secrets::SECRET),
    }
}

/// The problems of one event: the place that has the value, where that place is, and why.
fn problems(event: &Event) -> Vec<(String, String, &'static str)> {
    let mut found = Vec::new();
    let mut text = |what: &str, place: &str, t: &str| {
        if let Some(why) = secrets::problem("", t) {
            found.push((what.to_owned(), place.to_owned(), why));
        }
    };
    match &event.payload {
        Payload::Send(p) => {
            let place = format!("message `{}`", p.msg);
            for (what, t) in [("`ref`", &p.reference), ("`key`", &p.key)] {
                if let Some(t) = t {
                    text(what, &place, t.as_str());
                }
            }
            for part in p.content.iter().flat_map(|c| {
                Part::ALL
                    .into_iter()
                    .flat_map(|part| c.fields(part).iter().map(move |field| (part, field)))
            }) {
                let (part, (name, value)) = part;
                if let Some(why) = problem(name, value) {
                    let what = format!("field `{name}` in the {}", part.as_str());
                    found.push((what, place.clone(), why));
                }
            }
        }
        Payload::State(p) => {
            for (what, t) in [("`ref`", &p.reference), ("`key`", &p.key)] {
                if let Some(t) = t {
                    text(what, "a state", t.as_str());
                }
            }
        }
        Payload::PostEntry(p) => text("`transfer`", "an entry", p.transfer.as_str()),
        Payload::RowInsert(p) => {
            let place = format!("table `{}`", p.table);
            text("a row key", &place, p.key.as_str());
            for (name, value) in p.row.iter() {
                if let Some(why) = problem(name.as_str(), value) {
                    found.push((format!("field `{name}`"), place.clone(), why));
                }
            }
        }
        Payload::RowUpdate(p) => {
            let place = format!("table `{}`", p.table);
            text("a row key", &place, p.key.as_str());
            for change in &p.changes {
                for value in [&change.from, &change.to] {
                    if let Some(why) = problem(change.field.as_str(), value) {
                        found.push((format!("field `{}`", change.field), place.clone(), why));
                    }
                }
            }
        }
        _ => {}
    }
    found
}

/// Reports each place in `trace` whose value looks real, one time for each place and reason. A
/// field of message content is one place in all messages. The report does not repeat the value.
pub(super) fn check(
    toml_rel: &str,
    at: (usize, usize),
    scenario: &str,
    trace: &Trace,
    out: &mut Vec<Diag>,
) {
    let mut seen = BTreeSet::new();
    for event in trace.events() {
        let send = matches!(event.payload, Payload::Send(_));
        for (what, place, why) in problems(event) {
            let of_table = if send { String::new() } else { place.clone() };
            if seen.insert((what.clone(), of_table, why)) {
                out.push(Diag::at(
                    toml_rel,
                    at,
                    Code::ContentSecret,
                    format!("scenario `{scenario}`: {what} of {place} {why}"),
                ));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sim_core::content::{Content, Format};
    use sim_core::trace::{
        Actor, Annotations, Change, CurrencyCode, Edge, Fields, Header, PostEntryPayload, Recorder,
        RowInsertPayload, RowUpdatePayload, SendPayload, Side, StatePayload, WireMoney,
    };
    use sim_core::{MsgId, Slug, Text, Time};

    fn text(s: &str) -> Value {
        Value::Text(Text::new(s).unwrap())
    }

    #[test]
    fn a_secret_field_has_a_placeholder_whatever_its_type() {
        let why = Some(secrets::SECRET);
        assert_eq!(problem("password", &Value::Bool(true)), why);
        assert_eq!(problem("password", &Value::Null), None);
        assert_eq!(problem("password", &text("(secret)")), None);
        assert_eq!(problem("password", &text("123")), why);
    }

    /// One message with `body`, as a run.
    fn trace(content: &Content) -> Trace {
        let slug = |s: &str| Slug::new(s).unwrap();
        let header = Header {
            model: slug("toy"),
            scenario: slug("content"),
            seed: 1,
        };
        let mut r = Recorder::new(header, 10).unwrap();
        for id in ["app", "api"] {
            r.declare_actor(Actor {
                id: slug(id).into(),
                kind: slug("service"),
            })
            .unwrap();
        }
        r.declare_edge(Edge {
            id: slug("app-to-api").into(),
            from: slug("app").into(),
            to: slug("api").into(),
        })
        .unwrap();
        for id in ["m1", "m2"] {
            let mut p = SendPayload::new(MsgId::new(id).unwrap(), slug("pay"));
            p.content = Some(Box::new(content.clone()));
            r.record(
                Time::ZERO,
                Some(slug("app").into()),
                Some(slug("app-to-api").into()),
                Annotations::NONE,
                Payload::Send(p),
            )
            .unwrap();
        }
        r.finish().unwrap()
    }

    fn run(content: &Content) -> Vec<Diag> {
        let mut out = Vec::new();
        check("lesson.toml", (3, 1), "happy", &trace(content), &mut out);
        out
    }

    #[test]
    fn a_run_reports_a_field_one_time_and_not_its_value() {
        let eur = CurrencyCode::new("EUR").unwrap();
        let safe = Content::new(Format::HttpRequest)
            .with(Part::Headers, "Authorization", text("Bearer (token)"))
            .and_then(|c| {
                // A money value is an integer of the engine, not text.
                let amount = WireMoney::new(4_111_111_111_111_111, eur);
                c.with(Part::Body, "amount", Value::Money(amount))
            })
            .unwrap();
        assert_eq!(run(&safe).len(), 0);
        let bad = safe
            .with(Part::Body, "card.number", text("4111 1111 1111 1111"))
            .unwrap();
        let found = run(&bad);
        assert_eq!(found.len(), 1);
        let d = found.first().unwrap();
        assert_eq!(d.code.as_str(), "SDC113");
        assert_eq!(
            d.message,
            "scenario `happy`: field `card.number` in the body of message `m1` looks like a card number"
        );
    }

    /// The reports of one event, as text.
    fn found(payload: Payload) -> Vec<String> {
        let event = Event {
            seq: 0,
            t: Time::ZERO,
            actor: None,
            edge: None,
            annotations: Annotations::NONE,
            payload,
        };
        problems(&event)
            .into_iter()
            .map(|(what, place, why)| format!("{what} of {place} {why}"))
            .collect()
    }

    const CARD: &str = "4111 1111 1111 1111";

    #[test]
    fn a_reference_and_a_key_are_read() {
        let t = |s: &str| Some(Text::new(s).unwrap());
        let mut p = SendPayload::new(MsgId::new("m1").unwrap(), Slug::new("pay").unwrap());
        (p.reference, p.key) = (t("PAY-20261224-000123"), t("k-1578"));
        assert_eq!(found(Payload::Send(p.clone())).len(), 0);
        (p.reference, p.key) = (t(CARD), t("Bearer opaque-value"));
        assert_eq!(
            found(Payload::Send(p)),
            [
                "`ref` of message `m1` looks like a card number",
                "`key` of message `m1` looks like a token",
            ]
        );
        let state = StatePayload {
            from: Slug::new("open").unwrap(),
            to: Slug::new("paid").unwrap(),
            caused_by_fault: false,
            reference: t(CARD),
            key: t("k-1578"),
        };
        assert_eq!(
            found(Payload::State(state)),
            ["`ref` of a state looks like a card number"]
        );
        let entry = PostEntryPayload {
            entry: Slug::new("e1").unwrap(),
            transfer: Text::new(CARD).unwrap(),
            account: Slug::new("cash").unwrap(),
            side: Side::Dr,
            amount: WireMoney::new(1, CurrencyCode::new("EUR").unwrap()),
        };
        assert_eq!(
            found(Payload::PostEntry(entry)),
            ["`transfer` of an entry looks like a card number"]
        );
    }

    #[test]
    fn a_store_row_is_read() {
        let slug = |s: &str| Slug::new(s).unwrap();
        let mut row = Fields::new();
        row.insert(slug("status"), text("paid")).unwrap();
        row.insert(slug("request-hash"), text("fp-4c02")).unwrap();
        let mut p = RowInsertPayload {
            table: slug("cards"),
            key: Text::new("c-1").unwrap(),
            row,
        };
        assert_eq!(found(Payload::RowInsert(p.clone())).len(), 0);
        p.key = Text::new(CARD).unwrap();
        p.row.insert(slug("note"), text(CARD)).unwrap();
        p.row.insert(slug("session-token"), text("abc")).unwrap();
        assert_eq!(
            found(Payload::RowInsert(p)),
            [
                "a row key of table `cards` looks like a card number",
                "field `note` of table `cards` looks like a card number",
                "field `session-token` of table `cards` holds a secret, and its value is not a placeholder",
            ]
        );
        let update = |from: &str, to: &str| {
            found(Payload::RowUpdate(RowUpdatePayload {
                table: slug("cards"),
                key: Text::new("c-1").unwrap(),
                changes: vec![Change {
                    field: slug("note"),
                    from: text(from),
                    to: text(to),
                }],
            }))
        };
        assert_eq!(update("a", "b").len(), 0);
        for (from, to) in [(CARD, "b"), ("a", CARD)] {
            assert_eq!(
                update(from, to),
                ["field `note` of table `cards` looks like a card number"]
            );
        }
    }

    /// A lesson that passes now also passes when its author or its reader takes another seed.
    #[test]
    fn a_new_seed_does_not_fail_a_published_lesson() {
        let root = std::path::Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../../lessons"));
        let mut runs = 0_u32;
        for folder in std::fs::read_dir(root).unwrap() {
            let Ok(src) = std::fs::read_to_string(folder.unwrap().path().join("lesson.toml"))
            else {
                continue;
            };
            let lesson: lesson_schema::Lesson = toml::from_str(&src).unwrap();
            for scenario in &lesson.scenarios {
                for seed in 0..25_u64 {
                    let mut scenario = scenario.clone();
                    scenario.seed = serde_json::from_value(seed.to_string().into()).unwrap();
                    // Another seed can miss the fault of the scenario. That is not a run.
                    let Ok(r) = crate::build::run::scenario(&scenario) else {
                        continue;
                    };
                    let mut out = Vec::new();
                    check("lesson.toml", (1, 1), "s", &r.trace, &mut out);
                    assert!(out.is_empty(), "{out:?}");
                    runs += 1;
                }
            }
        }
        assert!(runs > 1_000, "{runs}");
    }
}
