//! Tests of trace contract 1.3 (ADR-016) on the contract examples: the engine's recorder takes
//! each valid example of message content, `trace_json` writes it back byte for byte, and the
//! recorder refuses each invalid one, as `tools/contracts/validate.mjs` does.
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    reason = "test code: a failure should stop the test"
)]

use std::path::PathBuf;

use serde_json::Value as Json;
use sim_core::content::{Content, Format, Part};
use sim_core::trace::{
    Actor, Annotations, DropPayload, DropReason, Edge, FaultEcho, Header, Payload, ReceivePayload,
    Recorder, SendPayload, TimeoutPayload, Value,
};
use sim_core::{ActorId, Duration, EdgeId, MsgId, Slug, Text, Time, Trace};

use super::emit::trace_json;
use super::run;

/// The invalid examples that the engine cannot write at all: it has no input for the version, the
/// order of names or an unknown part.
const NOT_WRITABLE: [&str; 6] = [
    "content-in-1-2",
    "made-from-in-1-2",
    "reply-to-in-1-2",
    "content-names-out-of-order",
    "content-parts-out-of-order",
    "content-unknown-part",
];

fn examples() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../docs/contracts/examples")
}

fn slug(v: &Json) -> Slug {
    Slug::new(v.as_str().unwrap()).unwrap()
}

/// `text` with no white space outside its strings.
fn compact(text: &str) -> String {
    let (mut out, mut inside, mut escaped) = (String::new(), false, false);
    for c in text.chars() {
        if inside || !c.is_whitespace() {
            out.push(c);
        }
        if escaped {
            escaped = false;
        } else if c == '\\' {
            escaped = true;
        } else if c == '"' {
            inside = !inside;
        }
    }
    out
}

fn content(v: &Json) -> Result<Content, String> {
    let format = [
        Format::HttpRequest,
        Format::HttpResponse,
        Format::QueueMessage,
        Format::FileRecord,
    ]
    .into_iter()
    .find(|f| v["format"] == f.as_str())
    .ok_or("unknown format")?;
    let mut out = Content::new(format);
    for part in Part::ALL {
        let Some(fields) = v.get(part.as_str()).and_then(Json::as_object) else {
            continue;
        };
        if fields.is_empty() {
            return Err("the engine writes no empty part".into());
        }
        for (name, value) in fields {
            let name: &'static str = Box::leak(name.clone().into_boxed_str());
            let value = run::value(value).map_err(|e| format!("{e:?}"))?;
            out = out
                .with(part, name, value)
                .map_err(|e| format!("{name}: {e}"))?;
        }
    }
    Ok(out)
}

fn send(p: &Json) -> Result<SendPayload, String> {
    let id = |k: &str| p.get(k).map(|v| MsgId::from(slug(v)));
    let text = |k: &str| p.get(k).map(|v| Text::new(v.as_str().unwrap()).unwrap());
    let amount = p.get("amount").map(|v| match run::value(v).unwrap() {
        Value::Money(m) => m,
        other => panic!("{other:?} is not money"),
    });
    Ok(SendPayload {
        reference: text("ref"),
        key: text("key"),
        amount,
        attempt: p
            .get("attempt")
            .map(|v| u16::try_from(v.as_u64().unwrap()).unwrap()),
        reply_to: id("reply_to"),
        made_from: id("made_from"),
        content: p.get("content").map(content).transpose()?.map(Box::new),
        ..SendPayload::new(id("msg").unwrap(), slug(&p["op"]))
    })
}

/// Records the events of an example, which has only the kinds that messages need.
fn record(v: &Json) -> Result<Trace, String> {
    let header = Header {
        model: slug(&v["model"]),
        scenario: slug(&v["scenario"]),
        seed: v["seed"].as_str().unwrap().parse().unwrap(),
    };
    let mut r = Recorder::new(header, 100).unwrap();
    for a in v["actors"].as_array().unwrap() {
        r.declare_actor(Actor {
            id: slug(&a["id"]).into(),
            kind: slug(&a["kind"]),
        })
        .unwrap();
    }
    for e in v["edges"].as_array().unwrap() {
        r.declare_edge(Edge {
            id: slug(&e["id"]).into(),
            from: slug(&e["from"]).into(),
            to: slug(&e["to"]).into(),
        })
        .unwrap();
    }
    for f in v["faults"].as_array().unwrap() {
        r.declare_fault(FaultEcho {
            id: slug(&f["id"]),
            kind: slug(&f["kind"]),
            target: slug(&f["target"]),
            params: None,
        })
        .unwrap();
    }
    for e in v["events"].as_array().unwrap() {
        let p = &e["payload"];
        let msg = MsgId::from(slug(&p["msg"]));
        let payload = match e["kind"].as_str().unwrap() {
            "send" => Payload::Send(send(p)?),
            "receive" => Payload::Receive(ReceivePayload {
                msg,
                delayed_by: None,
                duplicate: false,
                reordered: false,
            }),
            "drop" => Payload::Drop(DropPayload {
                msg,
                reason: DropReason::Fault,
            }),
            "timeout" => Payload::Timeout(TimeoutPayload {
                msg,
                after: Duration::from_millis(p["after"].as_u64().unwrap()).unwrap(),
            }),
            other => panic!("kind {other}"),
        };
        r.record(
            Time::from_millis(e["t"].as_u64().unwrap()).unwrap(),
            e.get("actor").map(|a| ActorId::from(slug(a))),
            e.get("edge").map(|a| EdgeId::from(slug(a))),
            e.get("marker")
                .map_or(Annotations::NONE, |m| Annotations::marker(slug(m))),
            payload,
        )
        .map_err(|e| e.to_string())?;
    }
    r.finish().map_err(|e| e.to_string())
}

#[test]
fn the_engine_writes_the_valid_examples_byte_for_byte() {
    for name in ["message-content.json", "message-content-formats.json"] {
        let text = std::fs::read_to_string(examples().join(name)).unwrap();
        let trace = record(&serde_json::from_str(&text).unwrap()).unwrap();
        assert_eq!(trace.schema_version(), (1, 3));
        assert_eq!(trace_json(&trace), compact(&text), "{name}");
    }
}

#[test]
fn the_engine_refuses_each_invalid_example() {
    let mut refused = 0;
    for entry in std::fs::read_dir(examples().join("invalid")).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_stem().unwrap().to_str().unwrap().to_owned();
        let about_messages = ["content-", "reply-to-", "made-from-"]
            .iter()
            .any(|p| name.starts_with(p));
        if !about_messages || NOT_WRITABLE.contains(&name.as_str()) {
            continue;
        }
        let v = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert!(record(&v).is_err(), "{name} was recorded");
        refused += 1;
    }
    assert_eq!(refused, 24);
}
