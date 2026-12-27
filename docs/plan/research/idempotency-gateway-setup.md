# How to set up the idempotency key check in an interceptor and a gateway: design record (2026-12-27)

The owner wrote on 2026-12-26 (23:05 UTC), about lesson C4: "for C4, I think the best way to show preventing a duplicate transaction and solving thundering herd using cache is to have an api gateway that will check the transaction of idempotency key via interceptor (can be Spring Boot interceptor class) and using the idempotency key from the header/payload, it will check the cache if present and of the status. the gateway/interceptor should reject if the idempotency key is already in the cache and if the status is in progress/processing/processed/paid/etc... and proceed if not in the cache yet. Later on, there should be instruction on how to setup interceptor and gateway".

The lesson change is a slice of P1-103. This page is the plan of the last sentence: the setup instruction. It holds the instruction in outline, the decisions of the lead, and the source of each product fact. No SME has checked it. No code on this page was compiled. No build work starts until the owner says continue.

## In short

| Item | Value |
|---|---|
| What the learner gets | One instruction with 6 parts, and 2 labs that the instruction explains line by line |
| Lessons that link to it | C4 (the gateway and the cache of keys), B1 (the key and the stored reply) |
| Languages | Java first, then Kotlin. Spring Boot is a framework of the 2 languages. Rust, Go and TypeScript get no lab here |
| Labs | `labs/idempotency-check/<language>/` (the service) and `labs/idempotency-gateway/<language>/` (the gateway) |
| The page | `docs/labs/idempotency-check.md`, shown on the site with the labs |
| Tasks | P4-96 to P4-99, all Pending, milestone M5: 31.1 agent-hours |
| Tasks that get one line | P1-103, P4-05, P4-14, P4-78, P4-80, P4-81 |
| Not changed | ADR-006 and ADR-015. No lesson, no catalogue entry and no cloud part is new |

**The main point.** The cache is a fast filter. The database is the guarantee. The check in the cache stops most copies before they cost a database transaction. A cache can lose a key, so a unique constraint in the database stops the copy that gets through.

## Words

| Word | Meaning on this page |
|---|---|
| Key | The value of the `Idempotency-Key` header. The client makes it. One key is one payment order |
| Claim | The one atomic step that writes the key to the cache only if it is absent |
| Record | The cache entry of a key: the status, the claim token, the fingerprint and the stored reply |
| Fingerprint | A hash of the request. It shows that 2 requests with one key are the same request |
| Stored reply | The reply of the first request. A later copy gets it again |
| Interceptor | Code of Spring MVC that runs before the controller: `HandlerInterceptor` |
| Filter | Code that runs before and after the full request. A servlet filter in a service. A gateway filter in Spring Cloud Gateway |

## The replies

The draft of the IETF on the `Idempotency-Key` header gives the status codes [S1]. It is a draft, not a standard. Version 09 has the date 2026-11-21, and it expires on 2027-05-25.

| Case | Reply | Source |
|---|---|---|
| The key is absent on a route that needs it | 400 | [S1], section 2.7 |
| The key is new | The request continues | [S1] |
| The key is in the cache with the status `in_progress` | 409. The client can send the same request again later | [S1], section 2.7 |
| The key is in the cache with the status `done`, and the fingerprint is equal | The stored reply | [S1], section 2.6: a reply that agrees with the completed request |
| The key is in the cache, and the fingerprint is different | 422. The check does not send the stored reply | [S1], sections 2.4 and 2.7 |

The owner wrote "reject" for a key that is done. The plan sends the stored reply and not a refusal. The customer then learns that the payment is paid. Lesson C4 shows the same behaviour. This is decision 2 below.

## The record in the cache

- **Name of the entry:** `idem:{client id}:{key}`. The client id comes from the authenticated identity. It never comes from a header that the client can set.
- **Fields:** `status` (`in_progress` or `done`), `token` (a random value of this request), `fingerprint`, and for `done` the `reply` (status code and body).
- **The claim is one command:** `SET idem:{client id}:{key} {record} NX EX 30`. `NX` sets the entry only if it does not exist. `EX` sets the expiry time in seconds [S6]. A null reply means that the entry exists [S6].
- **Never do the claim as 2 commands** (read, then write). Two copies that arrive at the same moment both read "absent", and both continue.
- **Two expiry times.** `in_progress` expires after a short time: longer than the longest payment, 30 seconds in the lab. `done` expires after a long time: longer than the time in which a client can send a copy, 24 hours in the lab. Publish the long time to the clients [S1].
- **The change to `done` is a compare-and-set.** It writes only if the entry still holds the token of this request. A script does this in one step. Some servers have an option of `SET` for it [S6]. P4-96 verifies which.
- **Reply 2xx, or a final refusal of the business (4xx):** write `done` with the reply.
- **Reply 5xx, or no reply in time:** delete the entry, with the same compare on the token. The client can then send the request again. The database decides if the first request did the payment.

## The instruction, in 6 parts

P4-98 writes the instruction from this outline. Each step names the line of the lab that does it.

### Part 1: the interceptor in a Spring Boot service

1. Add the web, cache client and test dependencies. P4-96 pins each version through a dependency issue.
2. Write the cache port: `claim`, `read`, `complete` and `release`. Write an in-memory fake with a fake clock for the unit tests.
3. Write the adapter for the cache. `claim` is the one command above. In Spring Data Redis, the method is `setIfAbsent` with a duration (not verified: P4-96 reads the Javadoc).
4. Write a class that implements `HandlerInterceptor`. `preHandle` runs before the controller. If it returns `false`, the controller does not run [S2].
5. In `preHandle`: read the header. If it is absent, write 400 and return `false`. Validate the form of the key.
6. Call `claim`. If the claim succeeds, keep the token in a request attribute and return `true`.
7. If the claim fails, read the record. For `in_progress`, write 409 and return `false`. For `done`, write the stored reply and return `false`.
8. Register the interceptor: a configuration class implements `WebMvcConfigurer` and overrides `addInterceptors`. Use `addPathPatterns` for the payment routes only [S3].
9. Run the 2 failing tests of part 4 that show the limits of the interceptor. Then do part 2.

Sketch of step 8 (not compiled; P4-96 compiles and tests the real code):

```java
@Configuration
class WebConfig implements WebMvcConfigurer {
    private final IdempotencyInterceptor interceptor;

    WebConfig(IdempotencyInterceptor interceptor) {
        this.interceptor = interceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(interceptor).addPathPatterns("/payments/**");
    }
}
```

### Part 2: what an interceptor cannot do well, and the filter

| Limit | Fact | What does it |
|---|---|---|
| Store the reply | For `@ResponseBody` and `ResponseEntity` methods, the response is written and committed before `postHandle` runs [S2] | `ResponseBodyAdvice` [S2], or a servlet filter with `ContentCachingResponseWrapper` (not verified: P4-96 reads the Javadoc) |
| Read the body for the fingerprint | The body is a stream that a servlet reads one time (general servlet behaviour; P4-96 gives the source). `ContentCachingRequestWrapper` keeps only the content that was read, up to a limit [S4] | A servlet filter that reads the body up to a size limit and makes the fingerprint. It gives the same bytes to the controller |
| Be a security layer | The Spring documentation says that interceptors are not ideally suited as a security layer. It recommends Spring Security or the servlet filter chain [S2] [S3] | Authentication stays in the security filter chain. It runs before the check |

1. Write one servlet filter that runs after the security filter chain. It does the claim, the 3 refusals, the fingerprint and the stored reply.
2. Remove the interceptor from the registry, or keep only the header check in it. Never run 2 claims for one request.
3. The fix variant of the lab uses the filter. The interceptor stays in the lab as the first variant, because the owner named it.

### Part 3: the gateway

1. Use the WebFlux server of Spring Cloud Gateway. The reference names 2 servers, WebFlux and Web MVC [S5]. The page that we read is for version 5.1.0.
2. Write the check as a gateway filter factory: a class that extends `AbstractGatewayFilterFactory`. Its name must end in `GatewayFilterFactory` [S5]. A `GlobalFilter` applies to all routes [S5], so it is not the choice for payment routes only.
3. The logic before `chain.filter` does the claim and the refusals. The logic after `chain.filter` writes `done` [S5].
4. Use the reactive cache client. Never block in a gateway filter (not verified: P4-97 gives the source).
5. To store the reply, the filter must keep the response body. A response decorator does this (not verified: P4-97 gives the source and sets the size limit).
6. Add the filter to the payment routes only, in the route configuration.
7. **Use one place for the check.** If the gateway has the check, the service has no interceptor and no filter for it. A claim in 2 places makes the service refuse the request that the gateway permitted.
8. The service keeps the unique constraint of part 5 in each case.

### Part 4: the tests

Each test fails on the naive variant first.

| Test | Naive variant | Result with the fix |
|---|---|---|
| Two requests with one key at the same moment | Read, then write: the 2 requests continue | One continues. One gets 409. One payment in the database |
| A copy after the payment is done | A plain refusal | The stored reply, and no call to the service |
| One key with a different amount | The stored reply of a different payment | 422 |
| A request with no key | It continues | 400 |
| The cache starts again and loses the keys | Two debits, if the database has no constraint | The copy gets through the check. The constraint refuses the second debit. The service sends the result of the first |
| The service stops between `in_progress` and `done` | An entry with no expiry time refuses the client for ever | The entry expires after 30 seconds. The next copy continues, and the database decides |
| The first request ends after its entry expired | It writes `done` on the entry of a later request | The compare on the token fails. It writes nothing |
| The cache does not answer | The check waits, or it refuses each payment | See "If the cache is down" |
| Client B sends the key of client A | Client B gets the reply of client A | Two entries. Client B gets no data of client A |
| A body or a reply above the size limit | The cache holds it | 413 for the body. For the reply: the status and the payment id only |

The unit tests use the in-memory fake and the fake clock. One test for each cache case runs with a real cache in a container. It uses an expiry time in milliseconds, and no sleep longer than that time.

### Part 5: the unique constraint, the guarantee

1. The payment table has a unique constraint on the client id and the key.
2. The service writes the key, the fingerprint and the reply in the transaction of the posting. The idempotency lab does this (P4-05, P4-14). This lab uses that code again. It does not write a second store.
3. If the insert breaks the constraint, the service reads the row. It sends the stored reply, or 422 if the fingerprint is different.
4. After the commit, the check writes `done` to the cache. If this write fails, the database row is still correct.

### Part 6: security and limits

| Rule | Why |
|---|---|
| The client id in the entry name comes from the authenticated identity | A client must not read or block the key of a different client [S1], section 5 |
| Validate the key before the cache call: 16 to 64 characters, letters, digits, `-` and `_` | A key with no fixed form can change the cache lookup [S1], section 5. The draft recommends a UUID [S1] |
| The stored reply holds the payment id, the status and the amount. It holds no card number and no security code | A cache is not a card data store (F1) |
| The body limit is 64 KB, and the stored reply limit is 8 KB (lab values) | A large body or reply fills the cache |
| Each entry has an expiry time | An entry with no expiry time fills the cache and can block a client for ever |
| The cache connection uses TLS and a password or a role | The entries hold payment results |
| No log line has the full key with customer data | A key can identify a payment |

### If the cache is down

**Decision: the check fails open, and only because the database has the constraint.** The request goes to the service. The constraint stops a second debit. The check has a short time-out for each cache call (50 ms in the lab) and a circuit breaker (E1). A meter counts each request that got through with no check.

- Fail closed makes each cache fault a payment outage. The cache is then as important as the ledger database.
- Fail open has a cost: the database gets each copy. A rate limit for each client (E2) must be there. The Azure documentation gives the same advice for a cache that is not available [S9].
- A system with no unique constraint must fail closed. It also must not use this design.

## Managed gateways

Read on 2026-12-27, through a tool that gives stored copies. "Not found" means: not on the pages that we read.

| Gateway | Can it do the atomic check itself? | What we read |
|---|---|---|
| Amazon API Gateway | Not found. Use your code | A Lambda authorizer gets headers, query strings, stage variables and context variables. It gives back an IAM policy, so it can refuse but it cannot send a stored reply. With authorization caching, the gateway does not call the function again [S8]. The page names no request body in the input (not verified for all API types) |
| Azure API Management | Not for 2 copies at the same moment | The policies `cache-lookup-value` and `cache-store-value` read and write a value by key, with a duration. The page shows no option "only if absent". It says that the store is asynchronous. The built-in cache is volatile. An external cache that is compatible with Redis is possible [S9]. So the read and the write are 2 steps |
| Google Cloud: Apigee | Not verified | The policies LookupCache and PopulateCache exist [S10]. We could not read their text. P4-98 reads them |
| Google Cloud: API Gateway | Not verified | P4-98 reads the documentation |
| Spring Cloud Gateway, run by the team on a container service | Yes, with the filter of part 3 | It is your code. It runs the same on the 3 clouds |

**What this means.** No managed gateway in this table has a documented atomic key check that sends a stored reply. A team with a managed gateway puts the check in the service (parts 1 and 2). The managed gateway keeps its work: the throttle, the quota and the authoriser (P4-80, P4-81).

**ADR-015.** The API gateway is one of the four cloud parts. This check does not pass the demand test: no setting of a managed gateway decides the failure. So the check gets no OpenTofu code. The gateway modules of P4-80 and P4-81 get one comment that says so.

## Decisions of the lead, which the owner can change

1. **The check has 2 places in the instruction, and a team uses one.** The service (interceptor, then filter) and the gateway (Spring Cloud Gateway). The owner named the 2.
2. **A key that is done gets the stored reply, not a refusal.** The draft of the IETF says so [S1], and the customer learns the result.
3. **The lab keeps the interceptor as the first variant and the filter as the fix.** The Spring documentation gives the 2 limits of an interceptor [S2].
4. **Java and Kotlin only.** Spring Boot is a JVM framework. A middleware in Rust, Go and TypeScript is a possible later task of about 22 agent-hours.
5. **The cache in the lab is Valkey.** Its licence is BSD 3-clause [S7]. The technology list reads Valkey as an alias of `redis`. P4-96 opens the dependency issue.
6. **Fail open, with the constraint.** See "If the cache is down".
7. **The key comes from the header only.** The owner wrote "header/payload". A key in the body needs the body before the claim, and the draft defines a header [S1]. The instruction says this in one sentence.
8. **No new lesson and no new catalogue entry.** C4 and B1 link to the instruction.

## What is not verified

- No code ran. The sketches are not compiled.
- Spring Data Redis `setIfAbsent`, `ContentCachingResponseWrapper`, the response decorator and the rule "never block" in a gateway filter: from the knowledge of the lead, with no page read.
- The compare-and-set option of `SET`: the Redis page names conditions with `IFEQ` [S6]. The server version that has them, and Valkey, are not verified.
- Apigee and Google Cloud API Gateway: not read.
- Amazon API Gateway: we read one page. A different API type can differ.
- The versions of Spring Boot and of the cache: P4-96 pins them.
- The tool gave stored copies. The date of each copy is in the source list.

## Tasks

| Task | What | Owner | Hours |
|---|---|---|---|
| P4-96 | The idempotency check lab in a Spring Boot service, Java first, then Kotlin: interceptor, filter, cache port, the tests of part 4 | Lab Engineer (Java, Kotlin) | 7.5 |
| P4-97 | The idempotency gateway lab on Spring Cloud Gateway, Java first, then Kotlin: the filter factory, the route, the same tests through the gateway | Lab Engineer (Java, Kotlin) | 7.5 |
| P4-98 | The setup instruction, `docs/labs/idempotency-check.md`: 6 parts, the managed gateway table with each cell verified, links from C4 and B1 | Technical Writer | 7.5 |
| P4-99 | Expert and security review of the 2 labs and the instruction | Principal Software Engineer | 8.6 |

Order: P4-96, P4-97, P4-98, P4-99. P4-96 starts after the C4 slice of P1-103 and after the idempotency labs (P4-05, P4-14).

## Sources

| Id | Source | Read |
|---|---|---|
| S1 | IETF, "The Idempotency-Key HTTP Header Field", draft-ietf-httpapi-idempotency-key-header-09, 2026-11-21: <https://www.ietf.org/archive/id/draft-ietf-httpapi-idempotency-key-header-09.html> | Copy of 2026-12-26 |
| S2 | Spring Framework reference 7.1.1, "Interception": <https://docs.spring.io/spring/reference/web/webmvc/mvc-servlet/handlermapping-interceptor.html> | 2026-12-27 |
| S3 | Spring Framework reference, "Interceptors" (MVC configuration): <https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-config/interceptors.html> | 2026-12-27 |
| S4 | Spring Framework Javadoc 5.3.1, `ContentCachingRequestWrapper` (an old version; P4-96 reads the current one): <https://docs.spring.io/spring-framework/docs/5.3.1/javadoc-api/org/springframework/web/util/ContentCachingRequestWrapper.html> | 2026-12-27 |
| S5 | Spring Cloud Gateway reference 5.1.0, "Developer Guide" (WebFlux server): <https://docs.spring.io/spring-cloud-gateway/reference/spring-cloud-gateway-server-webflux/developer-guide.html> | Copy of 2026-12-17 |
| S6 | Redis documentation, command `SET`: <https://redis.io/docs/latest/commands/set/> | Copy of 2026-12-26 |
| S7 | Linux Foundation, "Linux Foundation Launches Open Source Valkey Community", 2024-03-28: <https://linuxfoundation.org/press/linux-foundation-launches-open-source-valkey-community> | Copy of 2026-12-26 |
| S8 | Amazon API Gateway developer guide, "Use API Gateway Lambda authorizers": <https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-use-lambda-authorizer.html> | Copy of 2026-12-19 |
| S9 | Azure API Management, policy `cache-store-value`: <https://learn.microsoft.com/azure/api-management/cache-store-value-policy> | Copy of 2026-11-04 |
| S10 | Apigee, "LookupCache policy" (title only): <https://docs.cloud.google.com/apigee/docs/api-platform/reference/policies/lookup-cache-policy> | Not read |
