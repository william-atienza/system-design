//! The fault plan: plain data in, validated typed faults out.

use alloc::vec::Vec;
use core::fmt;

use super::error::{FaultError, FaultProblem};
use super::schedule::Schedule;
use super::{FaultKind, TargetClass};
use crate::clock::{Duration, Time};
use crate::error::Error;
use crate::ids::{ActorId, EdgeId, Slug, Text};
use crate::money::{Money, RATE_SCALE, Rate};
use crate::trace::{
    Actor, Edge, FaultEcho, Fields, MAX_FAULT_PARAMS, MAX_FAULTS, Value, WireMoney,
};

/// Longest duration, window start or skew a fault may name: one simulated day, in
/// milliseconds. Lessons run for seconds; a day leaves room for cut-off and expiry stories.
pub const MAX_FAULT_MILLIS: u64 = 86_400_000;
/// Largest `nth` or `count` a fault may name.
pub const MAX_MATCH: u32 = 1000;
/// How long `reorder` holds a message when the plan does not say: one second.
const DEFAULT_HOLD_MILLIS: u64 = 1000;

const MILLISECONDS: &str = "milliseconds";
const MESSAGES: &str = "messages";
const COMMITS: &str = "commits";

/// A fault parameter. The names are stable identifiers.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Param {
    /// `op`: only messages with this operation slug match (text).
    Op,
    /// `nth`: the first match to fault, from 1 (quantity in `messages`, or `commits`).
    Nth,
    /// `count`: how many matches to fault from `nth` (quantity in `messages`).
    Count,
    /// `chance`: probability that a match in range is faulted (rate in `(0, 1]`).
    Chance,
    /// `by`: how much: extra latency, skew or lag (quantity in `milliseconds`).
    By,
    /// `after`: how long after the delivery a duplicate or replay arrives (`milliseconds`).
    After,
    /// `hold`: longest a reordered message is held (`milliseconds`, default 1000).
    Hold,
    /// `at`: when a window starts or a forged message is sent (`milliseconds`, default 0).
    At,
    /// `for`: how long a window lasts (`milliseconds`; default: to the end of the run).
    For,
    /// `restart-after`: how long a crashed actor stays down (`milliseconds`; default: for good).
    RestartAfter,
    /// `latency`: how long a forged message travels (`milliseconds`, default 0).
    Latency,
    /// `replay`: `true` makes `inject-message` replay a matched message instead of forging one.
    Replay,
    /// `ref`: the business reference on a forged message (text).
    Ref,
    /// `key`: the idempotency key on a forged message (text).
    Key,
    /// `amount`: the amount on a forged message (money).
    Amount,
    /// `schedule`: the interleaving of a concurrent pair, as `a` and `b` letters (text).
    Schedule,
}

impl Param {
    const ALL: [Self; 16] = [
        Self::Op,
        Self::Nth,
        Self::Count,
        Self::Chance,
        Self::By,
        Self::After,
        Self::Hold,
        Self::At,
        Self::For,
        Self::RestartAfter,
        Self::Latency,
        Self::Replay,
        Self::Ref,
        Self::Key,
        Self::Amount,
        Self::Schedule,
    ];

    /// The stable identifier.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Op => "op",
            Self::Nth => "nth",
            Self::Count => "count",
            Self::Chance => "chance",
            Self::By => "by",
            Self::After => "after",
            Self::Hold => "hold",
            Self::At => "at",
            Self::For => "for",
            Self::RestartAfter => "restart-after",
            Self::Latency => "latency",
            Self::Replay => "replay",
            Self::Ref => "ref",
            Self::Key => "key",
            Self::Amount => "amount",
            Self::Schedule => "schedule",
        }
    }

    /// The parameter with this identifier, if there is one.
    #[must_use]
    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|p| p.as_str() == name)
    }
}

impl fmt::Display for Param {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// What a fault applies to.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Target {
    /// A declared actor.
    Actor(ActorId),
    /// A declared edge.
    Edge(EdgeId),
}

/// Which sends on an edge a message fault applies to. Sends are counted from 1, per fault,
/// in the order the model makes them, counting only those whose `op` matches.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Match {
    /// Only sends with this operation count; `None` counts every send.
    pub op: Option<Slug>,
    /// The first counted send to fault, from 1.
    pub nth: u32,
    /// How many counted sends to fault from `nth`.
    pub count: u32,
    /// Probability of faulting each send in range, in units of 10^-18; `None` is certain.
    pub chance: Option<u64>,
}

impl Match {
    /// `true` if the `k`-th counted send (from 1) is in range.
    #[must_use]
    pub fn covers(&self, k: u32) -> bool {
        k >= self.nth && k.checked_sub(self.nth).is_some_and(|d| d < self.count)
    }

    /// `true` if `op` is one this match counts.
    #[must_use]
    pub fn counts_op(&self, op: &Slug) -> bool {
        self.op.as_ref().is_none_or(|o| o == op)
    }

    /// `true` if both matches certainly fault at least one same send.
    fn overlaps(&self, other: &Self) -> bool {
        let ops = match (&self.op, &other.op) {
            (Some(a), Some(b)) => a == b,
            _ => true,
        };
        let end = |m: &Self| u64::from(m.nth).saturating_add(u64::from(m.count));
        let ranges = u64::from(self.nth) < end(other) && u64::from(other.nth) < end(self);
        ops && ranges && self.chance.is_none() && other.chance.is_none()
    }
}

/// A half-open window of simulated time, `[start, end)`; no end means to the end of the run.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Window {
    /// First millisecond in the window.
    pub start: Time,
    /// First millisecond after it.
    pub end: Option<Time>,
}

impl Window {
    /// `true` if the two windows share any millisecond.
    #[must_use]
    pub fn overlaps(&self, other: &Self) -> bool {
        let before = |a: &Self, b: &Self| a.end.is_some_and(|e| e <= b.start);
        !before(self, other) && !before(other, self)
    }
}

/// Where in a commit a crash fault strikes. The model marks the point with
/// [`crate::Engine::crash_point`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum CrashPoint {
    /// Just before the actor commits its change.
    BeforeCommit,
    /// Just after it commits, before it replies.
    AfterCommit,
}

/// A forged message for `inject-message`.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Forge {
    /// When it is sent.
    pub at: Time,
    /// How long it travels.
    pub latency: Duration,
    /// Its operation.
    pub op: Slug,
    /// Its business reference.
    pub reference: Option<Text>,
    /// Its idempotency key.
    pub key: Option<Text>,
    /// Its amount.
    pub amount: Option<WireMoney>,
}

/// A fault's typed parameters, by kind.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum Spec {
    /// `drop`.
    Drop(Match),
    /// `delay`.
    Delay {
        /// Which sends.
        matching: Match,
        /// Extra latency.
        by: Duration,
    },
    /// `duplicate`.
    Duplicate {
        /// Which sends.
        matching: Match,
        /// Gap between the first and second delivery.
        after: Duration,
    },
    /// `reorder`.
    Reorder {
        /// Which sends.
        matching: Match,
        /// Longest hold if nothing overtakes the message.
        hold: Duration,
    },
    /// `crash-before-commit` and `crash-after-commit`.
    Crash {
        /// Before or after the commit.
        point: CrashPoint,
        /// Which commit point, from 1.
        nth: u32,
        /// When the actor comes back; `None` keeps it down.
        restart_after: Option<Duration>,
    },
    /// `dependency-slow`.
    DependencySlow {
        /// When.
        window: Window,
        /// Extra latency on everything the actor sends.
        by: Duration,
    },
    /// `dependency-down`.
    DependencyDown {
        /// When.
        window: Window,
    },
    /// `partition`.
    Partition {
        /// When.
        window: Window,
    },
    /// `clock-skew`.
    ClockSkew {
        /// When.
        window: Window,
        /// Signed offset of the actor's clock, in milliseconds.
        by: i64,
    },
    /// `inject-message` that forges a message.
    Forge(Forge),
    /// `inject-message` with `replay: true`.
    Replay {
        /// Which sends to replay.
        matching: Match,
        /// Gap between the original's delivery and the copy's send.
        after: Duration,
    },
    /// `replica-lag`.
    ReplicaLag {
        /// When.
        window: Window,
        /// How old the replica's data is.
        by: Duration,
    },
    /// `policy-bypass`.
    PolicyBypass {
        /// When.
        window: Window,
    },
    /// `late-return`.
    LateReturn {
        /// Which rail items.
        matching: Match,
        /// Gap between the item's arrival at the rail and the return.
        after: Duration,
        /// A partial return; `None` returns the whole item.
        amount: Option<Money>,
    },
    /// `file-replay`.
    FileReplay {
        /// Which files.
        matching: Match,
        /// Gap between the file's arrival and its second delivery.
        after: Duration,
    },
    /// `concurrent-pair`.
    ConcurrentPair {
        /// When the two requests launch.
        at: Time,
        /// The interleaving; `None` lets the seed pick one.
        schedule: Option<Schedule>,
    },
}

impl Spec {
    /// The match, for message faults.
    #[must_use]
    pub const fn matching(&self) -> Option<&Match> {
        match self {
            Self::Drop(m)
            | Self::Delay { matching: m, .. }
            | Self::Duplicate { matching: m, .. }
            | Self::Reorder { matching: m, .. }
            | Self::Replay { matching: m, .. }
            | Self::LateReturn { matching: m, .. }
            | Self::FileReplay { matching: m, .. } => Some(m),
            _ => None,
        }
    }

    /// The time window, for windowed faults.
    #[must_use]
    pub const fn window(&self) -> Option<Window> {
        match self {
            Self::DependencySlow { window, .. }
            | Self::DependencyDown { window }
            | Self::Partition { window }
            | Self::ClockSkew { window, .. }
            | Self::ReplicaLag { window, .. }
            | Self::PolicyBypass { window } => Some(*window),
            _ => None,
        }
    }
}

/// A validated fault.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Fault {
    /// Its id, unique in the plan.
    pub id: Slug,
    /// Its kind.
    pub kind: FaultKind,
    /// What it applies to.
    pub target: Target,
    /// Its parameters.
    pub spec: Spec,
}

impl Fault {
    /// `true` if the fault cuts or watches `edge` (for a partition: the edge itself, or any
    /// edge that starts or ends at the target actor).
    #[must_use]
    pub fn covers_edge(&self, edge: &Edge) -> bool {
        match &self.target {
            Target::Edge(e) => *e == edge.id,
            Target::Actor(a) => *a == edge.from || *a == edge.to,
        }
    }

    /// The target actor, for actor faults.
    #[must_use]
    pub const fn actor(&self) -> Option<&ActorId> {
        match &self.target {
            Target::Actor(a) => Some(a),
            Target::Edge(_) => None,
        }
    }
}

/// A fault plan: plain data, a list of at most 32 faults in the request's fault shape.
///
/// The plan is kept exactly as written, so the trace echoes it unchanged; it is checked
/// and typed by [`FaultPlan::validate`].
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct FaultPlan {
    faults: Vec<FaultEcho>,
}

impl FaultPlan {
    /// An empty plan.
    #[must_use]
    pub const fn new() -> Self {
        Self { faults: Vec::new() }
    }

    /// Appends a fault.
    ///
    /// # Errors
    /// [`Error::Fault`] with [`FaultProblem::TooMany`] past 32 faults or 16 parameters.
    pub fn push(&mut self, fault: FaultEcho) -> Result<(), Error> {
        let index = u8::try_from(self.faults.len()).unwrap_or(u8::MAX);
        if self.faults.len() >= MAX_FAULTS
            || fault
                .params
                .as_ref()
                .is_some_and(|p| p.len() > MAX_FAULT_PARAMS)
        {
            return Err(fault_error(index, FaultProblem::TooMany));
        }
        self.faults.push(fault);
        Ok(())
    }

    /// The faults as written.
    #[must_use]
    pub fn faults(&self) -> &[FaultEcho] {
        &self.faults
    }

    /// `true` when the plan has no faults.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.faults.is_empty()
    }

    /// Checks every fault against the declared actors and edges and the kinds the model
    /// supports, and returns them typed, in plan order.
    ///
    /// # Errors
    /// [`Error::Fault`] naming the first bad fault and what is wrong with it: an unknown or
    /// unsupported kind, an unknown or wrong target, an unknown, missing, mistyped or
    /// out-of-range parameter, a reused id, or a combination that can never take effect.
    pub fn validate(
        &self,
        actors: &[Actor],
        edges: &[Edge],
        supported: &[FaultKind],
    ) -> Result<Vec<Fault>, Error> {
        let mut out: Vec<Fault> = Vec::new();
        for (n, echo) in self.faults.iter().enumerate() {
            let index = u8::try_from(n).map_err(|_| fault_error(u8::MAX, FaultProblem::TooMany))?;
            let fail = |problem| fault_error(index, problem);
            let kind =
                FaultKind::from_name(echo.kind.as_str()).ok_or(fail(FaultProblem::UnknownKind))?;
            if !supported.contains(&kind) {
                return Err(fail(FaultProblem::Unsupported(kind)));
            }
            let target = resolve_target(&echo.target, actors, edges)
                .ok_or(fail(FaultProblem::UnknownTarget))?;
            let fits = matches!(
                (kind.target_class(), &target),
                (TargetClass::Either, _)
                    | (TargetClass::Actor, Target::Actor(_))
                    | (TargetClass::Edge, Target::Edge(_))
            );
            if !fits {
                return Err(fail(FaultProblem::WrongTarget(kind)));
            }
            let spec = parse_spec(kind, echo.params.as_ref()).map_err(fail)?;
            let fault = Fault {
                id: echo.id.clone(),
                kind,
                target,
                spec,
            };
            for (m, earlier) in out.iter().enumerate() {
                let with = u8::try_from(m).unwrap_or(u8::MAX);
                if earlier.id == fault.id {
                    return Err(fail(FaultProblem::DuplicateId));
                }
                if conflicts(earlier, &fault, edges) {
                    return Err(fail(FaultProblem::Conflict { with }));
                }
            }
            out.push(fault);
        }
        Ok(out)
    }
}

const fn fault_error(index: u8, problem: FaultProblem) -> Error {
    Error::Fault(FaultError { index, problem })
}

fn resolve_target(slug: &Slug, actors: &[Actor], edges: &[Edge]) -> Option<Target> {
    if let Some(a) = actors.iter().find(|a| a.id.slug() == slug) {
        return Some(Target::Actor(a.id.clone()));
    }
    edges
        .iter()
        .find(|e| e.id.slug() == slug)
        .map(|e| Target::Edge(e.id.clone()))
}

/// `true` if the two faults can never both take effect as written.
fn conflicts(a: &Fault, b: &Fault, edges: &[Edge]) -> bool {
    use FaultKind::{ConcurrentPair, DependencyDown, DependencySlow, Partition};
    // One run launches one pair.
    if a.kind == ConcurrentPair && b.kind == ConcurrentPair {
        return true;
    }
    // One commit point cannot crash twice, before and after alike.
    if let (Spec::Crash { nth: x, .. }, Spec::Crash { nth: y, .. }) = (&a.spec, &b.spec) {
        return a.target == b.target && x == y;
    }
    // Two windows on one target: the same kind twice, or down and slow at once.
    if let (Some(wa), Some(wb)) = (a.spec.window(), b.spec.window()) {
        let same_kind = a.kind == b.kind;
        let down_and_slow = matches!(
            (a.kind, b.kind),
            (DependencyDown, DependencySlow) | (DependencySlow, DependencyDown)
        );
        let shared = if a.kind == Partition && b.kind == Partition {
            edges.iter().any(|e| a.covers_edge(e) && b.covers_edge(e))
        } else {
            a.target == b.target
        };
        return (same_kind || down_and_slow) && shared && wa.overlaps(&wb);
    }
    // A drop removes the message every other message fault on it needs.
    if let (Some(ma), Some(mb)) = (a.spec.matching(), b.spec.matching()) {
        let has_drop = a.kind == FaultKind::Drop || b.kind == FaultKind::Drop;
        return has_drop && a.target == b.target && ma.overlaps(mb);
    }
    false
}

/// Reads one fault's parameters, refusing any it does not allow.
struct Reader<'a> {
    fields: Option<&'a Fields>,
}

impl<'a> Reader<'a> {
    fn new(fields: Option<&'a Fields>, allowed: &[Param]) -> Result<Self, FaultProblem> {
        if let Some(f) = fields {
            for (k, _) in f.iter() {
                let known = Param::from_name(k.as_str()).is_some_and(|p| allowed.contains(&p));
                if !known {
                    return Err(FaultProblem::UnknownParam);
                }
            }
        }
        Ok(Self { fields })
    }

    fn get(&self, p: Param) -> Option<&'a Value> {
        self.fields?
            .iter()
            .find(|(k, _)| k.as_str() == p.as_str())
            .map(|(_, v)| v)
    }

    fn quantity(&self, p: Param, unit: &str) -> Result<Option<i128>, FaultProblem> {
        match self.get(p) {
            None => Ok(None),
            Some(Value::Quantity(q)) if q.unit.as_str() == unit => Ok(Some(q.qty)),
            Some(Value::Quantity(_)) => Err(FaultProblem::WrongUnit(p)),
            Some(_) => Err(FaultProblem::WrongType(p)),
        }
    }

    /// Milliseconds in `min..=MAX_FAULT_MILLIS`.
    fn millis(&self, p: Param, min: u64) -> Result<Option<Duration>, FaultProblem> {
        let Some(q) = self.quantity(p, MILLISECONDS)? else {
            return Ok(None);
        };
        let ms = u64::try_from(q).map_err(|_| FaultProblem::OutOfRange(p))?;
        if !(min..=MAX_FAULT_MILLIS).contains(&ms) {
            return Err(FaultProblem::OutOfRange(p));
        }
        Duration::from_millis(ms)
            .map(Some)
            .map_err(|_| FaultProblem::OutOfRange(p))
    }

    fn required_millis(&self, p: Param, min: u64) -> Result<Duration, FaultProblem> {
        self.millis(p, min)?.ok_or(FaultProblem::Missing(p))
    }

    fn time(&self, p: Param) -> Result<Time, FaultProblem> {
        let ms = self.millis(p, 0)?.map_or(0, Duration::as_millis);
        Time::from_millis(ms).map_err(|_| FaultProblem::OutOfRange(p))
    }

    /// A count in `1..=MAX_MATCH`, default 1.
    fn count(&self, p: Param, unit: &str) -> Result<u32, FaultProblem> {
        let Some(q) = self.quantity(p, unit)? else {
            return Ok(1);
        };
        u32::try_from(q)
            .ok()
            .filter(|n| (1..=MAX_MATCH).contains(n))
            .ok_or(FaultProblem::OutOfRange(p))
    }

    fn slug(&self, p: Param) -> Result<Option<Slug>, FaultProblem> {
        match self.get(p) {
            None => Ok(None),
            Some(Value::Text(t)) => Slug::new(t.as_str())
                .map(Some)
                .map_err(|_| FaultProblem::OutOfRange(p)),
            Some(_) => Err(FaultProblem::WrongType(p)),
        }
    }

    fn text(&self, p: Param) -> Result<Option<Text>, FaultProblem> {
        match self.get(p) {
            None => Ok(None),
            Some(Value::Text(t)) => Ok(Some(t.clone())),
            Some(_) => Err(FaultProblem::WrongType(p)),
        }
    }

    fn money(&self, p: Param) -> Result<Option<WireMoney>, FaultProblem> {
        match self.get(p) {
            None => Ok(None),
            Some(Value::Money(m)) => Ok(Some(*m)),
            Some(_) => Err(FaultProblem::WrongType(p)),
        }
    }

    fn flag(&self, p: Param) -> Result<bool, FaultProblem> {
        match self.get(p) {
            None => Ok(false),
            Some(Value::Bool(b)) => Ok(*b),
            Some(_) => Err(FaultProblem::WrongType(p)),
        }
    }

    /// A probability in `(0, 1]`, as units of 10^-18.
    fn chance(&self, p: Param) -> Result<Option<u64>, FaultProblem> {
        match self.get(p) {
            None => Ok(None),
            Some(Value::Rate(r)) => {
                let units = Rate::parse(r.as_str())
                    .map_err(|_| FaultProblem::OutOfRange(p))?
                    .units();
                if units <= 0 || units > RATE_SCALE {
                    return Err(FaultProblem::OutOfRange(p));
                }
                u64::try_from(units)
                    .map(Some)
                    .map_err(|_| FaultProblem::OutOfRange(p))
            }
            Some(_) => Err(FaultProblem::WrongType(p)),
        }
    }

    fn matching(&self) -> Result<Match, FaultProblem> {
        Ok(Match {
            op: self.slug(Param::Op)?,
            nth: self.count(Param::Nth, MESSAGES)?,
            count: self.count(Param::Count, MESSAGES)?,
            chance: self.chance(Param::Chance)?,
        })
    }

    fn window(&self) -> Result<Window, FaultProblem> {
        let start = self.time(Param::At)?;
        let end = match self.millis(Param::For, 1)? {
            Some(d) => Some(
                start
                    .checked_add(d)
                    .map_err(|_| FaultProblem::OutOfRange(Param::For))?,
            ),
            None => None,
        };
        Ok(Window { start, end })
    }

    /// A signed, non-zero offset of at most a day either way.
    fn skew(&self, p: Param) -> Result<i64, FaultProblem> {
        let q = self
            .quantity(p, MILLISECONDS)?
            .ok_or(FaultProblem::Missing(p))?;
        let limit = i128::from(MAX_FAULT_MILLIS);
        if q == 0 || q > limit || q < limit.checked_neg().unwrap_or(0) {
            return Err(FaultProblem::OutOfRange(p));
        }
        i64::try_from(q).map_err(|_| FaultProblem::OutOfRange(p))
    }
}

const MATCH: [Param; 4] = [Param::Op, Param::Nth, Param::Count, Param::Chance];
const WINDOW: [Param; 2] = [Param::At, Param::For];

fn parse_pair(fields: Option<&Fields>) -> Result<Spec, FaultProblem> {
    let r = Reader::new(fields, &[Param::At, Param::Schedule])?;
    let schedule = match r.text(Param::Schedule)? {
        Some(t) => Some(
            Schedule::parse(t.as_str()).map_err(|_| FaultProblem::OutOfRange(Param::Schedule))?,
        ),
        None => None,
    };
    Ok(Spec::ConcurrentPair {
        at: r.time(Param::At)?,
        schedule,
    })
}

/// `late-return` and `file-replay`.
fn parse_rail(kind: FaultKind, fields: Option<&Fields>) -> Result<Spec, FaultProblem> {
    use Param::{After, Amount};
    let with = |extra: &[Param]| -> Vec<Param> { MATCH.iter().chain(extra).copied().collect() };
    if kind == FaultKind::FileReplay {
        let r = Reader::new(fields, &with(&[After]))?;
        return Ok(Spec::FileReplay {
            matching: r.matching()?,
            after: r.millis(After, 0)?.unwrap_or_default(),
        });
    }
    let r = Reader::new(fields, &with(&[After, Amount]))?;
    let amount = match r.money(Amount)? {
        Some(w) => Some(
            Money::from_wire(w)
                .ok()
                .filter(|m| m.minor() > 0)
                .ok_or(FaultProblem::OutOfRange(Amount))?,
        ),
        None => None,
    };
    Ok(Spec::LateReturn {
        matching: r.matching()?,
        after: r.required_millis(After, 1)?,
        amount,
    })
}

fn parse_spec(kind: FaultKind, fields: Option<&Fields>) -> Result<Spec, FaultProblem> {
    use Param::{After, Amount, At, By, Hold, Key, Latency, Nth, Op, Ref, Replay, RestartAfter};
    let with = |extra: &[Param], base: &[Param]| -> Vec<Param> {
        base.iter().chain(extra.iter()).copied().collect()
    };
    Ok(match kind {
        FaultKind::Drop => Spec::Drop(Reader::new(fields, &MATCH)?.matching()?),
        FaultKind::Delay => {
            let r = Reader::new(fields, &with(&[By], &MATCH))?;
            Spec::Delay {
                matching: r.matching()?,
                by: r.required_millis(By, 1)?,
            }
        }
        FaultKind::Duplicate => {
            let r = Reader::new(fields, &with(&[After], &MATCH))?;
            Spec::Duplicate {
                matching: r.matching()?,
                after: r.millis(After, 0)?.unwrap_or_default(),
            }
        }
        FaultKind::Reorder => {
            let r = Reader::new(fields, &with(&[Hold], &MATCH))?;
            let hold = match r.millis(Hold, 1)? {
                Some(h) => h,
                None => Duration::from_millis(DEFAULT_HOLD_MILLIS)
                    .map_err(|_| FaultProblem::OutOfRange(Hold))?,
            };
            Spec::Reorder {
                matching: r.matching()?,
                hold,
            }
        }
        FaultKind::CrashBeforeCommit | FaultKind::CrashAfterCommit => {
            let r = Reader::new(fields, &[Nth, RestartAfter])?;
            Spec::Crash {
                point: if kind == FaultKind::CrashBeforeCommit {
                    CrashPoint::BeforeCommit
                } else {
                    CrashPoint::AfterCommit
                },
                nth: r.count(Nth, COMMITS)?,
                restart_after: r.millis(RestartAfter, 1)?,
            }
        }
        FaultKind::DependencySlow | FaultKind::ReplicaLag => {
            let r = Reader::new(fields, &with(&[By], &WINDOW))?;
            let window = r.window()?;
            let by = r.required_millis(By, 1)?;
            if kind == FaultKind::DependencySlow {
                Spec::DependencySlow { window, by }
            } else {
                Spec::ReplicaLag { window, by }
            }
        }
        FaultKind::DependencyDown | FaultKind::Partition | FaultKind::PolicyBypass => {
            let window = Reader::new(fields, &WINDOW)?.window()?;
            match kind {
                FaultKind::DependencyDown => Spec::DependencyDown { window },
                FaultKind::Partition => Spec::Partition { window },
                _ => Spec::PolicyBypass { window },
            }
        }
        FaultKind::ClockSkew => {
            let r = Reader::new(fields, &with(&[By], &WINDOW))?;
            Spec::ClockSkew {
                window: r.window()?,
                by: r.skew(By)?,
            }
        }
        FaultKind::ConcurrentPair => parse_pair(fields)?,
        FaultKind::LateReturn | FaultKind::FileReplay => parse_rail(kind, fields)?,
        FaultKind::InjectMessage => {
            let all = with(&[Replay, After, At, Latency, Ref, Key, Amount], &MATCH);
            let r = Reader::new(fields, &all)?;
            if r.flag(Replay)? {
                let r = Reader::new(fields, &with(&[Replay, After], &MATCH))?;
                Spec::Replay {
                    matching: r.matching()?,
                    after: r.millis(After, 0)?.unwrap_or_default(),
                }
            } else {
                let r = Reader::new(fields, &[Replay, Op, At, Latency, Ref, Key, Amount])?;
                Spec::Forge(Forge {
                    at: r.time(At)?,
                    latency: r.millis(Latency, 0)?.unwrap_or_default(),
                    op: r.slug(Op)?.ok_or(FaultProblem::Missing(Op))?,
                    reference: r.text(Ref)?,
                    key: r.text(Key)?,
                    amount: r.money(Amount)?,
                })
            }
        }
    })
}
