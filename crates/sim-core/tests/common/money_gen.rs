//! Shared generators and the sweep runner for the money property tests (P0-61).
//!
//! The sweeps are hand-rolled on the engine's own [`Rng`] instead of a property-testing
//! dependency: sim-core has no dependencies, and a fixed generator keeps every case
//! reproducible from one 64-bit seed on every platform.
//!
//! Each property runs [`CASES`] generated cases. Case `n` of property `p` uses the seed
//! [`case_seed`]`(p, n)`, so a failure names the one seed that replays it. Seeds pinned in
//! `tests/proptest-regressions/money_props.txt` run first, before the generated cases.
#![forbid(unsafe_code)]

use std::fmt::Write as _;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::PathBuf;

use sim_core::money::iso4217::TABLE;
use sim_core::{Currency, Rate, Rng, RoundingMode};

/// Generated cases per property; the acceptance check asks for at least 1,000.
pub const CASES: u64 = 2_000;

/// Where pinned regression seeds live, relative to the crate.
pub const REGRESSIONS: &str = "tests/proptest-regressions/money_props.txt";

/// 2^53: the largest integer an IEEE double holds exactly. Amounts above it are where a
/// JSON-number or float path would silently lose units.
pub const TWO_POW_53: i128 = 9_007_199_254_740_992;

/// Boundary amounts every generator draws from often: zero, one, minus one, the type limits
/// and their neighbours, and the edges of the float-safe range and of narrower integers.
pub const BOUNDARIES: &[i128] = &[
    0,
    1,
    -1,
    2,
    -2,
    i128::MIN,
    i128::MIN + 1,
    i128::MAX,
    i128::MAX - 1,
    i128::MIN / 2,
    i128::MAX / 2,
    TWO_POW_53 - 1,
    TWO_POW_53,
    TWO_POW_53 + 1,
    -TWO_POW_53,
    -(TWO_POW_53 + 1),
    i64::MAX as i128,
    i64::MIN as i128,
    i64::MAX as i128 + 1,
    i64::MIN as i128 - 1,
    u64::MAX as i128,
    -(u64::MAX as i128),
    1_000_000_000_000_000_000,
    -1_000_000_000_000_000_000,
];

/// One currency per exponent class: 0, 2, 2 and 3.
pub const CLASS_CODES: [&str; 4] = ["JPY", "EUR", "PHP", "KWD"];

/// A deterministic generator for one case.
pub struct Gen {
    rng: Rng,
}

impl Gen {
    /// A generator for the case with this seed.
    #[must_use]
    pub fn new(seed: u64) -> Self {
        Self {
            rng: Rng::from_seed(seed),
        }
    }

    /// 64 random bits.
    pub fn u64(&mut self) -> u64 {
        self.rng.next_u64()
    }

    /// A uniform integer in `0..n`; 0 when `n` is 0.
    pub fn below(&mut self, n: u64) -> u64 {
        self.rng.below(n).unwrap_or(0)
    }

    /// `true` with probability `numerator / denominator`.
    pub fn chance(&mut self, numerator: u64, denominator: u64) -> bool {
        self.rng.chance(numerator, denominator).unwrap_or(false)
    }

    /// One element of a non-empty slice.
    pub fn pick<T: Copy>(&mut self, items: &[T]) -> T {
        let n = u64::try_from(items.len()).unwrap_or(u64::MAX);
        let index = usize::try_from(self.below(n)).unwrap_or(0);
        match items.get(index).or_else(|| items.first()) {
            Some(item) => *item,
            None => panic!("pick from an empty slice"),
        }
    }

    /// 128 random bits.
    pub fn u128(&mut self) -> u128 {
        (u128::from(self.u64()) << 64) | u128::from(self.u64())
    }

    /// Any `i128`: a boundary a quarter of the time, otherwise a random magnitude of a random
    /// bit width (so small, 2^53-sized and full-width values are all common) with a random sign.
    pub fn amount(&mut self) -> i128 {
        if self.chance(1, 4) {
            return self.pick(BOUNDARIES);
        }
        let bits = u32::try_from(self.below(128)).unwrap_or(0) + 1;
        let raw = self.u128() >> (128 - bits);
        let value = i128::from_be_bytes(raw.to_be_bytes());
        if bits < 128 && self.chance(1, 2) {
            -value
        } else {
            value
        }
    }

    /// An amount whose magnitude stays below `2^bits`, with a random sign.
    pub fn amount_within(&mut self, bits: u32) -> i128 {
        let width = u32::try_from(self.below(u64::from(bits))).unwrap_or(0) + 1;
        let raw = self.u128() >> (128 - width.min(127));
        let value = i128::from_be_bytes(raw.to_be_bytes());
        if self.chance(1, 2) { -value } else { value }
    }

    /// A non-empty weight list of 1 to 12 entries that does not sum to zero. The shapes are
    /// chosen so equal remainders (ties) are common: equal weights, small weights, zeros,
    /// and full-width weights.
    pub fn weights(&mut self) -> Vec<u64> {
        let len = usize::try_from(self.below(12)).unwrap_or(0) + 1;
        let mut weights: Vec<u64> = match self.below(4) {
            0 => {
                let w = if self.chance(1, 2) {
                    self.below(5) + 1
                } else {
                    self.u64() | 1
                };
                vec![w; len]
            }
            1 => (0..len).map(|_| self.below(11)).collect(),
            2 => (0..len)
                .map(|_| {
                    if self.chance(1, 3) {
                        0
                    } else {
                        self.below(1_000) + 1
                    }
                })
                .collect(),
            _ => (0..len)
                .map(|_| {
                    if self.chance(1, 4) {
                        self.pick(&[0, 1, u64::MAX, u64::MAX - 1])
                    } else {
                        self.u64()
                    }
                })
                .collect(),
        };
        if weights.iter().all(|&w| w == 0)
            && let Some(first) = weights.first_mut()
        {
            *first = 1;
        }
        weights
    }

    /// A currency: one of the exponent-class examples half of the time, otherwise any entry of
    /// the pinned ISO 4217 table.
    pub fn currency(&mut self) -> Currency {
        let code = if self.chance(1, 2) {
            self.pick(&CLASS_CODES)
        } else {
            self.pick(TABLE).0
        };
        currency(code)
    }

    /// A rounding mode.
    pub fn mode(&mut self) -> RoundingMode {
        self.pick(&RoundingMode::ALL)
    }

    /// A rate: a common fee or tax rate, a tiny or exact-half rate, or any 18-decimal value.
    pub fn rate(&mut self) -> Rate {
        match self.below(4) {
            0 => {
                let text = self.pick(&[
                    "0.003",
                    "0.0025",
                    "0.5",
                    "0.125",
                    "1",
                    "0.07",
                    "0.2",
                    "1.5",
                    "-0.003",
                    "0.000000000000000001",
                    "0.333333333333333333",
                ]);
                Rate::parse(text).unwrap_or(Rate::ZERO)
            }
            1 => Rate::from_units(self.amount_within(64)),
            2 => Rate::from_units(self.pick(&[
                0,
                1,
                -1,
                i128::MAX,
                i128::MIN,
                500_000_000_000_000_000,
            ])),
            _ => Rate::from_units(self.amount()),
        }
    }
}

/// The currency for a table code.
#[must_use]
pub fn currency(code: &str) -> Currency {
    match Currency::from_code(code) {
        Ok(c) => c,
        Err(e) => panic!("{code} is not in the pinned table: {e:?}"),
    }
}

/// The seed for case `case` of `property`: FNV-1a of the name, mixed with the case number
/// through `SplitMix64`'s finaliser, so neighbouring cases are unrelated.
#[must_use]
pub fn case_seed(property: &str, case: u64) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for b in property.bytes() {
        hash = (hash ^ u64::from(b)).wrapping_mul(0x0000_0100_0000_01b3);
    }
    let mut z = hash ^ case.wrapping_mul(0x9e37_79b9_7f4a_7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

/// Seeds pinned for `property` in the regression file. Lines are `<property> <seed>`, the seed
/// in hex with a `0x` prefix; `#` starts a comment.
fn pinned_seeds(property: &str) -> Vec<u64> {
    let path: PathBuf = [env!("CARGO_MANIFEST_DIR"), REGRESSIONS].iter().collect();
    let text = match std::fs::read_to_string(&path) {
        Ok(text) => text,
        Err(e) => panic!("cannot read {}: {e}", path.display()),
    };
    let mut seeds = Vec::new();
    for (number, line) in text.lines().enumerate() {
        let line = line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        let mut fields = line.split_whitespace();
        let (Some(name), Some(seed), None) = (fields.next(), fields.next(), fields.next()) else {
            panic!(
                "{REGRESSIONS}:{}: expected `<property> <0xseed>`",
                number + 1
            );
        };
        let parsed = seed
            .strip_prefix("0x")
            .and_then(|hex| u64::from_str_radix(&hex.replace('_', ""), 16).ok());
        let Some(parsed) = parsed else {
            panic!("{REGRESSIONS}:{}: bad seed {seed:?}", number + 1);
        };
        if name == property {
            seeds.push(parsed);
        }
    }
    seeds
}

/// Runs `check` on every pinned seed for `property`, then on [`CASES`] generated cases.
///
/// A case fails when `check` returns `Err` or when the code under test panics. The failure
/// message names the property, the case, its seed and the line to pin it with.
pub fn sweep(property: &str, mut check: impl FnMut(&mut Gen) -> Result<(), String>) {
    let pinned = pinned_seeds(property).into_iter().map(|s| (None, s));
    let generated = (0..CASES).map(|case| (Some(case), case_seed(property, case)));
    for (case, seed) in pinned.chain(generated) {
        let mut g = Gen::new(seed);
        let outcome = catch_unwind(AssertUnwindSafe(|| check(&mut g)));
        let message = match outcome {
            Ok(Ok(())) => continue,
            Ok(Err(message)) => message,
            Err(payload) => {
                let text = payload
                    .downcast_ref::<String>()
                    .cloned()
                    .or_else(|| payload.downcast_ref::<&str>().map(|s| (*s).to_owned()))
                    .unwrap_or_default();
                format!("panicked: {text}")
            }
        };
        let mut report = String::new();
        let which = case.map_or_else(|| "pinned seed".to_owned(), |c| format!("case {c}"));
        let _ = write!(
            report,
            "property `{property}` failed at {which} (seed {seed:#018x}):\n  {message}\n\
             To replay it first on every run, add this line to {REGRESSIONS}:\n  {property} {seed:#018x}"
        );
        panic!("{report}");
    }
}

/// Fails the case with `message` unless `condition` holds.
///
/// # Errors
/// `message` when `condition` is false.
pub fn ensure(condition: bool, message: impl FnOnce() -> String) -> Result<(), String> {
    if condition { Ok(()) } else { Err(message()) }
}
