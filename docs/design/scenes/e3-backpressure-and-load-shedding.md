# E3 Backpressure and load shedding: scene and motion specification

Owner: P1-107 (Motion and Visual Designer). Status: draft (P1-110.E3). The model is not built. No person has reviewed it.

It follows the [scene template](../scene-template.md) and the [design language](../../design-language.md). The places of the boxes are those of C4.

**The model is built at the same time.** Each parameter name, marker name and invariant id on this page is from the model file as it was on 2027-01-02, before its first commit. Each number is from the plan of batch 28. The wiring compares each one with `docs/models/backpressure.md`.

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

Step 4, `unknown`. The chip of the Payments service reads `IN LINE 8`. The timer of the app runs out, and the app gets the chip `UNKNOWN`.

- The line is the chip of the service. It has no table: a line in memory is not a table of a product.
- The phone shows "unknown" when the timer runs out, not at the start of the step (F PR 2 of batch 28).
- Step 7, `refused`, is the second picture: the chip reads `IN LINE 2`, and one `TRY LATER` goes back to the app with no message to the ledger.

## Layout

| Actor id   | Name on the node    | Icon               | Zone     | Kind            | Centre x, y |
| ---------- | ------------------- | ------------------ | -------- | --------------- | ----------- |
| `app`      | Mobile app          | `mobile-app`       | customer | node            | 200, 64     |
| `payments` | Payments service    | `payments-service` | services | node            | 200, 240    |
| `payroll`  | Payroll job         | `scheduler`        | services | node            | 784, 240    |
| `ledger`   | Core banking ledger | `ledger`           | data     | ledger, 4 lines | 200, 480    |

- The app, the service and the ledger are one column at x 200. The payroll job is in the row of the service. So each of the 3 pairs of rails is straight (SDC092).
- Each box is between x 24 and x 920. The window at 768 px is 997 scene px wide, so it has each box whole.
- The ledger with 4 lines is 192 px high: from y 384 to y 576. The space between the service and the ledger is 112 px, for the amount tag and the key tag of a `DEBIT`.
- The space between the service and the payroll job is 312 px, for the tags of a `POST` (ST-18).
- The ledger shows postings with `Dr` and `Cr`, as in B5: for each payment, a debit of the customer and a credit of the merchant account. Older lines fold into `+n`.
- The payroll job is only in the run `job-backpressure`. The other runs do not draw it. The app sends nothing in that run.
- One badge counts the requests of a burst. A count has one digit: each run has 9 requests or fewer in one line (#404).
- Each packet label must be a full word (NEP-24). The model file has these `op` values: `pay`, `look`, `done`, `try-later`, `bal`, `old-bal`, `post`, `debit`, `read-balance`, `ok`, `balance`. `bal` and `old-bal` need the full words `BALANCE` and `OLD BALANCE` in the 2 word lists and in `crates/sdc/tests/packet-words.json`.

Decisions:

- **Zones (ST-10).** The bank operates core banking, so the ledger is in Data, as in E5. The payroll job is in Services, in the row of the service.
- **The line has no box.** The breakdown test gives "no" at question 3: a line in memory is a part of the service, and a chip shows its length. C4 does the same for the ledger.
- **Two invariants on the page.** The model has a third, "The line has 2 requests or fewer". With 3 rows, the controls are below the edge of a window of 1280 x 800 px (INV-2). The chip shows the length of the line.
- **The words of the invariants.** The plan writes "has its answer in its time limit". The word list has "reply" and "timeout", so the label is "Each accepted payment gets its reply before the timeout".
- **No stage**, as in D4. The run of the payroll job has no stage of the closed list.
- **The phone (PANE-7)** is the phone of our customer: payment 5 in the runs with payments only, and payment 1 in the 2 runs with balance reads. The model has the phone state of this customer only. The payroll job has no phone.
- **One step for the naive design.** The plan has 2. The run `shed-payments-first` needs 2 steps for its messages, and the lesson has 22 steps at most.

## State words

`in-line-1` to `in-line-9` are the chips of the Payments service. `waiting`, `done`, `unknown` and `rejected` are the chips of the app. `waiting` and `done` are the chips of the payroll job. `slow` is the chip of the ledger.

## Runs

| Scenario               | Played by               | Set                                         | What it shows                                            |
| ---------------------- | ----------------------- | ------------------------------------------- | -------------------------------------------------------- |
| `quiet`                | stakes, naive           | `no-limit`; 6 payments, `gap` 35 ms         | The line has 1 at most. Balance 380.00 EUR               |
| `no-limit-slow-ledger` | break                   | `no-limit`; SLOW; 9 payments                | `IN LINE 8`. Payment 5: "unknown", then 380.00 EUR       |
| `shed-slow-ledger`     | fix, compliance, decide | `shed`, `line-limit` 2; SLOW; 9 payments    | Payment 5 refused after 10 ms: 500.00 EUR. No late reply |
| `shed-reads-first`     | alternatives            | `shed`; SLOW; 6 reads, 3 payments, `ours` 1 | The first reads fill the line. 3 payments refused        |
| `shed-payments-first`  | trade-offs              | `shed-payments-first`; SLOW; the same load  | A read gets the kept balance. 3 payments done            |
| `job-backpressure`     | when-not                | `backpressure`; SLOW; 9 postings            | No refusal. The job sends when a reply comes             |

SLOW is the fault `dependency-slow` on `ledger`, from 0 ms. The plan says that a debit takes 200 ms in place of 40 ms (`by` 160 ms). The model file of 2027-01-02 has 100 ms (`by` 60 ms). Each run has seed 42 and ends at 1,200 ms or before.

Compare mode puts `no-limit-slow-ledger` beside `shed-slow-ledger`. At steps 10 to 12 it puts `shed-payments-first` at the left of `shed-reads-first`.

## Per-step table

A step that binds a marker that is already used is a still (ST-29).

| #     | Step                      | Scenario               | Marker              | Shows                                                                                       | Phone   |
| ----- | ------------------------- | ---------------------- | ------------------- | ------------------------------------------------------------------------------------------- | ------- |
| 1     | `stakes`                  | `quiet`                | `start`             | Payments 1 to 4: `PAY` 120.00 EUR, `DEBIT`, the ledger lines, `OK`, `DONE`                  | Sending |
| 2     | `good-day`                | `quiet`                | `our-sent`          | Payments 5 and 6; the chip reads `IN LINE 1` at most; `LOOK`, `BALANCE` 380.00 EUR          | 380.00  |
| 3     | `payday`                  | `no-limit-slow-ledger` | `start`             | 9 `PAY` in 100 ms; the chip goes up to `IN LINE 8`. The predict question                    | Sending |
| 4     | `unknown`                 | `no-limit-slow-ledger` | `our-timeout`       | The app: `UNKNOWN`; the second `PAY` with the same key; the invariant is violated           | Unknown |
| 5     | `late-debit`              | `no-limit-slow-ledger` | `our-posted`        | The ledger lines of payment 5; `LOOK`, `BALANCE` 380.00 EUR                                 | 380.00  |
| 6     | `limit`                   | `shed-slow-ledger`     | `start`             | Payments 1 to 4; the chip reads `IN LINE 2`; the first `TRY LATER`. The predict question    | Sending |
| 7     | `refused`                 | `shed-slow-ledger`     | `our-refused`       | `TRY LATER` to the app of payment 5; no `DEBIT`. The inspector                              | Failed  |
| 8     | `accepted`                | `shed-slow-ledger`     | `our-refused-shown` | The app: `REJECTED`; the other refusals; the `DONE` of each accepted payment                | Failed  |
| 9     | `not-charged`             | `shed-slow-ledger`     | `look-sent`         | `LOOK`, `BALANCE` 500.00 EUR                                                                | 500.00  |
| 10    | `reads-first`             | `shed-reads-first`     | `start`             | 6 `LOOK`; the chip reads `IN LINE 2`; `TRY LATER` for the later reads. The predict question | none    |
| 11    | `payments-refused`        | `shed-reads-first`     | `our-sent`          | 3 `PAY`, 3 `TRY LATER`                                                                      | Failed  |
| 12    | `options`                 | `shed-reads-first`     | `our-sent`          | Still                                                                                       | none    |
| 13    | `old-balance`             | `shed-payments-first`  | `start`             | 6 `LOOK`, 6 `OLD BALANCE` at once; the line is empty                                        | none    |
| 14    | `payments-first`          | `shed-payments-first`  | `our-sent`          | 3 `PAY`, 3 `DEBIT`, 3 `DONE`; `LOOK`, `OLD BALANCE` 380.00 EUR                              | Done    |
| 15    | `job`                     | `job-backpressure`     | `start`             | The first `POST` of the payroll job                                                         | none    |
| 16    | `job-waits`               | `job-backpressure`     | `job-waits`         | The job waits. Then one `POST` for each `DONE`; no `TRY LATER`                              | none    |
| 17    | `when-not`                | `job-backpressure`     | `job-waits`         | Still                                                                                       | none    |
| 18-22 | `audit`, the decide steps | `shed-slow-ledger`     | `look-sent`         | Stills                                                                                      | none    |

- Focal element: the chip of the Payments service at steps 2, 3, 6 and 10; the app at steps 4 and 8; the `TRY LATER` at steps 7 and 11; the ledger at steps 1, 5 and 9.
- State colours (PAL-8): 2 at most in a step. In-flight for a packet, and Failed for `UNKNOWN`, `TRY LATER` or a violated invariant row.
- Steps 1, 3, 8 and 16 have the most messages. If one has more than the player permits (PERF-1, 400 elements), the wiring divides it at a marker of the model, as E5 does. Step 16 can divide at `job-next`.
- The inspector is on at step 7 only (question 2 of the authoring guide). The message is the refusal: `status` 503 and `Retry-After`.
- The full play must take 90 s or less at 1x. The wiring prints the time.

## Reduced motion and small screens

- Reading order (A11Y-11): Mobile app; Payments service, Payroll job; Core banking ledger.
- At 375 px the window is 520 by 442 scene px. One window holds the service and the full ledger: 352 by 368 px. The app and the service are 240 px high, so one window holds these 2 also.
- At 375 px one window cannot hold the service and the payroll job: the rail is 312 px long. The window follows the `POSTING` (RSP-6).
- At 768 px the window has each box. At 1280 px the scene is whole.
- In reduced motion each step shows its end state. So each card names the order of the events.

## Known gaps

- **The model is not merged.** No golden trace proves a number of a card. The script has the numbers of the plan.
- **No phone of a customer with an accepted payment.** The plan has "done" and 380.00 EUR for that customer in the fix. The model has one phone.
- **`shed-payments-first` has no phone view of the old balance.** The card `old-balance` names the age. A `balance` screen with `as_of` needs an earlier event with the same amount in the run.
- **A queue between the job and the service** is not in the scene. The cloud rows name it as a different design.
- **The phone at steps 1, 3 and 6** shows "Sending" before our customer sends: payment 5 leaves later in the step.

## Captures

None. The wiring puts each step at 375 and 1280 px, Compare mode and full screen into `/mnt/project-files/batch28/e3/`.
