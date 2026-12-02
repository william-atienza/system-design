//! Bounded input parsing: request bytes to a model and a [`Request`], or a typed failure.
//!
//! The request is hostile input (S7). Before anything else it must fit in 64 KiB and be valid
//! UTF-8. The parser is hand-written and applies the contract's raw bounds: nesting at most
//! 10 deep, no duplicate keys, no `__proto__` key, no lone surrogate, and no number that is
//! not a plain integer. Then every field is checked against the request shape of
//! `docs/trace-contract.md`: unknown fields are errors. Nothing here panics or recurses
//! deeper than the depth limit; every failure is a [`Failure`] the caller turns into an
//! error object.

use alloc::collections::BTreeMap;
use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;
use core::str::FromStr;

use sim_core::trace::{FaultEcho, Fields, Quantity, Value, WireMoney, WireRate};
use sim_core::{AnyModel, Money, Request, Slug, Text};

/// Largest request, in bytes (ADR-002, `docs/trace-contract.md`).
pub const MAX_REQUEST_BYTES: usize = 64 * 1024;
/// Deepest nesting of arrays and objects.
pub const MAX_DEPTH: usize = 10;
/// Longest JSON Pointer an error object carries.
const MAX_PATH: usize = 256;

/// The contract's error codes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Code {
    /// The bytes are not valid JSON, or break a raw bound.
    InvalidJson,
    /// The JSON is not a valid request.
    InvalidRequest,
    /// The request names a schema version this engine does not run.
    UnsupportedVersion,
    /// No model with the requested id is built into this bundle.
    UnknownModel,
    /// No scenario with the requested name.
    UnknownScenario,
    /// A size, depth, count or step limit is exceeded.
    LimitExceeded,
    /// A bug.
    Internal,
}

impl Code {
    /// The code as the contract spells it.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::InvalidJson => "invalid-json",
            Self::InvalidRequest => "invalid-request",
            Self::UnsupportedVersion => "unsupported-version",
            Self::UnknownModel => "unknown-model",
            Self::UnknownScenario => "unknown-scenario",
            Self::LimitExceeded => "limit-exceeded",
            Self::Internal => "internal",
        }
    }
}

/// Why a request was refused: a code, a fixed message and, when known, a JSON Pointer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Failure {
    /// The contract error code.
    pub code: Code,
    /// A fixed description, safe to show a learner. Never echoes the input.
    pub message: &'static str,
    /// JSON Pointer to the offending field, when there is one.
    pub path: Option<String>,
}

impl Failure {
    /// A failure with no path.
    #[must_use]
    pub const fn new(code: Code, message: &'static str) -> Self {
        Self {
            code,
            message,
            path: None,
        }
    }

    /// A failure at `path` (dropped if it would be longer than the contract allows).
    #[must_use]
    pub fn at(code: Code, message: &'static str, path: &str) -> Self {
        Self {
            code,
            message,
            path: (path.len() <= MAX_PATH).then(|| String::from(path)),
        }
    }
}

type Res<T> = Result<T, Failure>;

/// A parsed JSON value. Numbers never reach this type: the contract's requests carry none.
#[derive(Debug)]
enum Json {
    Null,
    Bool(bool),
    Num,
    Str(String),
    Arr(Vec<Json>),
    Obj(BTreeMap<String, Json>),
}

struct Parser<'a> {
    s: &'a [u8],
    pos: usize,
}

const fn bad(message: &'static str) -> Failure {
    Failure::new(Code::InvalidJson, message)
}

impl Parser<'_> {
    fn peek(&self) -> Option<u8> {
        self.s.get(self.pos).copied()
    }

    fn bump(&mut self) {
        self.pos = self.pos.saturating_add(1);
    }

    fn ws(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.bump();
        }
    }

    fn eat(&mut self, c: u8) -> bool {
        if self.peek() == Some(c) {
            self.bump();
            true
        } else {
            false
        }
    }

    fn word(&mut self, w: &str, v: Json) -> Res<Json> {
        for b in w.bytes() {
            if !self.eat(b) {
                return Err(bad("unexpected token"));
            }
        }
        Ok(v)
    }

    fn value(&mut self, depth: usize) -> Res<Json> {
        if depth > MAX_DEPTH {
            return Err(Failure::new(Code::LimitExceeded, "nesting too deep"));
        }
        self.ws();
        match self.peek() {
            Some(b'{') => self.object(depth),
            Some(b'[') => self.array(depth),
            Some(b'"') => self.string().map(Json::Str),
            Some(b't') => self.word("true", Json::Bool(true)),
            Some(b'f') => self.word("false", Json::Bool(false)),
            Some(b'n') => self.word("null", Json::Null),
            Some(b'-' | b'0'..=b'9') => self.number(),
            _ => Err(bad("unexpected token")),
        }
    }

    fn number(&mut self) -> Res<Json> {
        let negative = self.eat(b'-');
        match self.peek() {
            Some(b'0') => {
                self.bump();
                if negative {
                    return Err(bad("negative zero"));
                }
            }
            Some(b'1'..=b'9') => {
                while matches!(self.peek(), Some(b'0'..=b'9')) {
                    self.bump();
                }
            }
            _ => return Err(bad("malformed number")),
        }
        if matches!(self.peek(), Some(b'.' | b'e' | b'E' | b'0'..=b'9')) {
            return Err(bad("numbers must be plain integers"));
        }
        Ok(Json::Num)
    }

    fn hex4(&mut self) -> Res<u32> {
        let mut v: u32 = 0;
        for _ in 0..4 {
            let d = self
                .peek()
                .and_then(|b| char::from(b).to_digit(16))
                .ok_or_else(|| bad("malformed escape"))?;
            self.bump();
            v = v
                .checked_mul(16)
                .and_then(|x| x.checked_add(d))
                .ok_or_else(|| bad("malformed escape"))?;
        }
        Ok(v)
    }

    fn string(&mut self) -> Res<String> {
        self.bump();
        let mut out = Vec::new();
        loop {
            let b = self.peek().ok_or_else(|| bad("unterminated string"))?;
            self.bump();
            match b {
                b'"' => break,
                b'\\' => {
                    let e = self.peek().ok_or_else(|| bad("unterminated string"))?;
                    self.bump();
                    let c = match e {
                        b'"' => '"',
                        b'\\' => '\\',
                        b'/' => '/',
                        b'b' => '\u{8}',
                        b'f' => '\u{c}',
                        b'n' => '\n',
                        b'r' => '\r',
                        b't' => '\t',
                        b'u' => self.unicode()?,
                        _ => return Err(bad("malformed escape")),
                    };
                    let mut buf = [0u8; 4];
                    out.extend_from_slice(c.encode_utf8(&mut buf).as_bytes());
                }
                0..=0x1f => return Err(bad("control character in string")),
                _ => out.push(b),
            }
        }
        // The whole request was checked as UTF-8 and escapes add only whole characters.
        String::from_utf8(out).map_err(|_| bad("not valid UTF-8"))
    }

    fn unicode(&mut self) -> Res<char> {
        let lone = || bad("lone surrogate");
        let first = u16::try_from(self.hex4()?).map_err(|_| lone())?;
        let mut units = [first, 0];
        let used = if (0xD800..0xDC00).contains(&first) {
            if !(self.eat(b'\\') && self.eat(b'u')) {
                return Err(lone());
            }
            units[1] = u16::try_from(self.hex4()?).map_err(|_| lone())?;
            2
        } else {
            1
        };
        char::decode_utf16(units.iter().copied().take(used))
            .next()
            .and_then(Result::ok)
            .ok_or_else(lone)
    }

    fn array(&mut self, depth: usize) -> Res<Json> {
        self.bump();
        let mut items = Vec::new();
        self.ws();
        if self.eat(b']') {
            return Ok(Json::Arr(items));
        }
        loop {
            items.push(self.value(depth.saturating_add(1))?);
            self.ws();
            if self.eat(b']') {
                return Ok(Json::Arr(items));
            }
            if !self.eat(b',') {
                return Err(bad("expected , or ]"));
            }
        }
    }

    fn object(&mut self, depth: usize) -> Res<Json> {
        self.bump();
        let mut map = BTreeMap::new();
        self.ws();
        if self.eat(b'}') {
            return Ok(Json::Obj(map));
        }
        loop {
            self.ws();
            if self.peek() != Some(b'"') {
                return Err(bad("expected a key"));
            }
            let key = self.string()?;
            if key == "__proto__" {
                return Err(bad("forbidden key"));
            }
            self.ws();
            if !self.eat(b':') {
                return Err(bad("expected :"));
            }
            let v = self.value(depth.saturating_add(1))?;
            if map.insert(key, v).is_some() {
                return Err(bad("duplicate key"));
            }
            self.ws();
            if self.eat(b'}') {
                return Ok(Json::Obj(map));
            }
            if !self.eat(b',') {
                return Err(bad("expected , or }"));
            }
        }
    }
}

fn parse_document(bytes: &[u8]) -> Res<Json> {
    if bytes.len() > MAX_REQUEST_BYTES {
        return Err(Failure::new(
            Code::LimitExceeded,
            "request larger than 64 KiB",
        ));
    }
    core::str::from_utf8(bytes).map_err(|_| bad("not valid UTF-8"))?;
    let mut p = Parser { s: bytes, pos: 0 };
    let v = p.value(1)?;
    p.ws();
    if p.pos < bytes.len() {
        return Err(bad("trailing data"));
    }
    Ok(v)
}

// ---- request shape ----

fn child(path: &str, key: &str) -> String {
    let mut s = String::from(path);
    s.push('/');
    for c in key.chars() {
        match c {
            '~' => s.push_str("~0"),
            '/' => s.push_str("~1"),
            c => s.push(c),
        }
    }
    s
}

fn fail_at(message: &'static str, path: &str) -> Failure {
    Failure::at(Code::InvalidRequest, message, path)
}

/// An object whose keys are all in `allowed`.
fn object<'a>(v: &'a Json, path: &str, allowed: &[&str]) -> Res<&'a BTreeMap<String, Json>> {
    let Json::Obj(map) = v else {
        return Err(fail_at("expected an object", path));
    };
    if let Some(k) = map.keys().find(|k| !allowed.contains(&k.as_str())) {
        return Err(fail_at("unknown field", &child(path, k)));
    }
    Ok(map)
}

fn required<'a>(map: &'a BTreeMap<String, Json>, key: &str, path: &str) -> Res<&'a Json> {
    map.get(key)
        .ok_or_else(|| fail_at("missing field", &child(path, key)))
}

fn text<'a>(v: &'a Json, path: &str) -> Res<&'a str> {
    match v {
        Json::Str(s) => Ok(s),
        _ => Err(fail_at("expected a string", path)),
    }
}

fn slug_at(v: &Json, path: &str) -> Res<Slug> {
    Slug::new(text(v, path)?).map_err(|_| fail_at("not a valid slug", path))
}

fn is_canonical_uint(s: &str) -> bool {
    s == "0" || (!s.is_empty() && !s.starts_with('0') && s.bytes().all(|b| b.is_ascii_digit()))
}

fn int_string(v: &Json, path: &str) -> Res<i128> {
    let s = text(v, path)?;
    let digits = s.strip_prefix('-').unwrap_or(s);
    if s.len() > 40 || !is_canonical_uint(digits) || (s.starts_with('-') && digits == "0") {
        return Err(fail_at("not an integer string", path));
    }
    i128::from_str(s).map_err(|_| fail_at("not an integer string", path))
}

fn value_at(v: &Json, path: &str) -> Res<Value> {
    match v {
        Json::Str(s) => Text::new(s).map(Value::Text).map_err(|_| {
            fail_at(
                "not valid text: too long, or a control or invisible character",
                path,
            )
        }),
        Json::Bool(b) => Ok(Value::Bool(*b)),
        Json::Null => Ok(Value::Null),
        Json::Num => Err(fail_at("numbers are not allowed here", path)),
        Json::Arr(_) => Err(fail_at("arrays are not allowed here", path)),
        Json::Obj(map) => {
            if map.contains_key("minor") {
                let m = object(v, path, &["minor", "currency"])?;
                let minor = text(required(m, "minor", path)?, &child(path, "minor"))?;
                let currency = text(required(m, "currency", path)?, &child(path, "currency"))?;
                let money = Money::parse(minor, currency)
                    .map_err(|_| fail_at("not a valid amount", path))?;
                Ok(Value::Money(WireMoney::new(
                    money.minor(),
                    money.currency().code(),
                )))
            } else if map.contains_key("rate") {
                let m = object(v, path, &["rate"])?;
                let rate = text(required(m, "rate", path)?, &child(path, "rate"))?;
                WireRate::new(rate)
                    .map(Value::Rate)
                    .map_err(|_| fail_at("not a valid rate", path))
            } else {
                let m = object(v, path, &["qty", "unit"])?;
                let qty = int_string(required(m, "qty", path)?, &child(path, "qty"))?;
                let unit = slug_at(required(m, "unit", path)?, &child(path, "unit"))?;
                Ok(Value::Quantity(Quantity { qty, unit }))
            }
        }
    }
}

fn fields_at(v: &Json, path: &str) -> Res<Fields> {
    let Json::Obj(map) = v else {
        return Err(fail_at("expected an object", path));
    };
    let mut fields = Fields::new();
    for (k, val) in map {
        let here = child(path, k);
        let key = Slug::new(k).map_err(|_| fail_at("not a valid slug", &here))?;
        fields
            .insert(key, value_at(val, &here)?)
            .map_err(|_| Failure::at(Code::LimitExceeded, "too many fields", path))?;
    }
    Ok(fields)
}

fn version(v: &Json) -> Res<()> {
    const PATH: &str = "/schema_version";
    let s = text(v, PATH)?;
    let (major, minor) = s
        .split_once('.')
        .filter(|(a, b)| is_canonical_uint(a) && is_canonical_uint(b) && b.len() <= 4)
        .ok_or_else(|| fail_at("not a major.minor version", PATH))?;
    let (major, minor) = (
        u32::from_str(major).map_err(|_| fail_at("not a major.minor version", PATH))?,
        u32::from_str(minor).map_err(|_| fail_at("not a major.minor version", PATH))?,
    );
    let (my_major, my_minor) = sim_core::trace::SCHEMA_VERSION;
    if major == u32::from(my_major) && minor <= u32::from(my_minor) {
        Ok(())
    } else {
        Err(Failure::at(
            Code::UnsupportedVersion,
            "this engine runs trace version 1.0",
            PATH,
        ))
    }
}

fn faults_at(v: &Json, path: &str) -> Res<sim_core::FaultPlan> {
    let Json::Arr(items) = v else {
        return Err(fail_at("expected an array", path));
    };
    let mut plan = sim_core::FaultPlan::new();
    for (n, item) in items.iter().enumerate() {
        let here = child(path, &format!("{n}"));
        let m = object(item, &here, &["id", "kind", "target", "params"])?;
        let echo = FaultEcho {
            id: slug_at(required(m, "id", &here)?, &child(&here, "id"))?,
            kind: slug_at(required(m, "kind", &here)?, &child(&here, "kind"))?,
            target: slug_at(required(m, "target", &here)?, &child(&here, "target"))?,
            params: m
                .get("params")
                .map(|p| fields_at(p, &child(&here, "params")))
                .transpose()?,
        };
        plan.push(echo)
            .map_err(|_| Failure::at(Code::LimitExceeded, "too many faults or parameters", path))?;
    }
    Ok(plan)
}

/// A request the engine can run: the model it names and the run to ask of it.
pub struct Parsed {
    /// The model, built into this bundle.
    pub model: &'static (dyn AnyModel + Sync),
    /// The run to ask of it.
    pub request: Request,
}

/// Parses and checks a run request. Bounded: it never reads more than 64 KiB, never nests
/// deeper than 10 and never allocates more than a small multiple of the input.
///
/// # Errors
/// A [`Failure`] with the contract error code, a fixed message and, where known, a pointer.
pub fn parse_request(bytes: &[u8]) -> Result<Parsed, Failure> {
    let doc = parse_document(bytes)?;
    let top = object(
        &doc,
        "",
        &[
            "schema_version",
            "model",
            "scenario",
            "seed",
            "params",
            "faults",
        ],
    )?;
    version(required(top, "schema_version", "")?)?;
    let model_id = text(required(top, "model", "")?, "/model")?;
    let scenario = slug_at(required(top, "scenario", "")?, "/scenario")?;
    let seed = {
        let s = text(required(top, "seed", "")?, "/seed")?;
        if s.len() > 20 || !is_canonical_uint(s) {
            return Err(fail_at("not an unsigned integer string", "/seed"));
        }
        u64::from_str(s).map_err(|_| fail_at("seed larger than a u64", "/seed"))?
    };
    let params = fields_at(required(top, "params", "")?, "/params")?;
    let faults = faults_at(required(top, "faults", "")?, "/faults")?;
    let model = sim_models::find(model_id).ok_or_else(|| {
        Failure::at(
            Code::UnknownModel,
            "no model with this id in this bundle",
            "/model",
        )
    })?;
    let mut request = Request::new(scenario, seed);
    request.params = params;
    request.faults = faults;
    Ok(Parsed { model, request })
}
