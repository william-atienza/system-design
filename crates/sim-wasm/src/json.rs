//! The compact JSON writer: a trace or an error object to bytes.
//!
//! Hand-written, so the bundle carries no serialiser. Keys appear in the fixed order of
//! `docs/contracts/trace-v1.schema.json`, so one trace has one spelling and golden files
//! compare byte for byte. There is no white space. Money is written as strings. Optional
//! fields that are absent are left out. The only numbers are the contract's plain integers
//! (`seq`, `t`, `delayed_by`, `after`, `attempt`).

use alloc::string::String;
use core::fmt::{Display, Write};

use sim_core::content::{Content, Part};
use sim_core::trace::{
    Actor, Amount, Change, DropPayload, Edge, Event, FaultEcho, Fields, InvariantPayload,
    InvariantStatus, Payload, PostEntryPayload, Quantity, ReceivePayload, RowInsertPayload,
    RowUpdatePayload, SendPayload, Side, StatePayload, TimeoutPayload, Value, WireMoney,
};
use sim_core::{Duration, Trace};

/// A growing JSON text.
#[derive(Debug, Default)]
pub struct Writer {
    out: String,
}

/// An open JSON object: writes the commas between its keys.
struct Obj<'a> {
    w: &'a mut Writer,
    first: bool,
}

impl Obj<'_> {
    /// Starts the next key and returns the writer for its value.
    fn key(&mut self, name: &str) -> &mut Writer {
        if !self.first {
            self.w.out.push(',');
        }
        self.first = false;
        self.w.string(name);
        self.w.out.push(':');
        self.w
    }

    fn close(self) {
        self.w.out.push('}');
    }
}

impl Writer {
    /// An empty writer.
    #[must_use]
    pub const fn new() -> Self {
        Self { out: String::new() }
    }

    /// The text written so far, as bytes.
    #[must_use]
    pub fn into_bytes(self) -> alloc::vec::Vec<u8> {
        self.out.into_bytes()
    }

    /// The length written so far, in bytes.
    #[must_use]
    pub const fn len(&self) -> usize {
        self.out.len()
    }

    /// `true` when nothing is written.
    #[must_use]
    pub const fn is_empty(&self) -> bool {
        self.out.is_empty()
    }

    fn obj(&mut self) -> Obj<'_> {
        self.out.push('{');
        Obj {
            w: self,
            first: true,
        }
    }

    fn display(&mut self, v: impl Display) {
        // Writing to a `String` cannot fail.
        let _ = write!(self.out, "{v}");
    }

    /// A quoted, escaped string.
    fn string(&mut self, s: &str) {
        self.out.push('"');
        for c in s.chars() {
            match c {
                '"' => self.out.push_str("\\\""),
                '\\' => self.out.push_str("\\\\"),
                '\n' => self.out.push_str("\\n"),
                '\r' => self.out.push_str("\\r"),
                '\t' => self.out.push_str("\\t"),
                c if u32::from(c) < 0x20 || c == '\u{7f}' => {
                    let _ = write!(self.out, "\\u{:04x}", u32::from(c));
                }
                c => self.out.push(c),
            }
        }
        self.out.push('"');
    }

    /// An integer written as a decimal string (`"12000"`).
    fn int_string(&mut self, v: impl Display) {
        self.out.push('"');
        self.display(v);
        self.out.push('"');
    }

    fn array<T>(&mut self, items: &[T], mut each: impl FnMut(&mut Self, &T)) {
        self.out.push('[');
        for (n, item) in items.iter().enumerate() {
            if n > 0 {
                self.out.push(',');
            }
            each(self, item);
        }
        self.out.push(']');
    }

    fn money(&mut self, m: &WireMoney) {
        let mut o = self.obj();
        o.key("minor").int_string(m.minor);
        o.key("currency").string(m.currency.as_str());
        o.close();
    }

    fn quantity(&mut self, q: &Quantity) {
        let mut o = self.obj();
        o.key("qty").int_string(q.qty);
        o.key("unit").string(q.unit.as_str());
        o.close();
    }

    fn amount(&mut self, a: &Amount) {
        match a {
            Amount::Money(m) => self.money(m),
            Amount::Quantity(q) => self.quantity(q),
        }
    }

    fn millis(&mut self, d: Duration) {
        self.display(d.as_millis());
    }

    fn value(&mut self, v: &Value) {
        match v {
            Value::Text(t) => self.string(t.as_str()),
            Value::Bool(b) => self.out.push_str(if *b { "true" } else { "false" }),
            Value::Null => self.out.push_str("null"),
            Value::Money(m) => self.money(m),
            Value::Rate(r) => {
                let mut o = self.obj();
                o.key("rate").string(r.as_str());
                o.close();
            }
            Value::Quantity(q) => self.quantity(q),
        }
    }

    fn fields(&mut self, f: &Fields) {
        let mut o = self.obj();
        for (k, v) in f.iter() {
            o.key(k.as_str()).value(v);
        }
        o.close();
    }

    fn actor(&mut self, a: &Actor) {
        let mut o = self.obj();
        o.key("id").string(a.id.as_str());
        o.key("kind").string(a.kind.as_str());
        o.close();
    }

    fn edge(&mut self, e: &Edge) {
        let mut o = self.obj();
        o.key("id").string(e.id.as_str());
        o.key("from").string(e.from.as_str());
        o.key("to").string(e.to.as_str());
        o.close();
    }

    /// One fault of a plan, as the request and the trace header both write it.
    pub fn fault(&mut self, f: &FaultEcho) {
        let mut o = self.obj();
        o.key("id").string(f.id.as_str());
        o.key("kind").string(f.kind.as_str());
        o.key("target").string(f.target.as_str());
        if let Some(p) = &f.params {
            o.key("params").fields(p);
        }
        o.close();
    }

    fn change(&mut self, c: &Change) {
        let mut o = self.obj();
        o.key("field").string(c.field.as_str());
        o.key("from").value(&c.from);
        o.key("to").value(&c.to);
        o.close();
    }

    fn send(&mut self, p: &SendPayload) {
        let mut o = self.obj();
        o.key("msg").string(p.msg.as_str());
        o.key("op").string(p.op.as_str());
        if let Some(r) = &p.reference {
            o.key("ref").string(r.as_str());
        }
        if let Some(k) = &p.key {
            o.key("key").string(k.as_str());
        }
        if let Some(a) = &p.amount {
            o.key("amount").money(a);
        }
        if let Some(n) = p.attempt {
            o.key("attempt").display(n);
        }
        if p.injected {
            o.key("injected").out.push_str("true");
        }
        if let Some(d) = &p.duplicate_of {
            o.key("duplicate_of").string(d.as_str());
        }
        // Contract 1.3: written only when set, so older traces keep their bytes.
        if let Some(m) = &p.reply_to {
            o.key("reply_to").string(m.as_str());
        }
        if let Some(m) = &p.made_from {
            o.key("made_from").string(m.as_str());
        }
        if let Some(c) = &p.content {
            o.key("content").content(c);
        }
        o.close();
    }

    fn content(&mut self, c: &Content) {
        let mut o = self.obj();
        o.key("format").string(c.format().as_str());
        for part in Part::ALL {
            let fields = c.fields(part);
            if !fields.is_empty() {
                let mut p = o.key(part.as_str()).obj();
                for (name, v) in fields {
                    p.key(name).value(v);
                }
                p.close();
            }
        }
        o.close();
    }

    fn receive(&mut self, p: &ReceivePayload) {
        let mut o = self.obj();
        o.key("msg").string(p.msg.as_str());
        if let Some(d) = p.delayed_by {
            o.key("delayed_by").millis(d);
        }
        if p.duplicate {
            o.key("duplicate").out.push_str("true");
        }
        if p.reordered {
            o.key("reordered").out.push_str("true");
        }
        o.close();
    }

    fn drop_payload(&mut self, p: &DropPayload) {
        let mut o = self.obj();
        o.key("msg").string(p.msg.as_str());
        o.key("reason").string(p.reason.as_str());
        o.close();
    }

    fn timeout(&mut self, p: &TimeoutPayload) {
        let mut o = self.obj();
        o.key("msg").string(p.msg.as_str());
        o.key("after").millis(p.after);
        o.close();
    }

    fn state(&mut self, p: &StatePayload) {
        let mut o = self.obj();
        o.key("from").string(p.from.as_str());
        o.key("to").string(p.to.as_str());
        if p.caused_by_fault {
            o.key("cause").string("fault");
        }
        if let Some(r) = &p.reference {
            o.key("ref").string(r.as_str());
        }
        if let Some(k) = &p.key {
            o.key("key").string(k.as_str());
        }
        o.close();
    }

    fn row_insert(&mut self, p: &RowInsertPayload) {
        let mut o = self.obj();
        o.key("table").string(p.table.as_str());
        o.key("key").string(p.key.as_str());
        o.key("row").fields(&p.row);
        o.close();
    }

    fn row_update(&mut self, p: &RowUpdatePayload) {
        let mut o = self.obj();
        o.key("table").string(p.table.as_str());
        o.key("key").string(p.key.as_str());
        o.key("changes").array(&p.changes, Self::change);
        o.close();
    }

    fn post_entry(&mut self, p: &PostEntryPayload) {
        let mut o = self.obj();
        o.key("entry").string(p.entry.as_str());
        o.key("transfer").string(p.transfer.as_str());
        o.key("account").string(p.account.as_str());
        o.key("side").string(match p.side {
            Side::Dr => "Dr",
            Side::Cr => "Cr",
        });
        o.key("amount").money(&p.amount);
        o.close();
    }

    fn invariant(&mut self, p: &InvariantPayload) {
        let mut o = self.obj();
        o.key("id").string(p.id.as_str());
        o.key("status").string(match p.status {
            InvariantStatus::Holds => "holds",
            InvariantStatus::Violated => "violated",
        });
        // Contract 1.2: written only when it is not the default, so older traces keep their bytes.
        if let Some(bound) = p.bound.wire() {
            o.key("bound").string(bound);
        }
        o.key("measured").amount(&p.measured);
        o.key("expected").amount(&p.expected);
        o.key("discrepancy").amount(&p.discrepancy);
        o.close();
    }

    fn event(&mut self, e: &Event) {
        let mut o = self.obj();
        o.key("seq").display(e.seq);
        o.key("t").display(e.t.as_millis());
        o.key("kind").string(e.payload.kind().as_str());
        if let Some(a) = &e.actor {
            o.key("actor").string(a.as_str());
        }
        if let Some(edge) = &e.edge {
            o.key("edge").string(edge.as_str());
        }
        if let Some(c) = &e.annotations.concurrent {
            o.key("concurrent").string(c.as_str());
        }
        if let Some(m) = &e.annotations.marker {
            o.key("marker").string(m.as_str());
        }
        let w = o.key("payload");
        match &e.payload {
            Payload::Send(p) => w.send(p),
            Payload::Receive(p) => w.receive(p),
            Payload::Drop(p) => w.drop_payload(p),
            Payload::Timeout(p) => w.timeout(p),
            Payload::State(p) => w.state(p),
            Payload::RowInsert(p) => w.row_insert(p),
            Payload::RowUpdate(p) => w.row_update(p),
            Payload::PostEntry(p) => w.post_entry(p),
            Payload::Invariant(p) => w.invariant(p),
            Payload::Marker => w.out.push_str("{}"),
        }
        o.close();
    }

    /// The whole trace, in the contract's key order.
    pub fn trace(&mut self, t: &Trace) {
        let (major, minor) = t.schema_version();
        let mut o = self.obj();
        let w = o.key("schema_version");
        w.out.push('"');
        w.display(major);
        w.out.push('.');
        w.display(minor);
        w.out.push('"');
        o.key("model").string(t.header().model.as_str());
        o.key("scenario").string(t.header().scenario.as_str());
        o.key("seed").int_string(t.header().seed);
        o.key("faults").array(t.faults(), Self::fault);
        o.key("actors").array(t.actors(), Self::actor);
        o.key("edges").array(t.edges(), Self::edge);
        o.key("events").array(t.events(), Self::event);
        o.close();
    }

    /// An error object: `schema_version` and `error` with `code`, `message` and, when the
    /// offending field is known, a JSON Pointer `path`. Its `schema_version` is the lowest
    /// version whose schema it meets: no minor version has changed the error object, so x.0.
    pub fn error(&mut self, code: &str, message: &str, path: Option<&str>) {
        let mut o = self.obj();
        let (major, minor) = (sim_core::trace::SCHEMA_VERSION.0, 0);
        let w = o.key("schema_version");
        w.out.push('"');
        w.display(major);
        w.out.push('.');
        w.display(minor);
        w.out.push('"');
        let mut e = o.key("error").obj();
        e.key("code").string(code);
        e.key("message").string(message);
        if let Some(p) = path {
            e.key("path").string(p);
        }
        e.close();
        o.close();
    }
}

#[cfg(test)]
#[allow(
    clippy::unwrap_used,
    reason = "test code: a failure should stop the test"
)]
mod tests {
    extern crate std;

    use alloc::boxed::Box;

    use sim_core::content::{Content, Format, Part};
    use sim_core::trace::{
        Actor, Amount, Annotations, Bound, CurrencyCode, Header, InvariantPayload, Payload,
        Quantity, Recorder, SendPayload, Value, WireMoney,
    };
    use sim_core::{ActorId, MsgId, Slug, Text, Time};

    /// A one-actor trace with one `invariant` event of `measured` against `expected`.
    fn one_check(measured: Amount, expected: Amount) -> sim_core::Trace {
        bounded_check(Bound::Exact, measured, expected)
    }

    /// As `one_check`, under `bound`.
    fn bounded_check(bound: Bound, measured: Amount, expected: Amount) -> sim_core::Trace {
        let slug = |s: &str| Slug::new(s).unwrap();
        let mut r = Recorder::new(
            Header {
                model: slug("toy"),
                scenario: slug("budget"),
                seed: 1,
            },
            10,
        )
        .unwrap();
        r.declare_actor(Actor {
            id: ActorId::new("app").unwrap(),
            kind: slug("client"),
        })
        .unwrap();
        let p = InvariantPayload::check_bound(slug("answer-latency"), bound, measured, expected)
            .unwrap();
        r.record(
            Time::from_millis(0).unwrap(),
            None,
            None,
            Annotations::NONE,
            Payload::Invariant(p),
        )
        .unwrap();
        r.finish().unwrap()
    }

    fn written(t: &sim_core::Trace) -> std::string::String {
        let mut w = super::Writer::new();
        w.trace(t);
        std::string::String::from_utf8(w.into_bytes()).unwrap()
    }

    /// Contract 1.1 (issue #156): quantity amounts, and the lowest version a trace needs.
    #[test]
    fn invariant_amounts_and_version() {
        let ms = |n| Amount::Quantity(Quantity::new(n, Slug::new("milliseconds").unwrap()));
        let out = written(&one_check(ms(110), ms(500)));
        assert!(out.starts_with(r#"{"schema_version":"1.1","#), "{out}");
        assert!(out.contains(
            r#""measured":{"qty":"110","unit":"milliseconds"},"expected":{"qty":"500","unit":"milliseconds"},"discrepancy":{"qty":"-390","unit":"milliseconds"}"#
        ), "{out}");
        let eur = |n| Amount::Money(WireMoney::new(n, CurrencyCode::new("EUR").unwrap()));
        let out = written(&one_check(eur(0), eur(0)));
        assert!(out.starts_with(r#"{"schema_version":"1.0","#), "{out}");
        assert!(
            out.contains(r#""discrepancy":{"minor":"0","currency":"EUR"}"#),
            "{out}"
        );
    }

    /// Contract 1.2 (issue #156): the at-most bound is written after `status`, only when
    /// set, and the trace says 1.2.
    #[test]
    fn at_most_bound_and_version() {
        let ms = |n| Amount::Quantity(Quantity::new(n, Slug::new("milliseconds").unwrap()));
        let out = written(&bounded_check(Bound::AtMost, ms(110), ms(500)));
        assert!(out.starts_with(r#"{"schema_version":"1.2","#), "{out}");
        assert!(out.contains(
            r#""status":"holds","bound":"at-most","measured":{"qty":"110","unit":"milliseconds"},"expected":{"qty":"500","unit":"milliseconds"},"discrepancy":{"qty":"0","unit":"milliseconds"}"#
        ), "{out}");
        let out = written(&bounded_check(Bound::AtMost, ms(530), ms(500)));
        assert!(out.contains(
            r#""status":"violated","bound":"at-most","measured":{"qty":"530","unit":"milliseconds"},"expected":{"qty":"500","unit":"milliseconds"},"discrepancy":{"qty":"30","unit":"milliseconds"}"#
        ), "{out}");
        assert!(!written(&one_check(ms(110), ms(500))).contains("bound"));
    }

    /// Contract 1.3 (ADR-016): the links and the content are written last, only when set, with
    /// the names of each part in ascending order.
    #[test]
    fn message_content_and_links() {
        let msg = |s: &str| MsgId::new(s).unwrap();
        let text = |s: &str| Value::Text(Text::new(s).unwrap());
        let mut p = SendPayload::new(msg("m2"), Slug::new("pay").unwrap());
        let send = |p: &SendPayload| {
            let mut w = super::Writer::new();
            w.send(p);
            std::string::String::from_utf8(w.into_bytes()).unwrap()
        };
        assert_eq!(send(&p), r#"{"msg":"m2","op":"pay"}"#);
        let content = Content::new(Format::QueueMessage)
            .with(Part::Body, "creditor.account", text("a-\"1\""))
            .and_then(|c| c.with(Part::Body, "active", Value::Bool(true)))
            .and_then(|c| c.with(Part::Line, "topic", text("payments")))
            .unwrap();
        p.duplicate_of = Some(msg("m0"));
        p.reply_to = Some(msg("m1"));
        p.made_from = Some(msg("m1"));
        p.content = Some(Box::new(content));
        assert_eq!(
            send(&p),
            r#"{"msg":"m2","op":"pay","duplicate_of":"m0","reply_to":"m1","made_from":"m1","content":{"format":"queue-message","line":{"topic":"payments"},"body":{"active":true,"creditor.account":"a-\"1\""}}}"#
        );
    }

    #[test]
    fn strings_escape_like_the_build_writer() {
        let mut w = super::Writer::new();
        w.string("a\"b\\c\n\r\t\u{1}\u{7f}é");
        assert_eq!(
            std::str::from_utf8(&w.into_bytes()).unwrap(),
            r#""a\"b\\c\n\r\t\u0001\u007fé""#
        );
    }
}
