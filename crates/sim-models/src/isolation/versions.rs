//! The version store: every committed version of each row, with the number of the commit that
//! made it. An uncommitted write is not in the store, so no transaction can read it.

use alloc::vec::Vec;

use sim_core::{Error, Money};

use super::locks::Row;

/// One committed version of a row.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Version {
    /// The number of the commit that made it. A later commit has a higher number.
    pub number: u32,
    /// The balance it holds.
    pub balance: Money,
}

/// The committed versions of every row, in commit order.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Versions {
    versions: Vec<(Row, Version)>,
    commits: u32,
}

impl Versions {
    /// The number of the last commit. A transaction that keeps this number has a snapshot: it
    /// can read the store as it is now with [`Versions::as_of`].
    #[must_use]
    pub const fn snapshot(&self) -> u32 {
        self.commits
    }

    /// Commits a new version of each row in `rows` and returns the number that they share.
    ///
    /// # Errors
    /// [`Error::CounterOverflow`] after 2^32 - 1 commits.
    pub fn commit(&mut self, rows: &[(Row, Money)]) -> Result<u32, Error> {
        let number = self.commits.checked_add(1).ok_or(Error::CounterOverflow)?;
        self.commits = number;
        for (row, balance) in rows {
            let balance = *balance;
            self.versions.push((row, Version { number, balance }));
        }
        Ok(number)
    }

    /// The last committed version of `row`.
    ///
    /// # Errors
    /// [`Error::UnknownRow`] if the row has no version.
    pub fn latest(&self, row: Row) -> Result<Version, Error> {
        self.as_of(row, u32::MAX)
    }

    /// The version of `row` that the snapshot `snapshot` shows: the last one with that number or
    /// a lower one.
    ///
    /// # Errors
    /// [`Error::UnknownRow`] if the row had no version then.
    pub fn as_of(&self, row: Row, snapshot: u32) -> Result<Version, Error> {
        self.versions
            .iter()
            .rev()
            .find(|(r, v)| *r == row && v.number <= snapshot)
            .map(|(_, v)| *v)
            .ok_or(Error::UnknownRow)
    }
}
