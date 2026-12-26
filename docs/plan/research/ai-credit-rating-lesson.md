# Lesson N6, AI for credit risk rating: design record (2026-12-26)

The owner wrote on 2026-12-26, 04:22Z: "should use AI to determine the credit risk rating model to help fintechs/banks". The first request was: "together with fraud detection design, create a lesson for credit risk rating. this will be a very good accompanying lesson for loan system design". [Lesson N5](credit-risk-rating-lesson.md) has a scorecard that a person set by hand. It has no AI. This page holds the design of a second lesson, N6. It is a plan only. No SME has checked it. No build work starts until the owner says continue.

## In short

| Item | Value |
|---|---|
| ID and title | N6 AI for credit risk rating: build, compare, select and watch the model |
| Module and kind | N. Core banking products; `design`, all nine parts; 29 steps, 14 minutes |
| Prerequisites | N5 and Q7. Links, not prerequisites: Q5, Q11, Q12, Q19, F3, F5, F10, G6, N4 |
| Question for the learner | How does a bank select a credit model that it can trust with money, and who approves it? |
| Scene | 6 boxes and 7 edges (limit: 9 and 12). No renderer change. No new fault kind: `delay`, `inject-message` and `policy-bypass` exist in `sim-core` |
| Failures | New: MF-148 to MF-151. Applied: MF-79 (Q5), MF-81 (Q7), MF-89 (Q11), MF-104 (Q7), MF-111 (Q19) |
| Milestone | M3d, batch 12, after Q12. N5 stays in M3c |
| Python | Yes. N6 is an AI lesson. ADR-011 gets one dated line. One trainer, no new dependency |
| Tasks | P1-340 to P1-349 (65.3 h), lab P4-94 and P4-95 (16.1 h): 81.4 agent-hours. P1-340 is first |

**The main point.** AI can propose a credit model. It cannot approve one. A model search fits many models. A fixed gate, an independent validation team and 2 approvals select one. A score is not a probability of default (PD). A calibration table makes a PD from measured default rates. N5 then uses the grade, the threshold and the allowance.

**What "AI" means here.** It means machine learning: a model that a program fits to the loan history. A model search is the program that fits and compares many models. A language model has a small role: it writes drafts that a person approves. No language model and no Python run in the product (ADR-012 rule 4).

**N5 and N6.** N5 teaches the decision system around a score. N6 teaches where the score, the PD and the grade table come from. Q7 teaches how a scorecard and trees give a score. Q11 teaches labels, drift and the shadow run for fraud. N6 teaches only what is different in credit: 5 items. A label needs 12 months. A declined applicant has no outcome. A score needs calibration to a PD. A decline needs reasons, and groups need a test. The PD sets the allowance.

## The story

The bank of N5 has a loan history. All names, counts and amounts are invented, and each result has the label simulated. Model time: month n starts at (n − 1) × 100 ms. A default is 90 days past due or more in the 12 months after the pay-out. Each loan in the story owes 5 000.00 EUR. LGD is 6 000 bp, as in N5.

| Item | Value |
|---|---|
| History | 10 000 applications. The bank approved 6 000 with `m-1` and `p-1`, and it declined 4 000 |
| Approved loans | 4 000 have 12 months of outcome: 240 defaults, 600 bp. 2 000 are younger: 30 defaults up to now |
| Data sets | Fit: the 3 000 older loans with 12 months of outcome. Out-of-time test: the latest 1 000 of them. Only the gate run and the calibration job read the test set. The model search has no read access |
| Approved inputs, 6 | `income`, `debt-ratio`, `late-12m`, `history-months`, `used-limit`, `inquiries-6m`. Each has a direction |
| Groups | `G1` and `G2`, invented. The group label is in a test file only. It is never an input |
| Models | `m-1`: the hand-set scorecard of N5. `m-2`: a fitted scorecard. `m-3`: 200 small trees with direction rules. `m-4`: trees with 40 inputs and no rules |

The gate has 5 checks, and the validation team writes it before the search. Each limit is invented. The values are placeholders: the trainer output replaces them (P1-341). The rank order of `m-3` must then agree with its score bands.

| Check | Limit | `m-1` | `m-2` | `m-3` | `m-4` |
|---|---|---|---|---|---|
| 1. Out-of-time rank order: pairs in order, of 100 | 67 or more, and 3 or less below the value on the fit data | 67 (68) | 71 (72) | 74 (75) | 70 (81): fail |
| 2. Grade order: measured default rates increase from grade A to D | Yes | Yes | Yes | Yes | Yes |
| 3. Stability: the change of the score mix, fit data to latest quarter (Q11) | 10 or less | 2 | 3 | 4 | 12: fail |
| 4. Reasons: exact reason codes, and no input against its direction | 0 cases | 0 | 0 | 0 | 40: fail |
| 5. Inputs and groups: approved inputs only. Approvals of `G1` and `G2`, of 1 000 each. The 2 groups have the same default rate | A difference of 50 or less | 690, 682 | 690, 681 | 690, 680 | `area` is not approved. 700, 520: fail |
| Recorded: cost to operate | No limit | 6 inputs, 1 table | 6 inputs, 1 table | 6 inputs, 200 trees | 40 inputs, 200 trees |
| Recorded: defaults in the 600 best test loans | No limit | 16 | 13 | 10 | Not used |

"Pairs in order" is the rank order measure. Take 1 good loan and 1 bad loan. The pair is in order if the good loan has the higher score. The value 50 is a model with no information.

The calibration table of `m-3` comes from the 1 000 test loans. `m-3` has its own score scale. The last column uses the raw output of `m-4` for the same loans, as an average for each grade of `m-3`.

| Grade | Score of `m-3` | Loans | Defaults | Measured PD | EAD | Allowance with the PD | Allowance with the raw output of `m-4` |
|---|---|---|---|---|---|---|---|
| A | 820 or more | 400 | 4 | 100 bp | 2 000 000.00 EUR | 12 000.00 EUR | 7 200.00 EUR (60 bp) |
| B | 760 to 819 | 200 | 6 | 300 bp | 1 000 000.00 EUR | 18 000.00 EUR | 9 000.00 EUR (150 bp) |
| C | 690 to 759 | 250 | 20 | 800 bp | 1 250 000.00 EUR | 60 000.00 EUR | 37 500.00 EUR (500 bp) |
| D | Below 690 | 150 | 30 | 2 000 bp | 750 000.00 EUR | 90 000.00 EUR | 67 500.00 EUR (1 500 bp) |
| Sum | | 1 000 | 60 | 600 bp | 5 000 000.00 EUR | 180 000.00 EUR | 121 200.00 EUR |

Policy `p-3` is for `m-3`: approve at 760 or more, refer 690 to 759, decline below 690.

| Month, start | Fault | Naive design | Fix |
|---|---|---|---|
| Month 1 (0 ms) | `inject-message`: the search proposes `m-4`, the model with the best number on the fit data | The bank replaces `m-1` with `m-4`. On later loans the value is 70, not 81. 40 declines have a reason against its direction. `G2` gets 180 approvals fewer | The gate refuses `m-4` on checks 1, 3, 4 and 5. `m-2` and `m-3` pass. Validation proposes `m-3`, and the head of credit risk approves |
| Month 1 | `delay`: each outcome arrives 12 months after its pay-out | The team counts 2 000 young loans as good: 270 defaults in 6 000 loans, 450 bp. For comparison only, one PD of 450 bp gives 135 000.00 EUR for the 1 000 loans. No run posts this amount | The data set has only the 4 000 loans with 12 months of outcome: 600 bp, and 180 000.00 EUR |
| Month 1, month end | No fault | The raw output of the model is the PD. The allowance of the 1 000 loans is 121 200.00 EUR: 58 800.00 EUR short | The calibration table gives the measured PD of each grade: 180 000.00 EUR |
| Months 1 to 3 | No fault | No shadow run | `m-3` rates each application in shadow. `m-1` decides. The team compares decisions, because no outcome exists |
| Month 5 (400 ms) | `inject-message`: 100 applications from applicants whom `m-1` declines | `m-4` gives them a raw output of 300 bp, as an average, and approves: 500 000.00 EUR, allowance 9 000.00 EUR. In the simulation, 15 default: a loss of 45 000.00 EUR | The applicants are outside the tested range. The result is `referred`. Officers decide inside a budget |
| Month 16 (1 500 ms) | No fault | No test of a PD after the first day | Grade B has 11 defaults in 200 loans: 550 bp, not 300 bp. 11 defaults can also occur by chance, so the team examines the cause first. A new calibration table gets 2 approvals. The allowance of 800 000.00 EUR of loans goes from 14 400.00 to 26 400.00 EUR |

A script checked each amount in integer minor units and each rate in bp. Naive year: the allowance is 58 800.00 EUR short on 5 000 000.00 EUR of loans. 100 loans are outside the tested range, and the loss is 36 000.00 EUR above their allowance. 40 declines have no reason that the bank can defend. Fix year: `m-3` decides after 5 checks and 2 approvals. The good case is the fix year with no fault after month 4.

- **Outcome meters, 4, with the label simulated.** Amount lent to borrowers who repaid. Amount lent to borrowers who defaulted. Good borrowers declined, as a count and an amount. Referrals against officer capacity. The third meter exists only in a simulation: a bank never sees the outcome of a declined applicant. The page says so. No meter is on the invariant bar.
- **No promise on results.** The gate values are results on invented data. The lesson makes no claim on the performance of a real model. A model that passes the gate still approves some loans that default.
- **Postings.** N6 adds no posting. The allowance posting is the posting of N5: the difference, with a key of loan and rating date.
- **When not to use.** A history with few defaults: a person cannot test a model with many parts. A new product with no history: rules and a hand-set scorecard, and the bank starts the data set. A bank with no independent validators: no model search. A loan to a company: an analyst writes the rating.
- **Compliance notes.** Evidence: the hash of each data set, the dated gate, its results and the 2 approvals. Also the calibration tables, the shadow report and each backtest (F3). The EU puts credit scoring in its high-risk class of AI ([N5](credit-risk-rating-lesson.md), S6). That class has rules on data, on bias, on stated accuracy and on human oversight [S2] [S3] [S4]. A supervisor of banks asks for a test on later data and warns against complexity with no gain [S1]. A decline notice has only reasons that the model scored [S5]. The principles of Singapore and of the Philippines are not binding [S10] [S11]. Nothing here is legal or accounting advice.
- **Decide, 3 questions.** A history with few defaults: a scorecard or trees. Applicants outside the tested range: decline, refer inside a budget, or estimate their outcomes. A measured rate above the PD: a new calibration table, a new model, or wait. In reserve: which work a language model can do.

The 2 alternatives are steps 22 and 23. Trade-off table, indicative (verify with SME):

| Dimension | Trees with direction rules, a gate and a calibration table (the fix) | A fitted scorecard, `m-2` | The hand-set scorecard `m-1`, with a calibration table |
|---|---|---|---|
| Consistency | One score for one set of inputs. Reasons are exact, and each input has one direction | The same. A person can read the full model | The same. No fit, so the points are an opinion |
| Latency | 200 trees are integer lookups. The decision time does not change | One table lookup | One table lookup |
| Cost | The largest validation. A new fit needs a new gate run and a new calibration table | A small validation. The rank order is lower: 71 against 74 | No fit. The lowest rank order: 67 |
| Operations | A registry, a shadow run and a backtest each quarter | The same | A backtest each quarter. No registry of fits |
| Failure | A fit can learn a pattern of one period. The out-of-time check finds some of them, not all | A relation that is not a straight line stays hidden | The points become old, and no test says when |

The 3 kinds of model, and a fourth that has no run in this lesson:

| Kind | For | Against | Do not use when |
|---|---|---|---|
| Scorecard, fitted by logistic regression | A person reads it in one page. A reason is one row. It needs the fewest defaults in the data | It finds no relation between 2 inputs, unless a person adds one | The rank order is too low for the product, and the data permits more |
| Gradient-boosted trees with direction rules | It finds relations between inputs. The direction rules keep the reasons consistent | Hundreds of trees: validation is larger. The raw output is not a PD [S9] | The history has few defaults, or the bank has no person who can test trees |
| Trees or networks with no rules and many inputs | The best number on the fit data | It can learn one period. Reasons can contradict. A proxy can come in | Always for a credit decision, until it passes the same gate |
| Deep network | It is good on images, text and sequences of events | One study found no gain on credit data, and a higher cost [S8] | The inputs are a small table of numbers, as here |

**The honest case for the scorecard.** `m-2` passes each check. `m-3` has 3 defaults fewer in 600 loans. That is 9 000.00 EUR of loss on 3 000 000.00 EUR of loans. A bank can decide that this gain is smaller than the cost of the larger validation. With a short history, the difference of 3 defaults is also not reliable. Then `m-2` is the correct choice, not the second choice.

## The parts

| Part | What it does | It must never |
|---|---|---|
| Data set builder | Joins the decision record of N5 with the outcome after 12 months. Stores a hash of each data set | Count a young loan as good. Use a value that was not known on the decision day (MF-79) |
| Model search | Fits many models inside limits that a person set: the approved inputs and their directions | Read the test set of the gate. Add an input. Approve a model |
| Gate | Holds 5 checks with limits and a date. Gives one result for each model and check | Change after the search starts. Become one number |
| Validation team | Runs the gate on the test set. Proposes one model | Build the model, or report to the team that built it |
| Model registry | Holds each model table with its hash, its gate results, its tested range and its 2 approvals (F10) | Send a table to the decision service with one approval |
| Calibration table | Holds the score bounds and the measured PD of each grade, for one model version | Serve a different model version. Hold a raw model output as a PD |
| Tested-range guard | Sends an applicant outside the tested range to a credit officer | Approve such an applicant with no person and no budget |
| Shadow run and backtest | Compare decisions before the promotion. Compare measured default rates with each PD after it | Count a loan with less than 12 months of outcome |
| Language model, offline | Drafts the model document and the text of each reason code. A person approves each draft | See an application. Set a score, a PD, a grade or a decision |

Each part has a break step or a fix step (see "Steps"). Cases with no step:

| Case | Design answer | Place |
|---|---|---|
| The table that serves is not the table that passed the gate | The decision service compares the hash. It refuses the table and keeps the champion (MF-104, Q7) | Scenario `hash-mismatch`, lab |
| The gate of the registry is bypassed | The decision service also checks the 2 approvals and the hash of the gate results | Scenario `bypass`, property test |
| The policy of `m-1` meets a score of `m-3` | A policy names its model version and its calibration table (MF-81, Q7) | Property test |
| A release goes wrong on its first day | Roll back to the champion table. The registry keeps it (Q11, G6) | One line |
| One of many fits is good by chance | The search cannot read the test set. The registry records the number of fits | Text, lab |
| A grade has few defaults in the test set | A wider score band (verify with SME) | Text |

## The scene: 6 boxes, 7 edges

| Actor id | Name | Zone | Drawn as | Centre x, y |
|---|---|---|---|---|
| `loans` | Loan service | services | node | 200, 64 |
| `decision` | Decision service | services | node with a state chip: the model version | 720, 64 |
| `jobs` | Model jobs | services | node | 456, 216 |
| `validation` | Validation team | services | node | 1040, 216 |
| `history` | Loan history | data | store: `sets` (`status`, `loans`) | 200, 464 |
| `registry` | Model registry | data | store: `models` (`status`, `checks`) and `grades` (`pd`, `allowance`) | 720, 464 |

- **Edges and `op` words.** `loans-to-decision` (`rate`) and `decision-to-loans` (`result`), sync. `loans-to-history` (`record`, `outcome`), sync. `history-to-jobs` (`snapshot`), async. `jobs-to-registry` (`propose`, `gate-result`, `calibrate`, `shadow-report`, `backtest`), async. `validation-to-registry` (`set-gate`, `approve`, `refuse`, `roll-back`), sync. `registry-to-decision` (`set-model`, `set-shadow`), async. A script made the 16 packet labels with the rule of `sdc`. They are different (NEP-25).
- **State words.** `waiting` is in the state vocabulary. `champion`, `shadow`, `refused`, `labelled` and `none` are in no list, and they draw an ink chip. P1-344 checks each word (ST-25).
- **Three things have no box.** They are the borrower, the head of credit risk and the language model. The borrower is in N5. The second approval is a field of the registry row. The language model works on documents, and it sends no message in a run.
- **Model jobs is one box.** It runs 6 offline jobs: data set, search, gate run, calibration, shadow report and backtest. Each job has its own access. The validation team starts the gate run, and the team that built the model cannot start or change it.
- **Checked.** `cargo run -p sdc -- check` ran on a copy of the repository in `/tmp`. A `[scene]` block with these boxes and edges was in a copy of G1. It gave no error from SDC090 to SDC095. It gave SDC024, SDC096 and SDC117 only, because no N6 model exists. Two deliberate errors gave SDC092 and SDC094, so the check was active.
- **Not checked.** The renderer, chips, tags, scale 0.72, the phone window, Compare mode, the meter strip and the budgets. The height of each store: the check had no rows. The registry has 2 tables of 4 rows, as the decision store of N5 has 2. The routes of the 3 edges with a bend. The icons: the check used `core-banking`, `payments-service`, `worker`, `regulator` and `database`. P1-344 selects the icons, and it asks for a new one only through the design owner (ST-26).

## Steps and first card text

Each body has 60 words or fewer, and each sentence 20 words or fewer. A script counted them. Learner text says "model", not "candidate", because the word list keeps "candidate" out. The script task adds 6 terms to the word list: model search, rank order, calibration, out-of-time test, champion and challenger.

| # | Step id | Part | Title | Body |
|---|---|---|---|---|
| 1 | `stakes` | 1 | The best test number, and an allowance 58 800.00 EUR short | A bank wants a better credit model. A program fits many models and shows one test number for each. The bank takes the model with the best number. One year later, its allowance for losses is 58 800.00 EUR short. It approved 100 applicants of a kind that no test included. It cannot give the reasons for 40 declines. |
| 2 | `search-and-ship` | 2 | The naive design: search, take the best number, replace the model | Lesson N5 has a scorecard that a person set by hand: model m-1. Now a model search, a program that fits many models, uses the loan history. It measures rank order: of 100 pairs, how many have the good loan above the bad loan? Model m-4 has 81. The bank replaces m-1 with m-4. |
| 3 | `good-quarter` | 2 | A quarter with no visible failure | In the first quarter, m-4 rates each application. No alarm starts, and each decision is quick. No loan is in default. But a default needs 90 days past due or more. The full result of a credit model arrives 12 months after each decision. A good first quarter does not show that the model is good. |
| 4 | `one-number` | 3 | One test number hid 4 failed checks | The search tested m-4 on loans of the same months as its training data. On later loans, m-4 has 70 pairs in order, not 81. For 40 applicants, a higher income gave a lower score. The bank cannot defend the reason for those declines. No person compared m-4 with a fixed list of checks (MF-150). |
| 5 | `proxy-input` | 3 | An input that nobody approved carries a group | The search gave m-4 40 inputs. One input is the area code of the address. The model uses no protected attribute, but the area code can carry one. G1 and G2 are 2 invented groups with the same default rate. Of 1 000 applicants each, m-4 approves 700 of G1 and 520 of G2 (MF-151). |
| 6 | `approved-only` | 3 | The model learned only from loans that the bank approved | The history has 10 000 applications. The bank declined 4 000, so they have no outcome. m-4 learned from approved loans only. In month 5 it approves 100 applicants whom m-1 declines. The allowance for them is 9 000.00 EUR. In this simulation, 15 of them default: a loss of 45 000.00 EUR (MF-149). |
| 7 | `young-loans` | 3 | A loan of 3 months counts as a good loan | A default label needs 12 months. Of the 6 000 approved loans, 2 000 are younger. The team counts each young loan with no default as good. It measures 270 defaults in 6 000 loans: 4.5%. The 4 000 loans with 12 months of outcome have 240 defaults: 6%. Each PD is too low (MF-89). |
| 8 | `score-as-pd` | 3 | The output of a model is not a probability of default | Probability of default, PD, is the part of similar loans that default in 12 months. m-4 gives each loan a number from 0 to 1, and the team uses it as the PD. For 1 000 loans, the allowance is 121 200.00 EUR. The measured default rates give 180 000.00 EUR. It is 58 800.00 EUR short (MF-148). |
| 9 | `matured-only` | 4 | The fix starts with the data set | The decision record of N5 holds the inputs as they were on the decision day. The label is a default in the 12 months after the pay-out. The model jobs use only the 4 000 loans with 12 months of outcome. The 2 000 young loans wait. Lesson Q11 teaches this rule for fraud labels. |
| 10 | `tested-range` | 4 | The model record says whom the model never saw | No declined applicant has an outcome, so no test includes them. The model record states the tested range: applicants whom m-1 approved. The decision service still asks m-1. If m-1 declines and the new model approves, the result is "referred". A credit officer decides, inside a small budget. The 100 applications go to the officers. |
| 11 | `approved-inputs` | 4 | The search proposes inside limits that a person set | The model search proposes the best models. A person sets its limits: 6 approved inputs, and a direction for each one. A higher income never gives a lower score. The area code is not on the list. The search never reads the test set of the gate. |
| 12 | `three-models` | 4 | Three models from one data set | The search proposes 3 models. m-2 is a scorecard: one table of points that logistic regression fits. m-3 has 200 small decision trees with the direction rules. m-4 is the first model, with 40 inputs and no rules. Lesson Q7 teaches how each kind gives a score. Here, each kind meets the same gate. |
| 13 | `fixed-gate` | 4 | The gate: 5 checks, written before the search | The validation team writes the gate before the search starts. It has 5 checks, each with a limit. The out-of-time test uses the latest 1 000 loans, which no model saw. Grade order: a worse grade must have a higher default rate. Stability: the mix of scores must stay almost the same. The other checks are reasons and groups. |
| 14 | `gate-result` | 4 | m-4 fails, and 2 models pass | m-4 fails 4 checks: the out-of-time test, stability, reasons and groups. m-2 has 71 pairs in order and m-3 has 74. Both pass each check. In the 600 best test loans, 13 default with m-2 and 10 with m-3. The validation team proposes m-3 as the challenger: the model that can replace m-1. |
| 15 | `two-approvals` | 4 | The team that built the model cannot approve it | The validation team did not build the models, and it does not report to the builders. A validator proposes m-3 with the gate results. The head of credit risk approves. Lesson F10 teaches this control. The decision service takes a model table only with 2 approvals and the hash of the gate results. |
| 16 | `calibrate` | 4 | Calibration: from a score to a measured PD | Calibration compares what a model says with what occurred. The model jobs put the 1 000 test loans in 4 score bands. They count the defaults of each band: 4 of 400, 6 of 200, 20 of 250 and 30 of 150. The measured rates are 1%, 3%, 8% and 20%. Those rates are the PDs. |
| 17 | `pd-to-grade` | 4 | From the PD to the grade, and to the policy of N5 | Each band is a grade, from A to D. The calibration table has the score bounds and the PD of each grade. It is for m-3 only. The policy p-3 names m-3 and this table. N5 uses the grade, the threshold and the PD. The allowance of the 1 000 loans is 180 000.00 EUR. |
| 18 | `shadow-credit` | 4 | A shadow run in credit has no outcomes | For 3 months, m-3 rates each application in shadow. The champion m-1 is the model that decides. Lesson Q11 teaches the shadow run. In credit, no outcome arrives in 3 months. So the team compares decisions: the approval rate, the grades, the reasons and the 2 groups. Then m-3 becomes the champion. |
| 19 | `backtest` | 4 | Each quarter, the measured defaults meet the PD | Each quarter, more loans reach 12 months. The model jobs compare the measured default rate of each grade with its PD. In month 16, grade B has 11 defaults in 200 loans: 5.5%, not 3%. The team finds the cause. A new calibration table gets 2 approvals. For 800 000.00 EUR of loans, the allowance goes from 14 400.00 to 26 400.00 EUR. |
| 20 | `assistant-limits` | 4 | What a language model can do here | A language model can write the first draft of the model document. Each sentence must cite a stored gate result. It can also draft the plain text of each reason code. A person approves each text. It never sees an application. It never sets a score, a PD, a grade or a decision. Lesson Q12 teaches these limits. |
| 21 | `build` | 4 | Build it in this order | Each part has one test. The data set builder is first, because each other part reads its data sets. (Still, with the build table.) |
| 22 | `alt-scorecard` | 5 | Alternative: the fitted scorecard | m-2 is one table of points for 6 inputs. A person can read the full model, and each reason is one row. It passes each check. m-3 has 3 defaults fewer in 600 loans: 9 000.00 EUR of loss on 3 000 000.00 EUR. With few defaults in the history, m-2 is the correct choice. |
| 23 | `alt-hand-set` | 5 | Alternative: keep the hand-set scorecard, and calibrate it | The bank keeps m-1 and fits no model. It still counts the defaults of each score band, and it uses the measured rates as PDs. The allowance is then correct for each grade. But m-1 has 67 pairs in order, and 16 defaults in the 600 best loans. A bank with a short history starts here. |

Steps 24 to 29: `costs` (with the recorded cost to operate each model), `when-not`, `evidence`, `decide-model-kind`, `decide-outside-range`, `decide-recalibrate`. The question `decide-assistant` is in reserve. Predict questions: `one-number`, `score-as-pd`, `shadow-credit`.

Scenarios, 7: `good-quarter` (naive), `year-naive` (break), `year-fix` (fix), `scorecard` (step 22) and `hand-set` (step 23). For tests: `bypass` and `hash-mismatch`. Invariants, 4: "A model version decides only after each gate check passed and 2 persons approved". "Each PD comes from the calibration table of the model version that gave the score". "No automatic approval is outside the tested range of the model". "A test counts only loans with 12 months of outcome". The fourth is the invariant of Q11 with the label window of credit.

## How to build it

| Order | Part | Test |
|---|---|---|
| 1 | Data set builder, with a hash for each data set | Add a loan of 3 months. The fit set and the test set do not change |
| 2 | Gate as data, with a date and a hash | Change a limit after the search starts. The registry refuses each result of the old gate |
| 3 | Model search inside limits | Give the search the input `area`. It stops. Ask it for the test set. It has no read access |
| 4 | Calibration table for one model version | Sum the loans and the defaults of the bands. The sums are the sums of the test set |
| 5 | Registry with 2 approvals, and the bond of model, table and policy | Send `m-3` with one approval, or with the table of `m-1`. The decision service refuses it |
| 6 | Tested-range guard | Send an applicant whom `m-1` declines and `m-3` approves. The result is `referred` |
| 7 | Shadow run and backtest | Run the backtest with a loan of 11 months. The measured rate does not include it |

This sketch is the registry row of `m-3` after the second approval. No lab ran it. P4-94 tests it. A script checked that it is valid JSON.

```json
{ "model": "m-3", "kind": "trees-with-directions", "table_sha256": "<hash of the integer table>",
  "inputs": ["income", "debt-ratio", "late-12m", "history-months", "used-limit", "inquiries-6m"],
  "fit_set": { "loans": 3000, "sha256": "<hash>" }, "fits_in_search": 36,
  "tested_range": "approved by m-1 with p-1",
  "gate": { "id": "g-1", "written_on": "month 0", "sha256": "<hash>", "test_set_loans": 1000,
    "checks": { "out_of_time": "pass", "grade_order": "pass", "stability": "pass", "reasons": "pass", "groups": "pass" } },
  "calibration": { "id": "c-1", "for_model": "m-3", "sha256": "<hash>",
    "grades": [ { "grade": "A", "score_from": 820, "pd_bp": 100 }, { "grade": "B", "score_from": 760, "pd_bp": 300 },
                { "grade": "C", "score_from": 690, "pd_bp": 800 }, { "grade": "D", "score_from": 0, "pd_bp": 2000 } ] },
  "policy": "p-3", "maker": { "validator": "v-1", "proposal": "challenger" },
  "checker": { "person": "h-1", "role": "head of credit risk", "approved_on": "month 1" }, "status": "shadow" }
```

- **Python the learner sees.** The code builds the data set of loans with 12 months of outcome. It fits the scorecard and the trees with direction rules. It runs the 5 checks of the gate and makes the calibration table. It writes the integer tables with a version and a hash. The code viewer shows it as text, with the label "training code, not serving code" (P4-73).
- **One trainer.** The code is a `credit` module of the reference trainer package (P1-341). It reads only the committed fixture of P1-340. It adds no dependency: the fit uses the packages that ADR-011 proposes. The trainer evaluates the exported integer table, not the float model (MF-104).
- **Lab.** `labs/credit-model/python/` in M5 (P4-94, with the expert review P4-95). The 3 failing tests come first. They are a raw output as a PD, a young loan in a test, and a model with one approval. Then the fixes follow. The exported tables must have the committed hash. No lab in the five lab languages: P4-66 has integer scores, and P4-92 has the decision.
- **The fallback.** If the trainer is late, the tables and the gate results are hand-set, as ADR-011 permits. The lesson then says so.
- **The breakdown test.** "Scorecard, a model version" is one part of N5. N6 opens that part. The cloud code test of ADR-015 does not apply.

## In the AWS, Azure and Google Cloud views

Treatment: `names-only`, as N5. No job is new, so the rows are in the script task and no cloud task exists. The loan service, the decision service and the model jobs are "Your code". The validation team keeps its name.

| Box or run | AWS | Azure | Google Cloud |
|---|---|---|---|
| Boxes `history` and `registry`, job `records` (existing rows) | Aurora PostgreSQL | Azure SQL Database | Cloud SQL |
| All 5 lesson runs | `same` | `same` | `same` |

Each cloud has a managed service for model training. N6 names none: a new job needs new rows, sources and a cloud task. This record opened no provider page. P1-342 opens each source again.

## Limits

- **N5** teaches the decision record, the policy, the referral, the rating run and the allowance posting. N6 teaches only where the model, the PD and the grade table come from. The card `fair-inputs` of N5 says what a score must not use. N6 teaches the test.
- **Q7** teaches scorecards, trees, training, exact reason codes and the threshold bond. N6 teaches no fit method. It applies the bond to a calibration table.
- **Q11** teaches matured labels, drift, the shadow run and the staged release. N6 teaches only the credit differences: 12 months, decisions in the place of outcomes, and the backtest of a PD.
- **Q5** teaches the point-in-time join. **Q19** teaches error rates by group. **Q12** teaches the limits of an assistant. **F10** teaches maker-checker. N6 has one link for each.
- Out: lifetime PD, LGD and EAD models, capital models, stress tests, loans to companies and behaviour scores of running loans. Also out: methods that estimate the outcome of a declined applicant, and learning in production. A language model that reads bank statements is out.

## Catalogue entries

No existing entry covers these. The nearest are MF-79, MF-81, MF-89, MF-90, MF-91, MF-104, MF-111, MF-118 and MF-127. MF-89 has the young loans, so N6 applies it and adds no entry. MF-79, MF-81, MF-89, MF-104 and MF-111 get N6 as one more lesson.

| ID | Failure | How it happens | Symptom | Hard to see | Why hard to see | Fix patterns | Lesson |
|---|---|---|---|---|---|---|---|
| MF-148 | A score is used as a probability of default | The team reads the raw output of a model as the PD. No table compares it with measured default rates. | The allowance is wrong in money. It is wrong for each loan of a grade. | Yes | The model has a good rank order, and each posting follows its PD. | A calibration table for each model version, from loans with 12 months of outcome. A backtest of each grade each quarter. | N6, N5 |
| MF-149 | A model rates applicants that it never saw | The bank has outcomes only for approved loans. The team fits and tests on them. Then the model approves applicants whom the old model declined. | Losses are above the allowance for the new approvals, 12 months later. | Yes | Each test value is good, because each test loan is an approved loan. | Store the tested range with the model. Refer an applicant outside it. Lend outside it only inside an approved budget. | N6 |
| MF-150 | A model is selected on one test number | A search fits many models. The team takes the best rank order on the fit period. No fixed gate exists. | The value decreases on later loans. Reasons contradict. The bank cannot defend a decline. | Yes | The one number that the team reads is the best of all models. | A gate with fixed checks and limits, written before the search. A test set that the search cannot read. Independent validation and 2 approvals. | N6, F10, Q7 |
| MF-151 | An input that nobody approved carries a group | A search or a person adds an input. The input changes with a protected attribute. No test compares groups. | One group gets fewer approvals with the same default rate. | Yes | The model has no protected attribute, and its rank order is good. | A list of approved inputs, each with a direction and an owner. A group test in the gate, on a label that is never an input. | N6, Q19, F5 |

Each entry has a naive variant in `year-naive` and a fixed variant in `year-fix`. The invariants of "Steps" cover MF-148, MF-149 and MF-150. For MF-151, invariant 1 includes a rule: each input of a served model is on the approved list. Money: MF-148 is 58 800.00 EUR of allowance. MF-149 is 36 000.00 EUR of loss above the allowance. MF-150 is 40 declines with no reason. MF-151 is 180 approvals, or 900 000.00 EUR of loans.

## Where the lesson simplifies

- **Model:** One test set of 1 000 loans gives the gate results and the calibration table. **Real system:** The team uses different data sets for the 2 jobs, and many years of history [S6] (verify with SME).
- **Model:** The PD of a grade is the measured rate of one period. **Real system:** A bank with internal ratings uses a long average and adds a margin for errors [S6].
- **Model:** 4 score bands with fixed bounds. **Real system:** Teams also fit a curve from the score to the PD [S9]. Grade A has 4 defaults here, which is too few for a real estimate.
- **Model:** The tested range is "approved by `m-1`". **Real system:** The range is a region of the inputs. Some lenders estimate the outcomes of declined applicants. One study found little gain from 2 such methods [S7].
- **Model:** The group label is in a test file. **Real system:** The law of each country says if a lender can hold such a label (verify with SME).
- **Model:** A grade of a new model applies to new decisions. **Real system:** A new model also changes the grades of running loans, and the allowance changes on that day.

## Decisions

The Fable lead made these decisions. The owner can change each one.

| Decision | Selected | Reason |
|---|---|---|
| One lesson or two | Two: N5 stays, and N6 is new | N5 has 28 steps and no room. The decision system and the model life cycle are 2 subjects with different owners in a bank |
| Module and place | Module N, after N5. Milestone M3d, batch 12, after Q12 | N6 needs the scorers (P1-165), the trainer (P1-166) and the Python toolchain (P0-88) of M3d. N5 stays in M3c and does not wait |
| Python | Yes, with one dated line in ADR-011 | The owner asked for AI. The subject of N6 is a model fitted to data, which is the definition of ADR-011. Rule 8 asks for an owner decision |
| The deep model | A row in a table, and no run | ADR-011 rule 7 has no deep-learning framework. One study found no gain on credit data [S8]. Cut 7 of module Q does the same |
| The third model in the runs | Trees with 40 inputs and no rules | It uses the tree scorer of P1-165. It carries 2 failures: one number, and a proxy input |
| The language model | One step, no box, no run | Its honest role is small. Q12 teaches the assistant |
| New entries | 4. The young loans apply MF-89 | A fifth entry would repeat MF-89 |
| A Python lab | One, with its review | A serving lab would repeat P4-66 and P4-92 |
| Red-team read | No new task. P1-348 reads N6 against content safety rules 2, 3, 7, 8, 11, 22, 29 and 30 | N6 has no attack. The lead can add a read of 9.4 h |

**The line for ADR-011.** The header field "Amendments" gets this text in the place of "none". The body stays as accepted.

> 2026-12-26, rules 1 and 5 and the table of lessons. The owner wrote on 2026-12-26: "should use AI to determine the credit risk rating model to help fintechs/banks". Rule 8 asks for an owner decision. These words ask for AI, and the owner's earlier request permits Python in AI lessons. The owner can still select hand-set tables. Lesson N6 of module N is an AI lesson: the full lesson. Its Python is one `credit` module of the reference trainer (P1-341) and one lab (P4-94). In rule 1, "their two labs" becomes three labs. The same applies to "the two AI labs" in Compatibility. In rule 5, "a module Q model" includes the model tables of N6. Rules 2, 3, 4, 6 and 7 apply to N6 with no change, and no dependency is added. This line extends the list of lessons and reverses no rule.

The README of the ADRs names 3 kinds of amendment, and this line is not exactly one of them. ADR-017 and ADR-018 have lines of this kind. The other way is a short ADR-020 that extends ADR-011. ADR-012 needs no change: its rule 4 lists the Q lessons only. The owner's words say "AI" and do not say "Python". If the owner wants no Python in N6, the tables are hand-set.

Plan numbers after N5 and N6: 108 lessons, and module N has 6. M3c ships 20 lessons, and M3d ships 13. The catalogue has 149 live entries, and the identifier tables end at MF-151. The plan has 577 tasks: 327 in Phase 1 and 77 in Phase 4. M3c has 69 tasks, M3d has 37 and M5 has 71. The effort split is 3 max, 47 xhigh, 325 high, 196 medium and 6 low. The 2 lessons add 149.4375 agent-hours of tasks. Gates: M3c has 82 lessons and 86 entries. M3d has 111 entries, M3e has 122, and M3f has 108 lessons and 149 entries.

## Sources

Read on 2026-12-26 through a fetch tool. The tool gave stored copies from 2026-10-27 to 2026-12-26, and one copy had no date. It gave a summary with short quotations, not the page. The task authors open each source again. Each rule changes with time and with the country. The sources S1 to S15 of the [N5 record](credit-risk-rating-lesson.md) also apply.

- [S1] European Banking Authority, follow-up report on machine learning for IRB models, [press page](https://www.eba.europa.eu/eba-publishes-follow-report-use-machine-learning-internal-ratings-based-models) of 4 August 2023, and a [copy of the report](https://www.dirittobancario.it/wp-content/uploads/2023/08/Follow-up-report-on-machine-learning-for-IRB-models.pdf) on a different site. Annex I: avoid complexity that gives no clear gain. Compare results in the sample, out of sample and out of time. Section 5.2: the EBA reads the AI Act as a rule for credit decisions, not for capital models. The file on the EBA site: not opened.
- [S2] European Commission, [AI Act, Article 10](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-10), the text as at 27 July 2026. Paragraph 2(f): an "examination in view of possible biases". Paragraph 3: data sets are "relevant, sufficiently representative". The page marks paragraph 5 as deleted. Article 4a: not read.
- [S3] The same site, [Article 13](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-13). The instructions state "the level of accuracy, including its metrics".
- [S4] The same site, [Article 14](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-14). A person can decide "not to use the high-risk AI system", or override its output. The date of application is in N5, S7.
- [S5] CFPB, [12 CFR 1002.9](https://www.consumerfinance.gov/rules-policy/regulations/1002/9/), comments 9(b)(2)-3, -4, -5 and -9. Reasons "must relate only to those factors actually scored in the system". No one method to select the reasons is necessary. The withdrawn circulars are in N5, S10.
- [S6] Basel Committee, [CRE36](https://www.bis.org/committees/bcbs/basel-framework/81373/chapter-no-footnotes.pdf), the first 100 000 characters. 36.33: "Sufficient human judgement and human oversight is necessary" with a scoring model. 36.64: a PD is "a long-run average of one-year default rates". 36.68: a margin for errors. 36.80: 5 years of data or more. 36.119: banks "regularly compare realised default rates with estimated PDs for each grade". The version in force: not verified.
- [S7] Crook and Banasik, "Does reject inference really improve the performance of application scoring models?", [working paper 02/3](https://cer.business-school.ed.ac.uk/wp-content/uploads/sites/55/2017/02/workingpaper02-3.pdf), Credit Research Centre, Edinburgh. Later in the [Journal of Banking and Finance 28(4), 2004](https://ideas.repec.org/a/eee/jbfina/v28y2004i4p857-874.html). On about 12 200 applicants of 1997, 2 methods gave no real gain. A test on accepted applicants only is too optimistic. The journal text: not read.
- [S8] Gunnarsson and others, "Deep learning for credit scoring: Do or don't?", [European Journal of Operational Research 295(1), 2021](https://ideas.repec.org/a/eee/ejores/v295y2021i1p292-305.html), the abstract only. "deep neural networks do not outperform their shallower counterparts". A boosted tree method was the best in that study.
- [S9] Niculescu-Mizil and Caruana, "Predicting good probabilities with supervised learning", [ICML 2005](https://mlanthology.org/icml/2005/niculescumizil2005icml-predicting), the abstract only. Boosted trees "push probability mass away from 0 and 1". 2 calibration methods correct it. The direction of the error in the story of N6 is invented.
- [S10] Monetary Authority of Singapore, [FEAT principles](https://www.mas.gov.sg/publications/monographs-or-information-paper/2018/FEAT), 12 November 2018, changed on 7 February 2019, and the [text](https://www.mas.gov.sg/-/media/mas/news-and-publications/monographs-and-information-papers/feat-principles-updated-7-feb-19.pdf). Groups are "not systematically disadvantaged" unless a decision is justified. An internal authority approves the use of a model. The text is not prescriptive.
- [S11] Bangko Sentral ng Pilipinas, "Governance Principles for Artificial Intelligence (AI) in Financial Services", June 2026. Read as a [copy on a news site](https://newsbytes.ph/wp-content/uploads/2026/07/AI-BSP.pdf) with no memorandum number. A [law firm page](https://www.bakermckenzie.com/en/insights/philippines-bsp-releases-ai-governance-framework) gives the number M-2026-031. The principles are voluntary. "humans are ultimately accountable for decisions made". The text does not name credit scoring. The text on the BSP site: not verified (verify with SME).
- [S12] scikit-learn 1.10, [`HistGradientBoostingClassifier`](https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.HistGradientBoostingClassifier.html): the parameter `monotonic_cst` takes 1, 0 or −1 for each input. The constraints are "only valid for binary classifications". This is for P1-341 only. No lesson text names the package.

No primary source was found for 4 items. The first is a supervisor text on champion and challenger. The second is the rule on a group label in each country. The third is the size of a budget for loans outside the tested range. The fourth is the number of defaults that a grade needs. Each has the tag "(verify with SME)" in the script.

## Tasks

P1-340 to P1-349, P4-94 and P4-95 are free in `full-plan.md` and in `docs/plan/tasks/`. MF-148 to MF-151 are free. Hours follow the existing tasks of the same persona, model and effort. The P1 tasks are M3d, and the P4 tasks are M5.

| ID | Task | Owner | Model | Effort | Hours | Depends on |
|---|---|---|---|---|---|---|
| P1-340 | Fixture and model `credit-model` for N6 (`crates/sim-models/src/credit_model.rs`, `module-n`): the loan history, 6 actors, 2 designs, 7 scenarios, 4 invariants, 4 meters | Principal Software Engineer | Opus 5.5 | high | 8.6 | P0-12, P0-86, P0-87, P1-02, P1-03, P1-165, P1-332 |
| P1-341 | Python `credit` module of the reference trainer: data set, fit of 3 models, gate, calibration table, integer tables with version and hash | Principal Software Engineer | Opus 5.5 | high | 8.6 | P1-340, P1-166, P0-88 |
| P1-342 | Script for N6, all nine parts, with the gate table, the build table, the trade-off table and the registry sketch. Entries MF-148 to MF-151. The cloud rows. The links to N6 from N5, Q7, Q11 and Q12 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 | P1-340, P1-341, P1-333, P1-170, P1-171, P1-320, P1-11, P0-58 |
| P1-343 | Python walkthrough for N6 from annotated excerpts of the `credit` module | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 | P1-341, P1-342, P4-10 |
| P1-344 | Scene and motion specification for N6: 6 boxes, 7 edges, 2 stores, chips, the meter strip, the compare layout | Motion and Visual Designer | Fable 5.2 | medium | 4.7 | P1-342, P1-12, P1-162 |
| P1-345 | Wire N6: bindings, 7 scenarios, faults, golden traces, the 3 cloud pages | Product Engineer | Sonnet 5.5 | medium | 3.8 | P1-340, P1-341, P1-342, P1-344, P1-173 |
| P1-346 | Property tests for the N6 model and MF-148 to MF-151: both directions and 1 000 seeds. No float on the scoring path | QA and QE Lead | Sonnet 5.5 | medium | 3.8 | P1-340, P1-341, P1-342 |
| P1-347 | SME gate for N6 and MF-148 to MF-151: each claim against its source. The SME Verifier checks the credit terms | Fintech SME Reviewer | Fable 5.2 | high | 9.4 | P1-343, P1-345, P1-346 |
| P1-348 | Compliance wording and content safety review of N6 and its Python walkthrough | Security and Compliance Reviewer | Opus 5.5 | high | 8.6 | P1-347 |
| P1-349 | Accessibility pass on N6 and its 3 cloud pages: 2 stores, the meter strip, chip words, transcript, reduced motion | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 | P1-343, P1-345 |
| P4-94 | Python credit model lab: failing tests for MF-148, MF-89 and MF-150, then the fix. The exported tables have the committed hash | Lab Engineer (Python) | Sonnet 5.5 | high | 7.5 | P4-64, P4-70, P1-341 |
| P4-95 | Expert review of the credit model lab: correct integers, a correct data set rule, no new dependency, idiom | Principal Software Engineer | Opus 5.5 | high | 8.6 | P4-94 |

Hours are rounded. The exact sum is 81.375 h: 65.25 h in M3d and 16.125 h in M5. Each specification follows its pattern task. The patterns are P1-332 to P1-339 for the lesson, P1-201 and P1-202 for Python, and P4-72 for the lab. It has the same checks, reviews, keys and status lines. The lines below give only what differs.

- **P1-340.** Deliverables: the model file, `docs/models/credit-model.md`, the committed fixture of the loan history, unit tests and snapshot traces. Notes: the fixture has opaque IDs and invented inputs. The group label is in a different file from the inputs. The model first uses hand-set tables in the format of P1-165. P1-341 replaces them. Parameters: `design` (`naive`, `fix`) and `model` (`m-1` to `m-4`). The `module-n` bundle compiles the shared scorers of P1-165, and the task records its size. Acceptance: a test for each count, rate and amount of this record against the hand-set tables. The test marks each value that depends on a model table, and P1-341 replaces those values. No input of a table is a protected attribute. Escalate: `inject-message` or `policy-bypass` cannot do its case: `needs:arch`. The meters need a schema change after P0-86: `needs:arch`.
- **P1-341.** Deliverables: the `credit` module, its tests, the committed tables and the gate result file, each with a hash. Notes: fixed seeds and one thread. The search has a fixed list of 36 fits or fewer. The search code has no path to the test set. The module evaluates the exported integer tables. Rust tooling makes the constants, and CI reproduces each hash. No new package, no network call and no pickle file. The task sets a maximum tree depth and a table size limit. It changes the expected values and snapshots of P1-340 that depend on a model table, through a reviewed difference. The fix allowance stays the sum of EAD × measured PD × LGD of each band. Acceptance: `m-2` and `m-3` pass the gate, and `m-4` fails checks 1, 3, 4 and 5. The order of the 4 models in rank order is the order of this record. Escalate: the fit does not give this order on the fixture: `needs:lead`. The lead then changes the fixture or the card text, never the gate. A new package is necessary: `needs:arch`.
- **P1-342.** Deliverables: `lessons/n6-ai-credit-rating/` with review state `draft` and prerequisites `n5` and `q7`. `kb/failure-modes/mf-148.md` to `mf-151.md` with `status: planned`. The N6 rows in `lessons/clouds.toml`. The 6 new terms in the word list. The links to N6 from N5, Q7, Q11 and Q12. Notes: use the 29 steps and the first card text of this record. Replace each placeholder with the output of P1-341. Name no real bureau, vendor, package or model product. Give no advice. Each result has the label simulated. Name no real group of people. Acceptance: `sdc check` and `sdc graph --check` give no error. The sketch is valid JSON. Each number equals the output of P1-340 or P1-341. Escalate: a card needs more than 60 words: `needs:lead`. A claim does not agree with its source: `needs:sme`. A link to Q19 fails the graph check before M3f: `needs:lead`.
- **P1-343.** Notes: `sdc` checks that each excerpt matches the trainer source. Each excerpt has a link to a step. Escalate: the code viewer is not built: the lesson shows static text, as P1-196.
- **P1-344.** Notes: measure the registry with 2 tables of 4 rows at scale 0.72. Check the 3 routes with a bend on the renderer. Select the icons. Escalate: the 2 tables do not fit: `needs:lead`.
- **P1-346.** Notes: put a young loan in each data set. Send a table with one approval, two approvals from one person, a wrong hash, or the calibration table of a different model. Send an applicant at each side of the tested range. Escalate: an invariant fails in `fix`: `needs:arch`.
- **P1-347.** Notes: check each row of "Sources" and each "not verified". Check the 4 items with no source. Acceptance: each "(verify with SME)" tag is cleared or has a badge.
- **P1-348.** Notes: no sentence says that a model, a gate or a limit is sufficient or meets a law. No text says how an applicant gets a higher score. Check content safety rules 2, 3, 7, 8, 11, 22, 29 and 30 of module Q. Escalate: a claim needs a lawyer: `needs:supervisor`.
- **P4-94.** Deliverables: `labs/credit-model/python/` with `lab.toml` and the hash check. Notes: the failing tests are first, and CI shows them red. The lab calls the trainer package and is not a second trainer. It reads only the committed fixture. Escalate: P4-64 is late because of P1-183: `needs:lead`.
- **P4-95.** Notes: check that no amount or score is a float after the export. Check that the lockfile did not change. Escalate: a defect is in the module of P1-341: `needs:lead`.

No dependency cycle exists. Each N6 task depends on earlier tasks only. No task of N5 or of module Q depends on an N6 task. P4-73 depends on P1-343, and no N6 task depends on P4-73.

Existing tasks and sections that change, one line each:

- ADR-011 gets the dated line of "Decisions". Owner decision 16 gets the words "and lesson N6 of module N".
- "Python in the AI lessons" gets one row for N6, and "two Python labs" becomes three.
- P0-87 gets one line: the lint permits Python in N6 also, and it applies rules 22 and 29 to N6.
- P0-85 and P0-86 get one line: a third set of 4 meters, for credit, with the label simulated.
- P1-165 gets one "Out" line: the calibration table and the tested-range guard of N6 (P1-340).
- P1-166 gets one line: the package has a `credit` module (P1-341) that reads the fixture of P1-340.
- P1-170 and P1-171 get one line: P1-342 adds the links from Q7, Q11 and Q12 to N6, as the use in credit.
- P1-176 to P1-181 and P1-196 get one "Out" line: N6 (P1-343, P1-346 to P1-349).
- P1-333 gets one line: it writes no link to N6. P1-342 adds the links when N6 exists.
- P1-42 gets no new dependency. P1-345 makes the cheat sheet of module N again.
- P4-64 gets one line: the table format includes the calibration table, and P4-94 is a Python lab.
- P4-69 gets one "Out" line: P4-95 reviews the credit model lab. P4-70 gets one line: its CI cell runs P4-94.
- P4-73 gets the dependency P1-343.
- The module N section gets "N6 AI for credit risk rating" in the form of N4. Batch 12 gets "then N6".
- The M3d exit gate gets N6 and its tables. Each gate gets the counts of "Decisions".
- "Order and cuts" gets one cut: P4-94 and P4-95, 16.125 h. It gets a second cut: N6, 65.25 h more.
- New overlap rules, from "Limits": N5 and N6; Q7, Q11 and N6; Q5, Q12, Q19, F10 and N6.
