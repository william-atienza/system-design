//! Schedules for the `concurrent-pair` fault: which of two requests takes its next step.
//!
//! Two requests, `a` and `b`, each made of a fixed number of model-declared atomic steps
//! ([`PairShape`]), can interleave in `C(m + n, m)` ways. A [`Schedule`] is one of them,
//! written as plain data: the lanes in the order they step, such as `abba`. Schedules of one
//! shape are numbered from 0 in lexicographic order (`a` before `b`), so `aabb` is 0 and
//! `bbaa` is the last; the number never changes between runs or platforms. P0-59 walks
//! these numbers; the seed picks one ([`Schedule::from_seed`]).

use alloc::string::String;
use alloc::vec::Vec;
use core::fmt;

use crate::error::Error;
use crate::ids::Text;
use crate::rng::Rng;

/// Most steps one request of a pair may declare. Two requests of six steps give at most
/// `C(12, 6) = 924` schedules, the bound the race explorer (P0-59) is budgeted for.
pub const MAX_LANE_STEPS: u8 = 6;

/// Mixed into the seed for schedule choice, so the choice does not depend on how much the
/// model draws from the run's generator, and arming the pair never shifts those draws.
const SCHEDULE_SALT: u64 = 0x5343_4845_4455_4c45;

/// One of the two requests of a concurrent pair.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Lane {
    /// The first request, written `a`.
    A,
    /// The second request, written `b`.
    B,
}

impl Lane {
    /// The letter that stands for this lane in a schedule.
    #[must_use]
    pub const fn as_char(self) -> char {
        match self {
            Self::A => 'a',
            Self::B => 'b',
        }
    }

    const fn from_char(c: char) -> Option<Self> {
        match c {
            'a' => Some(Self::A),
            'b' => Some(Self::B),
            _ => None,
        }
    }
}

/// One request of a pair as the model declares it.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct LaneSpec {
    /// The request's business reference. The trace's launch `state` carries it, and the
    /// model should record the request's own outcome under it.
    pub reference: Text,
    /// How many atomic steps the request takes, `1..=6`.
    pub steps: u8,
}

/// The two requests a model runs concurrently under the `concurrent-pair` fault
/// ([`crate::Model::concurrent_pair`]).
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct PairShape {
    a: LaneSpec,
    b: LaneSpec,
}

impl PairShape {
    /// A pair of requests.
    ///
    /// # Errors
    /// [`Error::InvalidPair`] if either request has no step or more than six, or both share
    /// a reference.
    pub fn new(a: LaneSpec, b: LaneSpec) -> Result<Self, Error> {
        let ok = |l: &LaneSpec| (1..=MAX_LANE_STEPS).contains(&l.steps);
        if !ok(&a) || !ok(&b) || a.reference == b.reference {
            return Err(Error::InvalidPair);
        }
        Ok(Self { a, b })
    }

    /// The request on `lane`.
    #[must_use]
    pub const fn lane(&self, lane: Lane) -> &LaneSpec {
        match lane {
            Lane::A => &self.a,
            Lane::B => &self.b,
        }
    }

    /// How many schedules the pair has: `C(m + n, m)`, at most 924.
    #[must_use]
    pub fn schedules(&self) -> u16 {
        binomial(self.a.steps, self.b.steps)
    }
}

/// `C(a + b, a)` for `a, b <= 6`; saturates, which those bounds never reach.
fn binomial(a: u8, b: u8) -> u16 {
    // Pascal's rule along one row: c(k) = C(b + k, k).
    let mut c: u16 = 1;
    for k in 1..=u16::from(a) {
        c = c
            .saturating_mul(u16::from(b).saturating_add(k))
            .checked_div(k)
            .unwrap_or(u16::MAX);
    }
    c
}

/// An interleaving of a pair: the lanes in the order they step. Plain data; it reads and
/// writes as text such as `abba`.
#[derive(Clone, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Schedule {
    lanes: Vec<Lane>,
}

impl Schedule {
    /// Reads a schedule written as `a` and `b` letters.
    ///
    /// # Errors
    /// [`Error::InvalidSchedule`] for any other character, an empty text, or more than
    /// twelve steps.
    pub fn parse(text: &str) -> Result<Self, Error> {
        let lanes = text
            .chars()
            .map(Lane::from_char)
            .collect::<Option<Vec<_>>>()
            .ok_or(Error::InvalidSchedule)?;
        let max = usize::from(MAX_LANE_STEPS).saturating_mul(2);
        if lanes.is_empty() || lanes.len() > max {
            return Err(Error::InvalidSchedule);
        }
        Ok(Self { lanes })
    }

    /// The lanes in step order.
    #[must_use]
    pub fn lanes(&self) -> &[Lane] {
        &self.lanes
    }

    /// `true` if the schedule steps each lane exactly as often as `shape` declares.
    #[must_use]
    pub fn fits(&self, shape: &PairShape) -> bool {
        let count = |lane| self.lanes.iter().filter(|l| **l == lane).count();
        count(Lane::A) == usize::from(shape.a.steps) && count(Lane::B) == usize::from(shape.b.steps)
    }

    /// The schedule numbered `index` among the schedules of `shape`, in lexicographic order.
    ///
    /// # Errors
    /// [`Error::InvalidSchedule`] if `index` is not below [`PairShape::schedules`].
    pub fn nth(shape: &PairShape, index: u16) -> Result<Self, Error> {
        if index >= shape.schedules() {
            return Err(Error::InvalidSchedule);
        }
        let (mut ra, mut rb, mut rest) = (shape.a.steps, shape.b.steps, index);
        let mut lanes = Vec::new();
        while ra > 0 || rb > 0 {
            // Schedules that take `a` next: C(ra - 1 + rb, rb).
            let with_a = ra.checked_sub(1).map_or(0, |a1| binomial(a1, rb));
            if ra > 0 && rest < with_a {
                lanes.push(Lane::A);
                ra = ra.saturating_sub(1);
            } else {
                rest = rest.saturating_sub(with_a);
                lanes.push(Lane::B);
                rb = rb.checked_sub(1).ok_or(Error::InvalidSchedule)?;
            }
        }
        Ok(Self { lanes })
    }

    /// This schedule's number among the schedules of its shape, in lexicographic order.
    #[must_use]
    pub fn index(&self) -> u16 {
        let count = |lane| {
            u8::try_from(self.lanes.iter().filter(|l| **l == lane).count()).unwrap_or(u8::MAX)
        };
        let (mut ra, mut rb) = (count(Lane::A), count(Lane::B));
        let mut index: u16 = 0;
        for lane in &self.lanes {
            match lane {
                Lane::A => ra = ra.saturating_sub(1),
                Lane::B => {
                    let with_a = ra.checked_sub(1).map_or(0, |a1| binomial(a1, rb));
                    index = index.saturating_add(with_a);
                    rb = rb.saturating_sub(1);
                }
            }
        }
        index
    }

    /// The schedule `seed` picks for `shape`: uniform over all of them, and always the same
    /// one for the same seed.
    ///
    /// # Errors
    /// Only on an internal range error, which a valid shape never gives.
    pub fn from_seed(shape: &PairShape, seed: u64) -> Result<Self, Error> {
        let mut rng = Rng::from_seed(seed ^ SCHEDULE_SALT);
        let n = rng.below(u64::from(shape.schedules()))?;
        Self::nth(shape, u16::try_from(n).map_err(|_| Error::InvalidSchedule)?)
    }

    /// The schedule as text, such as `abba`.
    #[must_use]
    pub fn to_text(&self) -> String {
        self.lanes.iter().map(|l| l.as_char()).collect()
    }
}

impl fmt::Display for Schedule {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.to_text())
    }
}
