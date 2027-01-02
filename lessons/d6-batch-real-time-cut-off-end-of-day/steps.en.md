# Batch versus real time, cut-off and end of day

## stakes: A payment with the wrong date is in no file

A payment with the wrong business date can be in no file. The app shows "done", and the payee gets nothing: 120.00 EUR (MF-28).

A bank sends many payments as a batch: one file for each business date. The cut-off is the time at which a business date ends. Here the cut-off is 17:00.

## good-day: The naive design: each service uses its clock

Each service reads its own clock. Before 17:00, it gives an order the business date 14 June. 2 customers pay 120.00 EUR each, at 16:56 and 16:57. Our customer pays 120.00 EUR at 16:58. Each order gets the date 14 June.

## end-of-day: At 17:00 the job closes the day

The end-of-day job has 3 parts: a timer, the close and the file builder. At 17:00 it builds the file of 14 June: 3 payments, 360.00 EUR. A payment at 17:03 gets the date 15 June. A real-time rail pays in seconds, at each hour. The books still have an end of day (verify with SME).

## late-clock: The clock of service 2 is 90 s late

No 2 clocks agree exactly. Here the clock of payments service 2 is 90 s late. 3 customers pay before 17:00. At 17:00 the job builds the file of 14 June: 3 payments, 360.00 EUR.

## wrong-day: Service 2 gives the date of a closed day

Our customer pays 120.00 EUR. Service 2 gets the payment at 17:00:40. Its clock reads 16:59:12 at the commit, which is before the cut-off. So it gives the order the date 14 June. The job closed that day 42 s before.

## app-says-done: The app shows "done"

Service 2 replies "done", and the app shows it. No service reports an error. The file of 14 June left the bank at 17:00.

## no-file: 120.00 EUR is in no file

The orders of 14 June are 480.00 EUR, and the file has 360.00 EUR. So 120.00 EUR is in no file. The customer paid, and the payee gets nothing. This breaks "Each payment of a closed day is in its file". The sum of all orders is correct, so a check of that sum finds nothing.

## one-date: The fix: one authority for the business date

Store the business date in one row: the business calendar. Each service reads the date from the calendar, in the transaction that writes its order. No service uses its own clock for the date. 3 customers pay before 17:00, and each order gets the date 14 June.

## close-and-change: The job closes the day and changes the date together

At the cut-off, the job does 2 writes in one transaction. It builds the file of 14 June and changes the calendar date to 15 June. So no order gets the date of a closed day. A timer can start a job 2 times. The date is the key of the close: one file for each date (lesson B1).

## next-day: The late payment goes to the next day

The clock of service 2 is 90 s late. Service 2 gets a payment of 120.00 EUR at 17:00:40 and reads the calendar: 15 June. The order is for the file of 15 June. The bank never drops a late payment. The instant of the order has the date 14 June, and its business date is 15 June.

## utc-day: Alternative: the date from the UTC clock

Here the service gives each order the date of the UTC clock. The bank is 8 hours ahead of UTC, so the UTC date changes at 08:00 local time. The daily limit is 500.00 EUR, and the wallet has 1 000.00 EUR. At 07:50 the customer pays 450.00 EUR.

## two-pass: 900.00 EUR in one local day

At 08:10 the customer pays 450.00 EUR more. The UTC date is new, so the count of the limit starts at 0.00 EUR. The 2 payments pass: 900.00 EUR in one morning, and the wallet has 100.00 EUR (MF-29). This breaks "The daily limit counts one business day". A test in office hours does not find this.

## options: 4 ways to give a payment its date

| Design                                 | Pro                         | Con                              |
| -------------------------------------- | --------------------------- | -------------------------------- |
| The clock of each service              | No shared store             | 2 clocks, 2 dates                |
| One stored business date               | One date for each payment   | Each payment reads the calendar  |
| Stop the intake before the file        | Simple                      | The customer loses those minutes |
| A real-time rail                       | The payee has the money in seconds | The books still have an end of day |

## limit-day: Each order keeps 2 fields

Each order keeps the instant in UTC and the business date from the calendar. The limit counts the orders of one business date. At 07:50 the customer pays 450.00 EUR. The calendar has 15 June, so the order gets this date. Its instant has the date 14 June, because UTC is 8 hours behind the bank.

## limit-refused: The stored date also corrects the limit

At 08:10 the customer pays 450.00 EUR more. The 2 payments are 900.00 EUR for 15 June, and the limit is 500.00 EUR. So the service refuses the second payment. The app shows "failed", and the wallet has 550.00 EUR.

## holiday: A day with no business

The calendar also has the days with no business. A payment on a Saturday gets the date of the next business day, which is frequently the Monday. Each country and each currency has its own holidays (verify with SME). No clock knows them. In some zones, the difference from UTC also changes in summer.

## costs: What one stored date costs

Indicative (verify with SME).

| Dimension   | One stored business date                                    |
| ----------- | ----------------------------------------------------------- |
| Consistency | One date for each payment, from one row                     |
| Latency     | One more read in each payment                               |
| Operations  | A job, or a person, must keep the calendar correct          |
| Failure     | Calendar down: no payment gets a date (lesson E1)           |
| Customer    | A payment near the cut-off can get the next day             |

## in-flight: A payment in flight at the cut-off

The service gets a payment at 16:59:59. The job closes the day at 17:00:00. The payment commits at 17:00:01, so its order gets the date 15 June. On the clock of the phone, the customer paid before 17:00. The app must show the date that the server stored, not a date from the phone.

## when-not: When a stored date is the wrong design

- No money, limit or file depends on the day: store the instant only.
- One server does all the work: its clock and a cut-off are sufficient.
- The calendar is not in the database of the payments: stop the intake before the file.
- Your core banking system has its own date: use that date (verify with SME).

## audit: What an auditor can check

Each order has one instant and one business date. The sum of the orders of a closed day equals the total of its file (lesson G1). Each close is a record: date, time and total. A bank also has a value date and a settlement date, which this lesson does not show. Interest uses the date too (verify with SME).

## decide-authority: Decide: who gives a payment its date

A payment needs a business date. Who gives it: the phone, the clock of the service, or the calendar? The calendar. It is one row, so each service reads the same date. A phone and a service each have a clock that can be wrong.

## decide-after-cut-off: Decide: one second after the cut-off

A payment arrives one second after the cut-off. Refuse it, or give it the next business day? Give it the next day, and show that date to the customer. A refused payment must be sent a second time. A cut-off is different for each rail, channel and currency (verify with SME).

## decide-late-events: Decide: some events of the day are late

It is the cut-off, and you do not know if each event of 14 June arrived. Wait, or close the day and post a correction on 15 June? Close the day. A file has a time, and you cannot know that no event is late. Never drop a late event: post it on the open day.

## decide-limit-day: Decide: which day a daily limit counts

A customer travels to a different time zone. The limit is "for each day". Which day: the day of the phone, the UTC day, or the business day of the bank? The business day of the bank. It is one rule for each customer, and the calendar has it. The definition is a policy of the bank (verify with SME).

## Designs

- utc-date-limit: the date from the UTC clock
- business-date-limit: the limit for one business date
- in-flight-at-cut-off: a payment in flight at the cut-off

## Outcomes

- explain-cut-off: Explain what a cut-off and an end-of-day job do for a batch of payments.
- explain-clock: Explain how a late clock puts a payment in no file.
- apply-stored-date: Give each payment its business date from one stored row, in the transaction of the payment.
- explain-utc-date: Explain how a date from UTC lets a customer exceed a daily limit.
- select-design: Select one of 4 ways to give a payment its date.
- explain-in-flight: Explain which date a payment gets when it commits after the cut-off.
- name-the-limits: Name 3 cases in which a stored business date is the wrong design.

## Predict

- late-clock: Service 2 is 90 s late and gets a payment at 17:00:40. Which date does it give?
  - day-14: 14 June: its clock is before the cut-off.
  - day-15: 15 June: the day changed at 17:00.
  - no-date: No date: it refuses the payment.
  - Reason: The service uses its own clock. That clock reads 16:59:12, which is before 17:00. So the service gives the date 14 June.
- app-says-done: The file of 14 June is closed. Where is this payment?
  - file-14: In the file of 14 June.
  - file-15: In the file of 15 June.
  - no-file: In no file.
  - Reason: The job built the file of 14 June at 17:00, before this order. The file of 15 June takes only orders with the date 15 June.
- utc-day: The count starts at 00:00 UTC. Does the payment at 08:10 local time pass?
  - passes: Yes: it is the first payment of a new UTC day.
  - refused: No: 900.00 EUR is more than the limit.
  - Reason: 08:10 local time is 00:10 UTC, so the UTC date is new. The count for that date is 0.00 EUR, and 450.00 EUR is below the limit.

## Fields

- business_date: The day on which the bank processes the payment. It can differ from the date in the instant.
- instant: The moment at which the service stored the order, in UTC.
