//! Splitting an amount into parts that always sum to the whole.

use alloc::vec::Vec;

use crate::error::Error;

/// Splits `total` minor units by `weights` with the largest-remainder method.
///
/// Each part first gets the truncated share `|total| × weight ÷ Σweights`. The units left
/// over go one each to the parts with the largest remainders; equal remainders go to the
/// lowest index first, so every implementation gives the same split (standards, Money rule 4).
/// A negative total is split as its absolute value and the sign applied to every part, so a
/// split charge and its split refund net to zero part by part.
///
/// # Errors
/// [`Error::DivideByZero`] if there are no weights or they sum to zero, or
/// [`Error::AmountOverflow`] if an intermediate product does not fit.
pub fn allocate(total: i128, weights: &[u64]) -> Result<Vec<i128>, Error> {
    let sum = weights
        .iter()
        .try_fold(0u128, |acc, &w| acc.checked_add(u128::from(w)))
        .ok_or(Error::AmountOverflow)?;
    if sum == 0 {
        return Err(Error::DivideByZero);
    }
    let magnitude = total.unsigned_abs();
    let mut shares = Vec::with_capacity(weights.len());
    let mut remainders = Vec::with_capacity(weights.len());
    for &w in weights {
        let product = magnitude
            .checked_mul(u128::from(w))
            .ok_or(Error::AmountOverflow)?;
        shares.push(product.checked_div(sum).ok_or(Error::DivideByZero)?);
        remainders.push(product.checked_rem(sum).ok_or(Error::DivideByZero)?);
    }
    let given = shares
        .iter()
        .try_fold(0u128, |acc, &s| acc.checked_add(s))
        .ok_or(Error::AmountOverflow)?;
    let mut left = magnitude.checked_sub(given).ok_or(Error::AmountOverflow)?;

    // Indexes by remainder, largest first; a stable sort keeps the lowest index first on ties.
    let mut order: Vec<usize> = (0..weights.len()).collect();
    order.sort_by(|&a, &b| {
        let ra = remainders.get(a).copied().unwrap_or(0);
        let rb = remainders.get(b).copied().unwrap_or(0);
        rb.cmp(&ra)
    });
    // `left` is below the number of parts, because each remainder is below `sum`.
    for index in order {
        if left == 0 {
            break;
        }
        if let Some(share) = shares.get_mut(index) {
            *share = share.checked_add(1).ok_or(Error::AmountOverflow)?;
            left = left.checked_sub(1).ok_or(Error::AmountOverflow)?;
        }
    }

    shares
        .into_iter()
        .map(|s| {
            // Apply the sign in unsigned space, so a part of 2^127 can become i128::MIN.
            if total < 0 {
                0i128.checked_sub_unsigned(s).ok_or(Error::AmountOverflow)
            } else {
                i128::try_from(s).map_err(|_| Error::AmountOverflow)
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use alloc::vec;

    #[test]
    fn examples() {
        // 100.00 three ways: the extra cent goes to the first part.
        assert_eq!(allocate(10_000, &[1, 1, 1]), Ok(vec![3_334, 3_333, 3_333]));
        // 0.05 split 30/70: 1.5 and 3.5, tie on remainder, lowest index wins.
        assert_eq!(allocate(5, &[30, 70]), Ok(vec![2, 3]));
        // Largest remainder beats index: 10 by 1:1:1:3 → 1.67, 1.67, 1.67, 5.
        assert_eq!(allocate(10, &[1, 1, 1, 3]), Ok(vec![2, 2, 1, 5]));
        // Zero weights get nothing; a single part gets everything.
        assert_eq!(allocate(7, &[0, 1, 0]), Ok(vec![0, 7, 0]));
        assert_eq!(allocate(0, &[1, 2]), Ok(vec![0, 0]));
    }

    #[test]
    fn negative_is_symmetric() {
        assert_eq!(
            allocate(-10_000, &[1, 1, 1]),
            Ok(vec![-3_334, -3_333, -3_333])
        );
        for total in -500..=500 {
            let pos = allocate(total, &[3, 5, 7]).unwrap();
            let neg = allocate(-total, &[3, 5, 7]).unwrap();
            for (i, (p, n)) in pos.iter().zip(&neg).enumerate() {
                assert_eq!(*p, -n, "total {total}, part {i}: {pos:?} against {neg:?}");
            }
        }
    }

    #[test]
    fn parts_always_sum_to_the_whole() {
        let weight_sets: [&[u64]; 5] = [&[1], &[1, 1], &[1, 2, 3], &[7, 0, 13, 2], &[1; 9]];
        for total in -1_000..=1_000 {
            for weights in weight_sets {
                let parts = allocate(total, weights).unwrap();
                assert_eq!(parts.iter().sum::<i128>(), total, "{total} {weights:?}");
            }
        }
        assert_eq!(allocate(i128::MIN, &[1]), Ok(vec![i128::MIN]));
        let low = allocate(i128::MIN, &[1, 1]).unwrap();
        assert_eq!(
            low.iter().try_fold(0i128, |a, &p| a.checked_add(p)),
            Some(i128::MIN)
        );
        let big = allocate(i128::MAX, &[1, 1, 1]).unwrap();
        assert_eq!(
            big.iter().try_fold(0i128, |a, &p| a.checked_add(p)),
            Some(i128::MAX)
        );
    }

    #[test]
    fn errors() {
        assert_eq!(allocate(1, &[]), Err(Error::DivideByZero));
        assert_eq!(allocate(1, &[0, 0]), Err(Error::DivideByZero));
        assert_eq!(
            allocate(i128::MAX, &[u64::MAX, 1]),
            Err(Error::AmountOverflow)
        );
    }
}
