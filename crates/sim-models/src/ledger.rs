//! The double-entry ledger (P1-03, lesson B2): accounts with a type and a normal side,
//! balanced postings committed as one atomic entry, balances derived from the postings, and
//! the two money invariants every later lesson monitors. It also holds the naive single-entry
//! design, in which a crash between two balance writes makes money vanish (MF-20), and the
//! common alternative with one database transaction and no journal.
//!
//! The file has two halves:
//!
//! - **The ledger component** ([`Ledger`], [`Chart`], [`Account`], [`LedgerError`],
//!   [`TotalConserved`]), for reuse by the isolation (P1-04), outbox (P1-05), saga (P1-06) and
//!   reconciliation (P1-09) models. See [Using the component](#using-the-component).
//! - **The ledger model** ([`LedgerModel`], id `double-entry-ledger`): one wallet-to-wallet transfer in
//!   three designs, for lesson B2.
//!
//! # Using the component
//!
//! 1. **Define the accounts as data.** A chart of accounts is a list of [`AccountSpec`]s: a
//!    slug and an [`AccountType`]. The type fixes the account's normal side
//!    ([`AccountType::normal_side`]): assets and expenses are debit-normal; liabilities,
//!    equity and income are credit-normal. Customer wallets are liabilities of the provider,
//!    so a debit reduces a wallet. Build the chart with [`Chart::new`] (one currency for every
//!    account) or [`Chart::from_accounts`] (an account per currency). The chart is data, so
//!    the published chart of accounts (P1-127) can replace a model's own list.
//! 2. **Put a [`Ledger`] on a store actor** with [`Ledger::new`]. It is empty: no postings,
//!    no balances.
//! 3. **Check a posting set** with [`Ledger::check`]. It refuses a set that is empty, names an
//!    account the chart lacks, has an amount that is not positive or in the wrong currency,
//!    or whose debits and credits differ in any currency ([`LedgerError::Unbalanced`], which
//!    carries both sums as money). Sums use checked arithmetic, so an overflow is
//!    [`LedgerError::Overflow`], never a wrapped amount. A refusal is a result, not a defect:
//!    the model records it (a `rejected` state, say) and the run goes on.
//! 4. **Commit what passed** with [`Ledger::commit`]. Only a [`Balanced`] set can be
//!    committed, and only [`Ledger::check`] makes one, so an unbalanced entry cannot reach the
//!    books. The commit records one `post-entry` event per leg in one handler call (debits
//!    first, then credits; one `concurrent` group per entry), so an invariant evaluated after
//!    the handler sees every leg of the entry or none. Postings are append-only: there is no
//!    update and no delete. A correction is a new entry.
//! 5. **Read balances** with [`Ledger::balance`] and [`Ledger::total`]. They are derived from
//!    the postings on every call, in the account's normal side: a credit-normal wallet with a
//!    500.00 credit and a 120.00 debit has a balance of 380.00. Nothing stores a balance.
//! 6. **Declare the invariants.** [`Ledger`] implements [`sim_core::invariant::Ledger`], so the
//!    built-in [`DebitsEqualCredits`] reads it (delegate to it from the model's state).
//!    [`TotalConserved`] checks "Total money in the system is unchanged by a transfer" over
//!    any state that implements [`Conserved`]; [`Ledger::total`] over the accounts in scope is
//!    usually its `held` side.
//!
//! [`Ledger::post_single`] records one line with no counter-leg and no check. It exists only
//! so a naive variant can show what double entry prevents; a fixed design never calls it.
//!
//! ```
//! use sim_core::{Currency, Money, trace::Side};
//! use sim_models::ledger::{AccountSpec, AccountType, Chart, Ledger, LedgerError, Leg};
//!
//! let eur = Currency::from_code("EUR")?;
//! let chart = Chart::new(
//!     &[
//!         AccountSpec { id: "wallet-a", kind: AccountType::Liability },
//!         AccountSpec { id: "wallet-b", kind: AccountType::Liability },
//!     ],
//!     eur,
//! )?;
//! assert_eq!(AccountType::Liability.normal_side(), Side::Cr);
//! let ledger = Ledger::new(sim_core::ActorId::new("ledger")?, chart);
//! let amount = Money::from_minor(12_000, eur);
//!
//! // Balanced: one debit and one credit of 120.00 EUR.
//! let legs = [Leg::debit("wallet-a", amount)?, Leg::credit("wallet-b", amount)?];
//! assert!(ledger.check(&legs).is_ok());
//!
//! // Unbalanced: the credit is missing, and the error says by how much, as money.
//! let refused = ledger.check(&[Leg::debit("wallet-a", amount)?]).unwrap_err();
//! assert_eq!(
//!     refused,
//!     LedgerError::Unbalanced { currency: eur, debits: amount, credits: Money::zero(eur) }
//! );
//! # Ok::<(), sim_core::Error>(())
//! ```
//!
//! # The model
//!
//! The app asks the transfers service to move `amount` from wallet A to wallet B (transfer
//! `tr-1`), with an optional `fee` to the provider. Wallet A opens with `opening`, wallet B with
//! nothing. In `single-entry` and `double-entry`, setup posts one opening entry (Dr
//! `settlement-bank`, Cr `wallet-a`). `one-transaction` has no journal, so setup writes only the
//! stored balances. The service applies the transfer and answers `done`. The `variant` parameter
//! picks the design:
//!
//! - **`single-entry`** (naive): the ledger store keeps one stored balance per account (table
//!   `balances`), and the service applies the transfer as one write per leg: debit wallet A,
//!   then credit wallet B (then credit the fee account). Each write updates a stored balance
//!   in place and appends a one-line, single-entry record with no counter-leg. Each write is
//!   its own commit. A crash after the first commit (`crash-after-commit`, `nth` 1) leaves
//!   wallet A debited and wallet B never credited: 120.00 EUR is gone, and nothing reports an
//!   error (MF-20). The design also writes whatever legs it is given, balanced or not.
//! - **`one-transaction`** (the common alternative): the same stored balances and the same
//!   writes, but one database transaction holds them all, so there is one commit point. A crash
//!   before it rolls every write back. A crash after it leaves every write in. Money does not
//!   vanish in a crash. The design keeps no journal, and nothing checks the set it is given.
//!   With `fee-leg` = `missing` it commits the wrong balances and answers `done`. The total is
//!   then wrong, and no row in the store names a transfer.
//! - **`double-entry`** (the fix, default): the service builds the transfer's posting set,
//!   checks it ([`Ledger::check`]) and commits every leg in one entry ([`Ledger::commit`]),
//!   which is the transaction's single commit point. A crash before it posts nothing; a crash
//!   after it leaves the whole entry in. Balances derive from the postings; no stored balance
//!   is changed. An unbalanced set is refused with [`LedgerError::Unbalanced`]: the service
//!   moves to `rejected`, posts nothing and answers `rejected`.
//!
//! The posting set is Dr `wallet-a` `amount + fee`, Cr `wallet-b` `amount` and, when `fee` is
//! above zero, Cr `fee-income` `fee`. With `fee-leg` = `missing` (a defect in the code that
//! builds the set) the fee credit is left out, so the set does not balance by `fee`.
//!
//! The model checks no overdraft: a transfer above wallet A's balance takes it negative.
//! Balance checks and holds are lessons B4 and B5.
//!
//! # Chart of accounts
//!
//! The model's own accounts ([`ACCOUNTS`]), all in the currency of `amount`. They stand in for
//! the published chart (P1-127), which will replace them.
//!
//! | Account | Type | Normal side | Role |
//! | --- | --- | --- | --- |
//! | `settlement-bank` | asset | Dr | The provider's money at its bank, which backs the wallets |
//! | `wallet-a` | liability | Cr | Customer A's wallet: money the provider owes A |
//! | `wallet-b` | liability | Cr | Customer B's wallet |
//! | `fee-income` | income | Cr | Fees the provider earns |
//!
//! # Actors and edges
//!
//! | Actor | Kind | Role |
//! | --- | --- | --- |
//! | `app` | `client` | The customer app: asks for the transfer, waits for the answer |
//! | `transfers` | `service` | The transfers service: builds and applies the posting set |
//! | `ledger` | `store` | The ledger store: the journal (`single-entry`, `double-entry`) and the `balances` table (`single-entry`, `one-transaction`) |
//!
//! | Edge | From | To | Carries |
//! | --- | --- | --- | --- |
//! | `app-to-transfers` | `app` | `transfers` | `transfer` |
//! | `transfers-to-app` | `transfers` | `app` | `done`, `rejected` |
//!
//! The transfers service writes the ledger store in place, so the store has no edges.
//!
//! # State words
//!
//! - `app`: `idle`, `waiting`, then `done` or `rejected`. It waits for good if the service
//!   crashed: no answer comes, and this model has no app timeout.
//! - `transfers`: `idle`, and `rejected` when the double-entry design refuses the posting set.
//!   A crash fault moves it from `up` to `crashed` (recorded by the engine).
//! - `balances` rows (`single-entry` and `one-transaction`): key the account, field `balance`
//!   (money). There is no `status` field.
//!
//! # Parameters
//!
//! | Name | Kind | Default | Bounds |
//! | --- | --- | --- | --- |
//! | `variant` | choice | `double-entry` | `single-entry`, `one-transaction`, `double-entry` |
//! | `amount` | money | 120.00 EUR | 1 to 10^12 minor units; EUR, PHP, JPY or KWD |
//! | `fee` | money | 0.00 EUR | 0 to 10^10 minor units; the currency of `amount` unless zero |
//! | `fee-leg` | choice | `present` | `present`, `missing` |
//! | `opening` | money | 500.00 EUR | 0 to 10^13 minor units; the currency of `amount` |
//! | `latency` | quantity, `milliseconds` | 20 | 1 to 60,000; app to transfers, each way |
//!
//! A zero `fee` adds no fee leg, whatever its currency. A non-zero `fee` or an `opening` in
//! another currency than `amount` ends the run with [`Error::CurrencyMismatch`].
//!
//! # Faults
//!
//! `crash-before-commit`, `crash-after-commit`, `drop` and `delay`. Crash faults target the
//! transfers service. The commit points are, in `single-entry`, one per write (a `nth` of 1
//! is the debit of wallet A, 2 the credit of wallet B); in `one-transaction`, one per transfer
//! (the database commit); in `double-entry`, one per transfer (the entry). The ones that teach:
//!
//! - **Crash between debit and credit:** `crash-after-commit` on `transfers`, `nth` 1.
//!   `single-entry`: wallet A is debited, wallet B never credited; `total-conserved` shows
//!   measured 380.00 EUR, expected 500.00 EUR, a discrepancy of -120.00 EUR, and
//!   `debits-equal-credits` shows 620.00 EUR debited against 500.00 EUR credited.
//!   `double-entry`: the crash comes after the one commit, so the whole entry is in and both
//!   invariants hold. `one-transaction`: the crash comes after the one commit, so both balances
//!   are written and the wallets hold 500.00 EUR. The app gets no answer in any design.
//! - **Crash before the commit:** `crash-before-commit` on `transfers`, `nth` 1. Nothing is
//!   written in any design; both invariants hold. With `nth` 2, `single-entry` crashes before the
//!   credit, and money vanishes as above. The other designs have no second commit.
//! - **Unbalanced posting set:** `fee` above zero with `fee-leg` = `missing`. `double-entry`
//!   refuses the set and posts nothing; `single-entry` writes it, and the fee vanishes.
//!   `one-transaction` commits it, and the fee vanishes too: with a fee of 1.00 EUR,
//!   `total-conserved` shows measured 499.00 EUR, expected 500.00 EUR.
//!
//! `drop` and `delay` on either edge lose or slow the message they target.
//!
//! # Invariants
//!
//! - `debits-equal-credits` ([`DebitsEqualCredits`], "Sum of debits equals sum of credits",
//!   in the currency of `amount`): over every journal line, the opening entry's included.
//!   `measured` is the sum of debits and `expected` the sum of credits. `one-transaction` has
//!   no journal lines, so it always shows zero against zero. It holds because there is nothing
//!   to check, not because the books are right.
//! - `total-conserved` ([`TotalConserved`], "Total money in the system is unchanged by a
//!   transfer"): `measured` is what the customer wallets and the fee account hold (in
//!   `single-entry` and `one-transaction` their stored balances, in `double-entry` their
//!   balances derived from the postings), `expected` is the `opening` balance that entered at setup. A transfer moves
//!   money between those accounts and never changes the total.
//!
//! # Markers
//!
//! | Marker | On |
//! | --- | --- |
//! | `opening` | the first line of the opening entry, at setup; in `one-transaction`, the `row-insert` of `wallet-a` |
//! | `start` | the app's `transfer` |
//! | `debit-written` | `single-entry`: the first stored-balance write that debits (the `row-update` of `wallet-a`) |
//! | `credit-written` | `single-entry`: the first stored-balance write that credits (the `row-update` of `wallet-b`) |
//! | `balances-written` | `one-transaction`: the first `row-update` of the commit (`wallet-a`); every write of the commit is in one `concurrent` group |
//! | `posted` | `double-entry`: the first line of the transfer's entry, every leg in one commit |
//! | `rejected` | `double-entry`: the transfers service's change to `rejected`, nothing posted |
//! | `service-crashed` | a scene `marker` right after a crash fault strikes the transfers service during the transfer |
//! | `done` | the app's change to `done` |
//! | `app-rejected` | the app's change to `rejected` |

/// The model's id.
pub const ID: &str = "double-entry-ledger";

/// `single-entry`, `one-transaction` or `double-entry`.
pub const VARIANT: &str = "variant";
/// The amount to move from wallet A to wallet B.
pub const AMOUNT: &str = "amount";
/// The provider's fee, debited from wallet A on top of the amount.
pub const FEE: &str = "fee";
/// `present` or `missing`: whether the code that builds the posting set adds the fee credit.
pub const FEE_LEG: &str = "fee-leg";
/// Wallet A's opening balance.
pub const OPENING: &str = "opening";
/// One-way latency between the app and the transfers service.
pub const LATENCY: &str = "latency";

/// Every marker the model records, each at most once per run.
pub const MARKERS: &[&str] = &[
    "opening",
    "start",
    "debit-written",
    "credit-written",
    "balances-written",
    "posted",
    "rejected",
    "service-crashed",
    "done",
    "app-rejected",
];

/// The model's chart of accounts, as data. See [the table](self#chart-of-accounts).
pub const ACCOUNTS: &[AccountSpec] = &[
    AccountSpec {
        id: SETTLEMENT_BANK,
        kind: AccountType::Asset,
    },
    AccountSpec {
        id: WALLET_A,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: WALLET_B,
        kind: AccountType::Liability,
    },
    AccountSpec {
        id: FEE_INCOME,
        kind: AccountType::Income,
    },
];

use alloc::boxed::Box;
use alloc::collections::BTreeMap;
use alloc::format;
use alloc::vec;
use alloc::vec::Vec;
use core::fmt;

use sim_core::fault::CrashPoint;
use sim_core::invariant::{DebitsEqualCredits, Posting};
use sim_core::model::{
    Ctx, Message, Model, ParamKind, ParamSpec, Params, Status, Table, actor, edge,
};
use sim_core::trace::{
    Actor, Annotations, Edge, Fields, MAX_CHANGES, Payload, PostEntryPayload, Side, Value,
};
use sim_core::{
    ActorId, Currency, Duration, EdgeId, Error, FaultKind, Invariant, Money, Next, Outcome, Slug,
    Text,
};

/// One leg of a posting set: an account, a side and an amount (the engine's journal leg).
pub use sim_core::model::Leg;

// ---- The ledger component -------------------------------------------------------------

/// Most legs one entry may have: the trace's limit on the lines of one change.
pub const MAX_LEGS: usize = MAX_CHANGES;

/// The five account types of double entry. The type fixes the normal side.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum AccountType {
    /// What the provider owns or is owed: money at its bank. Debit-normal.
    Asset,
    /// What the provider owes: a customer wallet. Credit-normal.
    Liability,
    /// The owners' stake. Credit-normal.
    Equity,
    /// What the provider earns: fees. Credit-normal.
    Income,
    /// What the provider spends. Debit-normal.
    Expense,
}

impl AccountType {
    /// The side that increases an account of this type: [`Side::Dr`] for assets and expenses,
    /// [`Side::Cr`] for liabilities, equity and income.
    #[must_use]
    pub const fn normal_side(self) -> Side {
        match self {
            Self::Asset | Self::Expense => Side::Dr,
            Self::Liability | Self::Equity | Self::Income => Side::Cr,
        }
    }

    /// The stable identifier (`asset`, `liability`, `equity`, `income`, `expense`).
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Asset => "asset",
            Self::Liability => "liability",
            Self::Equity => "equity",
            Self::Income => "income",
            Self::Expense => "expense",
        }
    }
}

impl fmt::Display for AccountType {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// One account of a chart, as data: a slug and a type.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct AccountSpec {
    /// The account's slug (`wallet-a`).
    pub id: &'static str,
    /// Its type, which fixes its normal side.
    pub kind: AccountType,
}

/// One account of a [`Chart`]: a slug, a type and the one currency it holds.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Account {
    id: Slug,
    kind: AccountType,
    currency: Currency,
}

impl Account {
    /// Account `id` of type `kind`, holding `currency`.
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] if `id` is not a slug.
    pub fn new(id: &str, kind: AccountType, currency: Currency) -> Result<Self, Error> {
        Ok(Self {
            id: Slug::new(id)?,
            kind,
            currency,
        })
    }

    /// The account's slug.
    #[must_use]
    pub const fn id(&self) -> &Slug {
        &self.id
    }

    /// Its type.
    #[must_use]
    pub const fn kind(&self) -> AccountType {
        self.kind
    }

    /// The currency it holds.
    #[must_use]
    pub const fn currency(&self) -> Currency {
        self.currency
    }

    /// The side that increases it.
    #[must_use]
    pub const fn normal_side(&self) -> Side {
        self.kind.normal_side()
    }
}

/// A chart of accounts: every account a ledger may post to, each once.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Chart {
    accounts: Vec<Account>,
}

impl Chart {
    /// A chart of `specs`, every account in `currency`, in the order given.
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] for an id that is not a slug, [`Error::DuplicateId`] for an id
    /// listed twice.
    pub fn new(specs: &[AccountSpec], currency: Currency) -> Result<Self, Error> {
        let accounts = specs
            .iter()
            .map(|s| Account::new(s.id, s.kind, currency))
            .collect::<Result<Vec<_>, _>>()?;
        Self::from_accounts(accounts)
    }

    /// A chart of `accounts`, each with its own currency, in the order given.
    ///
    /// # Errors
    /// [`Error::DuplicateId`] for an id listed twice.
    pub fn from_accounts(accounts: Vec<Account>) -> Result<Self, Error> {
        for (n, a) in accounts.iter().enumerate() {
            if accounts
                .iter()
                .skip(n.saturating_add(1))
                .any(|b| b.id == a.id)
            {
                return Err(Error::DuplicateId);
            }
        }
        Ok(Self { accounts })
    }

    /// The account `id`, if the chart has it.
    #[must_use]
    pub fn get(&self, id: &str) -> Option<&Account> {
        self.accounts.iter().find(|a| a.id.as_str() == id)
    }

    /// Every account, in chart order.
    #[must_use]
    pub fn accounts(&self) -> &[Account] {
        &self.accounts
    }
}

/// Why [`Ledger::check`] refused a posting set. A refusal is a result the model records, not
/// a defect: nothing was posted.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub enum LedgerError {
    /// The set has no legs.
    Empty,
    /// The set has more than [`MAX_LEGS`] legs.
    TooManyLegs,
    /// A leg names an account the chart lacks.
    UnknownAccount {
        /// The account named.
        account: Slug,
    },
    /// A leg's amount is zero or negative. A reversal is the opposite side, never a negative
    /// amount.
    NotPositive {
        /// The leg's account.
        account: Slug,
    },
    /// A leg's amount is not in its account's currency.
    WrongCurrency {
        /// The leg's account.
        account: Slug,
    },
    /// Debits and credits differ in `currency`: the first such currency, in code order.
    Unbalanced {
        /// The currency that does not balance.
        currency: Currency,
        /// The set's debits in that currency.
        debits: Money,
        /// Its credits in that currency.
        credits: Money,
    },
    /// A sum of legs does not fit the money range.
    Overflow,
}

impl LedgerError {
    /// The stable identifier (`empty`, `too-many-legs`, `unknown-account`, `not-positive`,
    /// `wrong-currency`, `unbalanced`, `overflow`), for a trace field or a test.
    #[must_use]
    pub const fn as_str(&self) -> &'static str {
        match self {
            Self::Empty => "empty",
            Self::TooManyLegs => "too-many-legs",
            Self::UnknownAccount { .. } => "unknown-account",
            Self::NotPositive { .. } => "not-positive",
            Self::WrongCurrency { .. } => "wrong-currency",
            Self::Unbalanced { .. } => "unbalanced",
            Self::Overflow => "overflow",
        }
    }

    /// For [`LedgerError::Unbalanced`], debits minus credits: positive when more is debited
    /// than credited. `None` for any other refusal.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if the difference does not fit.
    pub fn discrepancy(&self) -> Result<Option<Money>, Error> {
        match self {
            Self::Unbalanced {
                debits, credits, ..
            } => debits.checked_sub(*credits).map(Some),
            _ => Ok(None),
        }
    }
}

impl fmt::Display for LedgerError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Empty => f.write_str("the posting set has no legs"),
            Self::TooManyLegs => f.write_str("the posting set has too many legs"),
            Self::UnknownAccount { account } => write!(f, "no account {account}"),
            Self::NotPositive { account } => write!(f, "the amount for {account} is not positive"),
            Self::WrongCurrency { account } => {
                write!(f, "the amount for {account} is in another currency")
            }
            Self::Unbalanced {
                debits, credits, ..
            } => write!(f, "debits {debits} do not equal credits {credits}"),
            Self::Overflow => f.write_str("the posting set's sums overflow"),
        }
    }
}

/// A posting set that [`Ledger::check`] accepted: non-empty, every leg positive and in its
/// account's currency, debits equal to credits in every currency. Only a `Balanced` set can
/// be committed, and only [`Ledger::check`] makes one.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Balanced {
    legs: Vec<Leg>,
}

impl Balanced {
    /// The legs, in the order given to [`Ledger::check`].
    #[must_use]
    pub fn legs(&self) -> &[Leg] {
        &self.legs
    }
}

/// One posted line of the journal.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Line {
    /// The entry it belongs to (`e1`, `e2`, and so on).
    pub entry: Slug,
    /// The transfer reference it was posted for.
    pub transfer: Text,
    /// The account.
    pub account: Slug,
    /// Debit or credit.
    pub side: Side,
    /// The amount, always positive.
    pub amount: Money,
}

/// An append-only double-entry journal on a store actor, with a chart of accounts. Balances
/// derive from its lines. See [Using the component](self#using-the-component).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Ledger {
    actor: ActorId,
    chart: Chart,
    lines: Vec<Line>,
    postings: Vec<Posting>,
    entries: u32,
}

impl Ledger {
    /// An empty ledger on the store actor `actor`, posting to the accounts of `chart`.
    #[must_use]
    pub const fn new(actor: ActorId, chart: Chart) -> Self {
        Self {
            actor,
            chart,
            lines: Vec::new(),
            postings: Vec::new(),
            entries: 0,
        }
    }

    /// The store actor its `post-entry` events are recorded on.
    #[must_use]
    pub const fn actor(&self) -> &ActorId {
        &self.actor
    }

    /// The chart of accounts.
    #[must_use]
    pub const fn chart(&self) -> &Chart {
        &self.chart
    }

    /// Every posted line, in posting order.
    #[must_use]
    pub fn lines(&self) -> &[Line] {
        &self.lines
    }

    /// Number of entries posted.
    #[must_use]
    pub const fn entries(&self) -> u32 {
        self.entries
    }

    /// Checks `legs` as one posting set. Pure: it changes nothing and records nothing.
    ///
    /// # Errors
    /// The first rule the set breaks, in this order: [`LedgerError::Empty`],
    /// [`LedgerError::TooManyLegs`], then per leg in order [`LedgerError::UnknownAccount`],
    /// [`LedgerError::NotPositive`], [`LedgerError::WrongCurrency`]; then
    /// [`LedgerError::Overflow`] or [`LedgerError::Unbalanced`].
    pub fn check(&self, legs: &[Leg]) -> Result<Balanced, LedgerError> {
        if legs.is_empty() {
            return Err(LedgerError::Empty);
        }
        if legs.len() > MAX_LEGS {
            return Err(LedgerError::TooManyLegs);
        }
        // Per currency: (debits, credits). Ordered, so the first unbalanced currency reported
        // never depends on the order of the legs.
        let mut sums: BTreeMap<Currency, (Money, Money)> = BTreeMap::new();
        for leg in legs {
            let account = self.chart.get(leg.account.as_str()).ok_or_else(|| {
                LedgerError::UnknownAccount {
                    account: leg.account.clone(),
                }
            })?;
            if leg.amount.is_zero() || leg.amount.is_negative() {
                return Err(LedgerError::NotPositive {
                    account: leg.account.clone(),
                });
            }
            let currency = leg.amount.currency();
            if currency != account.currency {
                return Err(LedgerError::WrongCurrency {
                    account: leg.account.clone(),
                });
            }
            let zero = Money::zero(currency);
            let sum = sums.entry(currency).or_insert((zero, zero));
            let side = match leg.side {
                Side::Dr => &mut sum.0,
                Side::Cr => &mut sum.1,
            };
            *side = side
                .checked_add(leg.amount)
                .map_err(|_| LedgerError::Overflow)?;
        }
        if let Some((currency, (debits, credits))) = sums.into_iter().find(|(_, (d, c))| d != c) {
            return Err(LedgerError::Unbalanced {
                currency,
                debits,
                credits,
            });
        }
        Ok(Balanced {
            legs: legs.to_vec(),
        })
    }

    /// Commits a checked set as one entry for `transfer` and returns the entry's id (`e1`,
    /// `e2`, and so on). Records one `post-entry` per leg, debits first and then credits, each
    /// side in the order given; an entry of two or more legs is one `concurrent` group named
    /// `entry-<id>`, so the player draws it as one bracket. `first` is narration on the first
    /// line, usually from [`Ctx::marker`]. All legs are recorded in this one call, so an
    /// invariant evaluated after the handler sees the whole entry.
    ///
    /// # Errors
    /// [`Error::CounterOverflow`], [`Error::InvalidText`] for a bad `transfer`, or a recording
    /// error. On error no line is kept, though lines already recorded stay in the trace;
    /// treat it as the end of the run.
    pub fn commit<P: Clone>(
        &mut self,
        ctx: &mut Ctx<P>,
        transfer: &str,
        balanced: Balanced,
        first: Annotations,
    ) -> Result<Slug, Error> {
        let legs = balanced.legs;
        let group = (legs.len() > 1)
            .then(|| {
                self.next_entry()
                    .and_then(|e| Slug::new(&format!("entry-{e}")))
            })
            .transpose()?;
        self.record(ctx, transfer, debits_first(&legs), group.as_ref(), first)
    }

    /// The naive single-entry write: records `leg` as an entry of one line, with no
    /// counter-leg and no check. It exists only so a naive variant can show what double entry
    /// prevents (the line still counts for [`DebitsEqualCredits`], which then breaks). A
    /// fixed design never calls it.
    ///
    /// # Errors
    /// As [`Ledger::commit`].
    pub fn post_single<P: Clone>(
        &mut self,
        ctx: &mut Ctx<P>,
        transfer: &str,
        leg: &Leg,
        annotations: Annotations,
    ) -> Result<Slug, Error> {
        self.record(ctx, transfer, core::iter::once(leg), None, annotations)
    }

    fn next_entry(&self) -> Result<Slug, Error> {
        let n = self.entries.checked_add(1).ok_or(Error::CounterOverflow)?;
        Slug::new(&format!("e{n}"))
    }

    fn record<'a, P: Clone>(
        &mut self,
        ctx: &mut Ctx<P>,
        transfer: &str,
        legs: impl Iterator<Item = &'a Leg>,
        group: Option<&Slug>,
        first: Annotations,
    ) -> Result<Slug, Error> {
        let n = self.entries.checked_add(1).ok_or(Error::CounterOverflow)?;
        let entry = self.next_entry()?;
        let transfer = Text::new(transfer)?;
        let mut lines = Vec::new();
        let mut annotations = first;
        for leg in legs {
            annotations.concurrent = group.cloned();
            ctx.record(
                Some(self.actor.clone()),
                annotations,
                Payload::PostEntry(PostEntryPayload {
                    entry: entry.clone(),
                    transfer: transfer.clone(),
                    account: leg.account.clone(),
                    side: leg.side,
                    amount: leg.amount.to_wire(),
                }),
            )?;
            annotations = Annotations::NONE;
            lines.push(Line {
                entry: entry.clone(),
                transfer: transfer.clone(),
                account: leg.account.clone(),
                side: leg.side,
                amount: leg.amount,
            });
        }
        self.postings.extend(lines.iter().map(|l| Posting {
            side: l.side,
            amount: l.amount,
        }));
        self.lines.extend(lines);
        self.entries = n;
        Ok(entry)
    }

    /// The balance of `account`, derived from its lines in its normal side: the lines on the
    /// normal side minus the others. `None` if the chart has no such account.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if a sum does not fit, or [`Error::CurrencyMismatch`] for a
    /// line in another currency than the account's (only [`Ledger::post_single`] can post
    /// one).
    pub fn balance(&self, account: &str) -> Result<Option<Money>, Error> {
        let Some(acct) = self.chart.get(account) else {
            return Ok(None);
        };
        let normal = acct.normal_side();
        let mut balance = Money::zero(acct.currency);
        for line in self.lines.iter().filter(|l| l.account.as_str() == account) {
            balance = if line.side == normal {
                balance.checked_add(line.amount)?
            } else {
                balance.checked_sub(line.amount)?
            };
        }
        Ok(Some(balance))
    }

    /// The sum of the balances ([`Ledger::balance`]) of every account in `currency` whose
    /// type is one of `kinds`. Each balance counts in its own normal side, so wallets and fee
    /// income add up as money held.
    ///
    /// # Errors
    /// As [`Ledger::balance`].
    pub fn total(&self, kinds: &[AccountType], currency: Currency) -> Result<Money, Error> {
        let mut total = Money::zero(currency);
        for acct in self
            .chart
            .accounts
            .iter()
            .filter(|a| a.currency == currency && kinds.contains(&a.kind))
        {
            if let Some(balance) = self.balance(acct.id.as_str())? {
                total = total.checked_add(balance)?;
            }
        }
        Ok(total)
    }
}

impl sim_core::invariant::Ledger for Ledger {
    fn postings(&self) -> &[Posting] {
        &self.postings
    }
}

/// A state whose total money can be counted, for [`TotalConserved`].
pub trait Conserved {
    /// The money the system shows it holds in `currency` now, over the accounts in scope.
    ///
    /// # Errors
    /// Any money error the count meets.
    fn held(&self, currency: Currency) -> Result<Money, Error>;

    /// The money it should hold: what entered (an opening balance, a deposit) minus what
    /// left. A transfer between accounts in scope changes neither side.
    ///
    /// # Errors
    /// Any money error the count meets.
    fn should_hold(&self, currency: Currency) -> Result<Money, Error>;
}

/// "Total money in the system is unchanged by a transfer", in one currency.
///
/// `measured` is [`Conserved::held`] and `expected` [`Conserved::should_hold`], so a negative
/// discrepancy is money that vanished and a positive one money that appeared from nowhere.
/// A crash between the debit and the credit of 120.00 EUR shows a discrepancy of -12000
/// minor units.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct TotalConserved {
    id: Slug,
    currency: Currency,
}

impl TotalConserved {
    /// The default id.
    pub const ID: &'static str = "total-conserved";

    /// The invariant for `currency`, with id `total-conserved`.
    ///
    /// # Errors
    /// None in practice; the id is a valid slug.
    pub fn new(currency: Currency) -> Result<Self, Error> {
        Ok(Self::with_id(Slug::new(Self::ID)?, currency))
    }

    /// The invariant for `currency` under another id, for a model that checks several
    /// currencies.
    #[must_use]
    pub const fn with_id(id: Slug, currency: Currency) -> Self {
        Self { id, currency }
    }
}

impl<S: Conserved + ?Sized> Invariant<S> for TotalConserved {
    fn id(&self) -> &Slug {
        &self.id
    }

    fn check(&self, state: &S) -> Result<Outcome, Error> {
        Outcome::new(
            state.held(self.currency)?,
            state.should_hold(self.currency)?,
        )
    }
}

// ---- The ledger model -----------------------------------------------------------------

const APP: &str = "app";
const TRANSFERS: &str = "transfers";
const LEDGER: &str = "ledger";
const APP_TO_TRANSFERS: &str = "app-to-transfers";
const TRANSFERS_TO_APP: &str = "transfers-to-app";

const SETTLEMENT_BANK: &str = "settlement-bank";
const WALLET_A: &str = "wallet-a";
const WALLET_B: &str = "wallet-b";
const FEE_INCOME: &str = "fee-income";

const TRANSFER: &str = "tr-1";
/// The `concurrent` group of the `one-transaction` writes: one database commit.
const COMMIT_GROUP: &str = "commit-tr-1";
const OPENING_REF: &str = "opening";
const BALANCES_TABLE: &str = "balances";
const BALANCE_FIELD: &str = "balance";

/// The account types whose balances [`TotalConserved`] counts in this model: the customer
/// wallets and the fee account.
const IN_SCOPE: &[AccountType] = &[AccountType::Liability, AccountType::Income];

const CURRENCIES: &[&str] = &["EUR", "PHP", "JPY", "KWD"];

const PARAMS: &[ParamSpec] = &[
    ParamSpec {
        name: VARIANT,
        kind: ParamKind::Choice {
            options: &["single-entry", "one-transaction", "double-entry"],
            default: "double-entry",
        },
    },
    ParamSpec {
        name: AMOUNT,
        kind: ParamKind::Money {
            currencies: CURRENCIES,
            min: 1,
            max: 1_000_000_000_000,
            default: 12_000,
        },
    },
    ParamSpec {
        name: FEE,
        kind: ParamKind::Money {
            currencies: CURRENCIES,
            min: 0,
            max: 10_000_000_000,
            default: 0,
        },
    },
    ParamSpec {
        name: FEE_LEG,
        kind: ParamKind::Choice {
            options: &["present", "missing"],
            default: "present",
        },
    },
    ParamSpec {
        name: OPENING,
        kind: ParamKind::Money {
            currencies: CURRENCIES,
            min: 0,
            max: 10_000_000_000_000,
            default: 50_000,
        },
    },
    ParamSpec {
        name: LATENCY,
        kind: ParamKind::Quantity {
            unit: "milliseconds",
            min: 1,
            max: 60_000,
            default: 20,
        },
    },
];

const FAULTS: &[FaultKind] = &[
    FaultKind::CrashBeforeCommit,
    FaultKind::CrashAfterCommit,
    FaultKind::Drop,
    FaultKind::Delay,
];

/// The ledger model (lesson B2).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct LedgerModel;

/// Which design applies the transfer.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Variant {
    /// Stored balances, one write per leg, each its own commit (naive).
    SingleEntry,
    /// Stored balances, every write in one database commit, no journal (the alternative).
    OneTransaction,
    /// One checked, balanced entry, one commit; balances derived (the fix).
    DoubleEntry,
}

/// How the transfers service answers the app.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Answer {
    /// The transfer was applied.
    Done,
    /// The posting set was refused; nothing was posted.
    Rejected,
}

impl Answer {
    const fn op(self) -> &'static str {
        match self {
            Self::Done => "done",
            Self::Rejected => "rejected",
        }
    }
}

/// What travels on messages.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Msg {
    /// The app asks for the transfer (app to transfers).
    Transfer,
    /// The transfers service's answer (transfers to app).
    Reply(Answer),
}

/// Everything the three actors know.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    variant: Variant,
    amount: Money,
    fee: Money,
    fee_leg: bool,
    opening: Money,
    latency: Duration,
    app: Status,
    service: Status,
    ledger: Ledger,
    /// The stored balances of `single-entry` and `one-transaction`, as the `balances` table
    /// shows them (empty in `double-entry`).
    balances: Table,
    stored: Vec<(Slug, Money)>,
    rejection: Option<LedgerError>,
}

impl State {
    /// The design this run used.
    #[must_use]
    pub const fn variant(&self) -> Variant {
        self.variant
    }

    /// The app's state word.
    #[must_use]
    pub fn app_state(&self) -> &str {
        self.app.get()
    }

    /// The transfers service's state word (`idle` or `rejected`).
    #[must_use]
    pub fn service_state(&self) -> &str {
        self.service.get()
    }

    /// The ledger store's journal. It stays empty in `one-transaction`, which keeps none.
    #[must_use]
    pub const fn ledger(&self) -> &Ledger {
        &self.ledger
    }

    /// The `balances` table of `single-entry` and `one-transaction` (empty in `double-entry`).
    #[must_use]
    pub const fn balances(&self) -> &Table {
        &self.balances
    }

    /// The stored balance of `account`, if it has one (never in `double-entry`).
    #[must_use]
    pub fn stored_balance(&self, account: &str) -> Option<Money> {
        self.stored
            .iter()
            .find(|(a, _)| a.as_str() == account)
            .map(|(_, m)| *m)
    }

    /// Why the double-entry design refused the posting set, if it did.
    #[must_use]
    pub const fn rejection(&self) -> Option<&LedgerError> {
        self.rejection.as_ref()
    }

    /// The transfer's posting set as the transfers service builds it: Dr `wallet-a`
    /// `amount + fee`, Cr `wallet-b` `amount`, and Cr `fee-income` `fee` when the fee is above
    /// zero and `fee-leg` is `present`.
    ///
    /// # Errors
    /// [`Error::AmountOverflow`] if `amount + fee` does not fit, or [`Error::InvalidSlug`].
    pub fn legs(&self) -> Result<Vec<Leg>, Error> {
        let debit = self.amount.checked_add(self.fee)?;
        let mut legs = vec![
            Leg::debit(WALLET_A, debit)?,
            Leg::credit(WALLET_B, self.amount)?,
        ];
        if !self.fee.is_zero() && self.fee_leg {
            legs.push(Leg::credit(FEE_INCOME, self.fee)?);
        }
        Ok(legs)
    }
}

impl sim_core::invariant::Ledger for State {
    fn postings(&self) -> &[Posting] {
        sim_core::invariant::Ledger::postings(&self.ledger)
    }
}

impl Conserved for State {
    fn held(&self, currency: Currency) -> Result<Money, Error> {
        match self.variant {
            Variant::SingleEntry | Variant::OneTransaction => {
                let mut total = Money::zero(currency);
                for (account, balance) in &self.stored {
                    let counted = self
                        .ledger
                        .chart()
                        .get(account.as_str())
                        .is_some_and(|a| IN_SCOPE.contains(&a.kind()));
                    if counted && balance.currency() == currency {
                        total = total.checked_add(*balance)?;
                    }
                }
                Ok(total)
            }
            Variant::DoubleEntry => self.ledger.total(IN_SCOPE, currency),
        }
    }

    fn should_hold(&self, currency: Currency) -> Result<Money, Error> {
        Ok(if self.opening.currency() == currency {
            self.opening
        } else {
            Money::zero(currency)
        })
    }
}

fn id(s: &str) -> Result<ActorId, Error> {
    ActorId::new(s)
}

fn slug(s: &str) -> Result<Slug, Error> {
    Slug::new(s)
}

/// `legs`, debits first and then credits, each side in the order given.
fn debits_first(legs: &[Leg]) -> impl Iterator<Item = &Leg> {
    legs.iter()
        .filter(|l| l.side == Side::Dr)
        .chain(legs.iter().filter(|l| l.side == Side::Cr))
}

fn money_value(m: Money) -> Value {
    Value::Money(m.to_wire())
}

impl LedgerModel {
    /// The state before anything happens, from the parameters.
    fn state(params: &Params) -> Result<State, Error> {
        let variant = match params.choice(VARIANT)? {
            "single-entry" => Variant::SingleEntry,
            "one-transaction" => Variant::OneTransaction,
            _ => Variant::DoubleEntry,
        };
        let amount = params.money(AMOUNT)?;
        let currency = amount.currency();
        let fee = params.money(FEE)?;
        // Parameter validation checks each currency alone; these are the cross-parameter
        // checks. A zero fee adds no leg, so its currency does not matter.
        let fee = if fee.is_zero() {
            Money::zero(currency)
        } else if fee.currency() == currency {
            fee
        } else {
            return Err(Error::CurrencyMismatch);
        };
        let opening = params.money(OPENING)?;
        if opening.currency() != currency {
            return Err(Error::CurrencyMismatch);
        }
        Ok(State {
            variant,
            amount,
            fee,
            fee_leg: params.choice(FEE_LEG)? == "present",
            opening,
            latency: params.duration(LATENCY)?,
            app: Status::new(id(APP)?, "idle")?,
            service: Status::new(id(TRANSFERS)?, "idle")?,
            ledger: Ledger::new(id(LEDGER)?, Chart::new(ACCOUNTS, currency)?),
            balances: Table::new(id(LEDGER)?, BALANCES_TABLE)?,
            stored: Vec::new(),
            rejection: None,
        })
    }

    /// Setup: the opening entry in the designs with a journal, and the stored balances in the
    /// designs that keep them.
    fn open(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let journal = state.variant != Variant::OneTransaction;
        if journal && !state.opening.is_zero() {
            let legs = [
                Leg::debit(SETTLEMENT_BANK, state.opening)?,
                Leg::credit(WALLET_A, state.opening)?,
            ];
            // The opening set is the model's own: one positive amount, both accounts in the
            // chart and in its currency, so it always balances. Nothing can refuse it.
            let balanced = state
                .ledger
                .check(&legs)
                .map_err(|_| Error::AmountOverflow)?;
            let opening = ctx.marker("opening")?;
            state.ledger.commit(ctx, OPENING_REF, balanced, opening)?;
        }
        if state.variant != Variant::DoubleEntry {
            let zero = Money::zero(state.amount.currency());
            for (account, balance) in [
                (WALLET_A, state.opening),
                (WALLET_B, zero),
                (FEE_INCOME, zero),
            ] {
                let mut row = Fields::new();
                row.insert(slug(BALANCE_FIELD)?, money_value(balance))?;
                // With no opening entry, wallet A's row is where the opening money appears.
                let note = if !journal && account == WALLET_A {
                    ctx.marker("opening")?
                } else {
                    Annotations::NONE
                };
                state.balances.insert(ctx, account, row, note)?;
                state.stored.push((slug(account)?, balance));
            }
        }
        Ok(())
    }

    /// Sends the app's `transfer`.
    fn app_transfer(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        state.app.set(ctx, "waiting", Annotations::NONE)?;
        let start = ctx.marker("start")?;
        ctx.send(
            Message::new(
                EdgeId::new(APP_TO_TRANSFERS)?,
                slug("transfer")?,
                Msg::Transfer,
            )
            .latency(state.latency)
            .reference(Text::new(TRANSFER)?)
            .amount(state.amount)
            .on_send(start),
        )?;
        Ok(())
    }

    /// The app receives the answer.
    fn app_answer(state: &mut State, ctx: &mut Ctx<Msg>, answer: Answer) -> Result<(), Error> {
        let (word, marker) = match answer {
            Answer::Done => ("done", "done"),
            Answer::Rejected => ("rejected", "app-rejected"),
        };
        if state.app.is(word) {
            return Ok(());
        }
        let marker = ctx.marker(marker)?;
        state.app.set(ctx, word, marker).map(|_| ())
    }

    /// The transfers service answers the app.
    fn reply(state: &State, ctx: &mut Ctx<Msg>, answer: Answer) -> Result<(), Error> {
        ctx.send(
            Message::new(
                EdgeId::new(TRANSFERS_TO_APP)?,
                slug(answer.op())?,
                Msg::Reply(answer),
            )
            .latency(state.latency)
            .reference(Text::new(TRANSFER)?)
            .amount(state.amount),
        )?;
        Ok(())
    }

    /// A commit point of the transfers service. `true` means it crashed and the handler must
    /// stop; the first time, a scene marker says so.
    fn crashed(ctx: &mut Ctx<Msg>, point: CrashPoint) -> Result<bool, Error> {
        if !ctx.crash_point(&id(TRANSFERS)?, point)? {
            return Ok(false);
        }
        ctx.record_marker(None, "service-crashed")?;
        Ok(true)
    }

    /// The transfers service receives `transfer` and applies it with its design.
    fn transfer(state: &mut State, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        let legs = state.legs()?;
        match state.variant {
            Variant::SingleEntry => Self::transfer_single(state, ctx, &legs),
            Variant::OneTransaction => Self::transfer_atomic(state, ctx, &legs),
            Variant::DoubleEntry => Self::transfer_double(state, ctx, &legs),
        }
    }

    /// Naive: one write per leg, debits first, each its own commit.
    fn transfer_single(state: &mut State, ctx: &mut Ctx<Msg>, legs: &[Leg]) -> Result<(), Error> {
        for leg in debits_first(legs) {
            if Self::crashed(ctx, CrashPoint::BeforeCommit)? {
                return Ok(());
            }
            Self::write(state, ctx, leg)?;
            if Self::crashed(ctx, CrashPoint::AfterCommit)? {
                return Ok(());
            }
        }
        Self::reply(state, ctx, Answer::Done)
    }

    /// One `single-entry` write: the stored balance changes in place, and a one-line record
    /// is appended.
    fn write(state: &mut State, ctx: &mut Ctx<Msg>, leg: &Leg) -> Result<(), Error> {
        let marker = ctx.marker(match leg.side {
            Side::Dr => "debit-written",
            Side::Cr => "credit-written",
        })?;
        Self::change_balance(state, ctx, leg, marker)?;
        state
            .ledger
            .post_single(ctx, TRANSFER, leg, Annotations::NONE)?;
        Ok(())
    }

    /// The alternative: every balance write in one database transaction, with no check and no
    /// journal. The writes share one commit point and one `concurrent` group.
    fn transfer_atomic(state: &mut State, ctx: &mut Ctx<Msg>, legs: &[Leg]) -> Result<(), Error> {
        // A crash here rolls the open transaction back, so no write is ever recorded.
        if Self::crashed(ctx, CrashPoint::BeforeCommit)? {
            return Ok(());
        }
        // A transfer has two legs or more, and each changes a balance: never a group of one.
        let group = slug(COMMIT_GROUP)?;
        let mut note = ctx.marker("balances-written")?;
        for leg in debits_first(legs) {
            note.concurrent = Some(group.clone());
            Self::change_balance(state, ctx, leg, note)?;
            note = Annotations::NONE;
        }
        if Self::crashed(ctx, CrashPoint::AfterCommit)? {
            return Ok(());
        }
        Self::reply(state, ctx, Answer::Done)
    }

    /// Applies `leg` to its account's stored balance, in place, and records the `row-update`.
    fn change_balance(
        state: &mut State,
        ctx: &mut Ctx<Msg>,
        leg: &Leg,
        annotations: Annotations,
    ) -> Result<(), Error> {
        let normal = state
            .ledger
            .chart()
            .get(leg.account.as_str())
            .ok_or(Error::UnknownRow)?
            .normal_side();
        let stored = state
            .stored
            .iter_mut()
            .find(|(a, _)| *a == leg.account)
            .map(|(_, m)| m)
            .ok_or(Error::UnknownRow)?;
        let new = if leg.side == normal {
            stored.checked_add(leg.amount)?
        } else {
            stored.checked_sub(leg.amount)?
        };
        state.balances.update(
            ctx,
            leg.account.as_str(),
            &[(BALANCE_FIELD, money_value(new))],
            annotations,
        )?;
        *stored = new;
        Ok(())
    }

    /// The fix: check the set, then commit every leg in one entry.
    fn transfer_double(state: &mut State, ctx: &mut Ctx<Msg>, legs: &[Leg]) -> Result<(), Error> {
        match state.ledger.check(legs) {
            Err(refused) => {
                state.rejection = Some(refused);
                let rejected = ctx.marker("rejected")?;
                state.service.set(ctx, "rejected", rejected)?;
                Self::reply(state, ctx, Answer::Rejected)
            }
            Ok(balanced) => {
                if Self::crashed(ctx, CrashPoint::BeforeCommit)? {
                    return Ok(());
                }
                let posted = ctx.marker("posted")?;
                state.ledger.commit(ctx, TRANSFER, balanced, posted)?;
                if Self::crashed(ctx, CrashPoint::AfterCommit)? {
                    return Ok(());
                }
                Self::reply(state, ctx, Answer::Done)
            }
        }
    }
}

impl Model for LedgerModel {
    type State = State;
    type Msg = Msg;

    fn id(&self) -> &str {
        ID
    }

    fn params(&self) -> &[ParamSpec] {
        PARAMS
    }

    fn markers(&self) -> &[&str] {
        MARKERS
    }

    fn supported_faults(&self) -> &[FaultKind] {
        FAULTS
    }

    fn actors(&self, _: &Params) -> Result<Vec<Actor>, Error> {
        Ok(vec![
            actor(APP, "client")?,
            actor(TRANSFERS, "service")?,
            actor(LEDGER, "store")?,
        ])
    }

    fn edges(&self, _: &Params) -> Result<Vec<Edge>, Error> {
        Ok(vec![
            edge(APP_TO_TRANSFERS, APP, TRANSFERS)?,
            edge(TRANSFERS_TO_APP, TRANSFERS, APP)?,
        ])
    }

    fn invariants(&self, params: &Params) -> Result<Vec<Box<dyn Invariant<State>>>, Error> {
        let currency = params.money(AMOUNT)?.currency();
        Ok(vec![
            Box::new(DebitsEqualCredits::new(currency)?),
            Box::new(TotalConserved::new(currency)?),
        ])
    }

    fn init(&self, params: &Params, ctx: &mut Ctx<Msg>) -> Result<State, Error> {
        let mut state = Self::state(params)?;
        Self::open(&mut state, ctx)?;
        Self::app_transfer(&mut state, ctx)?;
        Ok(state)
    }

    fn handle(&self, state: &mut State, next: Next<Msg>, ctx: &mut Ctx<Msg>) -> Result<(), Error> {
        match next {
            Next::Delivered(d) => match (d.to.as_str(), d.data) {
                (TRANSFERS, Msg::Transfer) => Self::transfer(state, ctx),
                (APP, Msg::Reply(answer)) => Self::app_answer(state, ctx, answer),
                _ => Ok(()),
            },
            // No timers, and none of `inject-message`, `concurrent-pair` or the rail faults,
            // so nothing else comes due.
            _ => Ok(()),
        }
    }
}
