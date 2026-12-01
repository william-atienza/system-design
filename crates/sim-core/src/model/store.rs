//! Store helpers: a visible table that records its row changes, and a journal that posts
//! double-entry lines.
//!
//! The player draws a store node with a mini table of at most four rows
//! ([`MAX_VISIBLE_ROWS`]). A [`Table`] holds exactly what the scene shows, so a model can
//! never record a row the learner cannot see: a fifth row is an error, not a hidden row. Keep
//! bulk data that is not on screen in the model's own state.
//!
//! A [`Journal`] records `post-entry` lines and keeps them for the built-in
//! [`crate::invariant::DebitsEqualCredits`] check. It posts a whole entry in one call, debit
//! lines first, so an invariant evaluated after the handler (as the run loop does) sees only
//! complete entries, never a half-posted one.

use alloc::format;
use alloc::vec::Vec;

use crate::error::Error;
use crate::ids::{ActorId, Slug, Text};
use crate::invariant::{Ledger, Posting};
use crate::model::Ctx;
use crate::money::Money;
use crate::trace::{
    Annotations, Change, Fields, MAX_CHANGES, Payload, PostEntryPayload, RowInsertPayload,
    RowUpdatePayload, Side, Value,
};

/// Most rows a visible table holds: the store node's mini table shows four.
pub const MAX_VISIBLE_ROWS: usize = 4;

/// A table on a store node, keyed by text, that records `row-insert` and `row-update`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Table {
    actor: ActorId,
    name: Slug,
    rows: Vec<(Text, Fields)>,
}

impl Table {
    /// An empty table `name` on the store actor `actor`.
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] if `name` is not a slug.
    pub fn new(actor: ActorId, name: &str) -> Result<Self, Error> {
        Ok(Self {
            actor,
            name: Slug::new(name)?,
            rows: Vec::new(),
        })
    }

    /// The table's name.
    #[must_use]
    pub const fn name(&self) -> &Slug {
        &self.name
    }

    /// The row with `key`, if there is one.
    #[must_use]
    pub fn get(&self, key: &str) -> Option<&Fields> {
        self.rows
            .iter()
            .find(|(k, _)| k.as_str() == key)
            .map(|(_, row)| row)
    }

    /// The rows in insertion order.
    pub fn rows(&self) -> impl Iterator<Item = (&Text, &Fields)> {
        self.rows.iter().map(|(k, row)| (k, row))
    }

    /// Number of rows.
    #[must_use]
    pub fn len(&self) -> usize {
        self.rows.len()
    }

    /// `true` when the table has no rows.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.rows.is_empty()
    }

    /// Inserts a row and records `row-insert`. Put the row's `status` and its money field
    /// in it, so the scene's three columns (key, status, amount) are filled.
    ///
    /// # Errors
    /// [`Error::DuplicateRow`] if `key` is taken, [`Error::TableFull`] if the table already
    /// shows four rows, [`Error::InvalidText`], or a recording error. On error nothing
    /// changes.
    pub fn insert<P: Clone>(
        &mut self,
        ctx: &mut Ctx<P>,
        key: &str,
        row: Fields,
        annotations: Annotations,
    ) -> Result<(), Error> {
        if self.get(key).is_some() {
            return Err(Error::DuplicateRow);
        }
        if self.rows.len() >= MAX_VISIBLE_ROWS {
            return Err(Error::TableFull);
        }
        let key = Text::new(key)?;
        ctx.record(
            Some(self.actor.clone()),
            annotations,
            Payload::RowInsert(RowInsertPayload {
                table: self.name.clone(),
                key: key.clone(),
                row: row.clone(),
            }),
        )?;
        self.rows.push((key, row));
        Ok(())
    }

    /// Sets fields of the row with `key` and records one `row-update` with every field that
    /// changed. A field the row did not have changes from `null`. Returns `false`, and
    /// records nothing, if no field changed.
    ///
    /// # Errors
    /// [`Error::UnknownRow`] if there is no such row, [`Error::InvalidSlug`] for a bad field
    /// name, [`Error::TooMany`] for more than 32 fields, or a recording error. On error
    /// nothing changes.
    pub fn update<P: Clone>(
        &mut self,
        ctx: &mut Ctx<P>,
        key: &str,
        set: &[(&str, Value)],
        annotations: Annotations,
    ) -> Result<bool, Error> {
        let (row_key, row) = self
            .rows
            .iter()
            .find(|(k, _)| k.as_str() == key)
            .ok_or(Error::UnknownRow)?;
        let mut next = row.clone();
        let mut changes = Vec::new();
        for (field, to) in set {
            let field = Slug::new(field)?;
            let from = row.get(&field).cloned().unwrap_or(Value::Null);
            if from == *to {
                continue;
            }
            next.insert(field.clone(), to.clone())?;
            changes.retain(|c: &Change| c.field != field);
            changes.push(Change {
                field,
                from,
                to: to.clone(),
            });
        }
        if changes.is_empty() {
            return Ok(false);
        }
        if changes.len() > MAX_CHANGES {
            return Err(Error::TooMany);
        }
        let row_key = row_key.clone();
        ctx.record(
            Some(self.actor.clone()),
            annotations,
            Payload::RowUpdate(RowUpdatePayload {
                table: self.name.clone(),
                key: row_key.clone(),
                changes,
            }),
        )?;
        if let Some(slot) = self.rows.iter_mut().find(|(k, _)| *k == row_key) {
            slot.1 = next;
        }
        Ok(true)
    }
}

/// One line of a journal entry to post: an account, a side and an amount.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Leg {
    /// The account slug.
    pub account: Slug,
    /// Debit or credit.
    pub side: Side,
    /// The amount.
    pub amount: Money,
}

impl Leg {
    /// A debit of `amount` to `account`.
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] if `account` is not a slug.
    pub fn debit(account: &str, amount: Money) -> Result<Self, Error> {
        Ok(Self {
            account: Slug::new(account)?,
            side: Side::Dr,
            amount,
        })
    }

    /// A credit of `amount` to `account`.
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] if `account` is not a slug.
    pub fn credit(account: &str, amount: Money) -> Result<Self, Error> {
        Ok(Self {
            account: Slug::new(account)?,
            side: Side::Cr,
            amount,
        })
    }
}

/// A ledger on a store actor: posts journal entries as `post-entry` events and keeps every
/// line for [`crate::invariant::DebitsEqualCredits`].
///
/// The journal records what the model posts and does not refuse an unbalanced entry: a
/// naive variant must be able to post one so the invariant can catch it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Journal {
    actor: ActorId,
    postings: Vec<Posting>,
    entries: u32,
}

impl Journal {
    /// An empty journal on the store actor `actor`.
    #[must_use]
    pub const fn new(actor: ActorId) -> Self {
        Self {
            actor,
            postings: Vec::new(),
            entries: 0,
        }
    }

    /// Number of entries posted.
    #[must_use]
    pub const fn entries(&self) -> u32 {
        self.entries
    }

    /// Posts one entry for `transfer` and returns its id (`e1`, `e2`, and so on). Debit lines
    /// are recorded first, then credits, each side in the order given. An entry of two or
    /// more lines is one `concurrent` group named after the entry, so the player draws it
    /// as one bracket. `first` is narration on the first line, usually from [`Ctx::marker`].
    ///
    /// # Errors
    /// [`Error::TooMany`] for no lines or more than 32, [`Error::InvalidText`], or a
    /// recording error. On error no line is kept, though lines already recorded stay in the
    /// trace; treat it as the end of the run.
    pub fn post<P: Clone>(
        &mut self,
        ctx: &mut Ctx<P>,
        transfer: &str,
        legs: &[Leg],
        first: Annotations,
    ) -> Result<Slug, Error> {
        if legs.is_empty() || legs.len() > MAX_CHANGES {
            return Err(Error::TooMany);
        }
        let n = self.entries.checked_add(1).ok_or(Error::CounterOverflow)?;
        let entry = Slug::new(&format!("e{n}"))?;
        let group = (legs.len() > 1)
            .then(|| Slug::new(&format!("entry-{entry}")))
            .transpose()?;
        let transfer = Text::new(transfer)?;
        let ordered = legs
            .iter()
            .filter(|l| l.side == Side::Dr)
            .chain(legs.iter().filter(|l| l.side == Side::Cr));
        let mut annotations = first;
        for leg in ordered {
            annotations.concurrent.clone_from(&group);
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
        }
        self.postings.extend(legs.iter().map(|l| Posting {
            side: l.side,
            amount: l.amount,
        }));
        self.entries = n;
        Ok(entry)
    }
}

impl Ledger for Journal {
    fn postings(&self) -> &[Posting] {
        &self.postings
    }
}
