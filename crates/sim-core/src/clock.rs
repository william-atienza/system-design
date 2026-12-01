//! Simulated time: integer milliseconds since the run started. There is no wall clock.

use crate::error::Error;

/// Largest time the contract allows: 2^53 - 1 ms, so JavaScript reads it exactly.
pub const MAX_MILLIS: u64 = 9_007_199_254_740_991;

/// A point in simulated time, in milliseconds since the run started.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Time(u64);

/// A length of simulated time, in milliseconds.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Duration(u64);

impl Time {
    /// The start of the run.
    pub const ZERO: Self = Self(0);

    /// A time from milliseconds.
    ///
    /// # Errors
    /// [`Error::TimeOverflow`] above [`MAX_MILLIS`].
    pub const fn from_millis(ms: u64) -> Result<Self, Error> {
        if ms <= MAX_MILLIS {
            Ok(Self(ms))
        } else {
            Err(Error::TimeOverflow)
        }
    }

    /// Milliseconds since the run started.
    #[must_use]
    pub const fn as_millis(self) -> u64 {
        self.0
    }

    /// `self + d`, checked against [`MAX_MILLIS`].
    ///
    /// # Errors
    /// [`Error::TimeOverflow`] if the sum is out of range.
    pub fn checked_add(self, d: Duration) -> Result<Self, Error> {
        self.0
            .checked_add(d.0)
            .ok_or(Error::TimeOverflow)
            .and_then(Self::from_millis)
    }

    /// The duration from `earlier` to `self`.
    ///
    /// # Errors
    /// [`Error::TimeWentBackwards`] if `earlier` is after `self`.
    pub fn since(self, earlier: Self) -> Result<Duration, Error> {
        self.0
            .checked_sub(earlier.0)
            .map(Duration)
            .ok_or(Error::TimeWentBackwards)
    }
}

impl Duration {
    /// No time.
    pub const ZERO: Self = Self(0);

    /// A duration from milliseconds.
    ///
    /// # Errors
    /// [`Error::TimeOverflow`] above [`MAX_MILLIS`].
    pub const fn from_millis(ms: u64) -> Result<Self, Error> {
        if ms <= MAX_MILLIS {
            Ok(Self(ms))
        } else {
            Err(Error::TimeOverflow)
        }
    }

    /// Length in milliseconds.
    #[must_use]
    pub const fn as_millis(self) -> u64 {
        self.0
    }

    /// `self + other`, checked against [`MAX_MILLIS`].
    ///
    /// # Errors
    /// [`Error::TimeOverflow`] if the sum is out of range.
    pub fn checked_add(self, other: Self) -> Result<Self, Error> {
        self.0
            .checked_add(other.0)
            .ok_or(Error::TimeOverflow)
            .and_then(Self::from_millis)
    }
}

/// The run's clock. It only moves forward, and only when the engine takes the next queue item.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Clock {
    now: Time,
}

impl Clock {
    /// A clock at [`Time::ZERO`].
    #[must_use]
    pub const fn new() -> Self {
        Self { now: Time::ZERO }
    }

    /// The current simulated time.
    #[must_use]
    pub const fn now(&self) -> Time {
        self.now
    }

    /// Moves the clock to `t`.
    ///
    /// # Errors
    /// [`Error::TimeWentBackwards`] if `t` is before now.
    pub fn advance_to(&mut self, t: Time) -> Result<(), Error> {
        if t < self.now {
            return Err(Error::TimeWentBackwards);
        }
        self.now = t;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounds_are_checked() {
        assert!(Time::from_millis(MAX_MILLIS).is_ok());
        assert_eq!(Time::from_millis(MAX_MILLIS + 1), Err(Error::TimeOverflow));
        let end = Time::from_millis(MAX_MILLIS).unwrap();
        assert_eq!(
            end.checked_add(Duration::from_millis(1).unwrap()),
            Err(Error::TimeOverflow)
        );
        assert_eq!(Time::ZERO.since(end), Err(Error::TimeWentBackwards));
    }

    #[test]
    fn clock_never_goes_back() {
        let mut c = Clock::new();
        c.advance_to(Time::from_millis(5).unwrap()).unwrap();
        assert_eq!(
            c.advance_to(Time::from_millis(4).unwrap()),
            Err(Error::TimeWentBackwards)
        );
        assert_eq!(c.now().as_millis(), 5);
    }
}
