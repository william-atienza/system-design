# E3 Backpressure and load shedding: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: built (P1-110.E3). No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The places of the boxes are in [R1 actor positions](../r1-actor-positions.md#lessons-on-the-backpressure-model).

Each number on this page and on a card is from the golden traces. [`docs/models/backpressure.md`](../../models/backpressure.md) has the full list.

Sources:

- The script: [`lessons/e3-backpressure-and-load-shedding/`](../../../lessons/e3-backpressure-and-load-shedding/), with 22 steps and six runs.
- The model: `backpressure` (P1-101 slice E3), in `module-e`.
- Azure Architecture Center, [Throttling pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/throttling), read on 2027-01-02. "HTTP 503 (Service Unavailable): The service can't handle the request right now". "Include a `Retry-After` HTTP header so that the client can pick a retry strategy." The card `refused` and the 2 field notes use this page. The model sends status 503.
- [RFC 6585](https://www.rfc-editor.org/rfc/rfc6585.txt), section 4, read on 2027-01-02. "The 429 status code indicates that the user has sent too many requests in a given amount of time". That is the rate limit of E2, so the card does not use 429.
- RFC 9110, sections 15.6.4 and 10.2.3: **not read**. The read tool cuts each copy of the document at 120,000 characters, before the 2 sections. So no card cites the RFC, and no text says which form the value of Retry-After has.
- [Regulation (EU) 2024/886](https://eur-lex.europa.eu/eli/reg/2024/886/oj/eng), the new Article 5a of Regulation (EU) No 260/2012. EUR-Lex did not open on 2027-01-02. The words are from a copy of the Official Journal page on the site of a bank: "the payee's PSP shall, within 10 seconds of the time of receipt of the payment order". So the card `audit` names no number.
- Delegated Regulation (EU) 2018/389, Article 32, paragraphs 1 and 3, read on 2027-01-02 in the [copy of legislation.gov.uk](https://www.legislation.gov.uk/eur/2018/389/article/32). That copy is the United Kingdom version. "the same level of availability and performance, including support"; the interface "does not create obstacles". EUR-Lex did not open (`decide-sender`).
- BK-38 and MF-156 of the plan (`options`, `payments-first`).
- The provider pages of the cloud rows are in [`lessons/clouds.toml`](../../../lessons/clouds.toml), with the words that support each claim.

## The main picture

Step 4, `unknown`. The step before it ends with the chip `IN LINE 5` on the Payments service. Then the timer of the app runs out, and the app gets the chip `UNKNOWN`.

- The line is the chip of the service. It has no table: a line in memory is not a table of a product.
- The phone shows "unknown" when the timer runs out, not at the start of the step (F PR 2 of batch 28).
- Step 7, `refused`, is the second picture: the chip reads `IN LINE 2`, and one `TRY LATER` goes back to the app with no message to the ledger.

## Layout

| Actor id   | Name on the node    | Icon               | Zone     | Kind            | Centre x, y |
| ---------- | ------------------- | ------------------ | -------- | --------------- | ----------- |
| `app`      | Mobile app          | `mobile-app`       | customer | node            | 200, 112    |
| `payments` | Payments service    | `payments-service` | data     | node            | 200, 344    |
| `payroll`  | Payroll job         | `scheduler`        | services | node            | 200, 112    |
| `ledger`   | Core banking ledger | `ledger`           | data     | ledger, 4 lines | 976, 344    |

- The app is above the service, and the ledger is at the right of the service. The payroll job has the place of the app, because no run has both (CMP-4). So the 3 pairs of rails are straight (SDC092).
- The boxes are between x 64 and x 1152, so the scene uses the full width at 1280 px and in Compare.
- The ledger with 4 lines is 192 px high: from y 248 to y 440. The space between the service and the ledger is 464 px. A `DEBIT` and an `OK` have their tags there side by side.
- The space between the sender and the service is 168 px. 3 `PAY` slips have room there one above the other.
- The sender and the service are 296 px high together. So one window holds the 2 at 375 and at 320 px, with the chip `IN LINE n`.
- At 375 px the `OK` of step 6 is outside the window, not cut by its edge (RSP-10). At x 984 or more, the chip `SLOW` covers the word "Data" of the zone.
- The ledger shows postings with `Dr` and `Cr`, as in B5: for each payment, a debit of the customer and a credit of the merchant account. Older lines fold into `+n`.
- The payroll job is only in the run `job-backpressure`. The other runs do not draw it. The app is not in that run.
- One badge counts the requests of a burst. A count has one digit: each run has 6 requests or fewer in one line (#404).
- Each packet label must be a full word (NEP-24). The model has these `op` values: `pay`, `look`, `done`, `try-later`, `balance`, `old-balance`, `post`, `debit`, `read-balance`, `ok`.

Decisions:

- **Zones (ST-10).** The service and the ledger are in one row, and zones cannot be side by side (SDC091). So both are in Data, as the wallet service of D4. The ledger does not move: the bank operates core banking, as in E5. The payroll job is in Services.
- **The line has no box.** The breakdown test gives "no" at question 3: a line in memory is a part of the service, and a chip shows its length. C4 does the same for the ledger.
- **Two invariants on the page.** The model has a third, "The line has 2 requests or fewer". With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2). The chip shows the length of the line.
- **The words of the invariants.** The plan writes "has its answer in its time limit". The word list has "reply" and "timeout", so the label is "Each accepted payment gets its reply before the timeout".
- **No stage**, as in D4. The run of the payroll job has no stage of the closed list.
- **The phone (PANE-7)** is the phone of our customer: payment 2 in the good day, payment 5 in the break and the fix, and payment 1 in the 2 runs with balance reads. The model has the phone state of this customer only. The payroll job has no phone.
- **The loads are small.** The plan has 6, 9, 6 + 3 and 9 requests. Then the full play takes 204 s, and the limit is 90 s. The runs have 2, 6, 3 + 1 and 4, and events of one moment play together. The full play is 88.5 s. So the late payments are 4 to 6, and the line grows to 5.
- **Step 7 starts at the first refusal** (`refused`), not at the refusal of our customer. So the question of step 6 has its answer in step 7.
- **One step for the naive design.** The plan has 2. The run `shed-payments-first` needs 2 steps for its messages, and the lesson has 22 steps at most.

## State words

`in-line-1` to `in-line-9` are the chips of the Payments service. `waiting`, `done`, `unknown` and `rejected` are the chips of the app. `waiting` and `done` are the chips of the payroll job. `slow` is the chip of the ledger.

## Runs

| Scenario               | Played by               | Set                                        | What it shows                                            |
| ---------------------- | ----------------------- | ------------------------------------------ | -------------------------------------------------------- |
| `quiet`                | stakes, naive           | `no-limit`; 2 payments, `gap` 60 ms        | No request waits. Balance 380.00 EUR                     |
| `no-limit-slow-ledger` | break                   | `no-limit`; SLOW; 6 payments               | `IN LINE 5`. Payment 5: "unknown", then 380.00 EUR       |
| `shed-slow-ledger`     | fix, compliance, decide | `shed`, `line-limit` 2; SLOW; 6 payments   | Payment 5 refused after 10 ms: 500.00 EUR. No late reply |
| `shed-reads-first`     | alternatives            | `shed`; SLOW; 3 reads, 1 payment, `ours` 1 | The reads fill the line. The payment is refused          |
| `shed-payments-first`  | trade-offs              | `shed-payments-first`; SLOW; the same load | A read gets the kept balance. The payment is done        |
| `job-backpressure`     | when-not                | `backpressure`; SLOW; 4 postings           | No refusal. The job sends when a reply comes             |

SLOW is the fault `dependency-slow` on `ledger`, from 0 ms: a debit takes 100 ms in place of 40 ms (`by` 60 ms). Each run has seed 42 and ends at 855 ms or before.

Compare mode puts `no-limit-slow-ledger` beside `shed-slow-ledger`. At steps 10 to 12 it puts `shed-payments-first` at the left of `shed-reads-first`.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                      | Scenario               | Marker              | Shows                                                                                | Phone   |
| ----- | ------------------------- | ---------------------- | ------------------- | ------------------------------------------------------------------------------------ | ------- |
| 1     | `stakes`                  | `quiet`                | `start`             | Payment 1: `PAY` 120.00 EUR, `DEBIT`, the ledger lines, `OK`, `DONE`                 | 500.00  |
| 2     | `good-day`                | `quiet`                | `our-sent`          | Payment 2, of our customer, and its `DONE`; `LOOK`, `BALANCE` 380.00 EUR             | 380.00  |
| 3     | `payday`                  | `no-limit-slow-ledger` | `start`             | 6 `PAY` in 60 ms; the chip goes up to `IN LINE 5`. The predict question              | Sending |
| 4     | `unknown`                 | `no-limit-slow-ledger` | `first-answered`    | 3 `DONE` in time; the app: `UNKNOWN`; the second `PAY`; the invariant is violated    | Unknown |
| 5     | `late-debit`              | `no-limit-slow-ledger` | `our-debit`         | `DEBIT` and the ledger lines of payment 5; `LOOK`, `BALANCE` 380.00 EUR              | 380.00  |
| 6     | `limit`                   | `shed-slow-ledger`     | `start`             | Payments 1 to 4; the chip reads `IN LINE 2`. The predict question                    | none    |
| 7     | `refused`                 | `shed-slow-ledger`     | `refused`           | 2 `TRY LATER`, to payments 4 and 5; no `DEBIT`. The inspector                        | Failed  |
| 8     | `accepted`                | `shed-slow-ledger`     | `our-refused-shown` | The app: `REJECTED`; the last refusal; the `DONE` of each accepted payment           | Failed  |
| 9     | `not-charged`             | `shed-slow-ledger`     | `look-sent`         | `LOOK`, `BALANCE` 500.00 EUR                                                         | 500.00  |
| 10    | `reads-first`             | `shed-reads-first`     | `start`             | 3 `LOOK`; the chip reads `IN LINE 2`. The predict question                           | none    |
| 11    | `payments-refused`        | `shed-reads-first`     | `our-sent`          | `PAY`, `TRY LATER`; then the 3 `BALANCE`                                             | Failed  |
| 12    | `options`                 | `shed-reads-first`     | `our-sent`          | Still                                                                                | Failed  |
| 13    | `old-balance`             | `shed-payments-first`  | `start`             | 3 `LOOK`, 3 `OLD BALANCE` at once; the line is empty                                 | none    |
| 14    | `payments-first`          | `shed-payments-first`  | `our-sent`          | `PAY`, `DEBIT`, `DONE`; `LOOK`, `OLD BALANCE` 380.00 EUR                             | Paid    |
| 15    | `job`                     | `job-backpressure`     | `start`             | The first 2 `POST` of the payroll job                                                | none    |
| 16    | `job-waits`               | `job-backpressure`     | `job-waits`         | The third `POST`, then the job waits. The last `POST` after a `DONE`; no `TRY LATER` | none    |
| 17    | `when-not`                | `job-backpressure`     | `job-waits`         | Still                                                                                | none    |
| 18-22 | `audit`, the decide steps | `shed-slow-ledger`     | `look-sent`         | Stills                                                                               | 500.00  |

- Focal element: the chip of the Payments service at steps 3, 6 and 10; the app at steps 1, 2, 4, 8 and 9; the `TRY LATER` at steps 7 and 11; the ledger at step 5.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for `UNKNOWN`, `TRY LATER` or a violated invariant row.
- The largest count of scene elements in a step is 277 (PERF-1: 400).
- The inspector is on at step 7 only (question 2 of the authoring guide). The message is the refusal: `status` 503 and `Retry-After`.
- The full play takes 88.5 s at 1x. The limit is 90 s.

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; Payments service, Payroll job; Core banking ledger.
- At 375 and at 320 px one window holds the sender and the service. The steps end there, but step 10 ends on the service at 320 px.
- The window goes to the ledger when it posts, and back with the `OK` (RSP-6).
- At 768 px the window holds the sender, the service and the left part of the ledger. It goes to the ledger when the debit of step 5 posts. At 1280 px the scene is whole.
- In reduced motion each step shows its end state. So each card names the order of the events.

## Known gaps

- **The phone at step 4** shows "unknown" from the start of the step, before the timer runs out, until F PR 2 of batch 28 is in.
- **At 320 px, in reduced motion,** the right edge of the window cuts an `OK` slip or a key tag in the end state of some steps, for example steps 1 and 4. The list of events has each message in full.
- **At 768 px** the edge of the window cuts the right part of the ledger when the step ends. The postings are whole when they arrive. The list of events has each posting.
- **No phone of a customer with an accepted payment.** The plan has "done" and 380.00 EUR for that customer in the fix. The model has one phone.
- **`shed-payments-first` has no phone view of the old balance.** The card `old-balance` names the age. A `balance` screen with `as_of` needs an earlier event with the same amount in the run.
- **A queue between the job and the service** is not in the scene. The cloud rows name it as a different design.
- **The phone at step 3** shows "Sending" before our customer sends: payment 5 leaves later in the step.

## Captures

Each step at 320, 375, 768, 1280 and 3840 px, Compare mode and full screen: `/mnt/project-files/batch28/e3/`.
