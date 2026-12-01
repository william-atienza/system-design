//! The event queue: items ordered by simulated time, then by insertion order.
//!
//! Ties never depend on memory addresses or hash order: two items due at the same time come
//! out in the order they were pushed.

use alloc::collections::BTreeMap;

use crate::clock::Time;
use crate::error::Error;

/// Where an item sits in the queue, so it can be removed before it is due.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct QueueKey {
    at: Time,
    seq: u64,
}

impl QueueKey {
    /// When the item is due.
    #[must_use]
    pub const fn at(self) -> Time {
        self.at
    }
}

/// A priority queue of future work, keyed by (time, insertion sequence).
#[derive(Clone, Debug)]
pub struct EventQueue<T> {
    items: BTreeMap<QueueKey, T>,
    next_seq: u64,
}

impl<T> Default for EventQueue<T> {
    fn default() -> Self {
        Self::new()
    }
}

impl<T> EventQueue<T> {
    /// An empty queue.
    #[must_use]
    pub const fn new() -> Self {
        Self {
            items: BTreeMap::new(),
            next_seq: 0,
        }
    }

    /// Adds `item`, due at `at`.
    ///
    /// # Errors
    /// [`Error::CounterOverflow`] after 2^64 pushes.
    pub fn push(&mut self, at: Time, item: T) -> Result<QueueKey, Error> {
        let key = QueueKey {
            at,
            seq: self.next_seq,
        };
        self.next_seq = self.next_seq.checked_add(1).ok_or(Error::CounterOverflow)?;
        self.items.insert(key, item);
        Ok(key)
    }

    /// Removes and returns the earliest item.
    pub fn pop(&mut self) -> Option<(Time, T)> {
        self.items.pop_first().map(|(k, v)| (k.at, v))
    }

    /// Removes and returns the earliest item with its key.
    pub fn pop_entry(&mut self) -> Option<(QueueKey, T)> {
        self.items.pop_first()
    }

    /// The item at `key`, if it is still queued.
    #[must_use]
    pub fn get(&self, key: QueueKey) -> Option<&T> {
        self.items.get(&key)
    }

    /// Removes the item at `key`, if it is still queued.
    pub fn remove(&mut self, key: QueueKey) -> Option<T> {
        self.items.remove(&key)
    }

    /// The earliest item, without removing it.
    #[must_use]
    pub fn peek(&self) -> Option<&T> {
        self.items.first_key_value().map(|(_, v)| v)
    }

    /// When the earliest item is due.
    #[must_use]
    pub fn peek_time(&self) -> Option<Time> {
        self.items.first_key_value().map(|(k, _)| k.at)
    }

    /// Number of queued items.
    #[must_use]
    pub fn len(&self) -> usize {
        self.items.len()
    }

    /// `true` when nothing is queued.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(ms: u64) -> Time {
        Time::from_millis(ms).unwrap()
    }

    #[test]
    fn orders_by_time_then_insertion() {
        let mut q = EventQueue::new();
        q.push(t(10), "c").unwrap();
        q.push(t(5), "a").unwrap();
        q.push(t(10), "d").unwrap();
        q.push(t(5), "b").unwrap();
        let order: alloc::vec::Vec<_> = core::iter::from_fn(|| q.pop()).map(|(_, v)| v).collect();
        assert_eq!(order, ["a", "b", "c", "d"]);
    }

    #[test]
    fn remove_by_key() {
        let mut q = EventQueue::new();
        let k = q.push(t(1), 1).unwrap();
        q.push(t(2), 2).unwrap();
        assert_eq!(q.remove(k), Some(1));
        assert_eq!(q.remove(k), None);
        assert_eq!(q.peek_time(), Some(t(2)));
        assert_eq!(q.len(), 1);
    }
}
