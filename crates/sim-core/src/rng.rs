//! The run's only source of randomness: xoshiro256** seeded by `SplitMix64`.
//!
//! Both algorithms are public-domain reference designs by Blackman and Vigna
//! (<https://prng.di.unimi.it/>). They are written out here, with no dependency, so the
//! output stream can never change under us. The known-answer tests pin the stream; a change
//! to any of them changes every golden trace and is a contract change (ADR-002).

use crate::error::Error;

/// `SplitMix64`, used only to expand a 64-bit seed into the generator state.
#[derive(Clone, Debug)]
struct SplitMix64(u64);

impl SplitMix64 {
    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }
}

/// A deterministic pseudo-random generator (xoshiro256**).
///
/// The same seed gives the same stream on every platform. It is not cryptographic and must
/// never be used for anything but the simulation.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rng {
    s: [u64; 4],
}

impl Rng {
    /// A generator whose state is the first four `SplitMix64` outputs for `seed`.
    #[must_use]
    pub fn from_seed(seed: u64) -> Self {
        let mut sm = SplitMix64(seed);
        Self {
            s: [sm.next_u64(), sm.next_u64(), sm.next_u64(), sm.next_u64()],
        }
    }

    /// The next 64 random bits.
    pub fn next_u64(&mut self) -> u64 {
        let [s0, s1, s2, s3] = self.s;
        let result = s1.wrapping_mul(5).rotate_left(7).wrapping_mul(9);
        let t = s1.wrapping_shl(17);
        let s2 = s2 ^ s0;
        let s3 = s3 ^ s1;
        let s1 = s1 ^ s2;
        let s0 = s0 ^ s3;
        self.s = [s0, s1, s2 ^ t, s3.rotate_left(45)];
        result
    }

    /// A uniform integer in `0..n`, without modulo bias (Lemire's method).
    ///
    /// # Errors
    /// [`Error::EmptyRange`] if `n` is 0.
    pub fn below(&mut self, n: u64) -> Result<u64, Error> {
        let threshold = n.wrapping_neg().checked_rem(n).ok_or(Error::EmptyRange)?;
        loop {
            let m = u128::from(self.next_u64()).wrapping_mul(u128::from(n));
            if low64(m) >= threshold {
                return Ok(high64(m));
            }
        }
    }

    /// A uniform integer in `lo..=hi`.
    ///
    /// # Errors
    /// [`Error::EmptyRange`] if `lo > hi`.
    pub fn between(&mut self, lo: u64, hi: u64) -> Result<u64, Error> {
        let span = hi.checked_sub(lo).ok_or(Error::EmptyRange)?;
        match span.checked_add(1) {
            Some(n) => lo.checked_add(self.below(n)?).ok_or(Error::EmptyRange),
            None => Ok(self.next_u64()),
        }
    }

    /// `true` with probability `numerator / denominator`, using integers only.
    ///
    /// # Errors
    /// [`Error::EmptyRange`] if `denominator` is 0.
    pub fn chance(&mut self, numerator: u64, denominator: u64) -> Result<bool, Error> {
        Ok(self.below(denominator)? < numerator)
    }
}

fn low64(m: u128) -> u64 {
    u64::try_from(m & u128::from(u64::MAX)).unwrap_or(0)
}

fn high64(m: u128) -> u64 {
    u64::try_from(m >> 64).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    // Values computed with an independent Python implementation of the reference algorithms.
    #[test]
    fn splitmix64_known_answers() {
        let mut sm = SplitMix64(0);
        assert_eq!(sm.next_u64(), 0xe220_a839_7b1d_cdaf);
        assert_eq!(sm.next_u64(), 0x6e78_9e6a_a1b9_65f4);
        assert_eq!(sm.next_u64(), 0x06c4_5d18_8009_454f);
    }

    #[test]
    fn xoshiro_known_answers() {
        let cases: [(u64, [u64; 4]); 3] = [
            (
                0,
                [
                    0x99ec_5f36_cb75_f2b4,
                    0xbf6e_1f78_4956_452a,
                    0x1a5f_849d_4933_e6e0,
                    0x6aa5_94f1_262d_2d2c,
                ],
            ),
            (
                42,
                [
                    0x1578_0b2e_0c2e_c716,
                    0x6104_d986_6d11_3a7e,
                    0xae17_5332_39e4_99a1,
                    0xecb8_ad47_03b3_60a1,
                ],
            ),
            (
                u64::MAX,
                [
                    0x8f55_20d5_2a7e_ad08,
                    0xc476_a018_caa1_802d,
                    0x81de_31c0_d260_469e,
                    0xbf65_8d7e_065f_3c2f,
                ],
            ),
        ];
        for (seed, expected) in cases {
            let mut r = Rng::from_seed(seed);
            let got = [r.next_u64(), r.next_u64(), r.next_u64(), r.next_u64()];
            assert_eq!(got, expected, "seed {seed}");
        }
    }

    #[test]
    fn below_known_answers() {
        let mut r = Rng::from_seed(42);
        let got: [u64; 8] = core::array::from_fn(|_| r.below(1000).unwrap());
        assert_eq!(got, [83, 378, 680, 924, 991, 769, 719, 850]);
        let mut r = Rng::from_seed(7);
        let got: [u64; 8] = core::array::from_fn(|_| r.below(3).unwrap());
        assert_eq!(got, [2, 0, 2, 2, 2, 2, 0, 0]);
    }

    #[test]
    fn ranges_and_chance() {
        let mut r = Rng::from_seed(1);
        assert_eq!(r.below(0), Err(Error::EmptyRange));
        assert_eq!(r.between(5, 4), Err(Error::EmptyRange));
        assert_eq!(r.between(9, 9), Ok(9));
        assert!(r.between(0, u64::MAX).is_ok());
        for _ in 0..1000 {
            let v = r.between(10, 20).unwrap();
            assert!((10..=20).contains(&v));
        }
        assert_eq!(r.chance(0, 10), Ok(false));
        assert_eq!(r.chance(10, 10), Ok(true));
        assert_eq!(r.chance(1, 0), Err(Error::EmptyRange));
    }
}
