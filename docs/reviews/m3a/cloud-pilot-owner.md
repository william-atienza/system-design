# Pilot review: lessons on AWS, Azure and Google Cloud (P1-311)

This pack is for the owner. It takes about 10 minutes. No other lesson changes before your answer.

## What you asked for, and what is live

- On the main page, beside "Payment path", you select General, AWS, Azure or Google Cloud.
- Each lesson then opens on that cloud. The control is on each lesson page too, and it keeps the step.
- A box shows the service of the cloud. The general name is under it, in small text.
- A step says in one sentence what this service does in another way.
- A table at the end compares the three clouds, with a link to the source of each statement.

## Look at these pages

| Page                  | General                                                                                              | AWS                                                                                                      | Azure                                                                                                      | Google Cloud                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Main page             | [Open](https://william-atienza.github.io/system-design/en/#lessons)                                  | [Open](https://william-atienza.github.io/system-design/en/cloud/aws/#lessons)                            | [Open](https://william-atienza.github.io/system-design/en/cloud/azure/#lessons)                            | [Open](https://william-atienza.github.io/system-design/en/cloud/gcp/#lessons)                            |
| A1, a payment request | [Open](https://william-atienza.github.io/system-design/en/lessons/a1-anatomy-of-a-payment-request/)  | [Open](https://william-atienza.github.io/system-design/en/lessons/a1-anatomy-of-a-payment-request/aws/)  | [Open](https://william-atienza.github.io/system-design/en/lessons/a1-anatomy-of-a-payment-request/azure/)  | [Open](https://william-atienza.github.io/system-design/en/lessons/a1-anatomy-of-a-payment-request/gcp/)  |
| B3, wallet balances   | [Open](https://william-atienza.github.io/system-design/en/lessons/b3-isolation-levels-and-balances/) | [Open](https://william-atienza.github.io/system-design/en/lessons/b3-isolation-levels-and-balances/aws/) | [Open](https://william-atienza.github.io/system-design/en/lessons/b3-isolation-levels-and-balances/azure/) | [Open](https://william-atienza.github.io/system-design/en/lessons/b3-isolation-levels-and-balances/gcp/) |
| E2, request limits    | [Open](https://william-atienza.github.io/system-design/en/lessons/e2-rate-limiting-open-banking/)    | [Open](https://william-atienza.github.io/system-design/en/lessons/e2-rate-limiting-open-banking/aws/)    | [Open](https://william-atienza.github.io/system-design/en/lessons/e2-rate-limiting-open-banking/azure/)    | [Open](https://william-atienza.github.io/system-design/en/lessons/e2-rate-limiting-open-banking/gcp/)    |

- **The clouds are the same in A1.** Only the names change.
- **The clouds are different in E2.** Each gateway counts requests in its own way. [This step on Google Cloud](https://william-atienza.github.io/system-design/en/lessons/e2-rate-limiting-open-banking/gcp/#at-step-alt-fixed-quota) shows one difference.
- **The other 14 lessons** have cloud pages too. For now they show the General names and say so.

## Pictures

The main page, with Azure selected:

![The main page with the cloud control beside "Payment path" and Azure selected](captures/home-azure-1280.png)

A1 on AWS. Two boxes have the name of the service:

![Lesson A1 on AWS, with API Gateway and Aurora PostgreSQL in the scene](captures/a1-aws-1280-stakes.png)

The same step of E2 on AWS, Azure and Google Cloud. The last sentence of the card is different on each cloud:

![Lesson E2 on AWS, step "a fixed quota"](captures/e2-aws-1280-alt-fixed-quota.png)

![Lesson E2 on Azure, step "a fixed quota"](captures/e2-azure-1280-alt-fixed-quota.png)

![Lesson E2 on Google Cloud, step "a fixed quota"](captures/e2-gcp-1280-alt-fixed-quota.png)

The table at the end of E2:

![The table "On the three clouds" of lesson E2, with a source for each statement](captures/e2-gcp-1280-table.png)

## Decisions for you

| Decision                                                            | Recommendation                                                                           |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Continue with the other lessons?                                    | Yes. Start with A2, B1, D7 and G1, because only the names change                         |
| Does the main page remember the selected cloud?                     | Yes. A shared lesson link always shows its own cloud                                     |
| Lessons with no cloud service (B2, B7, E1): keep their cloud pages? | Yes. The reader then stays on the selected cloud                                         |
| B3 on Azure: is one sentence enough?                                | Yes. The SME agent says that no new run is necessary                                     |
| The forwarder in G3: which service?                                 | One type of service for the three clouds. P1-316 compares the options and asks you       |
| D2, queues and logs: add it to the plan?                            | Yes. It was published after the plan. It fits well, because each cloud has its own queue |

**Forwarder:** the part of the payment router that sends each payment to the region that owns the account.

## Numbers

| Item                                   | Value                                           |
| -------------------------------------- | ----------------------------------------------- |
| Script on the largest lesson page (A1) | 59,659 bytes. The limit is 60,000               |
| Lesson data on a cloud page            | 7.5 KB at most in the pilot. The limit is 20 KB |
| Pages on the site                      | 83, with 54 cloud pages                         |
| Time to build the site                 | About 30 seconds                                |
| Hours of the agents                    | Not measured. The plan was 65.9                 |
| Work for the other lessons             | 70.8 hours in the plan, and about 8 more for D2 |

## What changed from the plan

- A lesson that is not done yet shows the General names and says so. The plan said that it is the same on each cloud. That was not proved.
- Two of the databases run PostgreSQL. So the PostgreSQL documentation is a source too.
- The cloud control moves the General lesson pages down a little. So 25 test pictures changed, but only at the edges of letters and lines.
- A lesson part cannot play a different animation on one cloud yet. No pilot lesson needed it.

## Limits

- Agents did all the reviews. No bank expert and no person with a screen reader looked at the pages.
- The statements come from the documentation. No test ran in a cloud account.
- Each statement must be read again before 2027-05-23. After 2027-06-22, the pages show the General names.
- For lesson F4 (payment HSM), no own service of Google Cloud was found. The source is in the [design record](../../plan/research/cloud-provider-view.md).

Details: [the statements](cloud-pilot.md), [accessibility](../a11y/m3a/cloud-pilot.md).

## Answer of the owner

Owner, 2026-12-25, on the decision card "Continue the AWS, Azure and Google Cloud views with the other lessons?":

> Yes, all other lessons

The card said: "I build the cloud views of the other lessons, A2, B1, D7 and G1 first, and add D2 to the plan."

The words of the B3 row in the table above changed after this answer. The recommendation is the same.
