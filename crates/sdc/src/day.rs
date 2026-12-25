//! Calendar days: the date of today, and the number of days between two dates.
//!
//! The clock is read in one place, [`today`]. Every reader takes the day as an argument
//! (`--today`), so a test and a build can fix it.

/// The number of a `YYYY-MM-DD` date, in days from 1970-01-01 (proleptic Gregorian), after
/// Howard Hinnant. `None` when it is not a date of the calendar, such as 2026-02-30.
#[must_use]
#[expect(
    clippy::arithmetic_side_effects,
    reason = "calendar arithmetic on a year of four digits, a month and a day: no overflow"
)]
pub fn number(date: &str) -> Option<i64> {
    let mut parts = date.split('-');
    let mut next = |len: usize| {
        let p = parts.next()?;
        (p.len() == len && p.bytes().all(|b| b.is_ascii_digit()))
            .then(|| p.parse::<i64>().ok())
            .flatten()
    };
    let (y, m, d) = (next(4)?, next(2)?, next(2)?);
    if parts.next().is_some() || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let shifted = if m <= 2 { y - 1 } else { y };
    let era = shifted.div_euclid(400);
    let yoe = shifted.rem_euclid(400);
    let mp = if m > 2 { m - 3 } else { m + 9 };
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let n = era * 146_097 + doe - 719_468;
    // The way back gives another date when the month is shorter than the day.
    (text(n) == date).then_some(n)
}

/// The date of day `n`, `YYYY-MM-DD`.
#[expect(
    clippy::arithmetic_side_effects,
    reason = "calendar arithmetic on values bounded by the callers: no overflow"
)]
fn text(n: i64) -> String {
    let z = n.saturating_add(719_468);
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

/// Today's date, `YYYY-MM-DD`, from the system clock.
#[must_use]
pub fn today() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    text(i64::try_from(secs / 86_400).unwrap_or(0))
}

#[cfg(test)]
#[allow(
    clippy::unwrap_used,
    clippy::arithmetic_side_effects,
    reason = "test code: a failure should stop the test"
)]
mod tests {
    use super::*;

    #[test]
    fn days_and_dates() {
        assert_eq!(number("1970-01-01"), Some(0));
        assert_eq!(number("2000-03-01"), Some(11_017));
        assert_eq!(
            number("2027-01-01").unwrap() - number("2026-12-24").unwrap(),
            8
        );
        assert!(number("2028-02-29").is_some());
        for bad in [
            "2026-02-30",
            "2026-02-29",
            "2026-13-01",
            "2026-1-01",
            "2026-12-32",
            "2026-12-24-1",
            "",
        ] {
            assert_eq!(number(bad), None, "{bad}");
        }
        for n in [-1, 0, 59, 11_016, 20_811, 30_000] {
            assert_eq!(number(&text(n)), Some(n));
        }
        assert!(number(&today()).is_some());
    }
}
