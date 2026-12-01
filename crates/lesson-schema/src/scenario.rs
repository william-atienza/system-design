//! Scenarios: a model id, parameters, a fault plan and a seed, in the shapes of the trace
//! contract's run request (`docs/trace-contract.md`), so `sdc build` passes them through as is.

use core::fmt;
use core::marker::PhantomData;
use std::collections::BTreeMap;

use serde::de::{Error as _, MapAccess, Visitor};
use serde::{Deserialize, Deserializer, Serialize};

use crate::ident::{List, Slug, Text, checked_str};
use crate::limits::{
    MAX_FAULT_PARAMS, MAX_FAULTS, MAX_PARAMS, MAX_RATE_FRACTION_DIGITS, MAX_TEXT_LEN,
};
use crate::money::{Currency, MinorUnits, Money};

/// One authored path through a model: "happy path", "response lost".
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scenario {
    /// Stable id; parts and the URL fragment name it.
    pub id: Slug,
    /// The `sim-models` model id.
    pub model: Slug,
    /// The PRNG seed.
    pub seed: Seed,
    /// Model parameters.
    #[serde(default)]
    pub params: Params<MAX_PARAMS>,
    /// The fault plan, applied in order. Every kind must be in the lesson's `supported_faults`.
    #[serde(default)]
    pub faults: List<Fault, 0, MAX_FAULTS>,
}

/// One fault in a plan, in the trace contract's fault shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Fault {
    /// Id, unique within the scenario.
    pub id: Slug,
    /// Which standard fault.
    pub kind: FaultKind,
    /// The actor or edge id it applies to.
    pub target: Slug,
    /// Fault parameters, such as a delay as a quantity.
    #[serde(default)]
    pub params: Params<MAX_FAULT_PARAMS>,
}

/// The standard faults ("Scenarios and fault injection"), with the identifiers P0-13 uses.
/// `drop` covers a lost request and a lost response: the target edge says which.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum FaultKind {
    /// A message is lost on an edge.
    Drop,
    /// A message arrives late.
    Delay,
    /// A message arrives twice.
    Duplicate,
    /// Messages arrive out of order.
    Reorder,
    /// An actor crashes before it commits.
    CrashBeforeCommit,
    /// An actor crashes after it commits, before it replies.
    CrashAfterCommit,
    /// A dependency answers slowly.
    DependencySlow,
    /// A dependency does not answer.
    DependencyDown,
    /// Two parts of the system cannot reach each other.
    Partition,
    /// An actor's clock is off.
    ClockSkew,
    /// A forged or unexpected message is injected.
    InjectMessage,
    /// A replica serves stale data.
    ReplicaLag,
    /// A policy check is skipped (fail-open).
    PolicyBypass,
    /// Two requests run concurrently and their steps interleave (P0-57).
    ConcurrentPair,
    /// A rail returns a completed item after a delay (P0-60).
    LateReturn,
    /// A batch file is delivered again, whole (P0-60).
    FileReplay,
}

impl FaultKind {
    /// Every fault kind, in declaration order; the JSON Schema enum lists the same identifiers.
    pub const ALL: [Self; 16] = [
        Self::Drop,
        Self::Delay,
        Self::Duplicate,
        Self::Reorder,
        Self::CrashBeforeCommit,
        Self::CrashAfterCommit,
        Self::DependencySlow,
        Self::DependencyDown,
        Self::Partition,
        Self::ClockSkew,
        Self::InjectMessage,
        Self::ReplicaLag,
        Self::PolicyBypass,
        Self::ConcurrentPair,
        Self::LateReturn,
        Self::FileReplay,
    ];

    /// The identifier as written in `lesson.toml` and the URL fragment.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Drop => "drop",
            Self::Delay => "delay",
            Self::Duplicate => "duplicate",
            Self::Reorder => "reorder",
            Self::CrashBeforeCommit => "crash-before-commit",
            Self::CrashAfterCommit => "crash-after-commit",
            Self::DependencySlow => "dependency-slow",
            Self::DependencyDown => "dependency-down",
            Self::Partition => "partition",
            Self::ClockSkew => "clock-skew",
            Self::InjectMessage => "inject-message",
            Self::ReplicaLag => "replica-lag",
            Self::PolicyBypass => "policy-bypass",
            Self::ConcurrentPair => "concurrent-pair",
            Self::LateReturn => "late-return",
            Self::FileReplay => "file-replay",
        }
    }
}

impl fmt::Display for FaultKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

fn check_seed(s: &str) -> Result<(), String> {
    let b = s.as_bytes();
    let canonical =
        s == "0" || (matches!(b.first(), Some(b'1'..=b'9')) && b.iter().all(u8::is_ascii_digit));
    if canonical && s.parse::<u64>().is_ok() {
        Ok(())
    } else {
        Err(format!(
            "`{s}` is not a seed: write an unsigned 64-bit integer as a string, such as seed = \"42\""
        ))
    }
}

/// An unsigned 64-bit seed as a decimal string (`"42"`), so JavaScript never rounds it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct Seed(String);

impl Seed {
    /// The seed as an integer. The string was checked to fit when it was read.
    #[must_use]
    pub fn get(&self) -> u64 {
        self.0.parse().unwrap_or_default()
    }
}

impl<'de> Deserialize<'de> for Seed {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(
            d,
            "a seed string, such as seed = \"42\" (never a number)",
            check_seed,
        )
        .map(Self)
    }
}

/// A parameter map: slug to value, at most `MAX` entries.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(transparent)]
pub struct Params<const MAX: usize>(BTreeMap<Slug, Value>);

impl<const MAX: usize> Params<MAX> {
    /// The entries, in key order.
    #[must_use]
    pub fn as_map(&self) -> &BTreeMap<Slug, Value> {
        &self.0
    }
}

impl<const MAX: usize> Default for Params<MAX> {
    fn default() -> Self {
        Self(BTreeMap::new())
    }
}

struct ParamsVisitor<const MAX: usize>(PhantomData<()>);

impl<'de, const MAX: usize> Visitor<'de> for ParamsVisitor<MAX> {
    type Value = BTreeMap<Slug, Value>;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "a table of at most {MAX} parameters")
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
        let mut out = BTreeMap::new();
        while let Some((k, v)) = map.next_entry::<Slug, Value>()? {
            if out.len() >= MAX {
                return Err(A::Error::custom(format!(
                    "at most {MAX} parameters are allowed"
                )));
            }
            out.insert(k, v);
        }
        Ok(out)
    }
}

impl<'de, const MAX: usize> Deserialize<'de> for Params<MAX> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_map(ParamsVisitor::<MAX>(PhantomData))
            .map(Self)
    }
}

/// A parameter value: text, a boolean, money, a rate or a quantity. Never a bare number: a
/// count is a quantity, a duration is a quantity in `milliseconds`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum Value {
    /// Free text, never rendered as HTML.
    Text(Text<MAX_TEXT_LEN>),
    /// A flag.
    Bool(bool),
    /// An amount: `{ minor = "12000", currency = "EUR" }`.
    Money(Money),
    /// A rate: `{ rate = "0.0025" }`.
    Rate(Rate),
    /// A counted quantity: `{ qty = "1000", unit = "milliseconds" }`.
    Quantity(Quantity),
}

/// A rate or ratio as a decimal string with at most 18 fractional digits.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Rate {
    /// The decimal, such as `"0.0325"`.
    pub rate: String,
}

/// A counted quantity with a unit slug.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Quantity {
    /// An integer as a canonical decimal string.
    pub qty: String,
    /// The unit, such as `milliseconds` or `attempts`.
    pub unit: Slug,
}

fn check_rate(s: &str) -> Result<(), String> {
    let (int, frac) = match s.split_once('.') {
        Some((i, f)) => (i, Some(f)),
        None => (s, None),
    };
    let int = int.strip_prefix('-').unwrap_or(int);
    let b = int.as_bytes();
    let int_ok =
        int == "0" || (matches!(b.first(), Some(b'1'..=b'9')) && b.iter().all(u8::is_ascii_digit));
    let frac_ok = frac.is_none_or(|f| {
        !f.is_empty()
            && f.len() <= MAX_RATE_FRACTION_DIGITS
            && f.bytes().all(|c| c.is_ascii_digit())
    });
    if int_ok && frac_ok && s.len() <= 40 {
        Ok(())
    } else {
        Err(format!(
            "`{s}` is not a rate: write a decimal string with at most {MAX_RATE_FRACTION_DIGITS} fractional digits, such as rate = \"0.0025\""
        ))
    }
}

/// Text inside a money, rate or quantity table: always a string.
struct Inner(String);

impl<'de> Deserialize<'de> for Inner {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_str(crate::ident::StrVisitor(
            "a string: money is { minor = \"12000\", currency = \"EUR\" }, a rate { rate = \"0.0025\" }, a quantity { qty = \"3\", unit = \"attempts\" } (never a number)",
        ))
        .map(Self)
    }
}

struct ValueVisitor;

const VALUE_FORM: &str = "text, a boolean, money { minor = \"12000\", currency = \"EUR\" }, a rate { rate = \"0.0025\" } or a quantity { qty = \"3\", unit = \"attempts\" } (never a bare number)";

fn exact_keys(m: &BTreeMap<String, Inner>, keys: &[&str], what: &str) -> Result<(), String> {
    if let Some(k) = m.keys().find(|k| !keys.contains(&k.as_str())) {
        return Err(format!(
            "unknown field `{k}` in {what}; expected {}",
            keys.join(" and ")
        ));
    }
    if let Some(k) = keys.iter().find(|k| !m.contains_key(**k)) {
        return Err(format!("missing field `{k}` in {what}"));
    }
    Ok(())
}

fn field<'a>(m: &'a BTreeMap<String, Inner>, k: &str) -> &'a str {
    m.get(k).map_or("", |v| v.0.as_str())
}

impl<'de> Visitor<'de> for ValueVisitor {
    type Value = Value;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(VALUE_FORM)
    }

    fn visit_str<E: serde::de::Error>(self, v: &str) -> Result<Value, E> {
        Text::<MAX_TEXT_LEN>::deserialize(serde::de::value::StrDeserializer::<E>::new(v))
            .map(Value::Text)
    }

    fn visit_bool<E: serde::de::Error>(self, v: bool) -> Result<Value, E> {
        Ok(Value::Bool(v))
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Value, A::Error> {
        let mut m = BTreeMap::new();
        while let Some((k, v)) = map.next_entry::<String, Inner>()? {
            if m.len() >= 2 {
                return Err(A::Error::custom(format!(
                    "unknown field `{k}`; {VALUE_FORM}"
                )));
            }
            m.insert(k, v);
        }
        let value = if m.contains_key("minor") {
            exact_keys(&m, &["minor", "currency"], "money").and_then(|()| {
                Ok(Value::Money(Money {
                    minor: MinorUnits::parse(field(&m, "minor"))?,
                    currency: Currency::parse(field(&m, "currency"))?,
                }))
            })
        } else if m.contains_key("rate") {
            exact_keys(&m, &["rate"], "a rate").and_then(|()| {
                let rate = field(&m, "rate");
                check_rate(rate).map(|()| {
                    Value::Rate(Rate {
                        rate: rate.to_owned(),
                    })
                })
            })
        } else {
            exact_keys(&m, &["qty", "unit"], "a quantity").and_then(|()| {
                let qty = field(&m, "qty");
                crate::money::check_minor(qty).map_err(|_| {
                    format!("`{qty}` is not a quantity: write an integer as a string, such as qty = \"3\"")
                })?;
                Ok(Value::Quantity(Quantity {
                    qty: qty.to_owned(),
                    unit: Slug::parse(field(&m, "unit"))?,
                }))
            })
        };
        value.map_err(A::Error::custom)
    }
}

impl<'de> Deserialize<'de> for Value {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_any(ValueVisitor)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Debug, Deserialize)]
    struct Doc {
        p: Params<4>,
    }

    fn read(src: &str) -> Result<Doc, String> {
        toml::from_str(src).map_err(|e| e.to_string())
    }

    #[test]
    fn values() {
        let d = read(
            "p = { a = \"text\", b = true, c = { minor = \"12000\", currency = \"EUR\" }, d = { rate = \"0.0025\" } }",
        )
        .unwrap();
        assert_eq!(d.p.as_map().len(), 4);
        let d = read("p = { t = { qty = \"1000\", unit = \"milliseconds\" } }").unwrap();
        assert!(matches!(
            d.p.as_map().values().next(),
            Some(Value::Quantity(_))
        ));
    }

    #[test]
    fn rejected_values() {
        for (src, why) in [
            ("p = { a = 3 }", "never a bare number"),
            ("p = { a = 1.5 }", "never a bare number"),
            (
                "p = { a = { minor = 1.5, currency = \"EUR\" } }",
                "never a number",
            ),
            (
                "p = { a = { minor = \"12000\" } }",
                "missing field `currency`",
            ),
            (
                "p = { a = { minor = \"1\", currency = \"EUR\", x = \"1\" } }",
                "unknown field `x`",
            ),
            ("p = { a = { rate = \"1.\" } }", "not a rate"),
            (
                "p = { a = { qty = \"01\", unit = \"ms\" } }",
                "not a quantity",
            ),
            ("p = { A = \"x\" }", "not a slug"),
            (
                "p = { a = \"1\", b = \"1\", c = \"1\", d = \"1\", e = \"1\" }",
                "at most 4",
            ),
        ] {
            let err = read(src).unwrap_err();
            assert!(err.contains(why), "{src}: {err}");
        }
    }

    #[test]
    fn rates_and_seeds() {
        for ok in ["0", "-0.5", "0.0025", "12", "1.000000000000000001"] {
            assert!(check_rate(ok).is_ok(), "{ok}");
        }
        for bad in ["", ".5", "01", "1.", "1e3", "1.0000000000000000001"] {
            assert!(check_rate(bad).is_err(), "{bad}");
        }
        assert!(check_seed("18446744073709551615").is_ok());
        for bad in ["18446744073709551616", "-1", "01", ""] {
            assert!(check_seed(bad).is_err(), "{bad}");
        }
    }
}
