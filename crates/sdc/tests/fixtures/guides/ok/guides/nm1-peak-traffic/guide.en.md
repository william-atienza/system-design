# Size the payday peak

## stakes

A wallet that sizes for the *average* second fails on payday. The team in this example had
**PHP 2,500,000.00** of payouts stuck for an hour, because the database pool was sized for the
daily mean.

## worked-example

Start from one day and work down to one second.

1. The wallet takes 2,000,000 payments a day.
2. A day has 86,400 seconds, so the mean is about 23 payments a second.
3. Payday traffic peaks at 8 times the mean.

   Use your own peak factor when you have one; see the [capacity note](../../kb/README.md).

4. The peak is `2000000 * 8 / 86400`, which rounds up to 186 payments a second.

### What the number buys

| Figure         | Value | Unit                |
| -------------- | ----- | ------------------- |
| Daily payments | 2 000 000 | payments        |
| Peak factor    | 8     | times the mean      |
| Peak rate      | 186   | payments per second |

## template

Fill in your own figures, then redo the division.

```text
daily payments  = ____
peak factor     = ____
peak per second = daily payments * peak factor / 86400
```

## checklist

- The peak factor comes from your own traffic, not from this guide.
- The peak rate is rounded **up**, never down.
- The pool, the queue and the downstream bank limit are each checked against the peak rate.
