//! What `sdc build` writes for lessons: the trace as JSON, the lesson as JSON, and the size of
//! the lesson data.
//!
//! The trace writer follows the key order of `docs/contracts/trace-v1.schema.json` and writes
//! compact JSON, so one trace has one spelling. Integers are plain, and 64-bit and money
//! amounts are strings, as the contract says. The lesson file holds the parsed `lesson.toml`
//! (sorted keys), the step prose as typed nodes, never Markdown or HTML text, for a 1.1 or later
//! lesson the card titles and outcome texts as plain strings (P0-82), and for a 1.2 lesson the
//! predict and lens texts as plain strings (P0-83).

use std::collections::BTreeMap;
use std::fmt::Write as _;

use serde_json::{Map, Value as Json};
use sim_core::Trace;
use sim_core::content::{Content, Part};
use sim_core::trace::{
    Amount, Change, Event, FaultEcho, Fields, InvariantPayload, InvariantStatus, Payload, Quantity,
    SendPayload, Side, Value, WireMoney,
};

use super::bind;
use crate::check::{LoadedLesson, card};
use crate::tree::{self, blocks_json};

/// Most gzipped bytes of one lesson's data, traces excluded ("Performance budget").
pub const LESSON_BUDGET_BYTES: usize = 20 * 1024;

/// Whether `gzip` bytes are over the budget: the budget itself is allowed.
#[must_use]
pub const fn over_budget(gzip: usize) -> bool {
    gzip > LESSON_BUDGET_BYTES
}

fn string(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c < ' ' || c == '\u{7f}' => {
                let _ = write!(out, "\\u{:04x}", u32::from(c));
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

/// `"key":` after a comma when it is not the first key of its object.
fn key(out: &mut String, first: &mut bool, k: &str) {
    if !*first {
        out.push(',');
    }
    *first = false;
    string(out, k);
    out.push(':');
}

fn num(out: &mut String, n: impl std::fmt::Display) {
    let _ = write!(out, "{n}");
}

fn money(out: &mut String, m: &WireMoney) {
    out.push_str("{\"minor\":");
    string(out, &m.minor.to_string());
    out.push_str(",\"currency\":");
    string(out, m.currency.as_str());
    out.push('}');
}

fn quantity(out: &mut String, q: &Quantity) {
    out.push_str("{\"qty\":");
    string(out, &q.qty.to_string());
    out.push_str(",\"unit\":");
    string(out, q.unit.as_str());
    out.push('}');
}

fn amount(out: &mut String, a: &Amount) {
    match a {
        Amount::Money(m) => money(out, m),
        Amount::Quantity(q) => quantity(out, q),
    }
}

fn value(out: &mut String, v: &Value) {
    match v {
        Value::Text(t) => string(out, t.as_str()),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Null => out.push_str("null"),
        Value::Money(m) => money(out, m),
        Value::Rate(r) => {
            out.push_str("{\"rate\":");
            string(out, r.as_str());
            out.push('}');
        }
        Value::Quantity(q) => quantity(out, q),
    }
}

fn fields(out: &mut String, f: &Fields) {
    out.push('{');
    let mut first = true;
    for (k, v) in f.iter() {
        key(out, &mut first, k.as_str());
        value(out, v);
    }
    out.push('}');
}

fn change(out: &mut String, c: &Change) {
    out.push_str("{\"field\":");
    string(out, c.field.as_str());
    out.push_str(",\"from\":");
    value(out, &c.from);
    out.push_str(",\"to\":");
    value(out, &c.to);
    out.push('}');
}

/// The payload object, keys in the schema's order.
fn text(out: &mut String, first: &mut bool, k: &str, v: &str) {
    key(out, first, k);
    string(out, v);
}

fn send(out: &mut String, first: &mut bool, s: &SendPayload) {
    text(out, first, "msg", s.msg.as_str());
    text(out, first, "op", s.op.as_str());
    if let Some(r) = &s.reference {
        text(out, first, "ref", r.as_str());
    }
    if let Some(k) = &s.key {
        text(out, first, "key", k.as_str());
    }
    if let Some(a) = &s.amount {
        key(out, first, "amount");
        money(out, a);
    }
    if let Some(n) = s.attempt {
        key(out, first, "attempt");
        num(out, n);
    }
    if s.injected {
        key(out, first, "injected");
        out.push_str("true");
    }
    if let Some(d) = &s.duplicate_of {
        text(out, first, "duplicate_of", d.as_str());
    }
    // Contract 1.3: written only when set, so older traces keep their bytes.
    if let Some(m) = &s.reply_to {
        text(out, first, "reply_to", m.as_str());
    }
    if let Some(m) = &s.made_from {
        text(out, first, "made_from", m.as_str());
    }
    if let Some(c) = &s.content {
        key(out, first, "content");
        content(out, c);
    }
}

fn content(out: &mut String, c: &Content) {
    out.push('{');
    let mut first = true;
    text(out, &mut first, "format", c.format().as_str());
    for part in Part::ALL {
        let fields = c.fields(part);
        if fields.is_empty() {
            continue;
        }
        key(out, &mut first, part.as_str());
        out.push('{');
        let mut inner = true;
        for (name, v) in fields {
            key(out, &mut inner, name);
            value(out, v);
        }
        out.push('}');
    }
    out.push('}');
}

fn payload(out: &mut String, p: &Payload) {
    out.push('{');
    let mut first = true;
    match p {
        Payload::Send(s) => send(out, &mut first, s),
        Payload::Receive(r) => {
            text(out, &mut first, "msg", r.msg.as_str());
            if let Some(d) = r.delayed_by {
                key(out, &mut first, "delayed_by");
                num(out, d.as_millis());
            }
            if r.duplicate {
                key(out, &mut first, "duplicate");
                out.push_str("true");
            }
            if r.reordered {
                key(out, &mut first, "reordered");
                out.push_str("true");
            }
        }
        Payload::Drop(d) => {
            text(out, &mut first, "msg", d.msg.as_str());
            text(out, &mut first, "reason", d.reason.as_str());
        }
        Payload::Timeout(t) => {
            text(out, &mut first, "msg", t.msg.as_str());
            key(out, &mut first, "after");
            num(out, t.after.as_millis());
        }
        Payload::State(s) => {
            text(out, &mut first, "from", s.from.as_str());
            text(out, &mut first, "to", s.to.as_str());
            if s.caused_by_fault {
                text(out, &mut first, "cause", "fault");
            }
            if let Some(r) = &s.reference {
                text(out, &mut first, "ref", r.as_str());
            }
            if let Some(k) = &s.key {
                text(out, &mut first, "key", k.as_str());
            }
        }
        Payload::RowInsert(r) => {
            text(out, &mut first, "table", r.table.as_str());
            text(out, &mut first, "key", r.key.as_str());
            key(out, &mut first, "row");
            fields(out, &r.row);
        }
        Payload::RowUpdate(r) => {
            text(out, &mut first, "table", r.table.as_str());
            text(out, &mut first, "key", r.key.as_str());
            key(out, &mut first, "changes");
            out.push('[');
            for (n, c) in r.changes.iter().enumerate() {
                if n > 0 {
                    out.push(',');
                }
                change(out, c);
            }
            out.push(']');
        }
        Payload::PostEntry(p) => {
            text(out, &mut first, "entry", p.entry.as_str());
            text(out, &mut first, "transfer", p.transfer.as_str());
            text(out, &mut first, "account", p.account.as_str());
            text(
                out,
                &mut first,
                "side",
                match p.side {
                    Side::Dr => "Dr",
                    Side::Cr => "Cr",
                },
            );
            key(out, &mut first, "amount");
            money(out, &p.amount);
        }
        Payload::Invariant(i) => invariant(out, &mut first, i),
        Payload::Marker => {}
    }
    out.push('}');
}

fn invariant(out: &mut String, first: &mut bool, i: &InvariantPayload) {
    text(out, first, "id", i.id.as_str());
    text(
        out,
        first,
        "status",
        match i.status {
            InvariantStatus::Holds => "holds",
            InvariantStatus::Violated => "violated",
        },
    );
    // Contract 1.2: written only when it is not the default, so older traces keep
    // their bytes.
    if let Some(bound) = i.bound.wire() {
        text(out, first, "bound", bound);
    }
    for (k, m) in [
        ("measured", &i.measured),
        ("expected", &i.expected),
        ("discrepancy", &i.discrepancy),
    ] {
        key(out, first, k);
        amount(out, m);
    }
}

fn event(out: &mut String, e: &Event) {
    out.push_str("{\"seq\":");
    num(out, e.seq);
    out.push_str(",\"t\":");
    num(out, e.t.as_millis());
    out.push_str(",\"kind\":");
    string(out, e.payload.kind().as_str());
    if let Some(a) = &e.actor {
        out.push_str(",\"actor\":");
        string(out, a.as_str());
    }
    if let Some(edge) = &e.edge {
        out.push_str(",\"edge\":");
        string(out, edge.as_str());
    }
    if let Some(c) = &e.annotations.concurrent {
        out.push_str(",\"concurrent\":");
        string(out, c.as_str());
    }
    if let Some(m) = &e.annotations.marker {
        out.push_str(",\"marker\":");
        string(out, m.as_str());
    }
    out.push_str(",\"payload\":");
    payload(out, &e.payload);
    out.push('}');
}

fn fault(out: &mut String, f: &FaultEcho) {
    out.push_str("{\"id\":");
    string(out, f.id.as_str());
    out.push_str(",\"kind\":");
    string(out, f.kind.as_str());
    out.push_str(",\"target\":");
    string(out, f.target.as_str());
    if let Some(p) = &f.params {
        out.push_str(",\"params\":");
        fields(out, p);
    }
    out.push('}');
}

/// The trace as compact JSON in the contract's key order, with no trailing newline.
#[must_use]
pub fn trace_json(t: &Trace) -> String {
    let (major, minor) = t.schema_version();
    let mut out = String::new();
    let _ = write!(out, "{{\"schema_version\":\"{major}.{minor}\",\"model\":");
    string(&mut out, t.header().model.as_str());
    out.push_str(",\"scenario\":");
    string(&mut out, t.header().scenario.as_str());
    out.push_str(",\"seed\":");
    string(&mut out, &t.header().seed.to_string());
    out.push_str(",\"faults\":[");
    for (n, f) in t.faults().iter().enumerate() {
        if n > 0 {
            out.push(',');
        }
        fault(&mut out, f);
    }
    out.push_str("],\"actors\":[");
    for (n, a) in t.actors().iter().enumerate() {
        if n > 0 {
            out.push(',');
        }
        out.push_str("{\"id\":");
        string(&mut out, a.id.as_str());
        out.push_str(",\"kind\":");
        string(&mut out, a.kind.as_str());
        out.push('}');
    }
    out.push_str("],\"edges\":[");
    for (n, e) in t.edges().iter().enumerate() {
        if n > 0 {
            out.push(',');
        }
        out.push_str("{\"id\":");
        string(&mut out, e.id.as_str());
        out.push_str(",\"from\":");
        string(&mut out, e.from.as_str());
        out.push_str(",\"to\":");
        string(&mut out, e.to.as_str());
        out.push('}');
    }
    out.push_str("],\"events\":[");
    for (n, e) in t.events().iter().enumerate() {
        if n > 0 {
            out.push(',');
        }
        event(&mut out, e);
    }
    out.push_str("]}");
    out
}

/// The compiled lesson (`$defs/lessonJson` of the lesson schema): the `lesson.toml` fields
/// (with `outcomes` when a 1.1 lesson declares them); under `prose`, the steps of each language
/// as typed nodes, by step id; for a 1.1 or later lesson, `titles.<lang>.<step-id>` and
/// `outcome_texts.<lang>.<outcome-id>` as plain strings (ruling on #103); for a 1.2 lesson,
/// `predict_texts.<lang>.<step-id>` (`question`, `options` by option id, and `reason`) and
/// `lens_texts.<lang>.<note-id>` as plain strings (P0-83); `design_names.<lang>.<scenario-id>`
/// when a steps file names a design (P1-105); `field_notes.<lang>.<field-name>` when a steps file
/// of a 1.4 lesson has a field note (P1-279); and `traces`, which
/// maps each scenario id to its default trace file, relative to the output folder, so the
/// player needs no naming rule of its own. It also resolves, once, which scenario each step
/// plays (`steps[].scenario`) and which one the page loads by default (`default_scenario`), so
/// no reader re-derives the part fallback (#161, #166). A lesson that names no part scenario
/// plays the same traces as before. `ages` has the age of the balance of each step in
/// milliseconds, where the step has one: it goes into `steps[].app.age_ms`.
#[must_use]
pub fn lesson_json(
    loaded: &LoadedLesson,
    trace_files: &[(String, String)],
    ages: &[Option<u64>],
) -> String {
    // A `Lesson` is plain data; serialising it cannot fail. An empty object would fail the
    // schema check downstream rather than pass unnoticed.
    let mut doc = match serde_json::to_value(&loaded.lesson) {
        Ok(Json::Object(o)) => o,
        _ => Map::new(),
    };
    let strings = |m: BTreeMap<String, String>| -> Json {
        Json::Object(m.into_iter().map(|(k, v)| (k, Json::String(v))).collect())
    };
    let mut prose = Map::new();
    let mut titles = Map::new();
    let mut outcome_texts = Map::new();
    let mut predict_texts = Map::new();
    let mut lens_texts = Map::new();
    let mut design_names = Map::new();
    let mut field_notes = Map::new();
    for (lang, file, text) in &loaded.prose {
        let tree = tree::parse(text);
        let steps: Map<String, Json> = tree
            .sections
            .iter()
            .filter(|s| !tree::is_text_section(tree::split_heading(&s.id).0))
            .map(|s| {
                (
                    tree::split_heading(&s.id).0.to_owned(),
                    blocks_json(&s.blocks),
                )
            })
            .collect();
        prose.insert(lang.clone(), Json::Object(steps));
        // `sdc check` has reported every problem already; the build stops before this on any.
        let card = card::read(file, &tree, &loaded.lesson, &mut Vec::new());
        titles.insert(lang.clone(), strings(card.titles));
        outcome_texts.insert(lang.clone(), strings(card.outcomes));
        let predicts: Map<String, Json> = card
            .predicts
            .into_iter()
            .map(|(step, p)| {
                let mut o = Map::new();
                o.insert("question".into(), Json::String(p.question));
                o.insert("options".into(), strings(p.options));
                o.insert("reason".into(), Json::String(p.reason));
                (step, Json::Object(o))
            })
            .collect();
        predict_texts.insert(lang.clone(), Json::Object(predicts));
        lens_texts.insert(lang.clone(), strings(card.lens));
        if !card.designs.is_empty() {
            design_names.insert(lang.clone(), strings(card.designs));
        }
        if !card.fields.is_empty() {
            let notes = card.fields.into_iter().map(|(k, (note, _))| (k, note));
            field_notes.insert(lang.clone(), strings(notes.collect()));
        }
    }
    doc.insert("prose".into(), Json::Object(prose));
    // The build is the one place that knows which scenario each step plays (P0-82, #161, #166).
    // A lesson has at least one scenario, so the default always resolves.
    let lesson = &loaded.lesson;
    if let Some(Json::Array(steps)) = doc.get_mut("steps") {
        for (step, out) in lesson.steps.iter().zip(steps.iter_mut()) {
            if let (Json::Object(o), Some(id)) = (out, bind::played_scenario(lesson, step.part)) {
                o.insert("scenario".into(), Json::String(id.to_owned()));
            }
        }
        for (out, age) in steps.iter_mut().zip(ages) {
            if let (Some(Json::Object(app)), Some(ms)) = (out.get_mut("app"), age) {
                app.insert("age_ms".into(), (*ms).into());
            }
        }
    }
    if let Some(id) = bind::default_scenario(lesson) {
        doc.insert("default_scenario".into(), Json::String(id.to_owned()));
    }
    if loaded.lesson.schema_version.has_step_text() {
        doc.insert("titles".into(), Json::Object(titles));
        doc.insert("outcome_texts".into(), Json::Object(outcome_texts));
    }
    // Schema 1.2 (P0-83): the companions' texts. A 1.0 or 1.1 lesson has none, and its
    // lesson.json keeps its bytes.
    if loaded.lesson.schema_version.has_companions() {
        doc.insert("predict_texts".into(), Json::Object(predict_texts));
        doc.insert("lens_texts".into(), Json::Object(lens_texts));
    }
    // The names of the designs (P1-105). A lesson that names none keeps its bytes.
    if !design_names.is_empty() {
        doc.insert("design_names".into(), Json::Object(design_names));
    }
    // Schema 1.4 (P1-279): the field notes. A lesson with none has no key.
    if !field_notes.is_empty() {
        doc.insert("field_notes".into(), Json::Object(field_notes));
    }
    let traces: Map<String, Json> = trace_files
        .iter()
        .map(|(id, file)| (id.clone(), Json::String(file.clone())))
        .collect();
    doc.insert("traces".into(), Json::Object(traces));
    let mut text = serde_json::to_string_pretty(&Json::Object(doc)).unwrap_or_default();
    text.push('\n');
    text
}

// The size of the gzipped lesson data. A compressor crate would be a new dependency for one
// number, so the size is measured with a small LZ77 matcher priced at the fixed Huffman code of
// RFC 1951. The fixed code is never smaller than gzip's usual dynamic code, so a lesson under
// the budget here is under it with `gzip -9`, and the reported size is slightly high, never low.

const LEN_BASE: [usize; 29] = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
    163, 195, 227, 258,
];
const LEN_EXTRA: [usize; 29] = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE: [usize; 30] = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
    2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA: [usize; 30] = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
    13,
];
const WINDOW: usize = 32 * 1024;
const MAX_MATCH: usize = 258;
const MAX_CHAIN: usize = 64;

fn code_of(table: &[usize], v: usize) -> usize {
    table.iter().rposition(|&b| b <= v).unwrap_or(0)
}

/// Bits of one literal in the fixed code.
fn literal_bits(b: u8) -> usize {
    if b < 144 { 8 } else { 9 }
}

/// Bits of one (length, distance) pair in the fixed code.
fn match_bits(len: usize, dist: usize) -> usize {
    let lc = code_of(&LEN_BASE, len);
    let dc = code_of(&DIST_BASE, dist);
    // Length codes 257 to 279 take 7 bits and 280 to 285 take 8; distance codes take 5.
    let sym: usize = if lc < 23 { 7 } else { 8 };
    let extra = LEN_EXTRA
        .get(lc)
        .copied()
        .unwrap_or(0)
        .saturating_add(DIST_EXTRA.get(dc).copied().unwrap_or(0));
    sym.saturating_add(5).saturating_add(extra)
}

fn hash3(d: &[u8], i: usize) -> Option<usize> {
    let at = |n: usize| d.get(i.checked_add(n)?).map(|&b| usize::from(b));
    Some((at(0)?.wrapping_mul(1024) ^ at(1)?.wrapping_mul(32) ^ at(2)?) & 0x7fff)
}

/// The gzipped size of `data` in bytes, as described above.
#[must_use]
pub fn gzip_size(data: &[u8]) -> usize {
    let mut head = vec![usize::MAX; 0x8000];
    let mut prev = vec![usize::MAX; data.len()];
    // The gzip header and trailer are 18 bytes, the block header 3 bits, the end code 7.
    let mut bits: usize = 3 + 7;
    let mut i = 0usize;
    while i < data.len() {
        let mut best = (0usize, 0usize);
        let h = hash3(data, i);
        if let Some(h) = h {
            let mut cand = head.get(h).copied().unwrap_or(usize::MAX);
            let mut steps = 0;
            while cand != usize::MAX && steps < MAX_CHAIN && i.saturating_sub(cand) <= WINDOW {
                let mut n = 0usize;
                while n < MAX_MATCH
                    && data.get(i.saturating_add(n)).is_some()
                    && data.get(i.saturating_add(n)) == data.get(cand.saturating_add(n))
                {
                    n = n.saturating_add(1);
                }
                if n > best.0 {
                    best = (n, i.saturating_sub(cand));
                }
                cand = prev.get(cand).copied().unwrap_or(usize::MAX);
                steps = steps.saturating_add(1);
            }
        }
        let advance = if best.0 >= 3 {
            bits = bits.saturating_add(match_bits(best.0, best.1));
            best.0
        } else {
            bits = bits.saturating_add(literal_bits(data.get(i).copied().unwrap_or(0)));
            1
        };
        for j in i..i.saturating_add(advance) {
            if let (Some(h), Some(link)) = (hash3(data, j), prev.get_mut(j))
                && let Some(slot) = head.get_mut(h)
            {
                *link = *slot;
                *slot = j;
            }
        }
        i = i.saturating_add(advance);
    }
    bits.div_ceil(8).saturating_add(18)
}

#[cfg(test)]
#[allow(
    clippy::unwrap_used,
    reason = "test code: a failure should stop the test"
)]
mod tests {
    use super::*;
    use sim_core::trace::{
        Actor, Annotations, Bound, CurrencyCode, Header, InvariantPayload, Payload, Recorder,
    };
    use sim_core::{ActorId, Slug, Time};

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

    /// Contract 1.1 (issue #156): quantity amounts, and the lowest version a trace needs.
    #[test]
    fn invariant_amounts_and_version() {
        let ms = |n| Amount::Quantity(Quantity::new(n, Slug::new("milliseconds").unwrap()));
        let out = trace_json(&one_check(ms(110), ms(500)));
        assert!(out.starts_with(r#"{"schema_version":"1.1","#), "{out}");
        assert!(out.contains(
            r#""measured":{"qty":"110","unit":"milliseconds"},"expected":{"qty":"500","unit":"milliseconds"},"discrepancy":{"qty":"-390","unit":"milliseconds"}"#
        ), "{out}");
        let eur = |n| Amount::Money(WireMoney::new(n, CurrencyCode::new("EUR").unwrap()));
        let out = trace_json(&one_check(eur(0), eur(0)));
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
        let out = trace_json(&bounded_check(Bound::AtMost, ms(110), ms(500)));
        assert!(out.starts_with(r#"{"schema_version":"1.2","#), "{out}");
        assert!(out.contains(
            r#""status":"holds","bound":"at-most","measured":{"qty":"110","unit":"milliseconds"},"expected":{"qty":"500","unit":"milliseconds"},"discrepancy":{"qty":"0","unit":"milliseconds"}"#
        ), "{out}");
        let out = trace_json(&bounded_check(Bound::AtMost, ms(530), ms(500)));
        assert!(out.contains(
            r#""status":"violated","bound":"at-most","measured":{"qty":"530","unit":"milliseconds"},"expected":{"qty":"500","unit":"milliseconds"},"discrepancy":{"qty":"30","unit":"milliseconds"}"#
        ), "{out}");
        assert!(!trace_json(&one_check(ms(110), ms(500))).contains("bound"));
    }

    #[test]
    fn repeated_text_compresses() {
        let text = "the same line again\n".repeat(200);
        let size = gzip_size(text.as_bytes());
        assert!(size < 200, "{size}");
        assert!(gzip_size(b"") >= 18);
    }

    #[test]
    fn the_budget_itself_passes() {
        assert!(!over_budget(LESSON_BUDGET_BYTES));
        assert!(over_budget(LESSON_BUDGET_BYTES + 1));
        assert_eq!(LESSON_BUDGET_BYTES, 20480);
    }

    #[test]
    fn escapes() {
        let mut s = String::new();
        string(&mut s, "a\"b\\c\n\u{1}");
        assert_eq!(s, "\"a\\\"b\\\\c\\n\\u0001\"");
    }
}
