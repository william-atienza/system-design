# Rate limiting for open banking APIs

## stakes: A third-party provider calls the bank's API

One client's burst can stop each other client's payments: here, 240.00 EUR.

A third-party provider, a company that acts for the bank's customers, sends 2 requests to the bank's API. The API allows both.

## good-day: The naive design: one limit for all clients

The API has one limit for all clients: 4 requests each second. The limit keeps the API available and stops abuse. The bank's app sends 2 payment requests of 120.00 EUR each, and the API allows both.

## burst: The third party sends 4 requests at once

In a second run, a defect at the third party sends 4 requests at once. The API allows all 4: the limit has room. This breaks "No client exceeds its quota": a fair share is 2.

## app-rejected: The API rejects the app's payments

The app sends its 2 payment requests. The API rejects both: the count is full. A rejected request moves no money. Then the third party sends one more request.

## payments-stopped: 240.00 EUR of payments do not start

The API rejects that request and allows the next one. The third party got 5 requests and the app none: payments of 240.00 EUR did not start. This breaks "One client's burst never reduces another client's quota".

## own-bucket: The fix: a token bucket for each client

Give each client a bucket of 2 tokens. A request takes 1 token. The third party sends 4 requests at once again. The API allows 2 and rejects 2: the bucket is empty.

## four-values: A rejected reply says when to send again

The rejected reply carries four values: limit 2, remaining 0, reset 1,000 ms, retry-after 500 ms. After 500 ms, 1 token is back. A common form is HTTP status 429 with a Retry-After header.

## app-allowed: The burst does not touch the app

The app sends its 2 payment requests. The API allows both from the app's own bucket: payments of 240.00 EUR start. Then the third party sends one more request, 500 ms after the burst.

## refill: The bucket gets 1 token back each 500 ms

A token comes back each 500 ms. So the API allows that request, and one more 500 ms later. Both rules hold. Of the third party's 6 requests, 4 passed.

## alt-sliding-window: Alternative: a sliding window

A sliding window allows each client 2 requests in any 1 second. After the burst it rejects for 1 second, not 500 ms. It is strict: the token bucket allowed 3 requests in the first second.

## alt-fixed-quota: Alternative: a fixed quota

A fixed quota counts 2 requests for each client in each clock second, then starts again. So 2 requests before a boundary and 2 after it all pass. It is simple to state in a contract.

## costs: What a token bucket for each client costs

Indicative (verify with SME).

| Dimension   | Token bucket for each client                                |
| ----------- | ----------------------------------------------------------- |
| Consistency | One step checks and counts; all API servers share one count |
| Latency     | One read and one write for each request                     |
| Storage     | Two numbers for each client                                 |
| Operations  | A limit for each client; an alert on rejected requests      |
| Failure     | Count store down: allow all, or reject all                  |

## when-not: When not to use a rate limit

- For a money limit, such as a daily payment limit: count it in the debit transaction (lesson B3, MF-43).
- To decide who can call the API: that is access control (lesson F12).
- To limit the total load: a quota for each client does not limit the sum (lesson E3).

## same-rule: The same rule for the bank's own app

Here the bank's own app sends the burst. The API allows 2 requests and rejects 2, with the same four values. The limit does not depend on who the client is.

## audit: What an auditor can check

The third party's 2 requests pass. Record each rejected request: client, time and the four values. An auditor can then check that one rule applies to each client. Equal service for third parties is commonly mapped to the PSD2 technical standards (verify with SME). This is teaching material, not legal advice.

## decide-third-party-limit: Decide: a lower limit for third parties?

On payday the bank's app is slow. Give third parties half of the app's limit, block them at the peak, or keep one rule for each client? Keep one rule. The other two stop the payments of third-party customers. Equal service for third parties is commonly mapped to PSD2 (verify with SME).

## decide-daily-limit: Decide: a daily payment limit

A customer can pay at most 1,000.00 EUR each day. Use the API rate limit to count the payments, or count the amount in the transaction of each debit? Do not use the rate limit: it counts requests, not money. With a count outside the transaction, payments in parallel pass the limit (MF-43, lesson B3).

## decide-reply-values: Decide: rejected clients send again at once

Your API rejects with no values, so rejected clients send again at once. Lower the limit, block those clients, or add the four values to each reply? Add the values: each client then knows when to send again. A lower limit rejects more payments. A block stops all payments of that client.

## decide-strict-cap: Decide: core banking has a hard limit

Core banking fails if one client sends more than 2 requests in any second. Token bucket, fixed quota or sliding window? Sliding window: never more than 2 in any second. A token bucket can allow 3, and a fixed quota 4. Then each client's payments fail.

## Outcomes

- explain-shared-limit: Explain how one client's burst stops another client's payments when all clients share one limit.
- describe-token-bucket: Describe how a token bucket allows a burst and then refills.
- read-reply-values: Read the four values of a rejected reply: limit, remaining, reset and retry-after.
- compare-mechanisms: Compare a token bucket with a sliding window and with a fixed quota.
- weigh-costs: Name the costs of a rate limit for each client.
- name-the-limits: Name three problems that a rate limit does not solve.
- name-the-evidence: Name the evidence that shows one rule for each client.

## Predict

- burst: The bank's app now sends its 2 requests. What does the API do?
  - allows-both: It allows both: the app sent no burst.
  - rejects-both: It rejects both: the one count is full.
  - holds-both: It holds both until the second ends.
  - Reason: One count is for all clients, and the third party filled it. The API does not hold a request: it rejects at once.
- four-values: The bank's app now sends its 2 requests. What does the API do?
  - allows-both: It allows both: the app has its own bucket.
  - rejects-both: It rejects both: the burst came first.
  - holds-both: It holds both for 500 ms.
  - Reason: Each client has its own bucket. The third party emptied only its own bucket, so the app's bucket is full.
