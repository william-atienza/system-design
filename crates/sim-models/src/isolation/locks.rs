//! The lock manager: shared and exclusive row locks, a first-come queue, and a wait-for graph
//! in ordered maps. It records no event. The model asks for a lock and records what happens.

use alloc::collections::{BTreeMap, BTreeSet};
use alloc::vec::Vec;

/// A transaction, by its place in the model's list.
pub type TxId = usize;

/// A row, by its key.
pub type Row = &'static str;

/// How strong a lock is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Mode {
    /// To read. Many transactions can hold it on one row.
    Shared,
    /// To write. It excludes every other lock on the row.
    Exclusive,
}

/// What a request for a lock gives.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[must_use]
pub enum Grant {
    /// The transaction has the lock.
    Granted,
    /// The transaction is in the queue. [`Locks::release`] says when it has the lock.
    Waiting,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Lock {
    tx: TxId,
    row: Row,
    mode: Mode,
}

impl Lock {
    /// `true` if the two locks cannot be held at the same time.
    fn excludes(&self, other: &Self) -> bool {
        self.tx != other.tx
            && self.row == other.row
            && (self.mode == Mode::Exclusive || other.mode == Mode::Exclusive)
    }
}

// The sets and maps are filled by `insert`, not `collect`: `collect` sorts first, and the sort
// adds some kilobytes to the bundle.

/// Every lock held and every request in the queue.
///
/// A transaction keeps its locks until [`Locks::release`]. The queue is first come, first
/// served, with one exception: a transaction that already holds a lock on the row does not wait
/// for the queue. The queue waits for that transaction, so such a wait could never end.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Locks {
    held: Vec<Lock>,
    queue: Vec<Lock>,
}

impl Locks {
    /// The lock `tx` holds on `row`, if it holds one.
    #[must_use]
    pub fn held(&self, tx: TxId, row: Row) -> Option<Mode> {
        self.held
            .iter()
            .find(|l| l.tx == tx && l.row == row)
            .map(|l| l.mode)
    }

    /// Asks for a lock on `row`. A shared lock that `tx` holds becomes exclusive if `mode` is
    /// exclusive. A transaction asks for one lock at a time.
    pub fn request(&mut self, tx: TxId, row: Row, mode: Mode) -> Grant {
        if self.held(tx, row).is_some_and(|held| held >= mode) {
            return Grant::Granted;
        }
        let lock = Lock { tx, row, mode };
        if self.blockers(&lock, &self.queue).is_empty() {
            self.hold(lock);
            Grant::Granted
        } else {
            self.queue.push(lock);
            Grant::Waiting
        }
    }

    /// Ends `tx`: removes its locks and its request. Returns the transactions that now have the
    /// lock they waited for, in queue order.
    pub fn release(&mut self, tx: TxId) -> Vec<TxId> {
        self.held.retain(|l| l.tx != tx);
        self.queue.retain(|l| l.tx != tx);
        let mut granted = Vec::new();
        let mut still: Vec<Lock> = Vec::new();
        for lock in core::mem::take(&mut self.queue) {
            if self.blockers(&lock, &still).is_empty() {
                self.hold(lock);
                granted.push(lock.tx);
            } else {
                still.push(lock);
            }
        }
        self.queue = still;
        granted
    }

    /// The wait-for graph: each transaction in the queue, and the transactions it waits for.
    #[must_use]
    pub fn waits_for(&self) -> BTreeMap<TxId, BTreeSet<TxId>> {
        let mut graph = BTreeMap::new();
        for (n, lock) in self.queue.iter().enumerate() {
            let ahead = self.queue.get(..n).unwrap_or_default();
            graph.insert(lock.tx, self.blockers(lock, ahead));
        }
        graph
    }

    /// The transactions in a deadlock with `tx`, `tx` too: each waits for `tx`, and `tx` waits
    /// for each, directly or through others. Empty if there is no deadlock.
    #[must_use]
    pub fn deadlock(&self, tx: TxId) -> BTreeSet<TxId> {
        let graph = self.waits_for();
        let mut cycle = reachable(&graph, tx);
        cycle.retain(|other| reachable(&graph, *other).contains(&tx));
        cycle
    }

    /// Who stops `lock`: the holders it excludes and, unless its transaction already holds a
    /// lock on the row, the requests in `ahead` that it excludes.
    fn blockers(&self, lock: &Lock, ahead: &[Lock]) -> BTreeSet<TxId> {
        let ahead = if self.held(lock.tx, lock.row).is_some() {
            &[]
        } else {
            ahead
        };
        let mut blockers = BTreeSet::new();
        for other in self.held.iter().chain(ahead) {
            if lock.excludes(other) {
                blockers.insert(other.tx);
            }
        }
        blockers
    }

    fn hold(&mut self, lock: Lock) {
        self.held.retain(|l| l.tx != lock.tx || l.row != lock.row);
        self.held.push(lock);
    }
}

/// Every transaction that `from` waits for, directly or through others.
fn reachable(graph: &BTreeMap<TxId, BTreeSet<TxId>>, from: TxId) -> BTreeSet<TxId> {
    let mut seen = BTreeSet::new();
    let mut todo = alloc::vec![from];
    while let Some(tx) = todo.pop() {
        for next in graph.get(&tx).into_iter().flatten() {
            if seen.insert(*next) {
                todo.push(*next);
            }
        }
    }
    seen
}
