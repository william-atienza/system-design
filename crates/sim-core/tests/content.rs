//! Message content and links (trace contract 1.3, ADR-016): one failing case for each rule of the
//! recorder, and the proof that a trace without them does not change.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    reason = "test code: a failure should stop the test"
)]

use sim_core::content::{Content, Format, Part};
use sim_core::invariant::{Invariant, Outcome};
use sim_core::model::{self, Ctx, Message, Model, ParamSpec, Params, Request};
use sim_core::trace::{
    Actor, Annotations, CurrencyCode, Edge, FaultEcho, Fields, Header, Payload, ReceivePayload,
    Recorder, SendPayload, Value, WireMoney,
};
use sim_core::{
    ActorId, Config, Duration, EdgeId, Engine, Error, FaultKind, FaultPlan, MsgId, Next, Outgoing,
    Slug, Text, Time,
};

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}
fn msg(s: &str) -> MsgId {
    MsgId::new(s).unwrap()
}
fn plain(s: &str) -> Text {
    Text::new(s).unwrap()
}
fn text(s: &str) -> Value {
    Value::Text(plain(s))
}
fn eur(minor: i128) -> WireMoney {
    WireMoney::new(minor, CurrencyCode::new("EUR").unwrap())
}
fn request() -> Content {
    Content::new(Format::HttpRequest)
}

fn declare(mut actor: impl FnMut(Actor), mut edge: impl FnMut(Edge)) {
    for id in ["app", "gateway", "ledger"] {
        actor(Actor {
            id: ActorId::new(id).unwrap(),
            kind: slug("service"),
        });
    }
    for (id, from, to) in [
        ("app-to-gateway", "app", "gateway"),
        ("gateway-to-app", "gateway", "app"),
        ("gateway-to-ledger", "gateway", "ledger"),
    ] {
        edge(Edge {
            id: EdgeId::new(id).unwrap(),
            from: ActorId::new(from).unwrap(),
            to: ActorId::new(to).unwrap(),
        });
    }
}

fn recorder() -> Recorder {
    let header = Header {
        model: slug("toy"),
        scenario: slug("content"),
        seed: 1,
    };
    let mut r = Recorder::new(header, 100).unwrap();
    let (mut actors, mut edges) = (Vec::new(), Vec::new());
    declare(|a| actors.push(a), |e| edges.push(e));
    for a in actors {
        r.declare_actor(a).unwrap();
    }
    for e in edges {
        r.declare_edge(e).unwrap();
    }
    r
}

fn send(r: &mut Recorder, from: &str, to: &str, p: SendPayload) -> Result<u32, Error> {
    r.record(
        Time::ZERO,
        Some(ActorId::new(from).unwrap()),
        Some(EdgeId::new(&format!("{from}-to-{to}")).unwrap()),
        Annotations::NONE,
        Payload::Send(p),
    )
}

fn receive(r: &mut Recorder, from: &str, to: &str, id: &str) {
    let payload = ReceivePayload {
        msg: msg(id),
        delayed_by: None,
        duplicate: false,
        reordered: false,
    };
    r.record(
        Time::ZERO,
        Some(ActorId::new(to).unwrap()),
        Some(EdgeId::new(&format!("{from}-to-{to}")).unwrap()),
        Annotations::NONE,
        Payload::Receive(payload),
    )
    .unwrap();
}

fn pay(id: &str) -> SendPayload {
    SendPayload::new(msg(id), slug("pay"))
}

#[test]
fn a_field_name_is_ascii_text_with_levels() {
    for ok in [
        "Idempotency-Key",
        "ce_id",
        "creditor.account",
        "legs.0.account",
        "a",
    ] {
        assert!(request().with(Part::Body, ok, Value::Null).is_ok(), "{ok}");
    }
    let longest: &'static str = "a".repeat(64).leak();
    assert!(request().with(Part::Body, longest, Value::Null).is_ok());
    let too_long: &'static str = "a".repeat(65).leak();
    for bad in [
        "",
        "0",
        "-a",
        "_a",
        ".a",
        "a.",
        "a..b",
        "a b",
        "a:b",
        "a\\.b",
        "\u{e9}",
        "\u{425}-Id",
        "a\u{200b}",
        too_long,
    ] {
        assert_eq!(
            request().with(Part::Headers, bad, Value::Null).err(),
            Some(Error::InvalidFieldName),
            "{bad:?}"
        );
    }
}

#[test]
fn a_part_has_a_name_one_time() {
    let twice = |part, a, b| {
        request()
            .with(part, a, Value::Null)
            .unwrap()
            .with(part, b, Value::Null)
            .err()
    };
    let used = Some(Error::DuplicateField);
    // Header names compare without case; the names of the other parts do not.
    assert_eq!(twice(Part::Headers, "Traceparent", "traceparent"), used);
    assert_eq!(twice(Part::Body, "id", "ID"), None);
    assert_eq!(twice(Part::Line, "path", "path"), used);
    // A body field is a value or a level, in either order of the calls.
    assert_eq!(twice(Part::Body, "creditor", "creditor.account"), used);
    assert_eq!(twice(Part::Body, "creditor.account", "creditor"), used);
    assert_eq!(twice(Part::Body, "creditor", "creditor-name"), None);
    assert_eq!(twice(Part::Headers, "a", "a.b"), None);
}

#[test]
fn a_part_has_at_most_32_fields_in_ascending_order() {
    let mut c = request();
    for n in (0..32).rev() {
        let name: &'static str = format!("f{n:02}").leak();
        c = c.with(Part::Headers, name, Value::Bool(true)).unwrap();
    }
    let names: Vec<_> = c.fields(Part::Headers).iter().map(|(n, _)| *n).collect();
    assert_eq!(names.len(), 32);
    assert!(names.is_sorted());
    assert_eq!(
        c.clone().with(Part::Headers, "more", Value::Null).err(),
        Some(Error::TooMany)
    );
    // The limit is for each part.
    assert!(c.with(Part::Body, "more", Value::Null).is_ok());
    // ASCII order: capital letters come first.
    let c = request()
        .with(Part::Headers, "traceparent", Value::Null)
        .and_then(|c| c.with(Part::Headers, "X-Customer-Id", Value::Null))
        .unwrap();
    assert_eq!(c.fields(Part::Headers).first().unwrap().0, "X-Customer-Id");
}

#[test]
fn key_and_amount_agree_with_the_content() {
    let with = |part, name, value| SendPayload {
        key: Some(plain("k-1")),
        amount: Some(eur(12_000)),
        content: Some(Box::new(request().with(part, name, value).unwrap())),
        ..pay("m1")
    };
    let record = |p| send(&mut recorder(), "app", "gateway", p).err();
    for (part, name, value) in [
        (Part::Headers, "Idempotency-Key", text("k-1")),
        (Part::Headers, "idempotency-key", text("k-1")),
        (Part::Body, "key", text("k-1")),
        (Part::Body, "amount", Value::Money(eur(12_000))),
        // Not the same field, so not compared.
        (Part::Headers, "Key", text("other")),
        (Part::Body, "fee.amount", Value::Money(eur(1))),
    ] {
        assert_eq!(record(with(part, name, value)), None, "{name}");
    }
    for (part, name, value) in [
        (Part::Headers, "Idempotency-Key", text("k-2")),
        (Part::Headers, "idempotency-key", text("k-2")),
        (Part::Headers, "Idempotency-Key", Value::Null),
        (Part::Body, "key", text("k-2")),
        (Part::Body, "amount", Value::Money(eur(1_200))),
        (Part::Body, "amount", text("120.00")),
        (
            Part::Body,
            "amount",
            Value::Money(WireMoney::new(12_000, CurrencyCode::new("USD").unwrap())),
        ),
    ] {
        assert_eq!(
            record(with(part, name, value)),
            Some(Error::ContentMismatch),
            "{name}"
        );
    }
    // A field that is on one side only is not compared.
    let mut one_side = with(Part::Headers, "Idempotency-Key", text("k-2"));
    one_side.key = None;
    assert_eq!(record(one_side), None);
    // The partition key of a queue message is not the idempotency key, so the two can differ.
    let mut queued = pay("m1");
    queued.key = Some(plain("k-1"));
    let place = Content::new(Format::QueueMessage).with(Part::Line, "key", text("tr-1"));
    queued.content = Some(Box::new(place.unwrap()));
    assert_eq!(record(queued), None);
}

#[test]
fn a_link_names_a_message_that_the_sender_received() {
    let mut r = recorder();
    let made_from = |id: &str, source: &str| SendPayload {
        made_from: Some(msg(source)),
        ..pay(id)
    };
    let reply_to = |id: &str, source: &str| SendPayload {
        reply_to: Some(msg(source)),
        ..pay(id)
    };
    send(&mut r, "app", "gateway", pay("m1")).unwrap();
    for (from, to, p, why) in [
        (
            "gateway",
            "ledger",
            made_from("m2", "m9"),
            Error::UnknownMessage,
        ),
        (
            "gateway",
            "ledger",
            made_from("m2", "m2"),
            Error::UnknownMessage,
        ),
        (
            "gateway",
            "app",
            reply_to("m2", "m9"),
            Error::UnknownMessage,
        ),
        // Sent, but not received yet.
        ("gateway", "ledger", made_from("m2", "m1"), Error::WrongLink),
        ("gateway", "app", reply_to("m2", "m1"), Error::WrongLink),
        // The app sent it and did not receive it: a retry has no link.
        ("app", "gateway", made_from("m2", "m1"), Error::WrongLink),
    ] {
        assert_eq!(send(&mut r, from, to, p).err(), Some(why));
    }
    receive(&mut r, "app", "gateway", "m1");
    // The gateway received it, and the app still did not.
    assert_eq!(
        send(&mut r, "app", "gateway", made_from("m2", "m1")).err(),
        Some(Error::WrongLink)
    );
    // A reply goes back to the actor that sent the request.
    assert_eq!(
        send(&mut r, "gateway", "ledger", reply_to("m2", "m1")).err(),
        Some(Error::WrongLink)
    );
    send(&mut r, "gateway", "ledger", made_from("m2", "m1")).unwrap();
    send(&mut r, "gateway", "app", reply_to("m3", "m1")).unwrap();
    assert_eq!(r.finish().unwrap().schema_version(), (1, 3));
}

#[test]
fn each_field_of_1_3_raises_the_version_and_no_other_does() {
    let version = |p: SendPayload| {
        let mut r = recorder();
        send(&mut r, "app", "gateway", pay("m1")).unwrap();
        receive(&mut r, "app", "gateway", "m1");
        send(&mut r, "gateway", "app", p).unwrap();
        r.finish().unwrap().schema_version()
    };
    assert_eq!(version(pay("m2")), (1, 0));
    let mut p = pay("m2");
    p.reply_to = Some(msg("m1"));
    assert_eq!(version(p), (1, 3));
    let mut p = pay("m2");
    p.made_from = Some(msg("m1"));
    assert_eq!(version(p), (1, 3));
    let mut p = pay("m2");
    p.content = Some(Box::new(request()));
    assert!(format!("{p:?}").contains("content: Some"));
    assert_eq!(version(p), (1, 3));
    // The debug text of a payload with no field of 1.3 is as it was.
    assert!(!format!("{:?}", pay("m2")).contains("reply_to"));
}

/// A fault can copy a message that has content and a link. The copy has the same ones.
#[test]
fn a_replayed_copy_keeps_the_content_and_the_link() {
    let mut e: Engine<()> = Engine::new(Config::new(slug("toy"), slug("replay"), 1)).unwrap();
    let (mut actors, mut edges) = (Vec::new(), Vec::new());
    declare(|a| actors.push(a), |edge| edges.push(edge));
    for a in actors {
        e.declare_actor(a.id, a.kind).unwrap();
    }
    for edge in edges {
        e.declare_edge(edge.id, edge.from, edge.to).unwrap();
    }
    let mut params = Fields::new();
    params.insert(slug("replay"), Value::Bool(true)).unwrap();
    let mut plan = FaultPlan::new();
    plan.push(FaultEcho {
        id: slug("again"),
        kind: slug("inject-message"),
        target: slug("gateway-to-ledger"),
        params: Some(params),
    })
    .unwrap();
    e.install_faults(&plan, &[FaultKind::InjectMessage])
        .unwrap();
    let outgoing = |from: &str, to: &str, payload| Outgoing {
        actor: ActorId::new(from).unwrap(),
        edge: EdgeId::new(&format!("{from}-to-{to}")).unwrap(),
        payload,
        latency: Duration::from_millis(5).unwrap(),
        on_send: Annotations::NONE,
        on_receive: Annotations::NONE,
        data: (),
    };
    e.send(outgoing("app", "gateway", pay("m1"))).unwrap();
    while let Some(next) = e.step().unwrap() {
        if let Next::Delivered(d) = next
            && d.msg == msg("m1")
        {
            let mut p = pay("m2");
            p.made_from = Some(d.msg);
            p.content = Some(Box::new(request()));
            e.send(outgoing("gateway", "ledger", p)).unwrap();
        }
    }
    let trace = e.finish().unwrap();
    let copy = trace
        .events()
        .iter()
        .find_map(|event| match &event.payload {
            Payload::Send(p) if p.duplicate_of == Some(msg("m2")) => Some(p),
            _ => None,
        })
        .unwrap();
    assert_eq!(copy.made_from, Some(msg("m1")));
    assert_eq!(copy.content.as_deref(), Some(&request()));
}

/// The gateway of a run: it forwards the request of the app, then answers it.
struct Gateway;

struct Always(Slug);

impl Invariant<()> for Always {
    fn id(&self) -> &Slug {
        &self.0
    }
    fn check(&self, (): &()) -> Result<Outcome, Error> {
        let zero = sim_core::Money::from_minor(0, sim_core::Currency::from_code("EUR")?);
        Outcome::new(zero, zero)
    }
}

impl Model for Gateway {
    type State = ();
    type Msg = ();

    fn id(&self) -> &'static str {
        "gateway"
    }
    fn params(&self) -> &[ParamSpec] {
        &[]
    }
    fn markers(&self) -> &[&str] {
        &[]
    }
    fn supported_faults(&self) -> &[FaultKind] {
        &[]
    }
    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        let mut out = Vec::new();
        declare(|a| out.push(a), |_| {});
        Ok(out)
    }
    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        let mut out = Vec::new();
        declare(|_| {}, |e| out.push(e));
        Ok(out)
    }
    fn invariants(&self, _: &Params) -> Result<Vec<Box<dyn Invariant<()>>>, Error> {
        Ok(vec![Box::new(Always(slug("always")))])
    }
    fn init(&self, _: &Params, ctx: &mut Ctx<()>) -> Result<(), Error> {
        let content = request().with(Part::Headers, "Idempotency-Key", text("k-1"))?;
        ctx.send(
            Message::new(EdgeId::new("app-to-gateway")?, slug("pay"), ())
                .key(plain("k-1"))
                .content(content),
        )
        .map(|_| ())
    }
    fn handle(&self, (): &mut (), next: Next<()>, ctx: &mut Ctx<()>) -> Result<(), Error> {
        let Next::Delivered(d) = next else {
            return Ok(());
        };
        if d.msg == msg("m1") {
            ctx.send(
                Message::new(EdgeId::new("gateway-to-ledger")?, slug("pay"), ())
                    .made_from(d.msg.clone()),
            )?;
            ctx.send(
                Message::new(EdgeId::new("gateway-to-app")?, slug("paid"), ()).reply_to(d.msg),
            )?;
        }
        Ok(())
    }
}

#[test]
fn a_model_sets_the_content_and_the_links_of_a_message() {
    let run = model::run(&Gateway, &Request::new(slug("happy"), 1))
        .unwrap()
        .run;
    let sent: Vec<&SendPayload> = run
        .trace
        .events()
        .iter()
        .filter_map(|e| match &e.payload {
            Payload::Send(p) => Some(p),
            _ => None,
        })
        .collect();
    let [first, forwarded, reply] = sent[..] else {
        panic!("{sent:?}")
    };
    let content = first.content.as_deref().unwrap();
    assert_eq!(content.format(), Format::HttpRequest);
    assert_eq!(
        content.fields(Part::Headers),
        [("Idempotency-Key", text("k-1"))]
    );
    assert_eq!(forwarded.made_from, Some(msg("m1")));
    assert_eq!(reply.reply_to, Some(msg("m1")));
    assert_eq!(run.trace.schema_version(), (1, 3));
}
