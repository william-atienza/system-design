# Caching, and what must never be cached

## stakes: A cached balance approves a payment with no money

A service that decides a payment from a cached balance can approve money that is not there. One wallet ends 70.00 EUR below zero (MF-31).

The wallet has 500.00 EUR. The app reads the balance. The cache has no value, so the service reads the ledger and fills the cache.

## check: The naive design: check the cached balance

The customer pays 120.00 EUR. The cache has 500.00 EUR: a hit. The service approves and sends the debit. It does not read the ledger. In this design, only the service checks the balance.

## debit: The ledger posts the debit, and the key is deleted

The debit has no condition, so the ledger posts it: 380.00 EUR. Then the service deletes the key, so the cache cannot keep the old 500.00 EUR. The app shows the payment as paid.

## next-read: The next read shows 380.00 EUR

The next read is a miss. The service reads 380.00 EUR from the ledger and fills the cache again. Each cached value has an expiry time. The times here are examples, not rules.

## rent: The rent posts, and the cache does not know

The Standing orders job posts the rent of 450.00 EUR. The ledger has 50.00 EUR. The job does not know the cache, so it deletes no key. The cache keeps 500.00 EUR, and the app shows it with no age.

## approved: The service approves 120.00 EUR on an old balance

The customer pays 120.00 EUR. The service finds 500.00 EUR in the cache and approves. The ledger goes from 50.00 to −70.00 EUR. This breaks "The balance is never below 0.00 EUR". The cause: a debit decision used a cached balance.

## below-zero: The wallet is 70.00 EUR below zero

The app shows −70.00 EUR. The opposite case: a salary of 1 000.00 EUR arrives. The ledger has 1 050.00 EUR, and the cache has 50.00 EUR. The service refuses 120.00 EUR to a customer who has the money.

## display-only: The fix: the cache is for display only

The rent posts as before: ledger 50.00 EUR, cache 500.00 EUR. Now no payment decision reads the cache.

## age: Each shown balance has its age

The app shows 500.00 EUR, and how old this value is.

## refused: One conditional write in the ledger decides

The customer pays 120.00 EUR. The debit has a condition: the balance must be 120.00 EUR or more. The ledger checks and writes in one step (lesson B3). 50.00 is less than 120.00, so it refuses. The balance stays 50.00 EUR.

## true-balance: The app shows 50.00 EUR from the ledger

The service deleted the key after the reply of the ledger. So this read gets 50.00 EUR from the ledger.

## restart: The limit of the fix: 9 keys with one expiry time

A restart on payday morning empties the cache. The next reads fill 9 keys together, so all 9 get the same expiry time. Later, the time is after the expiry time of all 9: each value is old. The table shows 4 of them. Then 9 customers open the app.

## herd: The thundering herd: 9 reads at one time

Each value is old, so the service reads the ledger for each: 9 reads. This breaks "The ledger gets 4 reads or fewer at one time". The ledger works on 4 reads, and the other 5 wait in line.

## late: The payment has no reply in time

The customer pays 120.00 EUR, and the payment waits behind 5 reads. The ledger replies to 4 reads, and the payment still waits. The timer of the app runs out: unknown (lesson A2). The ledger can post the payment later.

## spread: Rule 1: a random part in each expiry time

The service adds a random part to each expiry time. So the 9 keys expire at different times, and few reads reach the ledger together.

## one-fill: Rule 2: one request fills a key

A hot key: many reads ask for one key at the moment it expires. One request reads the ledger. The customer reads the same key, and gets the old value with its age.

## in-time: The payment gets its reply in time

The customer pays 120.00 EUR. No request waits in line, so the ledger posts the payment. The app shows it as paid.

## options: 4 ways to show a balance

Indicative (verify with SME).

| Design                    | Pro and con                                   |
| ------------------------- | --------------------------------------------- |
| Expiry time               | Few ledger reads, but old until it expires    |
| Delete the key at a write | New, but one writer does not know the cache   |
| Fill from ledger events   | Writers do not change, but events can be late |
| Read a replica            | One store less, but it can be late            |

## first-key: The gateway checks the idempotency key

The gateway has an interceptor: code that runs before each request. It writes the idempotency key to the key cache with the value "in progress", only if the key is absent. This check and write is one step. The key is absent, so the payment continues. An example is `HandlerInterceptor` in Spring MVC, or a filter in Spring Cloud Gateway.

## copy-refused: The gateway refuses the second tap

The customer taps again, and the app sends the same key. The value is "in progress", so the gateway refuses the copy (HTTP 409). The service and the ledger do not see it. The gateway must refuse the same key with a different amount (lesson B1).

## reply-stored: The gateway stores the reply

The ledger posts the payment, with the key as its unique reference. The gateway replaces the value with the reply: "200 paid". The reply must stay longer than the app can retry. A crash can leave the value "in progress". Its short expiry time permits a new try.

## many-copies: Later copies get the stored reply

The app sends 3 more copies after timeouts (lesson A2). The gateway finds the stored reply and gives it. This is better than a refusal: the customer learns the result. Of 5 requests, only 1 reached the service.

## key-lost: The cache loses the key, and the ledger decides

The cache restarts and loses the key: the table shows "none". The next copy goes through. The ledger has the reference, so it refuses the second debit. The customer gets "paid", and the gateway writes the key again. The cache is the fast filter. The ledger database is the guarantee.

## other-customers: A key does not stop the reads of different customers

The gateway stops many copies of one request. Different customers send different requests, so each one goes on. Many customers who read at the same time can still make a herd. For them, use the 2 rules: a random part in each expiry time, and one fill.

## when-not: When not to use a cached value

- A decision about money, such as a debit or a limit check: ask the ledger.
- The only record of an idempotency key: the cache can lose it.
- A ledger that replies to each read in time: a cache only adds old values.
- A balance with holds: many banks show an available balance from the authorisation system (lesson B5).

## audit: What an auditor can check

A test with an old cached value shows that no debit decision reads the cache. An old shown balance can be a conduct problem (verify with SME). The cache holds customer data, so the data rules apply. This is commonly mapped to controls for access and retention (verify with SME).

## decide-values: Decide: which values a cache can hold alone

A branch list, a shown balance, a used daily limit, an idempotency key. For which is the cache sufficient? The branch list, and the shown balance with its age. The other 2 decide money. The cache can hold a copy of the key as a fast filter. The record in the ledger database decides.

## decide-hot-key: Decide: one hot key expires

One key gets most of the reads, and it expires. A random part does not help one key. What does? One request fills the key, and the others get the old value. Give that request a timeout.

## decide-cache-down: Decide: the cache is down on payday

Each read goes to the ledger. Which go first: balance reads or payments? Payments. Give them their own pool, so that balance reads cannot use it (lesson E1).

## Designs

- herd-same-expiry: one expiry time for all keys
- herd-spread-expiry: random expiry times and one fill
- gateway-key-cache: a gateway with a cache of keys

## Outcomes

- explain-old-decision: Explain how a debit decision from a cached balance puts a wallet below zero.
- apply-conditional-debit: Decide a debit with one conditional write in the ledger.
- show-age: Show a cached balance with its age.
- explain-herd: Explain how keys with one expiry time send many reads to the ledger together.
- stop-copies: Stop the copies of a payment at a gateway, and prevent a second debit in the ledger.
- select-cached-values: Select the values for which a cache is sufficient.

## Predict

- rent: The cache has 500.00 EUR after the rent. The customer pays 120.00 EUR. What does the service do?
  - approves: It approves the payment.
  - refuses: It refuses the payment.
  - reads-ledger: It reads the ledger first.
  - Reason: The cache has a value, so the service does not read the ledger.
- age: The debit asks the ledger, and the app shows 500.00 EUR. What does the customer get?
  - paid: The payment.
  - refusal: A refusal.
  - Reason: The ledger decides, and it has 50.00 EUR. The shown balance decides nothing.
- restart: 9 keys expire together, and 9 customers open the app. How many reads reach the ledger?
  - one: 1: the first read fills the cache.
  - four: 4: the ledger works on 4 at one time.
  - nine: 9: one for each key.
  - Reason: Each key is a different wallet. One read fills one key.
