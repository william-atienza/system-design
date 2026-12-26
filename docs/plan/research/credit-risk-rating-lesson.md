# Lesson N5, credit risk rating: design record (2026-12-26)

The owner asked on 2026-12-26: "together with fraud detection design, create a lesson for credit risk rating. this will be a very good accompanying lesson for loan system design". On 2026-12-26, 04:22Z, the owner added: "should use AI to determine the credit risk rating model to help fintechs/banks". N5 has no AI, so a second lesson, [N6](ai-credit-rating-lesson.md), answers those words. This page holds the design of N5, its limits and the source of each fact. It is a plan only. No SME has checked it. No build work starts until the owner says continue.

## In short

| Item | Value |
|---|---|
| ID and title | N5 Credit risk rating: the decision, its record, and the grade for the life of a loan |
| Module and kind | N. Core banking products; `design`, all nine parts; 28 steps, 13 minutes |
| Prerequisites | N4 (loans). Links, not prerequisites: B1, B4, B5, F3, F5, F10, H5, N3, N6, Q4, Q7, Q10, Q11, Q25 |
| Question for the learner | What must a bank store with a credit decision, and when must it decide again? |
| Scene | 6 boxes and 7 edges (limit: 9 and 12). No renderer change. No new fault kind: `dependency-down`, `delay`, `concurrent-pair`, `inject-message` and `drop` exist in `sim-core` |
| Failures | New: MF-144 to MF-147. Applied: MF-11 (B3), MF-18 (A2), MF-63 (N3), MF-81 (Q7) |
| Milestone | M3c, batch 11, directly after N4. One lesson |
| Tasks | P1-332 to P1-339 (51.9 h), lab P4-92 and P4-93 (16.1 h): 68.1 agent-hours. P1-332 is first |

**The main point.** A score is a small part of a credit decision system. The system must know that a report arrived. It must keep the inputs, the versions and the reasons of each decision. A decision has an end date and reserves its part of a limit. The grade of a loan changes during its life, and the allowance in the ledger follows it.

**Two different ratings.** The plan and ADR-012 say that "risk rating" is not in module Q. That rating is the customer risk rating of due diligence: the money laundering risk of a customer. N5 teaches the credit risk rating: will this borrower repay? N5 teaches no due diligence rating. ADR-012 needs no change.

**Fraud and credit.** A fraud check asks: is this applicant genuine? A credit decision asks: will this genuine borrower repay? The two use a score, rules and a decision. The fraud check comes first (Q25, Q10). N5 starts after it. N5 is a system design lesson. It has no training code and no Python (ADR-011). Q7 teaches the scorecard, and Q11 the life of a model. N6 teaches how a bank uses AI to build and select its credit model.

## The story

A bank gives personal loans with no collateral. All names, dates and amounts are invented. The run has 4 months of 30 days: 120 days. Model time: day n starts at (n − 1) × 100 ms. In an event, 1 s is 1 ms.

Invented policy `p-1`, for the model version `m-1`:

| Item | Value |
|---|---|
| Grades and PD for 12 months | A: score 700 or more, 100 bp. B: 640 to 699, 300 bp. C: 580 to 639, 800 bp. D: below 580, 2 000 bp. E: in default, 10 000 bp |
| Thresholds | Approve at 640 or more. Refer 580 to 639 to a credit officer. Decline below 580 |
| Rule R1 | Debt payments each month, with the new loan, are 40% of income at most |
| Rule R2 | One borrower owes the bank 10 000.00 EUR at most |
| Rule R3 | A decision is valid for 30 days |
| Grade of a running loan | The worse of the first grade and the grade from days past due: 1 to 30 is C, 31 to 89 is D, 90 or more is E |
| LGD and EAD | LGD is 6 000 bp. EAD is the principal that the borrower owes |
| Expected loss [S1] | EAD in minor units × PD in bp × LGD in bp ÷ 10^8. Round half up to the minor unit, one time, at the posting |

| Day, start | Fault | Naive design | Fix |
|---|---|---|---|
| Day 2, 09:00:00 (100 ms) | `dependency-down`: the bureau gives no reply for 60 s | Application a-1 of 5 000.00 EUR. The time-out is 2 s. The service uses an empty report. Score 660, grade B: approved and paid. The real debt payments are 700.00 + 450.00 = 1 150.00 EUR of an income of 2 000.00 EUR: 57.5% | The result is `not-available`, and a-1 stays `pending`. The service asks again at 09:01:00. The report arrives. R1 declines a-1 |
| Day 3 (200 ms), then day 48 | `delay`: the borrower accepts the offer 45 days later | a-2 of 4 000.00 EUR is approved on day 3: 660.00 of 2 500.00 EUR is 26.4%. On day 20 a different lender adds payments of 540.00 EUR. On day 48 the bank pays on the decision of day 3: 1 200.00 of 2 500.00 EUR is 48% | The decision ends on day 33. On day 48 the pay-out guard stops. A new report and a new decision: R1 declines a-2 |
| Day 5 (400 ms) | `concurrent-pair`: a-3 and a-4, 5 000.00 EUR each, from one borrower who owes 4 000.00 EUR | Each check reads 4 000.00 EUR and finds room. The two are approved: 14 000.00 EUR, which is 4 000.00 EUR above R2 | The decision and the reservation are one transaction. a-3 reserves: 9 000.00 EUR. R2 declines a-4 |
| Day 8 (700 ms), day 12, day 20 | `inject-message`: policy `p-2` starts on day 12 (approve at 600 or more) | a-5 of 3 000.00 EUR has score 615 and is referred. An officer declines it. The record says `declined`. On day 20 the borrower asks why. The service rates again: a second inquiry, `p-2`, and the result `approved` | The decision record has the report, 615, `m-1`, `p-1`, `referred`, the 2 officers and the reason. A replay gives the same result. The service sends the stored reasons |
| Day 1 to day 120 | `drop`: the borrower pays no instalment from day 15 | Loan l-6 of 6 000.00 EUR has grade B from day 1. The allowance stays 108.00 EUR. On day 120 the loan is 105 days past due | Rating runs on days 30, 60, 90 and 120: grades C, D, D, E. The allowance becomes 288.00, 720.00, 720.00 and 3 600.00 EUR |

A script checked each amount in integer minor units, each ratio in bp and each day. Naive quarter: 5 000.00 + 4 000.00 + 5 000.00 = 14 000.00 EUR paid against the policy. One decision has no reasons. The allowance of loan l-6 is 3 600.00 − 108.00 = 3 492.00 EUR short. Fix quarter: a-3 is paid, and 4 applications are declined with stored reasons. The allowance postings of l-6 are 108.00 + 180.00 + 432.00 + 0 + 2 880.00 = 3 600.00 EUR. The allowance of a-3 is a different posting. The good day is one application of 3 000.00 EUR: 480.00 of 3 000.00 EUR is 16%, score 712, grade A, allowance 18.00 EUR.

- **Postings.** Pay-out, as N4: Dr Loan principal receivable, Cr Customer deposit. Allowance up: Dr Credit loss expense, Cr Loan loss allowance. Allowance down: the reverse. N4 uses the allowance at a write-off. "Credit loss expense" is a new account in the chart (verify with SME).
- **States of an application.** `received`, `checked` (the fraud check passed), `pending` (no bureau result), `referred`, `approved`, `declined`, `expired`. They are between `APPLIED` and `APPROVED` of N4.
- **No promise on results.** A good system still approves some loans that default. The lesson has no invariant on defaults, no meter and no claim on real performance.
- **When not to use.** A small lender with few loans: rules and a credit officer are sufficient. A loan to a company: an analyst writes the rating. A purchase of 20.00 EUR: a decision in milliseconds needs H5.
- **Compliance notes.** Evidence: the decision records, the approved versions of model and policy (F10), and the overrides. Also the rating runs and the allowance postings (F3). A decline needs specific reasons in some countries [S9] [S10]. A person can ask for a human review of an automated decision in the EU [S4] [S8]. The EU puts a credit score system in its high-risk class of AI, and a fraud detector not [S6] [S7]. Regulators publish guidance on the review of a model [S12]. The rules of the Philippines are not verified [S13] [S14]. Bureau data is personal data (F5). Nothing here is legal or accounting advice.
- **Decide, 4 questions.** The bureau is down: wait, decline, or lend a small amount on stand-in limits (E5). The number of days that a decision is valid. A monthly rating or a rating at each event. Who can decide against the system result, and with which record. In reserve: a scorecard or a machine learning model (N6).

The 2 alternatives are steps 19 and 20. Trade-off table, indicative (verify with SME):

| Dimension | Scorecard, rules and a monthly rating (the fix) | Rules only | A rating at each event |
|---|---|---|---|
| Consistency | One grade for each loan at each month end. The record decides | Each decision has one rule as its reason. No grade | The grade is correct sooner. Late or duplicate events can change the order (D2) |
| Latency | One bureau call and one transaction for a decision | The same | A grade changes in seconds, not at month end |
| Cost | A model to build, test and review (Q7, Q11) | No model. One PD for the product gives an allowance that fits no loan | More rating work, and a posting at each change |
| Operations | Versions of model and policy, a referral queue, a run each month | Rules change frequently, and each change needs a review (Q4) | A fixed set of grades for the month-end report is still necessary |
| Failure | A missed run leaves old grades for one month | A rule with a hard limit declines borrowers who are near it | A lost event leaves an old grade with no sign |

A machine learning model in the place of the scorecard changes the row "Cost". Reasons are harder to give, and the review is larger (Q7, Q11). N6 teaches that choice with a fixed gate.

## The parts

| Part | What it does | It must never |
|---|---|---|
| Bureau client | Gets a report. Stores one of 3 results: `found`, `no-record`, `not-available` | Make an empty report from "no reply" |
| Scorecard, a model version | Gives a score and exact reason codes from the inputs (Q7) | Use a protected attribute. Run with a policy that was made for a different version |
| Policy, a version | Holds the rules, the thresholds and the grade table. Rules first, then the score | Change in place. A change is a new version with 2 approvals (Q4, F10) |
| Referral queue | A first officer proposes. A second officer approves (F10) | Let one person decide alone, or hide a decision against the system result |
| Decision record | Holds the inputs, the versions, the result, the reasons, the end date and the reserved amount | Change. A new decision is a new record |
| Limit reservation | Reserves the amount in the transaction of the decision (B4, B5) | Count only the loans that are paid |
| Pay-out guard | Checks the end date of the decision before the pay-out saga of N4 | Pay on a decision that ended |
| Rating run | Gives each loan its grade each month, with a run key (N3) | Skip a loan with no record of the reason |
| Allowance posting | Posts the difference between the expected loss and the allowance. Key: loan and rating date | Post a full amount again |

Each part has a break step or a fix step (see "Steps"). Cases with no step:

| Case | Design answer | Place |
|---|---|---|
| The reply to an application is lost, and the app retries | The application id is the idempotency key: one record and one bureau inquiry (MF-18, B1) | Scenario `retry-apply`, lab |
| The rating run stops after a posting and runs again | The posting key and the difference: the second run posts nothing (MF-63, N3) | Scenario `rerun`, lab |
| A score of `m-2` meets a threshold of `p-1` | A policy names its model version. The decision service refuses a pair that does not agree (MF-81, Q7) | Property test |
| The bureau replies "no record" | The scorecard has points for "no history", and the policy can refer. It is not `not-available` | Property test |
| An officer decides against the system result | A reason, a second approval, and a count of overrides for each officer [S2] (F10) | Text, lab |
| A decision ends, or a loan is repaid | The reservation ends in the same transaction (MF-24, B5) | Property test |
| The grade sets the price | The record holds the grade and the version of the rate table. N4 has the rate | One line |

## The scene: 6 boxes, 7 edges

| Actor id | Name | Zone | Drawn as | Centre x, y |
|---|---|---|---|---|
| `borrower` | Borrower | customer | node | 520, 64 |
| `loans` | Loan service | services | node | 520, 216 |
| `decision` | Decision service | services | node with a state chip | 1000, 216 |
| `ledger` | Ledger | data | ledger, 4 accounts at most | 200, 416 |
| `decisions` | Decision records | data | store: `decisions` (`status`, amount) and `grades` (`grade`, `allowance`) | 1000, 416 |
| `bureau` | Credit bureau | external | node with a state chip | 520, 616 |

- **Edges and `op` words.** `borrower-to-loans` (`apply`, `accept`, `repay`, `why`) and `loans-to-borrower` (`offer`, `decline`, `refer`, `wait`, `paid`, `reasons`). `loans-to-decision` (`rate`, `show`, `set-policy`) and `decision-to-loans` (`result`). `loans-to-bureau` (`pull`) and `bureau-to-loans` (`found`, `none`). `loans-to-ledger` (`post`). All are sync. The 18 packet labels are different (NEP-25).
- **State words.** `pending` and `declined` are in the state vocabulary. `approved`, `referred`, `expired` and `not-available` are in no list, and they draw an ink chip. P1-334 checks each word (ST-25) and asks for a word through K-13 only if a step needs a colour.
- **Three things have no box.** They are the fraud check, the officers and the second lender. The row status `checked` shows that the fraud check passed. The 2 officers are fields of the record. The second lender is a line of the bureau report.
- **The decision store has no edge.** The decision service writes it in place (ST-17).
- **Checked.** `cargo run -p sdc -- check` ran on a copy of the repository in `/tmp`. A `[scene]` block with these boxes and edges was in a copy of G1. It gave no error from SDC090 to SDC095. It gave SDC024, SDC096 and SDC117 only, because no N5 model exists. Two deliberate errors gave SDC092 and SDC094, so the check was active.
- **Not checked.** The renderer, chips, tags, scale 0.72, the phone window, Compare mode and the budgets. The height of the decision store with 2 tables: the check had no rows for it. The tags on the rail to the bureau reach about 280 px to the right (ST-18). The decision store starts at 304 px. The 18 labels were checked by hand against NEP-24, not by the tool. More than 4 decision rows fold into "+n" in the naive run (ST-7).

## Steps and first card text

Each body has 60 words or fewer, and each sentence 20 words or fewer. A script counted them. The word "threshold" is the word of Q7. The word "cut-off" stays the end of the business day (D6).

| # | Step id | Part | Title | Body |
|---|---|---|---|---|
| 1 | `stakes` | 1 | The credit bureau did not reply, and the bank lent 5 000.00 EUR | A bank gives personal loans. A credit bureau keeps the debts of each person at all lenders. One morning the bureau did not reply. The bank read this as "no debt" and lent 5 000.00 EUR. In four months, the bank lent 14 000.00 EUR against its own policy. Its allowance for one loan was 3 492.00 EUR short. |
| 2 | `one-call` | 2 | The naive design: one call, one score, one word | First, the bank checks that the applicant is genuine. Module Q teaches that check. Then the question is: will this borrower repay? The loan service gets a bureau report. The decision service gives a score and a decision. A higher score means a lower risk. The record keeps one word: approved or declined. The bank rates each loan one time. |
| 3 | `good-day` | 2 | A day with no fault | A borrower asks for 3 000.00 EUR. The income is 3 000.00 EUR each month. With the new loan, debt payments are 480.00 EUR: 16%. The policy permits 40%. The score is 712, which is grade A. The threshold for approval is 640. The decision service approves, and the loan service pays out 3 000.00 EUR. |
| 4 | `first-allowance` | 2 | A grade gives an expected loss | Default is 90 days past due. Each grade has a probability of default, PD: 1% in 12 months for grade A. Loss given default, LGD, is the part that the bank loses: 60%. Exposure at default, EAD, is the amount owed: 3 000.00 EUR. Expected loss is PD × LGD × EAD: 18.00 EUR. The ledger keeps this loan loss allowance. |
| 5 | `bureau-silent` | 3 | No reply becomes "no debt" | On day 2 the bureau is down for 60 s. A borrower asks for 5 000.00 EUR. The loan service waits 2 s, and then it uses an empty report. The decision service sees no debt and approves. The real debt payments are 1 150.00 EUR of an income of 2 000.00 EUR: 57.5%. The policy permits 40% (MF-144). |
| 6 | `old-approval` | 3 | An approval of day 3 pays out on day 48 | On day 3 the bank approves 4 000.00 EUR. The offer has no end date. On day 20 the borrower gets a loan from a different lender. On day 48 the borrower accepts the offer. The loan service pays out on the decision of day 3. Debt payments are now 48% of income (MF-145). |
| 7 | `two-at-once` | 3 | Two applications pass one limit check | One borrower can owe the bank 10 000.00 EUR at most. A borrower owes 4 000.00 EUR. On day 5 the borrower sends 2 applications of 5 000.00 EUR at the same time. Each check reads 4 000.00 EUR and finds room. The bank approves both. The borrower owes 14 000.00 EUR (MF-11). |
| 8 | `no-reasons` | 3 | The borrower asks why, and the bank cannot say | On day 8 a score of 615 sends an application to a credit officer. The officer declines it. The record says "declined". On day 12 a new policy starts. On day 20 the borrower asks for the reasons. The service rates the application again. It makes a second bureau inquiry and uses the new policy. The result is "approved" (MF-146). |
| 9 | `grade-of-day-1` | 3 | The grade of day 1 stays for 120 days | A loan of 6 000.00 EUR starts on day 1 with grade B. Its allowance is 108.00 EUR. The borrower pays no instalment from day 15. On day 120 the loan is 105 days past due. The books still say grade B and 108.00 EUR. The expected loss is now 3 600.00 EUR (MF-147). |
| 10 | `three-results` | 4 | The fix starts with 3 bureau results, not 2 | The loan service now stores one of 3 results. Found: a report arrived. No record: the bureau knows no debt of this person. Not available: no reply came. With "not available", the application stays pending. After the outage, the service asks again, and the report arrives. Debt payments are 57.5% of income, so the decision is "declined". |
| 11 | `valid-until` | 4 | A decision has an end date | Each decision is valid for 30 days. The decision of day 3 ends on day 33. On day 48 the pay-out step checks the date and stops. The loan service gets a new report and a new decision. Debt payments are 48% of income, so the decision is "declined". No money moves. |
| 12 | `reserve-limit` | 4 | A decision reserves its part of the limit | The decision service writes the approval and the reserved amount in one transaction. The first application reserves 5 000.00 EUR: 9 000.00 EUR of 10 000.00 EUR. The second application now reads 9 000.00 EUR. It finds no room, and the decision is "declined". Lesson B4 teaches this control. A reservation ends when its decision ends. |
| 13 | `decision-record` | 4 | Each decision keeps its inputs, versions and reasons | The decision service now stores a decision record. It holds the report, the score 615, the model version m-1 and the policy version p-1. It holds the result "referred". A first officer proposes "declined" with a reason. A second officer approves the proposal. Lesson F10 teaches this control. No field of the record changes later. |
| 14 | `replay` | 4 | A replay gives the same result | On day 20 the borrower asks for the reasons. The decision service runs the stored inputs again, with m-1 and p-1. The replay gives 615 and "referred", as on day 8. The service sends the stored reasons. It makes no bureau inquiry. The new policy p-2 applies only to new applications. |
| 15 | `monthly-rating` | 4 | Each month, each loan gets its grade again | On days 30, 60, 90 and 120 the loan service asks for the grade of each loan. The policy uses days past due. Grade C is 1 to 30 days. Grade D is 31 to 89 days. Grade E, default, is 90 days or more. The loan of 6 000.00 EUR gets grades C, D, D and E. |
| 16 | `allowance-difference` | 4 | The ledger gets only the difference | With each grade, the expected loss changes: 288.00, 720.00, 720.00 and 3 600.00 EUR. The loan service posts only the difference from the allowance in the ledger: 180.00, 432.00, nothing, then 2 880.00 EUR. A second run on the same day finds no difference and posts nothing. On day 120 the allowance is 3 600.00 EUR. |
| 17 | `fair-inputs` | 4 | What the score must not use | The score uses no input such as sex, religion or ethnic origin. These are protected attributes. The law of each country has its list. A different input can still carry one of them: an address can show an ethnic origin. Such an input is a proxy. The team tests each input, and it compares the results between groups. |
| 18 | `build` | 4 | Build it in this order | Each part has one test. The decision record is first, because each other part writes to it. (Still, with the build table.) |
| 19 | `alt-rules-only` | 5 | Alternative: policy rules and no score | The decision service uses only rules, such as the 40% limit. A person can read each rule, and no model needs a review. But the bank has no grade for a loan. It uses one PD for the product: 5%. The loan of 3 000.00 EUR gets an allowance of 90.00 EUR, not 18.00 EUR. |
| 20 | `alt-event-rating` | 5 | Alternative: a new grade at each event | A missed instalment starts a new rating immediately. The loan gets grade C on day 16, grade D on day 46 and grade E on day 105. That is 14, 14 and 15 days before the monthly run. But events can arrive late or two times. The month-end report still needs one fixed set of grades. |

Steps 21 to 28: `costs`, `when-not`, `evidence`, `rules`, `decide-bureau-down`, `decide-valid-days`, `decide-rating-time`, `decide-override`. The question `decide-model-kind` is in reserve. Predict questions: `bureau-silent`, `two-at-once`, `allowance-difference`.

Scenarios, 7: `good`, `quarter-naive` (break), `quarter-fix` (fix), `rules-only` (step 19) and `event-rating` (step 20, loan l-6 only). For tests: `retry-apply` and `rerun`. Invariants, 4: "Each decision used a bureau report that arrived". "Each pay-out has a valid decision inside the borrower limit". "A replay of each decision gives the same result". "At each month end, the allowance of each loan is the expected loss of its grade".

## How to build it

| Order | Part | Test |
|---|---|---|
| 1 | Decision record, with no update, and the replay | Change the policy. Replay each stored decision: the score, the result and the reasons are the same |
| 2 | Bureau client with 3 results | Stop the bureau. The application stays `pending`. No record has a decision with the result `not-available` |
| 3 | Model and policy as versioned data | Give the service a score of `m-2` and the policy `p-1`. It refuses the pair |
| 4 | Limit reservation in the decision transaction | Run 2 applications in each possible order of steps. The sum of the reservations is never above the limit |
| 5 | Pay-out guard | Accept an offer on day 31 of a decision. No money moves, and a new decision starts |
| 6 | Rating run and allowance posting | Run one rating date 2 times. One posting exists. The allowance is the expected loss of the grade |

This sketch is the decision record of a-5 after the second officer approved. No lab ran it. P4-92 tests it. A script checked that it is valid JSON.

```json
{ "application": "a-5", "amount": { "minor": "300000", "currency": "EUR" },
  "bureau": { "result": "found", "report": "r-5", "read_on": "day 8", "sha256": "<hash of the stored report>" },
  "model": "m-1", "policy": "p-1", "policy_is_for_model": "m-1",
  "score": 615, "grade": "C", "rule": "refer: 580 to 639", "system_result": "referred",
  "maker": { "officer": "o-1", "proposal": "declined", "reason": "J2" },
  "checker": { "officer": "o-2", "approved_on": "day 8" },
  "final_result": "declined", "reasons": ["J2", "S3"],
  "valid_until": "day 38", "reserved": { "minor": "0", "currency": "EUR" } }
```

- **Lab.** `labs/credit-decision/<language>/` in the five lab languages, Java first (P4-92, with the expert review P4-93), in M5. The failing test comes first: 2 applications at the same time are approved above the limit. Then the reservation, the 3 bureau results, the record with its replay, the pay-out guard and the allowance posting. A fake bureau and a fake clock are in the tests. The lab has no training code. A parity test compares the event log with `quarter-fix` (P4-04).
- **Relation to P4-58.** P4-58 is the loan schedule lab. P4-92 ends at the pay-out guard and has no schedule.
- **The breakdown test.** "Origination service" of N4 as one box hides the decision. It becomes the loan service and the decision service. The cloud code test of ADR-015 does not apply: a cloud provider operates no part.

## In the AWS, Azure and Google Cloud views

Treatment: `names-only`. No job is new, so the rows are in the script task and no cloud task exists. The loan service and the decision service are "Your code". The borrower and the credit bureau keep their names.

| Box or run | AWS | Azure | Google Cloud |
|---|---|---|---|
| Boxes `ledger` and `decisions`, job `records` (existing rows) | Aurora PostgreSQL | Azure SQL Database | Cloud SQL |
| All 5 lesson runs | `same` | `same` | `same` |

One behaviour carries each claim, as in G1: "The decision and the reservation are tables in one database. A transaction commits all its writes or none." The G1 rows give the sources for it, with the check date 2026-12-25. This record opened no provider page. P1-333 opens each source again and writes the check date. It also checks one more claim: 2 transactions that reserve for one borrower do not both commit above the limit (B4).

## Limits

- **N4** teaches the loan: the schedule, the accrual, the repayment and the write-off posting. N5 teaches only how the bank decides, and how the allowance gets its amount. It teaches no schedule and no interest.
- **Q7** teaches scorecards, trees, training, the threshold bond and exact reason codes. **Q11** teaches labels, drift and the shadow run. N5 uses a hand-set scorecard table through a link. It teaches no training and no model selection. **N6** teaches them for credit, with the calibration of a score to a PD.
- **Q4** teaches versioned rules on one ordered stream. **F10** teaches maker-checker. N5 applies them to a policy version and to a referral through links.
- **Q10** teaches the decision policy and the review queue. **Q25** teaches the sign-up. N5 has one line: the fraud check comes first. It teaches no fraud check.
- **B3**, **B4** and **B5** teach the race on a limit and the hold. N5 applies them to the borrower limit. **B1** teaches the key. **N3** teaches the run ledger. **H5** teaches a check that is slow or down.
- **F3** has the audit log, and **F5** the retention of personal data. N5 has one link for each.
- Out: loans to companies, collateral, the price of a loan, collections, a restructured loan, capital rules and stress tests. Also out: lifetime loss models, bureau data correction, and the customer risk rating of due diligence.

## Catalogue entries

No existing entry covers these. The nearest are MF-82 and MF-116 (a check that is down) and MF-133 (a missing field is zero). Also MF-93 (a result older than a list) and MF-86 (a result that is not stored). MF-11, MF-18, MF-63 and MF-81 get N5 as one more lesson.

| ID | Failure | How it happens | Symptom | Hard to see | Why hard to see | Fix patterns | Lesson |
|---|---|---|---|---|---|---|---|
| MF-144 | No bureau reply is read as "no debt" | The bureau call gets no reply. The service makes an empty report. An empty report is also the correct reply for a person with no debt. | The bank approves borrowers who have large debts, in each bureau outage. | Yes | The score is higher, and each decision looks correct. | 3 results: found, no record, not available. No decision on "not available". An alarm on the rate of each result. | N5, H5 |
| MF-145 | An approval has no end date | The bank approves and makes an offer. The borrower accepts weeks later. The pay-out uses the first decision. | Money goes to a borrower whose debts changed after the decision. | Yes | The pay-out has a valid approval. | An end date on each decision. A guard on the pay-out. A new report and a new decision after the end date. | N5, N4 |
| MF-146 | A credit decision that no person can replay | The record keeps the result only. The model, the policy or the bureau data change later. | The bank cannot give the reasons for a decline. A new run gives a different result. | Yes | No function fails until a person asks. | A decision record with the inputs, the versions, the rule, the reasons and the 2 officers. No update. A replay test. | N5, F3, Q7 |
| MF-147 | A loan keeps the grade of its first day | The bank rates a loan one time. The borrower pays late. No run rates the loan again. | The allowance is too small. The loss arrives in one day, at the write-off. | Yes | Each posting of the first day is correct. | A rating run each month or at each event. The posting is the difference from the allowance, with a key of loan and rating date. | N5, N4 |

## Where the lesson simplifies

- **Model:** 4 grades and 1 default grade, with one PD each. **Real system:** For loans to companies, a bank with internal ratings for capital has 7 grades or more, and one for default. It puts personal loans in pools, and it measures PD, LGD and EAD for each pool [S2]. PD comes from measured default rates (N6).
- **Model:** Default is 90 days past due. **Real system:** The Basel text says "more than 90 days", and default is also "unlikely to pay" before that day [S2] (verify with SME).
- **Model:** One PD for 12 months. **Real system:** IFRS 9 uses the loss of 12 months. After a significant increase in credit risk, it uses the loss of the life of the loan. More than 30 days past due is a sign of that increase [S3]. The lesson shows the mechanism, not an accounting method.
- **Model:** LGD is 60%, and EAD is the principal. **Real system:** LGD depends on collateral and recoveries. EAD includes interest that is due and credit that is not yet used.
- **Model:** The bank makes its own score from bureau data. **Real system:** Many lenders also buy a score. In the EU, that score can be an automated decision of the bureau [S5].
- **Model:** Only days past due change a grade. **Real system:** New bureau data, account behaviour and a restructure also change it.
- **Model:** The borrower limit is a product limit. **Real system:** A regulator also limits the loans to one borrower against the net worth of the bank [S15]. That limit is not in this lesson.

## Decisions

The Fable lead made these decisions. The owner can change each one.

| Decision | Selected | Reason |
|---|---|---|
| Id and place | N5, module N, M3c, batch 11, after N4 | The learner sees the loan, then the decision. Module Q waits for the owner's word, and N5 must not wait with it |
| A decision design in a product module | Yes. No `product` note and no channel list | N5 completes N4. One lesson does not need a new module |
| One lesson or two | One for the decision system. A second lesson, N6, for the AI model | 6 boxes, 28 steps and 7 scenarios are inside the limits, with no room for more. The owner's words of 04:22Z ask for AI. The N6 record has that design |
| New entries | 4, not 7 | A race on a limit is MF-11. A second run is MF-63. A retry is MF-18. A changed score scale is MF-81. A link applies each one |
| The allowance failure | A grade that stays (MF-147), not a posting that repeats | The grade that stays is the credit failure. It also fills the allowance account of N4 |
| MF-144 as a new entry | Yes | MF-82 and MF-116 skip a check. Here the check runs on a value that is also a correct reply. The other choice: apply MF-82, and add 3 entries |
| Scorecard | A hand-set table of integer points in the model | P1-165 is in M3d. N5 does not depend on it. N6 fits its models in M3d, and N5 keeps `m-1` |
| Technology list, fit notes, ADR | No new entry, no fit note task, no ADR | N5 changes no ADR. N6 adds one dated line to ADR-011 (see the N6 record) |

Plan numbers that change: 107 lessons, and module N has 5. M3c ships 20 lessons, and 82 lessons of modules A to K and N. The catalogue has 145 live entries, and the identifier tables end at MF-147. The plan has 565 tasks: M3c gets 8 and M5 gets 2. With N6, the plan has 108 lessons, 149 live entries and 577 tasks. The N6 record has each count.

## Sources

Read on 2026-12-26 through a fetch tool. The tool gave stored copies from 2026-10-17 to 2026-12-26, and a summary with short quotations, not the page. The task authors open each source again. Each rule changes with time and with the country.

- [S1] Basel Committee, [CRE35](https://www.bis.org/committees/bcbs/basel-framework/81384/chapter-no-footnotes.pdf). 35.3: "Banks must calculate an EL as PD x LGD". 35.2: the EL amount is EL × EAD. The page says version 15 December 2019. The index says "Effective as of: 30 Nov 2026". The version in force: not verified.
- [S2] Basel Committee, [CRE36](https://www.bis.org/committees/bcbs/basel-framework/81373/chapter-no-footnotes.pdf), read in part. 36.69: default is "unlikely to pay" or "past due more than 90 days". 36.19: 7 grades or more, and one for default, for companies, states and banks only. 36.24: pools for retail loans. 36.41: a new rating each year, not for retail. 36.43: a review of each retail pool each year. 36.44: "Banks must identify overrides and separately track their performance." 36.46: the bank keeps the rating history.
- [S3] IFRS 9 as the EU adopted it, [Regulation (EU) 2016/2067](https://www.legislation.gov.uk/eur/2016/2067/annex/adopted). Read: 5.5.1, 5.5.3, 5.5.5, 5.5.11 (more than 30 days past due) and 5.5.17. Not read: B5.5.37 (90 days), Appendix A and later changes.
- [S4] GDPR, Article 22 and Article 15(1)(h), read only as [S5] cites them. A person has a right to no decision "based solely on automated processing" with a legal or similar effect. Exceptions exist. The safeguards include human intervention. [EUR-Lex](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32016R0679) gave the recitals only.
- [S5] Court of Justice of the EU, C-634/21, 7 December 2023: the [operative part](https://eur-lex.europa.eu/eli/C/2024/913/oj/eng) and a [copy of the judgment](https://collab.dpa.gr/wp-content/uploads/2023/12/CJEU-C-634-21.en_.pdf). A probability value from a credit information agency is an automated decision, if the lender "draws strongly" on it.
- [S6] European Commission, [AI Act, Annex III](https://ai-act-service-desk.ec.europa.eu/en/ai-act/annex-3), point 5(b). High-risk: systems that "evaluate the creditworthiness of natural persons or establish their credit score". Fraud detection is an exception. Is a scorecard an AI system: not verified.
- [S7] [Regulation (EU) 2026/1744](https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng/xhtml), recital 40: the high-risk rules for Annex III apply from 2 December 2027. The amended articles: not read.
- [S8] [Directive (EU) 2023/2225](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32023L2225), recitals 55 and 56 only: "human intervention", an explanation, a review, and no special categories of data. The Commission said on [20 November 2026](https://commission.europa.eu/news-and-media/news/better-protected-your-next-credit-application-2026-11-20_en) that the law applies. The articles: not read.
- [S9] CFPB, [12 CFR 1002.9](https://www.consumerfinance.gov/rules-policy/regulations/1002/9/). A notice in 30 days. The reasons "must be specific". The comments: reasons relate "only to those factors actually scored". More than 4 reasons "is not likely to be helpful".
- [S10] CFPB, [Withdrawn guidance](https://www.consumerfinance.gov/compliance/guidance/withdrawn-guidance/): circulars 2022-03 and 2023-03 on these notices, "withdrawn on May 12, 2025". The text of [S9] stays.
- [S11] Federal Reserve, [SR 26-2](https://www.federalreserve.gov/supervisionreg/srletters/sr2602.htm), 17 April 2026: it replaces SR 11-7 on model risk management. [S12] OCC, [Bulletin 2026-13](https://www.occ.gov/news-issuances/bulletins/2026/bulletin-2026-13.html) and its [attachment](https://www.occ.treas.gov/news-issuances/bulletins/2026/bulletin-2026-13a.pdf): the guidance of [S11]. Validation, monitoring, a model inventory, "effective challenge". "Most relevant" above 30 billion USD of assets. Generative AI is "not within the scope". No enforceable standard.
- [S13] Bangko Sentral ng Pilipinas (BSP), [Circular No. 855](https://elibrary.judiciary.gov.ph/thebookshelf/showdocsfriendly/10/89572), 2014, credit risk management: the title only. [S14] BSP, [rules on PFRS 9](https://elibrary.judiciary.gov.ph/thebookshelf/showdocsfriendly/10/90745), 2018: an "adequate and timely allowance for credit losses at all times". The circular number and the stages: not verified.
- [S15] BSP, [limit for one borrower](https://elibrary.judiciary.gov.ph/thebookshelf/showdocsfriendly/10/90217), a copy of 2018: 25% of the net worth of the bank. A [law firm summary](https://www.divinalaw.com/wp-content/uploads/2026/08/BSP-04-Circular-No.-1233-Series-of-2026.pdf) says that Circular No. 1233 of 2026 changed Section 362. The text in force: not verified.

No primary source was found for 3 items. They are the credit bureau law of the Philippines, the protected attributes of each country, and B5.5.37 of IFRS 9. Each has the tag "(verify with SME)" in the script.

## Tasks

P1-332 to P1-339, P4-92 and P4-93 are free in `full-plan.md` and in `docs/plan/tasks/`. MF-144 to MF-147 are free. Hours follow the existing tasks of the same persona, model and effort. The P1 tasks are M3c, and the P4 tasks are M5.

| ID | Task | Owner | Model | Effort | Hours | Depends on |
|---|---|---|---|---|---|---|
| P1-332 | Model `credit-decision` for N5 (`crates/sim-models/src/credit_decision.rs`, `module-n`): 6 actors, four months, 2 designs, 7 scenarios, 4 invariants | Principal Software Engineer | Opus 5.5 | high | 8.6 | P0-12, P1-02, P1-03, P1-130 |
| P1-333 | Script for N5, all nine parts, with the build table, the trade-off table and the record sketch. Entries MF-144 to MF-147. The cloud rows. The account "Credit loss expense" | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 | P1-332, P1-131, P1-134, P1-127, P1-320, P1-11, P0-58 |
| P1-334 | Scene and motion specification for N5: 6 boxes, 7 edges, a ledger, a store with 2 tables, chips, the compare layout | Motion and Visual Designer | Fable 5.2 | medium | 4.7 | P1-333, P1-12 |
| P1-335 | Wire N5: bindings, 7 scenarios, faults, golden traces, the 3 cloud pages | Product Engineer | Sonnet 5.5 | medium | 3.8 | P1-332, P1-333, P1-334 |
| P1-336 | Property tests for the N5 model and MF-144 to MF-147: both directions and 1 000 seeds | QA and QE Lead | Sonnet 5.5 | medium | 3.8 | P1-332, P1-333 |
| P1-337 | SME gate for N5 and MF-144 to MF-147: each claim against its source. The Payments Operations Reviewer co-signs the postings and the limit | Fintech SME Reviewer | Fable 5.2 | high | 9.4 | P1-335, P1-336 |
| P1-338 | Compliance wording review of N5: automated decisions, reasons, fair inputs, accounting words | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 | P1-337 |
| P1-339 | Accessibility pass on N5 and its 3 cloud pages: the ledger, 2 tables, chip words, transcript, reduced motion | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 | P1-335 |
| P4-92 | Credit decision lab in the five lab languages, Java first, with parity with `quarter-fix` | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 | P4-02, P4-03, P4-04, P4-17, P4-32, P1-332 |
| P4-93 | Expert review of the credit decision lab: correct in each order of steps, correct money, idiom | Principal Software Engineer | Opus 5.5 | high | 8.6 | P4-92 |

Hours are rounded. The exact sum is 68.0625 h. Each specification follows its pattern task of G8 (P1-321 to P1-329, P4-90, P4-91). It has the same checks, reviews, keys and status lines. The lines below give only what differs.

- **P1-332.** Deliverables: the model file, `docs/models/credit-decision.md`, unit tests and snapshot traces. Notes: `ledger` has the trace kind `ledger`, and `decisions` the kind `store` (ST-6). Parameters: `design` (`naive`, `fix`), `scoring` (`scorecard`, `rules`), `rating` (`first-day`, `monthly`, `event`). The scorecard is a fixed table of integer points with exact reason codes. Amounts are minor units, and rates are bp. The fix writes the decision and the reservation in one step of the `concurrent-pair` schedule. Acceptance: a test for each amount, ratio and day of this record. MF-144 to MF-147 each have a naive scenario, a fixed variant and a seed. Escalate: `concurrent-pair` or `inject-message` cannot do its case in a run of 120 days: `needs:arch`. The model needs one more box: `needs:lead`.
- **P1-333.** Deliverables: `lessons/n5-credit-risk-rating/` with review state `draft` and prerequisite `n4`. `kb/failure-modes/mf-144.md` to `mf-147.md` with `status: planned`. The N5 rows in `lessons/clouds.toml`. The new account. New words in the word list. The 2 links from N4 to N5. Notes: use the 28 steps and the first card text of this record. Name no real bureau, vendor or score product. Give no advice. Say that each PD, LGD and threshold is invented. Say in one line that this rating is not the customer risk rating of due diligence. Open each source again. Acceptance: `sdc check` and `sdc graph --check` give no error. The sketch is valid JSON. Each number equals the output of P1-332. Escalate: a card needs more than 60 words: `needs:lead`. A claim does not agree with its source: `needs:sme`. A link to a Q lesson fails the graph check before M3d: `needs:lead`.
- **P1-334.** Notes: measure the store with 2 tables, and the tags on the rail to the bureau, at scale 0.72. Keep the rows in focus inside the 4 rows shown. Escalate: the 2 tables do not fit: `needs:lead`.
- **P1-335.** Escalate: a step holds no events (ST-27): `needs:lead`.
- **P1-336.** Notes: test each schedule of the 2 applications. Put a bureau outage at each point of an application. Put a policy change at each point of a referral. Put a second run at each point of a rating run. Check that the scorecard table has no protected attribute as an input. Escalate: an invariant fails in `fix`: `needs:arch`.
- **P1-337.** Notes: check each row of "Sources" and each "not verified". Acceptance: each "(verify with SME)" tag is cleared or has a badge. Escalate: a source changed after 2026-12-26: `needs:lead`.
- **P1-338.** Notes: no sentence gives advice, or says that a design meets a law. No text says how an applicant gets a higher score or avoids a check. The card `fair-inputs` names no group as a risk. Escalate: a claim needs a lawyer: `needs:supervisor`.
- **P1-339.** Acceptance: the gate includes the transcript of the 4 rating runs.
- **P4-92.** Deliverables: `labs/credit-decision/<language>/` with `lab.toml`, the event log export and the parity run. Notes: the failing test is first, and CI shows it red. The reservation is one database transaction. A fake bureau gives each of the 3 results. Use a fake clock. No training code and no machine learning library. Escalate: the parity checker cannot compare a run with `concurrent-pair`: `needs:lead`.
- **P4-93.** Notes: find each order of steps with reservations above the limit. Check that no record is updated and that no amount is a float. Escalate: a defect is in the model of P1-332: `needs:lead`.

Existing tasks and sections that change, one line each:

- P1-130 and P4-58 get one "Out" line: how the bank decides an approval (P1-332, P4-92).
- P1-131 gets one line: P1-333 adds the links from N4 to N5, at the approval and at the write-off for the allowance.
- P1-134 gets one line: "Loan loss allowance" is one account for N4 and N5.
- P1-135 gets one line: a module N lesson can be a decision design with no `product` note.
- P1-136, P1-137 and P1-138 get one "Out" line: N5 (P1-336 to P1-338). P1-42 gets the dependency P1-335.
- P1-169, P1-170 and P1-171 get one line: Q4, Q7, Q10 and Q11 link to N5 as a second use of a score and rules.
- P1-46 gets one line: the playbook rows "Lending and KYC onboarding" name N5 for the credit decision.
- P1-207 and 4 places in the plan get the words "customer risk rating of due diligence" for "risk rating". The places are the overlap rule of module Q, S3 and the 2 "left out" tables.
- New overlap rules, from "Limits": N4 and N5; Q7, Q11 and N5; Q4, F10 and N5; B4, B5 and N5. The N6 record adds the rule for N5 and N6.
- P1-333 writes no link to N6, because N6 is in M3d. P1-342 adds the links when N6 exists.
- The module N section gets "N5 Credit risk rating" in the form of N4. The N4 section gets one line at "Lifecycle": N5 teaches the approval.
