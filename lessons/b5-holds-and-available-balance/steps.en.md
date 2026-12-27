# Holds, authorisations and available balance

## stakes: A hotel and a transfer spend the same money

An approved authorisation promises money to a merchant. With no record of it, a transfer spends the same money. The account ends 68.40 EUR below zero (MF-12).

A debit account has 500.00 EUR from its opening posting. The bank owes this money to the customer, so a debit makes the balance smaller. A hotel sends an authorisation of 120.00 EUR.

## reads: The naive design: read the balance and approve

An authorisation asks if the customer can pay an amount. The authorisation service reads the available balance: 500.00 EUR. That is more than 120.00 EUR, so it approves. The ledger writes nothing.

## good-day: On a good day, the capture posts 118.40 EUR

The next day, the hotel sends the capture: the final amount, 118.40 EUR. The ledger adds 2 entries: a debit to `customer` and an equal credit to `cards`, the card settlement account. The balance is the sum of the `customer` entries: 381.60 EUR. Entries are only added, so an auditor can calculate each balance again (lesson B2).

## no-record: The bank approves, and no record stays

In a second run, the service approves 120.00 EUR. The ledger and the app show no payment. Only the hotel has the promise.

## capture-late: The capture arrives 1 day later

The hotel sends the capture of 118.40 EUR. It arrives at the ledger 1 day later. This is normal for a card payment.

## transfer-passes: The transfer passes the same check

The card processor sends the capture. Before it arrives, the app sends a transfer of 450.00 EUR. The ledger compares it with 500.00 EUR and posts it. The credit goes to `transfers`, the transfer clearing account. The balance is 50.00 EUR. Simplified: in many banks, a transfer does not go through the card authorisation service (verify with SME).

## overdrawn: The account is 68.40 EUR below zero

The capture is now at the ledger. The bank approved this payment, so the ledger posts 118.40 EUR. The balance is −68.40 EUR. This breaks "Available balance is never negative" (MF-12).

## hold: The fix: the ledger writes a hold

In one transaction, the ledger checks the available balance and writes the hold `auth-1`: 120.00 EUR. So 2 channels cannot use the same money. A hold is a record, not a posting: the balance stays 500.00 EUR. The available balance is the balance minus the open holds: 380.00 EUR.

## refused: The ledger rejects the transfer of 450.00 EUR

The bank approves. The hotel sends the capture, which arrives 1 day later. Before it arrives, the app sends the transfer. The ledger compares it with the available balance. 380.00 EUR is less than 450.00 EUR, so the ledger rejects it.

## captured: The capture finds its hold by the reference

The capture is now at the ledger. It has the reference of its authorisation: `auth-1`. In one transaction, the ledger posts 118.40 EUR and changes the hold to `captured`. The balance and the available balance are 381.60 EUR. A real authorisation can increase. A real capture can be higher, or come in parts.

## by-amount: Alternative: find the hold by its amount

Here the ledger looks for a hold with the amount of the capture, not its reference. The authorisation was for 120.00 EUR. The final amount is 118.40 EUR.

## orphan: The hold stays, and nobody can spend 120.00 EUR

The ledger finds no hold of 118.40 EUR. It posts the capture, and the hold stays. The available balance is 261.60 EUR, not 381.60 EUR. The app shows 2 lines for one payment. This breaks "Each hold is captured, released or expired" (MF-24).

## options: 4 ways to keep promised money

| Design                     | Pro                 | Con                           |
| -------------------------- | ------------------- | ----------------------------- |
| Hold records: the fix      | A list of the holds | Each check sums them          |
| Debit to a pending account | One balance to read | A correction for each capture |
| One total of the holds     | One fast read       | No list of the holds          |
| No hold, agreed overdraft  | No new state        | The bank lends the money      |

## expiry: Each hold has an expiry time

In this example, the expiry time is 7 days after the authorisation. The card scheme and the merchant type set the real time. If the merchant cancels the authorisation, the ledger releases the hold immediately.

## swept: The sweeper releases the hold after 7 days

The hotel sends the capture. It arrives 7 days later. Before it arrives, the expiry time of `auth-1` comes. The hold sweeper reads the holds on a timer and releases `auth-1`. The available balance is 500.00 EUR again.

## late-transfer: The customer spends the released money

The app sends the transfer of 450.00 EUR. No hold exists, so the ledger posts it. The balance is 50.00 EUR.

## late-capture: The limit: a capture after the expiry

The capture is now at the ledger. The ledger finds no open hold. The bank approved the payment, so the ledger must post it. The balance is −68.40 EUR. Usually the bank that issued the card has the risk (verify with SME). But "Available balance is never negative" is a rule for the channels of the bank, not a guarantee.

## costs: What the fix costs

Indicative (verify with SME).

| Dimension   | Hold with a reference and an expiry time            |
| ----------- | --------------------------------------------------- |
| Consistency | No double spend between channels                    |
| Latency     | One more write for each authorisation               |
| Operations  | A sweeper, and an alert on old holds                |
| Failure     | A lost capture keeps its hold until the expiry time |

## when-not: When not to use this design alone

- The card processor also keeps a balance: first select one balance authority.
- A credit account: its available balance has a different calculation.
- A capture in a different currency: the rate can change the amount.

## audit: What an auditor can check

Each hold has a reference, an amount, an expiry time and one end. An auditor can list the holds with no end. PSD2 Article 75 (EU) permits a hold only for an exact amount that the payer accepted. The bank must release it without delay when it knows the final amount (verify with SME).

## decide-fuel: Decide: an authorisation before the final amount

A fuel pump sends an authorisation of 120.00 EUR before the customer fills the tank. Read the balance, write a hold, or post a debit? Write a hold. A read keeps no record, and the amount of a debit is not final.

## decide-two-balances: Decide: 2 systems, 2 balances

Your card processor approves payments from its own balance. Your core approves transfers from its ledger. Keep both, or select one balance authority? One authority. With 2 balances, each channel is correct alone (MF-12).

## decide-old-holds: Decide: old holds with no capture

Your ledger has holds that are months old, with no capture. Keep them, release them now, or add an expiry time and a sweeper? The expiry time and the sweeper.

## decide-late-capture: Decide: a capture after the expiry

A capture arrives after the expiry of its hold, and the available balance is too low. Reject it, or post it? Post it (verify with SME): the bank approved the payment. Name the team that owns this risk.

## Designs

- hold-amount-match: the hold found by its amount
- hold-reference-match: the hold found by its reference

## Outcomes

- explain-double-spend: Explain how 2 channels spend the same money when no hold exists.
- calculate-available: Calculate the available balance from the balance and the open holds.
- explain-orphaned-hold: Explain how a hold stays after its capture.
- state-late-capture-risk: State who has the risk of a capture after the expiry.
- select-hold-design: Select a design that keeps promised money.

## Predict

- capture-late: The app now sends a transfer of 450.00 EUR. What does the ledger do?
  - rejects: It rejects the transfer.
  - posts: It posts the transfer.
  - Reason: The ledger has no record of the authorisation.
- by-amount: The capture is 118.40 EUR. The hold is 120.00 EUR. What does the ledger do?
  - ends-hold: It posts the capture and ends the hold.
  - hold-stays: It posts the capture, and the hold stays.
  - rejects-capture: It rejects the capture.
  - Reason: No hold has the amount 118.40 EUR, and the bank approved the payment.
- swept: The capture arrives after the expiry. What does the ledger do?
  - rejects: It rejects the capture.
  - posts: It posts the capture with no hold.
  - Reason: The expiry ends the hold, not the promise of the bank.
