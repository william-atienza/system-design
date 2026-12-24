# Lesson G7, how to design reconciliation: design record (2026-12-24)

The owner asked on 2026-12-24: "should Reconciliation has it's own "how-to-design"? I believe i real Payment/Accounting floor, there's so much to it like it considers the holidays when triggering the reconciliation, creating statements file and sending/routing to bank, etc..". The Fable lead proposed one lesson with the parts as boxes, and the owner said: "add in the plan". This page holds the design, its limits and the source of each fact. No SME has checked it. No build work starts until the owner says continue.

## In short

| Item | Value |
|---|---|
| ID and title | G7 How to design reconciliation: runs, files, breaks and routing |
| Module and kind | G. Operations; `design`, all nine parts; 27 steps, 12 minutes |
| Prerequisites | G1 (matching and breaks), D6 (business date and cut-off) |
| Question for the learner | Which parts does a reconciliation design need, and what must each part record? |
| Scene | 7 boxes and 6 edges (limit: 9 and 12). No renderer change |
| Failures | New: MF-135 to MF-138. Applied: MF-06, MF-40, MF-41, MF-64 |
| Milestone | M3c, batch 11, after N3. One lesson, not two: the scene and each card fit the limits |
| Tasks | P1-294 to P1-301 (43.1 h), lab P4-88 and P4-89 (16.1 h): 59.1 agent-hours. P1-294 is first. It needs the calendar of the N3 model (P1-129) and the file replay fault (P0-60) |

**The main point.** G1 teaches how to match lines. G7 teaches the design around the matcher. Each part records what must come. The scheduler records a run for each bank business day. The intake records the next statement number. The break queue records an owner. File out records the id of each file. Then a thing that does not come is visible. A timer knows when it ran. It does not know what it missed.

**The counts.** The step `four-parts` names 4 parts. The scene has 5 boxes that are not banks, because the calendar is data and has its own box. The build table has 6 rows, because it also has the route table and the break queue.

## The story

A payment firm is in country A. Its account is at Bank B, in country B. Each bank business day, Bank B sends a **statement**. It has the lines of the day, an opening balance and a closing balance. The firm matches the lines (G1). Then it sends a **payment file** to pay the merchants whose money the statement confirms. Bank B sends a **receipt** for each file. All dates and names are invented.

| Day | Calendar | Event | Time (1 day = 1 000 ms; Monday 3 starts at 0) |
|---|---|---|---|
| Tuesday 4 | Open in A and B | Bank B books 3 lines. One is a debit of 1 250.00 EUR that has no posting | 1 625 ms (15:00) |
| Wednesday 5 | **Holiday in country B only** | Fault 1: statement 18 (for Tuesday) is lost. Run for Tuesday: opens 06:00, deadline 12:00 | 2 125, 2 250, 2 500 ms |
| Thursday 6 | Open in A and B | Fault 2: Bank B sends statement 17 a second time. No statement is due, because Wednesday was a holiday | 3 125 ms (03:00) |
| Friday 7 | Open in A and B | Statement 19 (for Thursday) arrives. Fault 3: the receipt of the payment file of 31 400.00 EUR is lost | 4 125 ms; receipt deadline 3 hours |

| Statement | Opening | Lines | Count, sum | Closing |
|---|---|---|---|---|
| 17 (Monday) | 50 000.00 | + 40 000.00 | 1, 40 000.00 | 90 000.00 |
| 18 (Tuesday) | 90 000.00 | − 40 000.00 (payment file of Monday), + 48 600.00, − 1 250.00 | 3, 89 850.00 | 97 350.00 |
| 19 (Thursday), fix | 97 350.00 | + 31 400.00 | 1, 31 400.00 | 128 750.00 |

| Part | Content |
|---|---|
| 1. Stakes | "The receipt of one payment file was lost. A job sent the file again, and the bank paid 31 400.00 EUR twice. In the same week, a lost statement hid a debit of 1 250.00 EUR." |
| 2. Naive design | A job on a timer, each day at 06:00. It reads each file that arrived, matches the lines and sends a payment file. No calendar, no file register, a new file id for each send. |
| 3. Break it | Fault 1: the job gets no new statement on Wednesday (lost file) and on Thursday (holiday). It shows no error. It cannot tell the 2 days apart. 1 250.00 EUR stays hidden. The merchants of Tuesday get no payout: 48 600.00 EUR. Fault 2: the matcher records a false break, and suspense shows 40 000.00 EUR that the bank did not pay. Fault 3: a second file with a new id, and 31 400.00 EUR paid twice. |
| 4. The fix | The parts of the table below, under the same 3 faults. Result: an alert after 6 hours, and one rejected copy. One break of 1 250.00 EUR has an owner. Bank B pays 31 400.00 EUR one time. |
| 5. Alternatives | (a) A report each 6 hours: the debit is seen on Tuesday at 18:00, 63 hours earlier. (b) Pay at the deadline, with no statement. 48 600.00 EUR is paid 2 days earlier, and nothing confirms it for 2 days. |
| 6. Trade-off table | The fix and the 2 alternatives, in the 5 rows of the lesson anatomy. |
| 7. When not to use | An API with a cursor and a balance gives the sequence: no file intake. Many banks and formats: buy the matcher. To stop a second payment before it leaves: B1 and I5, not this design. |
| 8. Compliance notes | Evidence: the run register, the file register, the history of each break, the write-off with 2 persons. A file has payee data: a wrong route is a disclosure (F5). Each practice claim has the tag "(verify with SME)". |
| 9. Decide | 4 questions. Catch-up order after 2 days down. Wait, or pay at the deadline. Send again with the same id or a new id. A write-off by one person. In reserve: build or buy for 12 banks. |

Trade-off table, indicative (verify with SME):

| Dimension | Runs from the calendar (the fix) | Report each 6 hours | Pay at the deadline |
|---|---|---|---|
| Consistency | Each bank day has a run or a reason | Finds a difference earlier, but a line can change | Pays money that no statement confirms |
| Latency | A lost file is known in 6 hours. Payouts wait for it | The debit is known 63 hours earlier | Payouts are on time |
| Cost | A calendar and 2 registers to keep | 4 files a day to read, not 1 | A loss limit to agree |
| Operations | A person owns each late run and each break | More breaks that clear with no work | A person follows each payout with no statement |
| Failure | An old calendar gives a false alert | With no report, the statement stays the control | A wrong payout is found after the money left |

The cost of the fix is visible: the merchants of Tuesday get 48 600.00 EUR on Friday, 2 days late. Alternative (b) removes that cost and adds a risk. A script checked each amount in integer minor units. The gap check: 97 350.00 − 90 000.00 = 7 350.00 EUR, the net of statement 18.

## The parts

| Part | In the scene | What it does | It must never |
|---|---|---|---|
| Calendar | A box with the table `days` (`country-a`, `country-b`) | Says for each date and country: open, closed or half day. It has a version and an owner. The key is the calendar of the bank and the calendar of the currency, such as TARGET for EUR [S6]. A country is not sufficient (verify with SME) | Change the row of a day that has a run |
| Scheduler | A box with the table `runs` (`status`) | Makes one run for each account and bank business day. Gives each run a deadline | Make a run from the time "now", or skip a day with no reason |
| File intake | A box with the table `files` (`status`, `closing`) | Registers each file. Checks: duplicate, complete, next number, opening balance | Give a line to the matcher before the full file passes |
| Matcher | A box with the table `breaks` (`owner`, `discrepancy`) | Matches lines to postings (G1). Puts each break in the break queue | Record a break with no owner |
| Break queue | The table in the Matcher box | Keeps the owner, the age and the history of each break | Let one person write off a break or match it by hand (F10) |
| File out | A box with a state chip | Makes one file for each run, with one id. Keeps each file until its receipt | Give a new id to a file that it sent before |
| Route table | Not drawn. The lit rail shows the route | Gives the one bank of each account | Have a default row |

**Failure, copies and state**

| Part | When it fails | More than one copy | State kept |
|---|---|---|---|
| Calendar | Out of date: a date with no row counts as a business day. The result is a false alert, not a missed run | Data, not a service. Each run stores the calendar version that it used | Rows and versions |
| Scheduler | Down: at the start, it makes each run that the calendar says is due, the oldest first (N3, MF-64) | 2 or more. A copy claims a run by an insert with a unique key: account and business date (N3, MF-63) | The `runs` table |
| File intake | Down: files wait at the bank or in the inbox. The run becomes "late" at its deadline | Many. The register has a unique key: bank, account, year, statement number | The register, and the bytes of each file, unchanged |
| Matcher and break queue | Down: accepted statements wait, in order | Many, but one statement of an account at a time | Breaks, with each change of owner and status |
| File out | Down: the file stays "ready". After a send with no receipt, the state is "unknown", not "failed" | 2 or more. The sent register has a unique key: account, business date, kind of file, version | The sent register and the bytes of each file |

**Cases and where each one goes**

| Case | Design answer | Place |
|---|---|---|
| Missed run and catch-up | Runs come from the calendar, not from the timer. Oldest first, because each opening balance needs the closing balance before it | Step `in-order`, one decide question, lab |
| Holiday in only one of 2 countries | Bank closed: "no-run" with a reason. Firm closed: the run is automatic, and the age of a break counts firm business days | Steps `holiday-or-lost` and `calendar`; the second case in the lab |
| Half day | The calendar row has a cut-off time. The run deadline and the file deadline come from it (D6) | Record and lab |
| Calendar change | A new version changes only runs that did not start | Record and property test |
| Late file | Deadline, status "late", alert to the owner of the run | Step `late-file` |
| Duplicate file | The register rejects it | Step `duplicate-rejected`, MF-136 |
| Incomplete file | Count, sum and closing balance must agree with the lines | Extra scenario, MF-137, lab |
| Gap in the sequence; opening against previous closing | Hold the statement, status "gap" | Step `gap-held`, MF-135 |
| Break ageing and owner | Age in firm business days, from the booking date of the item (verify with SME). After 2 days with no change, the team lead owns the break | Steps `break-owner` and `aged`, MF-40 |
| Four-eyes on a write-off | 2 persons, and one ledger entry keyed by the break id. A match by hand also closes a break, so it also needs 2 persons | One decide question; links to F10 and MF-41 |
| File sent twice; no receipt | The same file with the same id. The bank's duplicate check rejects the copy [S4] | Step `same-id`, MF-06 |
| Rejected payment file | Ask the bank for the status first. A corrected file is a new version, so it has a new id. The bank rejects an id that it knows [S4] [S5] | Record and lab |
| Number that starts again; corrected statement | Many banks start the numbers again each year, so the key has the year (verify with SME). The same number with other content goes to a person | Record and lab |
| Booking date and value date | The run, the chain and the age use the booking date. The matcher compares the value date (G1). Near a holiday the 2 dates can be different (verify with SME) | Record |
| False file | Check the signature (F6) before the register. If not, a false file can take the number of the correct file | Record |
| Wrong bank route | A route for each account, no default, and a check of the account in the file | Extra scenario, MF-138, lab |

A statement file that the firm makes for a partner follows the rules that the intake checks. Its number goes up by 1 [S2] [S3]. Its opening balance equals the closing balance before it. It has totals. The lesson says this in one sentence, and the lab has a test for it.

## The scene: 7 boxes, 6 edges

| Actor id | Name | Zone | Drawn as | Centre x, y |
|---|---|---|---|---|
| `calendar` | Calendar | services | store: `days`, 3 rows | 200, 120 |
| `scheduler` | Scheduler | services | store: `runs`, 3 rows, icon `scheduler` | 600, 120 |
| `intake` | File intake | services | store: `files`, 4 rows at most | 200, 344 |
| `matcher` | Matcher | services | store: `breaks`, 2 rows at most | 1000, 344 |
| `file-out` | File out | services | node with a state chip: `sent`, `unknown`, `done` | 600, 496 |
| `bank-b` | Bank B | external | node, icon `settlement-bank` | 200, 616 |
| `bank-a` | Bank A | external | node, icon `settlement-bank` | 1000, 616 |

- **Edges and packets.** `scheduler-to-intake` (`RUN`), `bank-b-to-intake` (`STMT`, `ACK`, `DUP`, `RPT`), `file-out-to-bank-b` and `file-out-to-bank-a` (`FILE`): async. `intake-to-matcher` (`LINE`) and `matcher-to-file-out` (`PAY`): sync. No edge has a return edge. `STMT` and `LINE` are straight. The 4 others have 2 bends, at y 232 (`RUN`), y 448 (`PAY`) and y 568 (`FILE`). The rail to Bank A is lit only in the wrong-route scenario.
- **One bank in the run.** The 2 countries of the holiday are those of the firm and of the bank. Statements from 2 banks and files to 2 banks need 4 rails between 2 upper and 2 lower boxes. The route rule (NEP-18) puts the bends of all 4 on one line. So Bank A is only the second route.
- **File out is a node.** A table does not fit below the `LINE` rail and above the banks. The chip shows the state, and the lit rail shows the route.
- **The receipt has one rail.** It arrives at the File intake, as a file. File out changes its chip in place (ST-17). A rail from File intake to File out would use the port of the `STMT` rail in the opposite direction.
- **Calendar zone.** The calendar is data. It is in the services zone, beside its reader (ST-10).
- **Row words.** `runs`: `waiting`, `late`, `no-run`, `done`. `files`: `done`, `duplicate`, `gap`, `partial`. `breaks`: `open`. Only `waiting`, `done` and `open` select a palette role today (K-10).
- **Checked.** A scratch script used the route code of `sdc` (`crates/sdc/src/check/scene.rs`). It found no error in the margins, the 8 px grid, the zone gap or the routes, for the store heights of the naive run and of the fix. `cargo run -p sdc -- check` ran on a copy of the repository in `/tmp`, with the `[scene]` block in a copy of G1. It gave no error from SDC090 to SDC095. It gave SDC096 and SDC024 only, because no G7 model exists.
- **Not checked.** The renderer, chips, zone labels, tag room (ST-18), scale 0.72, the phone window, Compare mode and the budgets. `file-out-to-bank-b` and `bank-b-to-intake` share 16 px at the top of Bank B, in opposite directions. P1-296 must look at this on the renderer.

## Steps and first card text

Each body has 60 words or fewer, and each sentence 20 words or fewer. A script counted them.

| # | Step id | Part | Title | Body |
|---|---|---|---|---|
| 1 | `stakes` | 1 | A lost receipt, and 31 400.00 EUR paid twice | A payment firm sent a payment file of 31 400.00 EUR to its bank. The receipt was lost. A job sent the file again, and the bank paid twice. In the same week, a lost statement hid a debit of 1 250.00 EUR. No part of the design showed an error. |
| 2 | `timer-job` | 2 | The naive design: a job on a timer | The firm is in country A. Its account is at Bank B, in country B. Each day at 06:00, a job reads each file that arrived. It matches the lines, as in lesson G1. Then it sends a payment file to pay the merchants. |
| 3 | `good-day` | 2 | A day with no fault | Bank B sends statement 17. It has one line: 40 000.00 EUR. The job matches the line and sends a payment file of 40 000.00 EUR. Bank B sends a receipt. |
| 4 | `holiday-or-lost` | 3 | A lost file looks like a holiday | Statement 18 is lost on Wednesday. The job finds no file and does nothing. On Thursday no new statement arrives: Wednesday was a holiday in country B. The job shows no error on the 2 days. It cannot tell the 2 days apart. Statement 18 has a debit of 1 250.00 EUR with no posting (MF-135). |
| 5 | `read-twice` | 3 | One statement arrives twice | On Thursday, Bank B sends statement 17 a second time. The job reads it again. The matcher finds a second line for one payment and records a break. The suspense account now shows 40 000.00 EUR that the bank did not pay (MF-136). |
| 6 | `sent-twice` | 3 | A lost receipt, then a second file | On Friday the job reads statement 19. It does not see that statement 18 is missing. It sends a payment file of 31 400.00 EUR, and the receipt is lost. At 09:00 the job sends the file again with a new id. Bank B pays 31 400.00 EUR twice (MF-06). |
| 7 | `four-parts` | 4 | The fix: each part records what must come | The scheduler makes a run for each business day of the bank. The file intake knows the number of the next statement. The matcher gives each break an owner. File out keeps the id of each file that it sent. So a thing that does not come is visible. |
| 8 | `calendar` | 4 | The calendar says which days need a run | The calendar has a row for each date, with each country. Wednesday is closed in country B only. The scheduler records "no-run" for Wednesday, with the reason. The run for Tuesday is due on Wednesday at 06:00. Lesson D6 teaches the business date and the cut-off. |
| 9 | `late-file` | 4 | A late file gets an alert | The run for Tuesday waits for statement 18. At 12:00, its deadline, no file is there. The scheduler marks the run "late" and tells the owner of the run. A person asks Bank B to send the statement again. The firm knows of the lost file after 6 hours. |
| 10 | `duplicate-rejected` | 4 | The intake rejects a second copy | The file register has a row for each statement: its number, its hash and its closing balance. Statement 17 is in the register. On Thursday the second copy arrives, and the intake rejects it. No line goes to the matcher. |
| 11 | `gap-held` | 4 | A gap holds the next statement | On Friday, statement 19 arrives. The last statement in the register is 17, with a closing balance of 90 000.00 EUR. Statement 19 opens at 97 350.00 EUR. The intake holds statement 19: status "gap". No line goes to the matcher. |
| 12 | `in-order` | 4 | Statements go to the matcher in order | At 09:00 Bank B sends statement 18 again. It opens at 90 000.00 EUR, so the chain is complete. The file says 3 lines and a sum of 89 850.00 EUR, and the intake counts the same. It releases statement 18, then statement 19. The scheduler completes the 2 runs, the oldest first. |
| 13 | `break-owner` | 4 | Each break gets an owner and an age | The debit of 1 250.00 EUR has no posting. The matcher records a break, as in lesson G1, and gives it an owner: ops-1. The break counts its age in business days of the firm. |
| 14 | `one-id-one-route` | 4 | File out gives each file one id and one route | The matcher releases 2 payouts: 48 600.00 EUR for Tuesday and 31 400.00 EUR for Thursday. File out makes one file for each run. The id of a file comes from the account and the business date. The route table sends the files of this account to Bank B only. |
| 15 | `same-id` | 4 | A lost receipt: the same file, the same id | The receipt for 31 400.00 EUR is lost. The file stays "unknown". At 12:00, File out sends the same file again, with the same id. Bank B finds the id and rejects the second copy. It paid 31 400.00 EUR one time. Lesson I5 teaches the batch file. |
| 16 | `aged` | 4 | An old break goes to the team lead | On Tuesday, no one changed the break for 2 business days. The queue gives it to the team lead. Saturday and Sunday do not count. A write-off needs the approval of 2 persons (lesson F10). |
| 17 | `build` | 4 | Build it in this order | Each part has one test. File out is first: it prevents a second payment. (Still, with the build table.) |
| 18 | `alt-intraday` | 5 | Alternative: a report each 6 hours | Bank B also sends a report each 6 hours. The matcher sees the debit of 1 250.00 EUR on Tuesday at 18:00. That is 63 hours earlier than with the statement. A report can hold lines that are not final. The statement of the day stays the control (verify with SME). |
| 19 | `alt-pay-at-deadline` | 5 | Alternative: pay at the deadline | At the deadline, the run pays from the ledger, with no statement. The merchants of Tuesday get 48 600.00 EUR on Wednesday: 2 days earlier than in the fix. For 2 days, no statement confirms the money that the firm paid out. |

Steps 20 to 27: `costs`, `when-not`, `evidence`, `rules`, `decide-catch-up`, `decide-wait-or-pay`, `decide-same-id`, `decide-write-off`. The question `decide-buy` is in reserve. Predict questions: `holiday-or-lost`, `gap-held`, `same-id`.

Invariants: "Each bank business day has a complete run, or an alert with an owner". "Each statement is read one time, in sequence". "Each payment file is paid one time". "Each break has an owner".

## How to build it

Step 17, "Build it in this order". The order puts first the part that prevents a second payment.

| Order | Part | Test |
|---|---|---|
| 1 | File out | After a lost receipt, the second send has the same file id |
| 2 | Route table | An account with no route sends no file |
| 3 | File intake | Statement 19 after statement 17 is held |
| 4 | Calendar | A bank holiday gives no run, with a reason |
| 5 | Scheduler | After 2 days down, 2 runs start, the oldest first |
| 6 | Break queue | A write-off by one person is refused |

- **Lab.** `labs/recon-run/<language>/` in the five lab languages, Java first (P4-88, with the expert review P4-89). The failing test of File out comes first: the fake bank pays 31 400.00 EUR twice. Then the fix, then the other parts. The lab also tests the cases that the lesson has no step for (see "Cases"). A parity test compares the event log with the runs of the fix (P4-04). The matcher is the reconciler of G1 behind a port. The file store is the port of the object store lab (P4-82).
- **Buy or build.** Buy the holiday data and the file transfer. For many banks, buy the matcher and the format readers (verify with SME). Build the run list, the sequence and balance check, the file id rule and the route table. If you buy them, test them in the product.

This sketch compiled. One run gave duplicate, gap, incomplete, accepted, accepted, duplicate for the statements of the story. It is not the lab. It has the numbers of one year only.

```java
enum Verdict { ACCEPTED, DUPLICATE, REVIEW, INCOMPLETE, GAP }
// hash: SHA-256 of the received bytes, before the parse. The signature check comes before this class.
record Statement(int number, String hash, long opening, long closing, int count, long sum, List<Long> lines) {}
final class FileIntake {  // of one account; no line goes to the matcher before ACCEPTED
    private final Set<String> hashes = new HashSet<>();  // the file register
    private int lastNumber; private long lastClosing;
    FileIntake(int lastNumber, long lastClosing) { this.lastNumber = lastNumber; this.lastClosing = lastClosing; }
    synchronized Verdict accept(Statement s) {
        if (hashes.contains(s.hash())) return Verdict.DUPLICATE;
        if (s.number() <= lastNumber) return Verdict.REVIEW;  // an old number with other content: a person decides
        long net = s.lines().stream().mapToLong(Long::longValue).sum(), sum = s.lines().stream().mapToLong(Math::abs).sum();
        if (s.lines().size() != s.count() || sum != s.sum() || s.opening() + net != s.closing()) return Verdict.INCOMPLETE;
        if (s.number() != lastNumber + 1 || s.opening() != lastClosing) return Verdict.GAP;  // hold it
        hashes.add(s.hash()); lastNumber = s.number(); lastClosing = s.closing();
        return Verdict.ACCEPTED;
    }
}
```

**The breakdown test** of the payment router record, on the boxes of G7. "Reconciliation" as one box passes: it becomes the boxes of this scene. Calendar, Scheduler and File intake stop at question 2: the table of each box shows its decisions. Matcher stops at question 3 (G1). File out stops at question 4: its route table and its sent register do not fit as boxes, so the lab builds them. The banks stop at question 1. The Reconciler box of G1 does not change.

## Limits

- **G1** teaches matching, tolerance, break classes and suspense. G7 uses its matcher and teaches none of these.
- **D6** teaches the business date and the cut-off (MF-28, MF-29). G7 applies the calendar to a run.
- **N3** teaches the run ledger, double execution and catch-up of a payment scheduler (MF-63, MF-64). G7 links to it. It teaches only a run that waits for a file, and a day with no run.
- **I5** teaches the batch payment file: MF-06 and MF-36. G7 applies MF-06 to one file and links.
- **K6** teaches bank message standards. G7 names camt.053, MT940, pain.001 and pain.002 only as examples of the fields that a part checks.
- G7 has one line and a link for each of these: maker-checker (F10), signatures (F6), retention and personal data (F3, F5), the inquiry (A2, I9).
- **Q15** applies control totals to monitoring feeds. Its link goes to G7 for the totals of a statement file. **I5** teaches the totals of a payment file. **K4** does not change.
- Out: file formats field by field, transfer protocols, encryption, FX, netting, cash positioning and a rules engine for matching.

## Catalogue entries

| ID | Failure | How it happens | Symptom | Hard to see | Why hard to see | Fix patterns | Lesson |
|---|---|---|---|---|---|---|---|
| MF-135 | A missing statement looks like a holiday | A job reads the files that arrived. No record says which statement is due on which day. One statement is lost. | The lines of one day get no match. A debit with no posting stays unseen. | Yes | On a bank holiday no file arrives, and that is correct. | A run for each account and bank business day, from a calendar; a deadline and an alert; a sequence check; opening balance equal to the closing balance before it. | G7 |
| MF-136 | A statement is read twice | The bank or the transfer tool delivers one statement 2 times. The intake has no file register. | Each line of the copy becomes a false break. Suspense shows money that the bank did not pay. | Partly | Each false break looks like an error of the bank. | A file register with the statement number and a hash; reject a file that is in the register. | G7 |
| MF-137 | An incomplete file is read as complete | A transfer stops early, or the job reads a file that the sender still writes. No check compares the lines with the totals in the file. | The last lines of the day get no match. | Yes | Each line that the job read is correct. | Check the count, the sum and the closing balance before a line goes to the matcher; read only a file whose transfer is complete. | G7 |
| MF-138 | A file goes to the wrong bank | A route table has a default row, or a release changes a route. | No receipt comes, and the payees wait. A different bank holds a file with payee data. | Partly | The transfer was successful, so the sender shows "sent". | A route for each account, with no default; a check of the account in the file against the route; a receipt deadline. | G7, F5 |

MF-06 and MF-40 get G7 as a second lesson. These failures have an entry already: a missed run (MF-64), a second run (MF-63), a second repair (MF-41), rejected items (MF-36), an old calendar (MF-29).

## Where the lesson simplifies

| Lesson and model | Real system |
|---|---|
| One account, one bank, one currency, 1 to 3 lines | Many accounts, banks and currencies |
| A file arrives in one hop | A transfer service, a signature check and an inbox (F6) |
| A person's action is a timer: "ask the bank" takes until Friday 09:00 | People, tickets and bank service hours |
| The bank keeps each file id with no time limit | A duplicate check has a time limit and a scope that the bank sets [S4] |
| A receipt says "received and valid" | A status report can also accept or reject single payments [S5] (I5) |
| The calendar has one column for each country | The calendar of the bank and the calendar of the currency (verify with SME) |
| Bank B sends the statement of Tuesday on Wednesday, a holiday in its country | A bank can send it on its next business day. The deadline must then use the calendar of the bank (verify with SME) |
| The calendar does not change in a run | A holiday can be announced late |

## Decisions

The Fable lead made these decisions. The owner can change each one.

| Decision | Selected | Reason |
|---|---|---|
| One lesson or two | One, G7 | 7 boxes and 27 steps are inside the limits |
| Place | M3c, batch 11, after N3 | The running M3a batches do not change. N3 gives the calendar and the catch-up |
| File that goes out | A payment file. A statement file for a partner gets one sentence and one lab test | A payment file can lose money, so the failure has an amount |
| Banks | One bank in the run. Bank A is only the wrong route | 4 rails between 2 banks and 2 parts lie on one line |
| File out | A node with a chip, and no table | A table does not fit |
| Receipt | Through the File intake, with no rail to File out | The rail would share a port in the opposite direction |
| New entries | 4. MF-137 and MF-138 have a scenario and a test, and no step | A step for each makes the lesson too long |
| Model | Effort high (8.6 h), with the matcher of G1 and the calendar of N3 | With its own calendar, the effort is xhigh (17.2 h) |

## Sources

Read on 2026-12-24 through a fetch tool. The tool returns a summary of a page, not the page, so no sentence here is a quotation. The task authors open each source again. No fact comes from a search result alone. The SWIFT standard for MT940 was not opened: the MT940 facts come from one bank's guide. Each other claim about practice has the tag "(verify with SME)".

- [S1] ISO 20022, [Bank-to-Customer Cash Management, Message Definition Report Part 2](https://www.iso20022.org/sites/default/files/2020-12/ISO20022_MDRPart2_BankToCustomerCashManagement_2020_2021_v1_ForSEGReview.pdf), review version of 2020, read to character 100 000 of 120 000. A camt.053 statement has booked lines and one balance or more. An electronic sequence number is optional and goes up with each statement. A summary with the number of entries and their sum is optional. A camt.052 report can hold pending lines. A camt.054 notification has no balance.
- [S2] Nordea, [Message implementation guide camt.053.001.02](https://www.nordea.com/en/doc/nordea-mig-camt-053-001-02-bank-to-customer-statement.pdf). One bank's rule: the sequence number goes up by 1 for each statement. The balance codes are `OPBD` and `CLBD`.
- [S3] Westpac, [MT940 statement format](https://bankrec.westpac.com.au/docs/statements/mt940). One bank's rule: field 28C has a statement number that goes up. Field 60F, the opening balance, equals field 62F of the statement before it. As a general rule: (verify with SME).
- [S4] SIX, [Swiss Payment Standards, credit transfers, version 2.0.2](https://www.six-group.com/dam/download/banking-services/standardization/sps/ig-credit-transfer-v2.0.2-en.pdf), read to character 100 000 of 120 000. One market's pain.001 rules: the message id must be unique, and the duplicate check uses it. Most banks check for 90 days or more. A wrong number of transactions or control sum rejects the full message.
- [S5] SIX, [Swiss Payment Standards, status report, 2024](https://www.six-group.com/dam/download/banking-services/standardization/sps/ig-status-report-sps2024-en.pdf). One market's pain.002 rules: each pain.001 gets one status report or more, such as `ACCP`, `PART` or `RJCT`. It reports the validation, not the execution. Reason code `DU01`: the message id is not unique.
- [S6] ECB, [Long-term calendar for TARGET closing days](https://www.ecb.europa.eu/press/pr/date/2000/html/pr001214_4.en.html), 14 December 2000. A published business-day calendar: TARGET is closed on Saturdays, Sundays and 6 named days.
- [S7] ECB, [Working hours and public holidays](https://www.ecb.europa.eu/ecb/contacts/working-hours/html/index.en.html). The ECB lists 14 holidays of its own for a year and marks 6 of them as TARGET closing days.
- [S8] Swift, [ISO 20022 standards](https://www.swift.com/standards/iso-20022/iso-20022-standards). Swift did not withdraw the MT statement and report messages from FIN in November 2025. They exist together with camt.052, camt.053 and camt.054. Swift no longer maintains them, and the page gives no end date.
- [S9] Swift, [ISO 20022 Bytes: one month to go](https://www.swift.com/standards/iso-20022/iso-20022-bytes/one-month-go). For cross-border payment instructions, the time with both standards ended on 22 November 2025.
