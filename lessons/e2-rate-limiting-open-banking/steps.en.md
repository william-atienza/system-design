# Rate limiting for open banking APIs

## stakes: A third-party provider calls the bank's API

One client's burst can stop another client's payments: here, 240.00 EUR.

A third-party provider, a company that acts for the bank's customers, sends 2 requests to the bank's API. The API allows both.

## good-day: The naive design: one limit for all clients

The API has one limit for all clients: 4 requests each second. The bank expects 2 from each client. The bank's app sends 2 payment requests of 120.00 EUR each, and the API allows both.

## burst: The third party sends 4 requests at once

A third-party defect sends 4 requests at once. The API allows all 4: the limit has room. Requests 3 and 4 break "No client exceeds its quota": the quota is 2.

## app-rejected: The API rejects the app's payments

The app sends its 2 payment requests. The API rejects both: the limit is full. This breaks "One client's burst never reduces another client's quota". Then the API rejects 1 more third-party request.

## payments-stopped: 240.00 EUR of payments do not start

The API rejects that request and allows the next one. It allowed 5 third-party requests and no app request: payments of 240.00 EUR did not start.

## own-bucket: The fix: a token bucket for each client

Give each client a bucket of 2 tokens. A request takes 1 token. The third party sends 4 requests at once again. The API allows 2 and rejects 2: the bucket is empty.

## four-values: The reply to a rejected request says when to send again

The reply carries 4 values. The table shows only the limit. The values are limit 2, remaining 0, reset 1 000 ms, retry-after 500 ms. After 500 ms, 1 token is back; after 1 000 ms, the bucket is full. Over HTTP, a common form is status 429 with a Retry-After header in whole seconds.

## app-allowed: The API allows the app's payments

The app sends its 2 payment requests. The API allows both from the app's own bucket: payments of 240.00 EUR start. Then the third party sends 1 more request, 500 ms after the burst.

## refill: The bucket gets 1 token back each 500 ms

So the API allows that request, and 1 more 500 ms later. Of the third party's 6 requests, the API allowed 4.

## alt-sliding-window: Alternative: a sliding window

A sliding window allows each client 2 requests in any 1 second. Here it rejects the request at 500 ms, which the token bucket allows. The end of the run is the same. It is the strictest design: the token bucket allowed 3 requests in the first second.

## alt-fixed-quota: Alternative: a fixed quota

A fixed quota counts 2 requests for each client in each clock second, then starts again. In this run it allows the same requests as the token bucket. It can allow 2 requests before a boundary and 2 after it. It is simple to state in a contract.

## costs: What a token bucket for each client costs

Indicative (verify with SME).

| Dimension   | Token bucket for each client                                    |
| ----------- | --------------------------------------------------------------- |
| Consistency | One step checks and counts, or 2 servers allow the last request |
| Latency     | 1 more call for each request                                    |
| Storage     | 2 numbers for each client                                       |
| Operations  | Clients wait 500 ms, then send together: add a random part      |
| Failure     | Client limits down: allow all, or reject all                    |

## when-not: When not to use a rate limit

- For a money limit, such as a daily payment limit: count it in the debit transaction (lesson B3, MF-43).
- To decide who can call the API: that is access control (lesson F12).
- To limit the total load: a quota for each client does not limit the sum (lesson E3).

## same-rule: The same rule for the bank's own app

Here the bank's own app sends the burst. The API allows 2 requests and rejects 2, with the same 4 values. The limit does not depend on who the client is.

## audit: What an auditor can check

The API allows the third party's 2 requests. Record each rejected request: client, time and the 4 values. An auditor can then check that the same rule applies to all clients. Equal service for third parties is commonly mapped to the PSD2 technical standards (verify with SME).

## decide-third-party-limit: Decide: a lower limit for third parties?

On payday the bank's app is slow. Keep the same rule for all, give third parties half of the app's limit, or block them at the peak? Keep the same rule. The other two stop the payments of customers who pay through a third party.

## decide-daily-limit: Decide: a daily payment limit

A customer can pay at most 1 000.00 EUR each day. Use the API rate limit to count the payments, or count the amount in the transaction of each debit? Do not use the rate limit: it counts requests, not money. With a count outside the transaction, payments in parallel can exceed the limit (MF-43, lesson B3).

## decide-reply-values: Decide: rejected clients send again at once

Your API rejects with no values, so rejected clients send again at once. Lower the limit, add the 4 values to each reply, or block those clients? Add the values: each client then knows when to send again. A lower limit rejects more payments. A block stops all payments of that client.

## decide-strict-cap: Decide: core banking has a hard limit

Core banking fails if one client sends more than 2 requests in any second. Token bucket, fixed quota or sliding window? Sliding window: never more than 2 in any second. A token bucket can allow 3, and a fixed quota 4. Then each client's payments fail.

## Outcomes

- explain-shared-limit: Explain how one client's burst stops another client's payments when all clients share one limit.
- describe-token-bucket: Describe how a token bucket allows a burst and then refills.
- read-reply-values: Read the 4 values in the reply to a rejected request: limit, remaining, reset and retry-after.
- compare-mechanisms: Compare a token bucket with a sliding window and with a fixed quota.
- weigh-costs: Name the costs of a rate limit for each client.
- name-the-limits: Name 3 problems that a rate limit does not solve.
- name-the-evidence: Name the evidence that shows the same rule for all clients.

## Predict

- burst: The bank's app now sends its 2 requests. What does the API do?
  - allows-both: It allows both: the app sent no burst.
  - rejects-both: It rejects both: the shared limit is full.
  - holds-both: It holds both until the second ends.
  - Reason: All clients share one limit, and the third party filled it. The API does not hold a request: it rejects at once.
- four-values: The bank's app now sends its 2 requests. What does the API do?
  - allows-both: It allows both: the app has its own bucket.
  - rejects-both: It rejects both: the burst came first.
  - holds-both: It holds both for 500 ms.
  - Reason: Each client has its own bucket. The third party emptied only its own bucket, so the app's bucket is full.
