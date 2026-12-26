# Caching, and what must never be cached

## stakes: A cached balance approves a payment with no money

A service that decides a payment from a cached balance can approve money that is not there. One wallet ends 70.00 EUR below zero (MF-31).

The wallet has 500.00 EUR. The app reads the balance. The cache has no value, so the service reads the ledger and fills the cache.

## check: The naive design: check the cached balance

The customer pays 120.00 EUR. The cache has 500.00 EUR: a hit. The service approves, and it does not read the ledger. In this design, only the service checks the balance.

## debit: The service debits the ledger and deletes the key

The service debits the ledger with no condition: 380.00 EUR. Then it deletes the key, so the cache cannot keep the old 500.00 EUR. The app shows the payment as paid. Its next read is a miss.

## next-read: The next read shows 380.00 EUR

The service reads 380.00 EUR from the ledger and fills the cache again. Each cached value has an expiry time. The times here are examples, not rules.

## rent: The rent posts, and the cache does not know

The Standing orders job posts the rent of 450.00 EUR. The ledger has 50.00 EUR. The job does not know the cache, so it deletes no key. The cache keeps 500.00 EUR, and the app shows it with no age.

## approved: The service approves 120.00 EUR on an old balance

The customer pays 120.00 EUR. The service finds 500.00 EUR in the cache and approves. The ledger goes from 50.00 to −70.00 EUR. This breaks "No debit decision uses a cached balance" and "The balance is never below 0.00 EUR".

## below-zero: The wallet is 70.00 EUR below zero

The app shows −70.00 EUR. The opposite case: a salary of 1 000.00 EUR arrives. The ledger has 1 050.00 EUR, and the cache has 50.00 EUR. The service refuses 120.00 EUR to a customer who has the money.

## display-only: The fix: the cache is for display only

The rent posts as before: ledger 50.00 EUR, cache 500.00 EUR. But now the cache is only for display. No payment decision reads it.

## age: Each shown balance has its age

The app shows 500.00 EUR, and how old this value is. The balance is old, and the app says so.

## refused: One conditional write in the ledger decides

The customer pays 120.00 EUR. The debit has a condition: the balance must be 120.00 EUR or more. The ledger checks and writes in one step (lesson B3). 50.00 is less than 120.00, so it refuses. The balance stays 50.00 EUR.

## true-balance: The app shows 50.00 EUR from the ledger

The service deleted the key after the reply of the ledger. So this read gets 50.00 EUR from the ledger. The customer sees why the bank refused.

## restart: The limit of the fix: 12 keys with one expiry time

A restart on payday morning empties the cache. The next reads fill 12 keys in one moment, so all 12 get the same expiry time. Later, 12 customers open the app.

## herd: The thundering herd: 12 reads at one time

Each key is expired, so each read is a miss. 12 reads reach the ledger together: it works on 4 at one time. This breaks "The ledger gets 4 reads or fewer at one time". A payment of 120.00 EUR waits. The timer of the app runs out: unknown (lesson A2).

## spread: Rule 1: a random part in each expiry time

The service adds a random part to each expiry time. So the 12 keys expire at different times, and few reads reach the ledger together. The seed gives the random parts.

## one-fill: Rule 2: one request fills a key

A hot key: many reads ask for one key at the moment it expires. One request reads the ledger and fills the key. The others get the old value with its age. The payment of 120.00 EUR gets its reply in time.

## options: 4 ways to show a balance

| Design                       | Pro                     | Con                            |
| ---------------------------- | ----------------------- | ------------------------------ |
| Cache with an expiry time    | Few ledger reads        | Old until it expires           |
| Delete the key at each write | New after each write    | One writer does not know it    |
| Fill from ledger events      | No writer must know it  | Late events (lesson D1)        |
| No cache: read a replica     | One store less          | A late replica (lesson C2)     |

## costs: What the cache for display costs

Indicative (verify with SME).

| Dimension  | Cache for display                            |
| ---------- | -------------------------------------------- |
| Risk       | A shown balance can be old                   |
| Load       | An empty cache sends each read to the ledger |
| Operations | One more store, with customer data           |

Client retries make the same load (lesson E2).

## when-not: When not to use a cached value

- A decision about money, such as a debit or a limit check: ask the ledger.
- A ledger that answers each read in time: a cache only adds old values.
- A balance with holds: many banks show an available balance from the authorisation system (lesson B5).

## audit: What an auditor can check

A test with an old cached value shows that no debit decision reads the cache. An old shown balance can be a conduct problem (verify with SME). The cache holds customer data, so the data rules apply. This is commonly mapped to controls for access and retention (verify with SME).

## decide-salary: Decide: the salary arrived

A salary of 1 000.00 EUR posts. The cache has 50.00 EUR, and the customer pays 120.00 EUR. Which read decides: the cache or the ledger? The ledger, in one conditional write. The cache refuses a customer who has the money.

## decide-values: Decide: which values a cache can hold

A branch list, a shown balance, a used daily limit, an idempotency result. Which can a cache hold? The branch list, and the shown balance with its age. The other 2 decide money: keep them in the book of record.

## decide-hot-key: Decide: one hot key expires

One key gets most of the reads, and it expires. A random part does not help one key. What does? One request fills the key, and the others get the old value. Give that request a timeout.

## decide-cache-down: Decide: the cache is down on payday

Each read goes to the ledger. Which go first: balance reads or payments? Payments. Give them their own pool, so that balance reads cannot use it (lesson E1). Some customers see no balance for a short time.

## Designs

- herd-same-expiry: one expiry time for all keys
- herd-spread-expiry: random expiry times and one fill

## Outcomes

- explain-old-decision: Explain how a debit decision from a cached balance puts a wallet below zero.
- apply-conditional-debit: Decide a debit with one conditional write in the ledger.
- show-age: Show a cached balance with its age.
- explain-herd: Explain how keys with one expiry time send many reads to the ledger together.
- select-cached-values: Select the values that a cache must never hold.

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
- restart: 12 keys expire together, and 12 customers open the app. How many reads reach the ledger?
  - one: 1: the first read fills the cache.
  - four: 4: the ledger works on 4 at one time.
  - twelve: 12: one for each key.
  - Reason: Each key is a different wallet. One read fills one key.
