//! The read-write dependencies of serializable snapshot isolation. It records no event. The
//! model tells it what each transaction reads and writes, and asks before a commit.
//!
//! Transaction R has a **read-write dependency** on transaction W if the two are concurrent and
//! R read a row that W writes. R used the version before the write, so R must come before W in
//! every serial order. A transaction with a dependency to it and a dependency from it can be part
//! of a cycle, and then no serial order exists.
//!
//! The rule is an approximation: it does not look for the full cycle. Thus it can abort a
//! transaction when no cycle exists.

use alloc::vec::Vec;

use super::locks::{Row, TxId};

/// What one attempt of a transaction did.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Attempt {
    tx: TxId,
    /// The last commit it can see.
    snapshot: u32,
    reads: Vec<Row>,
    writes: Vec<Row>,
    /// The number of its commit.
    committed: Option<u32>,
}

impl Attempt {
    /// `true` if `other` committed and this attempt can see that commit.
    fn sees(&self, other: &Self) -> bool {
        other.committed.is_some_and(|n| n <= self.snapshot)
    }

    /// `true` if this attempt has a read-write dependency on `writer`.
    fn depends_on(&self, writer: &Self) -> bool {
        self.tx != writer.tx
            && !self.sees(writer)
            && !writer.sees(self)
            && self.reads.iter().any(|row| writer.writes.contains(row))
    }
}

/// The last attempt of each transaction.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Dependencies {
    attempts: Vec<Attempt>,
}

impl Dependencies {
    /// `tx` starts an attempt with this snapshot. It replaces the attempt before.
    pub fn begin(&mut self, tx: TxId, snapshot: u32) {
        self.forget(tx);
        self.attempts.push(Attempt {
            tx,
            snapshot,
            reads: Vec::new(),
            writes: Vec::new(),
            committed: None,
        });
    }

    /// `tx` read `row`.
    pub fn read(&mut self, tx: TxId, row: Row) {
        if let Some(a) = self.attempt(tx) {
            a.reads.push(row);
        }
    }

    /// `tx` wrote `row`.
    pub fn write(&mut self, tx: TxId, row: Row) {
        if let Some(a) = self.attempt(tx) {
            a.writes.push(row);
        }
    }

    /// `tx` committed with this number.
    pub fn commit(&mut self, tx: TxId, number: u32) {
        if let Some(a) = self.attempt(tx) {
            a.committed = Some(number);
        }
    }

    /// `tx` aborted: what it read and wrote does not count.
    pub fn forget(&mut self, tx: TxId) {
        self.attempts.retain(|a| a.tx != tx);
    }

    /// `true` if the commit of `tx` is dangerous: `tx` depends on a transaction that committed,
    /// and another transaction depends on `tx`. The two can be the same transaction.
    ///
    /// This check is sufficient for two transactions. With three or more, a transaction that
    /// reads after a dangerous one committed needs a check too.
    #[must_use]
    pub fn dangerous(&self, tx: TxId) -> bool {
        let Some(me) = self.attempts.iter().find(|a| a.tx == tx) else {
            return false;
        };
        let mut others = self.attempts.iter();
        let out = others.any(|a| a.committed.is_some() && me.depends_on(a));
        out && self.attempts.iter().any(|a| a.depends_on(me))
    }

    fn attempt(&mut self, tx: TxId) -> Option<&mut Attempt> {
        self.attempts.iter_mut().find(|a| a.tx == tx)
    }
}
