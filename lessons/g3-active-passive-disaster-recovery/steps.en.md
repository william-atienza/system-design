# Active-passive disaster recovery

## stakes: Two primaries after a failover

After a failover, 2 regions can both take payments. Then each balance is wrong by 120.00 EUR.

The old primary was slow, not down.

## two-regions: The naive design: a failover with no fence

Region A is the primary: it takes each payment. It sends a copy to region B 300 ms later. After 200 ms with no reply from region A, the payment router does a failover: region B becomes the primary. The times are those of the model, not of a bank.

## slow-link: A slow link to region A

Region A posts pay-1 of 120.00 EUR: the balance is 380.00 EUR. Then a slow link makes pay-2 300 ms late. Region A is up.

## failover: The router does a failover

No reply comes for pay-2 in 200 ms. The router makes region B the primary, and sends pay-3 to it. Nothing stops region A.

## two-primaries: Two primaries, and a wrong balance

Region B posts pay-3. Then the late pay-2 arrives, and region A posts it. Each region shows 260.00 EUR. The correct balance is 140.00 EUR. This breaks "Each paid payment is in the primary": region B does not have pay-2. No request failed, so no error shows it.

## fence: The fix: a failover with a fence

The router can fence a region: a fenced region refuses each write. A slow link makes pay-2 300 ms late.

## fence-first: The router fences region A first

No reply comes for pay-2 in 200 ms. The router fences region A, then makes region B the primary. The fence is outside region A: a control on its network or storage (verify with SME).

## refused: Region A refuses the late payment

Region B posts pay-3. Then the late pay-2 arrives at region A, which replies "no" and writes nothing.

## retried: Region B posts the payment

The router does not send the "no" to the app. The app gets no reply for pay-2, so it retries. Region B posts it. Region B has the 3 payments and the correct balance, 140.00 EUR.

## alt-long-wait: Alternative: a longer wait

The router waits 600 ms for a reply, not 200 ms. A slow link makes a payment 300 ms late.

## alt-no-failover: The longer wait starts no failover

The reply comes in less than 600 ms, so no failover starts. A short wait can start a failover when load makes a region slow. That failover adds load (Kleppmann, "Designing Data-Intensive Applications", chapter 5).

## alt-person: Alternative: a person starts the failover

An alarm goes to a person, who examines region A and then starts the failover. A slow link starts no failover, but payments stop while the person decides. The scene still shows the longer wait.

## before-crash: A crash before the copy leaves

Region A posts pay-1 and pay-2, and the app shows "Paid" for them. Region A crashes 250 ms after pay-2. The copy of pay-2 was due 50 ms later, so region B has only pay-1.

## lost: The failover loses a paid payment

After 200 ms with no reply, the router makes region B the primary. Region B does not have pay-2. This breaks "Each paid payment is in the primary". A fence does not prevent this loss. The lost data is 250 ms, and the RPO is 400 ms here (lesson C1).

## back: Payments start again: the RTO

The app retries pay-3, and region B posts it. Payments stopped for 400 ms. The RTO (recovery time objective) is the longest stop that you accept (NIST SP 800-34). It is 500 ms here. Region A is up again. The fence still refuses its writes.

## recovered: Region A is up again

Region A is fenced, so it does not become the primary. It sends pay-2 to region B as a late payment. Region B posts it, so no paid payment is lost. The balance is 140.00 EUR. Each late payment keeps its idempotency key, so region B posts it one time only.

## costs: A short wait or a long wait

Indicative (verify with SME).

| Dimension   | A wait of 200 ms, compared with 600 ms     |
| ----------- | ------------------------------------------ |
| Consistency | Both: a crash loses pay-2                  |
| Latency     | Slow link, pay-2: 480 ms; 600 ms: 380 ms   |
| Storage     | Both: 2 copies of each payment             |
| Operations  | Slow link: a failover; 600 ms: no failover |
| Failure     | Crash: a stop of 400 ms; 600 ms: 1 200 ms  |

## when-not: When not to use this design

- Your RPO is zero: this late copy loses payments. Use a synchronous copy (lesson C1).
- The 2 regions must take payments at one time (lesson G4).
- You cannot fence the old primary. Then a person must start each failover.

## failover-test: A failover test with a wait of 600 ms

This is a failover test. The router waits 600 ms for a reply. Region A posts pay-1 and pay-2, and then it crashes.

## test-result: The test result: the stop is too long

A retry of pay-3 gets no reply while the router waits. Payments stop for 1 200 ms: 700 ms more than the RTO. This breaks "Payments are back within the RTO". The failover loses pay-2 here too.

## audit: What an auditor can check

Give each payment service an RPO and an RTO. Test the failover at least one time each year. Keep each result: the lost data, the stop, and the proof that the fence worked. This evidence is commonly mapped to DORA, Articles 11 and 12 (verify with SME).

## decide-fence: Decide: a failover with no fence

Your router does a failover after 200 ms with no reply. Failover at once, or fence the old primary first? Fence first. The old primary can be slow, not down. Then a late write arrives, and 2 regions take payments.

## decide-wait: Decide: the wait before a failover

Your RTO is 500 ms, and you fence the old primary. Does the router wait 200 ms or 600 ms? It waits 200 ms. With 600 ms, a crash stops payments for 1 200 ms. Put an alarm on each failover: under load, a failover adds load.

## decide-return: Decide: the old primary is up again

After a failover, region A is up again. It can have a paid payment that region B does not have. Make region A the primary again, or keep it fenced? Keep it fenced. First send its late payments to region B, with their idempotency keys. Then reconcile the 2 regions (lesson G1).

## Designs

- long-wait-one: the longer wait
- long-wait-slow: the longer wait
- long-wait: the longer wait

## Outcomes

- explain-two-primaries: Explain how a failover with no fence gives 2 primaries and a wrong balance.
- describe-fence: Describe how a fence keeps one primary.
- choose-wait: State what a short wait and a long wait cost.
- state-rpo-rto: State the RPO and the RTO of a design as numbers.
- name-the-limits: Name 3 cases where this design is the wrong choice.
- keep-test-evidence: Name the evidence that a failover test gives.

## Predict

- failover: The late pay-2 arrives at region A. What does region A do?
  - posts: It posts pay-2.
  - refuses: It refuses pay-2.
  - forwards: It sends pay-2 to region B.
  - Reason: No system told region A of the failover, so it does the work of a primary.
- fence-first: The late pay-2 arrives at region A. What occurs with pay-2?
  - posted-twice: Region A posts it.
  - lost: It is lost.
  - retried: The app retries it, and region B posts it.
  - Reason: A fenced region refuses each write. The app gets no reply, so it retries.
