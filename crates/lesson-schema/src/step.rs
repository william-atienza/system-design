//! Steps: one card type, one anatomy part, one trace marker ("Step card typology"); and the
//! "you will be able to" outcomes the learning checklist ticks as steps complete (schema 1.1).
//! A step's card title and body, and an outcome's text, are prose in `steps.<lang>.md`.
//!
//! Schema 1.2 (P0-83) adds four optional companions to a step: a [`Stage`] tag, a [`Predict`]
//! question, an [`AppView`] (the customer's screen) and [`LensNote`]s (the threat and compliance
//! lens). Each is structure only: the predict question, its option texts and the lens note texts
//! are plain text in `steps.<lang>.md`, and stage and screen labels come from the site's i18n.
//!
//! Schema 1.3 (P1-279) adds the switch [`Step::inspect`]: the payload inspector shows on the step.

use core::fmt;

use serde::de::{Error as _, MapAccess, Visitor};
use serde::ser::SerializeMap as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};

use crate::ident::{List, Slug};
use crate::limits::{MAX_APP_AMOUNTS, MAX_LENS_NOTES, MAX_OPTIONS, MIN_OPTIONS};

/// One narration step.
///
/// The step id is also its prose reference: `steps.<lang>.md` has one section per step id
/// (ADR-003 rule 1), and `sdc check` matches the two in both directions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    /// Stable id, unique in the lesson; the heading id in `steps.<lang>.md`.
    pub id: Slug,
    /// The anatomy part the step belongs to. The lesson must have that part.
    pub part: PartName,
    /// The card type, exactly one of six.
    pub card: CardType,
    /// The trace marker the step binds to; `sdc build` checks it exists in the trace of the
    /// scenario the step's part plays (the part's own, else the fix scenario). The build writes
    /// that scenario into `lesson.json` as `steps[].scenario`.
    pub marker: Slug,
    /// Schema 1.2: where the step is in the flow ("STEP 2 / 5 · LEDGER WRITE"). If any playing
    /// step has one, every playing step needs one (`Rule::StageCoverage`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stage: Option<Stage>,
    /// Schema 1.2: a question asked before the step after it plays. Never recorded.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub predict: Option<Predict>,
    /// Schema 1.2: what the customer's app shows at this step.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app: Option<AppView>,
    /// Schema 1.2: the threat and compliance notes that apply at this step.
    #[serde(default, skip_serializing_if = "List::is_empty")]
    pub lens: List<LensNote, 0, MAX_LENS_NOTES>,
    /// Schema 1.3: whether the reader can open the payload inspector on this step. Off by
    /// default, and written to `lesson.json` only when it is on. `sdc check` needs a message
    /// that the step sends in the run it plays.
    #[serde(default, skip_serializing_if = "core::ops::Not::not")]
    pub inspect: bool,
}

impl Step {
    /// Whether the step carries any schema 1.2 field.
    #[must_use]
    pub fn has_companions(&self) -> bool {
        self.stage.is_some()
            || self.predict.is_some()
            || self.app.is_some()
            || !self.lens.is_empty()
    }
}

/// The stage tags (schema 1.2; plan batch 13, ruling 2): a closed list of at most twelve
/// ([`crate::limits::MAX_STAGES`]), so a tag means the same in every lesson. The site's i18n holds
/// the label of each (`stage.<word>`). The list is the one P1-141 (lesson companions design)
/// posted on issue #259; the Fintech SME Reviewer gates it on the P1-141 pull request. Adding a
/// stage is additive; renaming or removing one after a lesson uses it is a breaking change.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Stage {
    /// An instruction to pay leaves its sender and reaches the service that will act on it.
    Request,
    /// A party decides whether the payment may go ahead: who is asking, limits, funds, fraud or
    /// rate rules. A hold on funds belongs here.
    Authorise,
    /// A service writes its own durable row (a status, an idempotency key, an outbox row); no
    /// money moves on the books.
    Record,
    /// The book of record posts the entry; money moves on the books.
    LedgerWrite,
    /// An answer travels back toward the sender, or is lost on the way.
    Reply,
    /// A deadline passes with no answer: the outcome is unknown, not failed.
    Timeout,
    /// The same instruction is sent again.
    Retry,
    /// A read-only question about an earlier instruction; it moves no money.
    Inquiry,
    /// A posted payment is undone by a new, opposite entry.
    Reverse,
    /// Institutions pay each other what the cleared payments add up to.
    Settle,
    /// Two records of the same payments are compared and the differences resolved.
    Reconcile,
}

impl Stage {
    /// Every stage, in life-cycle order; the JSON Schema enum lists the same words.
    pub const ALL: [Self; 11] = [
        Self::Request,
        Self::Authorise,
        Self::Record,
        Self::LedgerWrite,
        Self::Reply,
        Self::Timeout,
        Self::Retry,
        Self::Inquiry,
        Self::Reverse,
        Self::Settle,
        Self::Reconcile,
    ];
}

const _: () = assert!(Stage::ALL.len() <= crate::limits::MAX_STAGES);

/// A predict question on a step (schema 1.2): option ids and the answer, as a part 9
/// [`crate::Question`] has, and the later step that shows the answer. The question, option and
/// reason texts are plain text in the `## Predict` section of each `steps.<lang>.md`; the reason
/// plays the part of a `Question`'s justification and is shown when the answer is revealed. The
/// question never blocks and is never recorded (ruling 3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Predict {
    /// Option ids, two to five, unique.
    pub options: List<Slug, MIN_OPTIONS, MAX_OPTIONS>,
    /// The option id of the answer.
    pub answer: Slug,
    /// The id of the step that shows the answer: a later playing step (see
    /// [`crate::Lesson::playing_steps`]) of the same scenario (`Rule::PredictReveal`).
    pub reveal: Slug,
}

/// The screens of the customer-app pane (schema 1.2; ruling 4): a closed set, so a screen means
/// the same in every lesson. A screen carries no free text: its words are fixed per screen in the
/// site's i18n. The set is the one P1-141 posted on issue #259, gated as [`Stage`] is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AppScreen {
    /// Ready to pay.
    Idle,
    /// Sending: before any answer.
    Sending,
    /// Pending: the service accepted the payment, which is not final yet.
    Pending,
    /// Paid.
    Done,
    /// Both paid: the app was told that each of two payments succeeded.
    DoneBoth,
    /// The payment failed.
    Failed,
    /// The app is checking: it cannot tell whether the payment went through.
    Unknown,
    /// Account activity: one to three lines, one amount each. Two lines of the same amount show
    /// a customer paid twice; the pane does no arithmetic and shows no total.
    Statement,
    /// The balance of the account: one amount, and a line for its age when the view has `as_of`.
    Balance,
}

impl AppScreen {
    /// Every screen; the JSON Schema enum lists the same words.
    pub const ALL: [Self; 9] = [
        Self::Idle,
        Self::Sending,
        Self::Pending,
        Self::Done,
        Self::DoneBoth,
        Self::Failed,
        Self::Unknown,
        Self::Statement,
        Self::Balance,
    ];

    /// The word as written in `lesson.toml`.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Sending => "sending",
            Self::Pending => "pending",
            Self::Done => "done",
            Self::DoneBoth => "done-both",
            Self::Failed => "failed",
            Self::Unknown => "unknown",
            Self::Statement => "statement",
            Self::Balance => "balance",
        }
    }

    /// How many amounts the screen shows, fewest and most (`Rule::AppAmounts`): one to three
    /// statement lines, none on `done-both` (one amount cannot name two payments), exactly one on
    /// `balance`, otherwise none or one.
    #[must_use]
    pub fn amounts(self) -> (usize, usize) {
        match self {
            Self::Statement => (1, crate::limits::MAX_APP_AMOUNTS),
            Self::DoneBoth => (0, 0),
            Self::Balance => (1, 1),
            _ => (0, 1),
        }
    }
}

impl fmt::Display for AppScreen {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// What the customer's app shows at a step (schema 1.2). An amount on the screen is never
/// written here: it is a run value, so it is what the run decided (ruling 4; the trace stays the
/// only source of truth).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AppView {
    /// The screen, from the closed set.
    pub screen: AppScreen,
    /// The amounts the screen shows, as names of the lesson's `[[run_values]]`, in screen order.
    /// A name may repeat: a statement of two equal lines shows a double charge.
    #[serde(default, skip_serializing_if = "List::is_empty")]
    pub amounts: List<AppAmount, 0, MAX_APP_AMOUNTS>,
    /// On a `balance` screen only: the marker of the event at which this balance was read or
    /// copied, in the scenario of its run value. The age on the screen is the time from that event
    /// to the event of the run value, so the run gives it and no author writes it. The marker of
    /// the run value itself gives "Updated now". Without `as_of` the app shows no age.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub as_of: Option<Slug>,
}

/// One amount of an app view: the name of a run value, written `"charged-amount"`, or
/// `{ value = "held-amount", pending = true }` for a statement line that is held and has not
/// posted (design PANE-5; `Rule::AppAmounts` refuses it on any other screen).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppAmount {
    /// The name of the run value.
    pub value: Slug,
    /// Whether the line is held: "Pending" in place of "Payment taken".
    pub pending: bool,
}

/// The `expecting` text for one app amount.
const APP_AMOUNT_FORM: &str =
    "the name of a run value, or { value = \"<name>\", pending = true } for a held statement line";

impl Serialize for AppAmount {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        if !self.pending {
            return self.value.serialize(s);
        }
        let mut map = s.serialize_map(Some(2))?;
        map.serialize_entry("value", &self.value)?;
        map.serialize_entry("pending", &true)?;
        map.end()
    }
}

struct AppAmountVisitor;

impl<'de> Visitor<'de> for AppAmountVisitor {
    type Value = AppAmount;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(APP_AMOUNT_FORM)
    }

    fn visit_str<E: serde::de::Error>(self, v: &str) -> Result<AppAmount, E> {
        Ok(AppAmount {
            value: Slug::parse(v).map_err(E::custom)?,
            pending: false,
        })
    }

    fn visit_map<A: MapAccess<'de>>(self, map: A) -> Result<AppAmount, A::Error> {
        #[derive(Deserialize)]
        #[serde(rename = "AppAmount", deny_unknown_fields)]
        struct Held {
            value: Slug,
            pending: bool,
        }
        let held = Held::deserialize(serde::de::value::MapAccessDeserializer::new(map))?;
        if !held.pending {
            return Err(A::Error::custom(format!(
                "pending is only written as true: for a posted line write the name alone, \"{}\"",
                held.value
            )));
        }
        Ok(AppAmount {
            value: held.value,
            pending: true,
        })
    }
}

impl<'de> Deserialize<'de> for AppAmount {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_any(AppAmountVisitor)
    }
}

/// The three kinds of lens note (schema 1.2; plan finding 6 and lane G).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LensKind {
    /// What an attacker could try here, written as defences and effects only.
    Attacker,
    /// A compliance scope this step touches, such as card data; names a control.
    Scope,
    /// What the audit trail records here; names a control.
    Audit,
}

impl LensKind {
    /// Every kind; the JSON Schema enum lists the same words.
    pub const ALL: [Self; 3] = [Self::Attacker, Self::Scope, Self::Audit];

    /// Whether a note of this kind names a control (`Rule::LensControl`).
    #[must_use]
    pub fn needs_control(self) -> bool {
        matches!(self, Self::Scope | Self::Audit)
    }

    /// The word as written in `lesson.toml`.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Attacker => "attacker",
            Self::Scope => "scope",
            Self::Audit => "audit",
        }
    }

    /// The word with its article, for messages: "an `attacker`", "a `scope`".
    pub(crate) fn with_article(self) -> String {
        let article = match self {
            Self::Attacker | Self::Audit => "an",
            Self::Scope => "a",
        };
        format!("{article} `{self}`")
    }
}

impl fmt::Display for LensKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// One note of the threat and compliance lens on a step (schema 1.2). Its text is plain text in
/// the `## Lens` section of each `steps.<lang>.md`, keyed by `id`. One note may apply at several
/// steps: each names the same id, with the same kind and control.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LensNote {
    /// The kind of note.
    pub kind: LensKind,
    /// Stable id of the note, unique in the step; the key of its text.
    pub id: Slug,
    /// The `kb/` control note the note links to: required for `scope` and `audit`, refused for
    /// `attacker` (`Rule::LensControl`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub control: Option<Slug>,
}

/// One "you will be able to" item of the learning checklist (schema 1.1). The checklist ticks
/// it when the step that teaches it completes. Its text is localised prose: the `## Outcomes`
/// section of each `steps.<lang>.md`, keyed by this id (ruling on #103). The id is stable:
/// the player, stored progress and `sd-outcome` events key on it, so renaming one is a
/// breaking change for stored progress.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Outcome {
    /// Stable id, unique among the outcomes.
    pub id: Slug,
    /// The id of the step that teaches it.
    pub step: Slug,
}

/// The six step card types. The type sets the card's label and accent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CardType {
    /// What the system is doing now, and what we expect.
    Situation,
    /// What just went wrong, as a money or compliance outcome.
    Failure,
    /// How the design under study works at this step.
    Mechanism,
    /// What this costs: latency, storage, complexity, operations.
    TradeOff,
    /// A choice point with options and when each applies.
    Decision,
    /// What an auditor or regulator could verify from this state.
    Evidence,
}

/// The nine anatomy parts ("Lesson anatomy"), in order. The identifiers are the keys of the
/// `[parts]` table.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PartName {
    /// 1. Stakes: the money failure in one sentence, with an amount.
    Stakes,
    /// 2. Naive design, on the happy path.
    Naive,
    /// 3. Break it: a fault makes the naive design lose or create money.
    Break,
    /// 4. The fix, under the same fault.
    Fix,
    /// 5. Alternatives, compared with the fix one pair at a time.
    Alternatives,
    /// 6. Trade-off table.
    TradeOffs,
    /// 7. When not to use.
    WhenNot,
    /// 8. Compliance notes.
    Compliance,
    /// 9. Decide: three to five questions.
    Decide,
}

impl PartName {
    /// Every part, in anatomy order.
    pub const ALL: [Self; 9] = [
        Self::Stakes,
        Self::Naive,
        Self::Break,
        Self::Fix,
        Self::Alternatives,
        Self::TradeOffs,
        Self::WhenNot,
        Self::Compliance,
        Self::Decide,
    ];

    /// The part's number in the anatomy, 1 to 9.
    #[must_use]
    pub fn number(self) -> u8 {
        match self {
            Self::Stakes => 1,
            Self::Naive => 2,
            Self::Break => 3,
            Self::Fix => 4,
            Self::Alternatives => 5,
            Self::TradeOffs => 6,
            Self::WhenNot => 7,
            Self::Compliance => 8,
            Self::Decide => 9,
        }
    }

    /// The key in the `[parts]` table.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stakes => "stakes",
            Self::Naive => "naive",
            Self::Break => "break",
            Self::Fix => "fix",
            Self::Alternatives => "alternatives",
            Self::TradeOffs => "trade-offs",
            Self::WhenNot => "when-not",
            Self::Compliance => "compliance",
            Self::Decide => "decide",
        }
    }
}

impl fmt::Display for PartName {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
