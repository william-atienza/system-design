# Saga for transfers

## stakes: A transfer that pays and does not arrive

A crash can take 120.00 EUR from the sender, and the receiver gets nothing (MF-20).

The sender wallet and the receiver wallet are 2 services. No transaction covers both.

## two-commits: The naive design: a debit, then a credit

The sender wallet commits the debit: 120.00 EUR goes from wallet-a to the clearing account. Then the receiver wallet commits the credit: clearing to wallet-b. The transfers service keeps the transfer only in its memory.

## debit-crash: The service crashes between the 2 steps

The sender wallet commits the debit: 120.00 EUR is in clearing. The transfers service gets the reply. Then it crashes, before it requests the credit.

## partial: A partial transfer: 120.00 EUR is missing

The service restarts with no memory of the transfer. The sender paid 120.00 EUR, and the receiver got nothing. Clearing holds the missing amount. This breaks "Every transfer ends completed or fully compensated" and "Clearing account returns to zero". Debits still equal credits, so the ledger shows no error (MF-20).

## saga-log: The fix: a saga with a saga log

A saga is a sequence of steps: each is one commit in one service, and each has a compensation. The transfers service is now the coordinator. It writes the state of the saga to the saga log before each command. Then it crashes, as before.

## continues: The coordinator reads the saga log and continues

The coordinator restarts and reads the saga log: transfer tr-1 is in crediting. So it requests the credit, and the receiver wallet commits it. The saga ends completed. If a command arrives 2 times, the wallet finds its row for tr-1 and posts nothing.

## alt-events: Alternative: choreography, with no coordinator

No service sends commands: each service reacts to events. The sender wallet commits the debit and an outbox row in one transaction (lesson D1). A broker brings the event to the receiver wallet, which commits the credit. A duplicate event posts nothing. The scene still shows the coordinator.

## alt-one-place: No one place shows a transfer that stopped

The receiver wallet can stop before or after the credit. In both cases, the other services have the same rows. An alarm says that the transfer is late, but not which step stopped. With a coordinator, the saga log names the step. Use choreography only for 2 or 3 services with a stable order.

## refused: The receiver wallet rejects the credit

Here the account of the receiver is closed. The sender wallet commits the debit: 120.00 EUR is in clearing. Then the receiver wallet rejects the credit.

## refund: Compensation is a new entry, not an undo

The coordinator requests a refund. The sender wallet commits a second entry: 120.00 EUR goes from clearing to wallet-a. The debit stays in the ledger. The saga ends compensated. The cost: for a short time, the sender has a debit and no refund.

## costs: Orchestration compared with choreography

Indicative, from the runs of this model (verify with SME).

| Dimension   | Orchestration, compared with choreography       |
| ----------- | ----------------------------------------------- |
| Consistency | Both: completed, compensated or needs-repair    |
| Latency     | 120 ms in this model; choreography: 160 ms      |
| Storage     | One saga log; choreography: 3 outboxes          |
| Operations  | A coordinator; choreography: a broker           |
| Failure     | The alarm names the step; choreography: no step |

## no-reply: No reply to the credit

Here the credit command is 3 000 ms late. The coordinator gets no reply. It cannot know if the credit committed.

## cancel-first: A timer ends the step, and the cancel comes first

The step has 1 000 ms. A timer ends it, not a reply: no reply comes. The coordinator requests a cancel before the refund. The receiver wallet finds no credit, so it writes a tombstone: a row with the status cancelled. Then the coordinator requests the refund. If the wallet finds the credit, the saga completes with no refund.

## late-credit: The tombstone rejects the late credit

At 3 080 ms the late credit arrives. The receiver wallet finds the tombstone and posts nothing. Without the tombstone, the sender gets the refund and the receiver gets the credit: 240.00 EUR for one debit (MF-23).

## when-not: When not to use a saga

- Both wallets are in one database: use one transaction (lesson B2).
- Other transactions must not see a partial transfer (lesson D5).
- Partial transfers are rare: reconciliation finds them (lesson G1).

A step has no compensation: put it after each step that can fail (Microsoft, Saga pattern).

## refund-fails: The refund fails

The account is closed again, so the coordinator requests the refund. The sender wallet crashes and does not restart.

## alarm: The stuck-saga alarm

The saga stays in refunding for 1 000 ms. At 1 100 ms, a timer of the saga log raises the stuck-saga alarm. It needs no reply and no coordinator. Give the alarm an owner: a team that must act. The saga is not failed: the sender is still without 120.00 EUR (MF-22).

## retries: The coordinator requests the refund again

The sender wallet is still down after 1 day, so the retry fails. Clearing still holds the 120.00 EUR. This run has 1 retry, to keep the scene clear. In a real system, the first retry is much earlier, and there are more retries.

## needs-repair: After 2 days, a person must decide

The saga log changes the state to needs-repair, and the retries stop. The 2 invariants still hold: the saga is pending, and clearing holds its 120.00 EUR. So read the state, not only the invariants. The 2 days are a constant of this model, not a banking rule.

## audit: What an auditor can check

The saga log has the state of tr-1, and the ledger has each entry. Keep each change of state with its time. Each saga in needs-repair has an owner and a record of the repair. This evidence is commonly mapped to SOC 2 processing integrity (AICPA Trust Services Criteria, PI1) (verify with SME). This is teaching material, not legal advice.

## decide-refund-fails: Decide: the refund fails for 1 hour

The sender wallet is down, and a refund fails for 1 hour. Mark the saga as failed, or keep the retries and the alarm? Keep them. "Failed" looks like an end, but the sender is without the money (MF-22).

## decide-five-services: Decide: a payout through 5 services

A payout goes through 5 services, and the order changes each quarter. Orchestration or choreography? Orchestration. One saga log shows where each payout stopped. Choreography fits 2 or 3 services with a stable order.

## decide-deadline: Decide: a deadline that needs a reply

Your saga checks the deadline of a step when a reply arrives. A partner service is down. Keep the check, or add a timer? Add a timer: with no reply, the check does not run. When the timer runs out, read the state again: a late reply can come at that moment.

## Outcomes

- explain-partial-transfer: Explain how a crash between 2 commits leaves money in the clearing account.
- describe-saga-log: Describe how a saga log lets a coordinator continue after a crash.
- compare-forms: Compare orchestration with choreography.
- explain-compensation: Explain why a compensation is a new entry and not an undo.
- explain-cancel-first: Explain why the cancel comes before the refund.
- name-the-limits: Name 3 cases where a saga is the wrong choice.
- handle-stuck-saga: State what a saga does when its compensation fails.

## Predict

- debit-crash: The transfers service restarts. What happens to the 120.00 EUR in clearing?
  - stays: It stays in clearing.
  - after-restart: The service requests the credit.
  - rolled-back: The database gives it back.
  - Reason: The crash removed the memory of the transfer. The debit is committed, so it stays.
- refused: The credit cannot post, and 120.00 EUR is in clearing. What does the coordinator do?
  - deletes: It deletes the debit entry.
  - refunds: It requests a refund.
  - again: It requests the credit again.
  - Reason: A committed entry stays in the ledger. So the coordinator requests a new entry.
- no-reply: At 1 060 ms the timer of the step runs out. What does the coordinator do first?
  - refund-now: It requests the refund.
  - cancel-first: It requests a cancel.
  - waits: It waits for the reply.
  - Reason: The credit can still arrive. So the coordinator first makes it impossible.
