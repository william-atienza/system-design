//! Model parameters: what a model lets a scenario change, with a default and bounds for
//! each, and the resolved values a run reads.
//!
//! A model declares its parameters as a static list of [`ParamSpec`]s. A run request carries
//! a parameter map in the contract's shape (slug to [`Value`]), as a scenario's `params` in
//! `lesson.toml` does. [`Params::resolve`] checks the map against the declarations and fills
//! in every default, so a model never sees a missing, unknown or out-of-range value. A
//! parameter the request does not name takes its default; a name the model does not declare
//! is an error, never ignored.
//!
//! The kinds follow the contract's value types. A choice is text from a closed list, which is
//! how a model offers its variants (`naive` and `fixed`). Quantities carry their unit, and
//! money its currency, so `30` can never be read as seconds where milliseconds were meant.

use alloc::vec::Vec;

use crate::clock::Duration;
use crate::error::Error;
use crate::ids::Slug;
use crate::money::{Currency, Money, Rate};
use crate::trace::{Fields, MAX_FIELDS, Value};

/// One declared parameter: a stable slug name and its kind, default and bounds.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ParamSpec {
    /// The parameter's name, a stable slug that scenarios and lesson steps use.
    pub name: &'static str,
    /// Its kind, default and bounds.
    pub kind: ParamKind,
}

/// What a parameter holds. Bounds are inclusive.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ParamKind {
    /// One slug from a closed list, written as text (`variant = "naive"`).
    Choice {
        /// The allowed values, each a slug.
        options: &'static [&'static str],
        /// The default; one of `options`.
        default: &'static str,
    },
    /// A boolean.
    Flag {
        /// The default.
        default: bool,
    },
    /// A whole quantity with a unit (`{ qty = "40", unit = "milliseconds" }`).
    Quantity {
        /// The unit slug a request must use.
        unit: &'static str,
        /// Smallest allowed value.
        min: i128,
        /// Largest allowed value.
        max: i128,
        /// The default.
        default: i128,
    },
    /// An amount of money in one of a few currencies. The bounds count minor units of
    /// whichever currency the value uses.
    Money {
        /// The allowed ISO 4217 codes. The first is the default's currency.
        currencies: &'static [&'static str],
        /// Smallest allowed amount, in minor units.
        min: i128,
        /// Largest allowed amount, in minor units.
        max: i128,
        /// The default amount, in minor units of the first currency.
        default: i128,
    },
    /// A rate (`{ rate = "0.0025" }`). Bounds and default are in [`Rate`] units
    /// (10^-18, see [`crate::money::RATE_SCALE`]).
    Rate {
        /// Smallest allowed rate, in units.
        min: i128,
        /// Largest allowed rate, in units.
        max: i128,
        /// The default, in units.
        default: i128,
    },
}

/// What is wrong with a parameter.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub enum ParamProblem {
    /// The request names a parameter the model does not declare.
    Unknown,
    /// The value has the wrong type (text where a quantity belongs, and so on).
    WrongType,
    /// A quantity has the wrong unit, or money a currency the parameter does not allow.
    WrongUnit,
    /// The value is outside the parameter's bounds.
    OutOfRange,
    /// The text is not one of the choice's options.
    NotAnOption,
    /// The model's own declaration is invalid: a name that is not a slug or is used twice,
    /// a default outside its bounds, or more than 32 parameters. A model defect.
    BadDeclaration,
}

impl ParamProblem {
    /// A short, stable description, safe to show a learner.
    #[must_use]
    pub const fn message(self) -> &'static str {
        match self {
            Self::Unknown => "the model has no parameter with this name",
            Self::WrongType => "parameter has the wrong type",
            Self::WrongUnit => "parameter has the wrong unit or currency",
            Self::OutOfRange => "parameter is out of range",
            Self::NotAnOption => "parameter is not one of the allowed values",
            Self::BadDeclaration => "the model declares this parameter wrongly",
        }
    }
}

/// One parameter is invalid.
///
/// `index` is the parameter's position in the model's declarations, from 0, except for
/// [`ParamProblem::Unknown`], where it is the entry's position in the request's map (in key
/// order, the order the map always iterates in).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ParamError {
    /// Which parameter, as described above.
    pub index: u8,
    /// What is wrong with it.
    pub problem: ParamProblem,
}

impl core::fmt::Display for ParamError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(f, "parameter {}: {}", self.index, self.problem.message())
    }
}

/// A resolved parameter value.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Resolved {
    Choice(&'static str),
    Flag(bool),
    Quantity(i128),
    Money(Money),
    Rate(Rate),
}

/// Every declared parameter with its value for this run, in declaration order.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Params {
    values: Vec<(&'static str, Resolved)>,
}

fn fail(index: usize, problem: ParamProblem) -> Error {
    Error::Param(ParamError {
        index: u8::try_from(index).unwrap_or(u8::MAX),
        problem,
    })
}

fn within(v: i128, min: i128, max: i128) -> bool {
    min <= v && v <= max
}

/// Checks one declaration and returns its default.
fn default_of(spec: &ParamSpec) -> Option<Resolved> {
    match spec.kind {
        ParamKind::Choice { options, default } => {
            let ok = !options.is_empty()
                && options.iter().all(|o| Slug::new(o).is_ok())
                && options.contains(&default);
            ok.then_some(Resolved::Choice(default))
        }
        ParamKind::Flag { default } => Some(Resolved::Flag(default)),
        ParamKind::Quantity {
            unit,
            min,
            max,
            default,
        } => (Slug::new(unit).is_ok() && within(default, min, max))
            .then_some(Resolved::Quantity(default)),
        ParamKind::Money {
            currencies,
            min,
            max,
            default,
        } => {
            let first = Currency::from_code(currencies.first()?).ok()?;
            let all_known = currencies.iter().all(|c| Currency::from_code(c).is_ok());
            (all_known && within(default, min, max))
                .then_some(Resolved::Money(Money::from_minor(default, first)))
        }
        ParamKind::Rate { min, max, default } => {
            within(default, min, max).then_some(Resolved::Rate(Rate::from_units(default)))
        }
    }
}

/// Checks a request's value against one declaration.
fn read(kind: ParamKind, value: &Value) -> Result<Resolved, ParamProblem> {
    match (kind, value) {
        (ParamKind::Choice { options, .. }, Value::Text(t)) => options
            .iter()
            .find(|o| **o == t.as_str())
            .map(|o| Resolved::Choice(o))
            .ok_or(ParamProblem::NotAnOption),
        (ParamKind::Flag { .. }, Value::Bool(b)) => Ok(Resolved::Flag(*b)),
        (ParamKind::Quantity { unit, min, max, .. }, Value::Quantity(q)) => {
            if q.unit.as_str() != unit {
                Err(ParamProblem::WrongUnit)
            } else if within(q.qty, min, max) {
                Ok(Resolved::Quantity(q.qty))
            } else {
                Err(ParamProblem::OutOfRange)
            }
        }
        (
            ParamKind::Money {
                currencies,
                min,
                max,
                ..
            },
            Value::Money(w),
        ) => {
            if !currencies.contains(&w.currency.as_str()) {
                return Err(ParamProblem::WrongUnit);
            }
            let m = Money::from_wire(*w).map_err(|_| ParamProblem::WrongUnit)?;
            if within(m.minor(), min, max) {
                Ok(Resolved::Money(m))
            } else {
                Err(ParamProblem::OutOfRange)
            }
        }
        (ParamKind::Rate { min, max, .. }, Value::Rate(r)) => {
            let rate = Rate::parse(r.as_str()).map_err(|_| ParamProblem::OutOfRange)?;
            if within(rate.units(), min, max) {
                Ok(Resolved::Rate(rate))
            } else {
                Err(ParamProblem::OutOfRange)
            }
        }
        _ => Err(ParamProblem::WrongType),
    }
}

impl Params {
    /// Checks `given` against the model's `specs` and fills in the defaults.
    ///
    /// # Errors
    /// [`Error::Param`] naming the first invalid parameter: a declaration problem first (a
    /// model defect), then any name in `given` the model does not declare, then each declared
    /// parameter in order.
    pub fn resolve(specs: &[ParamSpec], given: &Fields) -> Result<Self, Error> {
        if specs.len() > MAX_FIELDS {
            return Err(fail(MAX_FIELDS, ParamProblem::BadDeclaration));
        }
        let mut values = Vec::with_capacity(specs.len());
        for (i, spec) in specs.iter().enumerate() {
            let fresh =
                Slug::new(spec.name).is_ok() && !specs.iter().take(i).any(|s| s.name == spec.name);
            let default = default_of(spec)
                .filter(|_| fresh)
                .ok_or_else(|| fail(i, ParamProblem::BadDeclaration))?;
            values.push((spec.name, default));
        }
        for (i, (name, _)) in given.iter().enumerate() {
            if !specs.iter().any(|s| s.name == name.as_str()) {
                return Err(fail(i, ParamProblem::Unknown));
            }
        }
        for (i, (spec, slot)) in specs.iter().zip(values.iter_mut()).enumerate() {
            let key = Slug::new(spec.name)?;
            if let Some(value) = given.get(&key) {
                slot.1 = read(spec.kind, value).map_err(|p| fail(i, p))?;
            }
        }
        Ok(Self { values })
    }

    /// Every parameter at its default.
    ///
    /// # Errors
    /// [`Error::Param`] with [`ParamProblem::BadDeclaration`] if a declaration is invalid.
    pub fn defaults(specs: &[ParamSpec]) -> Result<Self, Error> {
        Self::resolve(specs, &Fields::new())
    }

    fn get(&self, name: &str) -> Result<Resolved, Error> {
        self.values
            .iter()
            .find(|(n, _)| *n == name)
            .map(|(_, v)| *v)
            .ok_or(Error::UndeclaredParam)
    }

    /// The option chosen for a [`ParamKind::Choice`].
    ///
    /// # Errors
    /// [`Error::UndeclaredParam`] if `name` is not a declared choice.
    pub fn choice(&self, name: &str) -> Result<&'static str, Error> {
        match self.get(name)? {
            Resolved::Choice(c) => Ok(c),
            _ => Err(Error::UndeclaredParam),
        }
    }

    /// The value of a [`ParamKind::Flag`].
    ///
    /// # Errors
    /// [`Error::UndeclaredParam`] if `name` is not a declared flag.
    pub fn flag(&self, name: &str) -> Result<bool, Error> {
        match self.get(name)? {
            Resolved::Flag(b) => Ok(b),
            _ => Err(Error::UndeclaredParam),
        }
    }

    /// The count of a [`ParamKind::Quantity`], in its declared unit.
    ///
    /// # Errors
    /// [`Error::UndeclaredParam`] if `name` is not a declared quantity.
    pub fn quantity(&self, name: &str) -> Result<i128, Error> {
        match self.get(name)? {
            Resolved::Quantity(q) => Ok(q),
            _ => Err(Error::UndeclaredParam),
        }
    }

    /// A quantity in `milliseconds` as a [`Duration`].
    ///
    /// # Errors
    /// [`Error::UndeclaredParam`] if `name` is not a declared quantity, or
    /// [`Error::TimeOverflow`] if it is negative or too large for a duration.
    pub fn duration(&self, name: &str) -> Result<Duration, Error> {
        let ms = u64::try_from(self.quantity(name)?).map_err(|_| Error::TimeOverflow)?;
        Duration::from_millis(ms)
    }

    /// The amount of a [`ParamKind::Money`].
    ///
    /// # Errors
    /// [`Error::UndeclaredParam`] if `name` is not a declared money parameter.
    pub fn money(&self, name: &str) -> Result<Money, Error> {
        match self.get(name)? {
            Resolved::Money(m) => Ok(m),
            _ => Err(Error::UndeclaredParam),
        }
    }

    /// The value of a [`ParamKind::Rate`].
    ///
    /// # Errors
    /// [`Error::UndeclaredParam`] if `name` is not a declared rate.
    pub fn rate(&self, name: &str) -> Result<Rate, Error> {
        match self.get(name)? {
            Resolved::Rate(r) => Ok(r),
            _ => Err(Error::UndeclaredParam),
        }
    }
}
