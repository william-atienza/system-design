# Module F, security lessons for applications, infrastructure and data: design record (2026-12-27)

The owner asked on 2026-12-27: "main Security lesson should have sub-lessons dedicated to all Security-related(apps, infrastructure, data) for fintechs and banks showing audience how to properly use it when to use it, pros and cons, etc..". This page holds the design, its limits and the source of each fact. It is a plan change only. No SME has checked it. No build work starts until the owner says continue.

## In short

| Item | Value |
|---|---|
| Module | F stays one module. It gets one entry lesson (F14) and 4 groups: Applications, Infrastructure, Data, Govern and respond |
| Existing lessons | F1 and F3 to F13 keep their IDs and their content. Each one goes into a group. None is live today |
| New lessons | 10: F14 to F23. 2 are `concept` (F14, F20) and 8 are `design` |
| The four asks | How to use, when to use, pros and cons, alternatives: in each of the 22 lessons, in existing anatomy parts. No tenth part |
| Failures | New: MF-152 to MF-164 (13 entries) |
| Milestones | F14 in M3b, at the end of batch 5. F15 to F23 in M3c, as batch 11b |
| Tasks | 27: P0-98, P1-350 to P1-371, P2-65, P4-100 to P4-102. 227.8 agent-hours |
| Plan numbers that change | 118 lessons. Module F has 22. M3b ships 24 and M3c ships 29. The catalogue has 162 live entries |

**The main point.** A security control stops some threats and no others. A team must know where each control goes, which control to build first, and what each control costs. The entry lesson gives the map and the order. Each sub-lesson teaches one control with a build order, a test for each step, its costs and its alternatives.

## Coverage: what an architect needs, and where it is taught

"Gap" means that no planned lesson teaches the subject. A subject with a lesson gets no new lesson.

| Area | Subject | Taught by | Result |
|---|---|---|---|
| Start | Which control goes where, and which to do first | S3 playbook gives frameworks for each system. No lesson gives a map or an order | Gap: F14 |
| Applications | Customer authentication, SCA, step-up, device binding | F11 | Covered |
| Applications | The session after sign-in: cookies, tokens, refresh, logout, mobile storage | Labs only (P4-23, the Swift labs) | Gap: F15 |
| Applications | Authorisation for customers and staff: roles, attributes, relations, policy engine | F8 (service to service), F12 (third party, object check), F10 (2 persons), P4-18 lab | Gap: F16 |
| Applications | Open-banking access and consent | F12 | Covered |
| Applications | Request signing, webhooks, non-repudiation | F6 | Covered |
| Applications | Maker-checker and segregation of duties | F10 | Covered |
| Applications | Input validation, injection, safe logging, safe crypto use | F7, F12 and the 7 lab patterns of P4-18 | Covered |
| Applications | Payment page scripts in the browser | S3 names it. F9 has the dependency | Small gap: one build step in F15 |
| Applications | Fraud and its detection | F11, module Q | Covered |
| Infrastructure | The API edge: gateway, WAF, bot and DDoS defence, schema validation | E2 (rate limits), E3 (load shedding), cloud lab "API gateway" | Gap: F17 |
| Infrastructure | Service identity, mTLS, policy for each call | F8 | Covered |
| Infrastructure | Network segments, private access, outbound control | P4-25 lab has NetworkPolicy. No lesson | Gap: F18 |
| Infrastructure | Cloud account boundaries and guardrails | No lesson. ADR-015 keeps networks and identity out of the cloud labs | Gap: in F18 |
| Infrastructure | Cluster and container hardening | F8, F9, P2-18, P4-24, P4-25 | Covered |
| Infrastructure | Secrets for services, and privileged access for persons | F4 (keys), F8 (short-lived credentials), F10 (break-glass rule), P4-18 lab | Gap: F19 |
| Infrastructure | Sign-in of staff and administrators: one identity for each person, a phishing-resistant factor, removal when a person leaves | S3 names it. F11 is for customers | Gap: in F19 |
| Infrastructure | Encryption in transit, and the life of certificates | F8, F4 | Covered |
| Infrastructure | Build pipeline and supply chain | F9 | Covered |
| Infrastructure | Patches for running systems | F9 has the dependency only | Small gap: one build row in F9 |
| Infrastructure | Loss of a region | G3, G4, C1 | Covered |
| Data | Tokenisation and card data scope | F1 | Covered |
| Data | Keys, envelope encryption, rotation, HSM | F4 | Covered |
| Data | Which protection method for which threat: disk, field, token, mask, hash | F1 compares 2 methods. No lesson compares all | Gap: F20 |
| Data | Database roles, masked views, test data, exports | S3 names them. No lesson | Gap: F21 |
| Data | Residency, minimisation, retention | F5 | Covered |
| Data | Tamper-evident audit log | F3 | Covered |
| Data | A backup that survives an attacker with administrator rights | G3 and C1 teach replicas. A replica copies the damage | Gap: F22 |
| Govern and respond | Threat modelling | F7 | Covered |
| Govern and respond | Security events, detection rules and alerts | F3 has the log. F13 starts at the alert. Module Q watches payments | Gap: F23 |
| Govern and respond | Incident response | F13 | Covered |

## Structure of module F

| Order | Group | Lessons (new in bold) | Question of the group |
|---|---|---|---|
| 1 | Start here | **F14** | Which control goes where, and which first? |
| 2 | Applications | F11, **F15**, **F16**, F12, F6, F10 | Who is this, what can this person do, and can we prove the request? |
| 3 | Infrastructure | **F17**, F8, **F18**, **F19** | What can reach the service, and what can the service reach? |
| 4 | Data | F1, F4, F5, **F20**, **F21**, F3, **F22** | What is stored, who can read it, and can we get it back? |
| 5 | Govern and respond | F7, F9, **F23**, F13 | How do we find threats, ship safely, see an attack and respond? |

- The module page shows F14 first, then the 4 groups in this order. The order in a group is the reading order.
- A prerequisite in a different group comes before the order of the groups.
- A lesson has one group. `lesson.toml` gets an optional field `group` (P0-98). Other modules do not use it.
- F2 stays retired. F14 to F23 are new IDs. No ID changes.

**Candidates that are not lessons.**

| Candidate | Decision | Reason |
|---|---|---|
| Cloud account and cluster guardrails, as its own lesson | Merged into F18 | An account boundary and a network segment answer one question: what can one breach reach? Cluster guardrails are in F8, F9 and P4-25 |
| Data exit control, as its own lesson | Split between F18 and F21 | The outbound network path is in F18. The export limit and the test copy are in F21. The alert is in F23 |
| Masking and test data, apart from database access | Merged into F21 | A masked view and a masked test copy are two uses of one database role design |
| Mobile app hardening | Not a lesson | F11 has device binding. F15 has token storage on a phone. The Swift labs have attestation and pinning |
| Secure coding patterns | Not a lesson | P4-17, P4-18, P4-22 and P4-23 teach them as code, with a failing test first |
| Kubernetes and container hardening | Not a lesson | F8, F9, P2-18, P4-24 and P4-25 have them |
| Workstations of operators, physical security, staff training | Not a lesson | They are not system design. F19 names the administrator path. The playbook names the others |
| Vulnerability and patch management | One build row in F9, and a place in the baseline of F14 | It is a process with a deadline, not a design. The lab of P4-24 scans images |
| Penetration tests and threat-led tests | Not a lesson | S2 names the methods, and the playbook gives them for each system |
| Third-party and outsourcing risk | Not a lesson | It is a contract and oversight duty. S1 names DORA. The playbook gives it for each system |
| Privacy threat modelling (LINDDUN) | Not a lesson | F7 is responsible for the methods. S2 names LINDDUN |
| A fifth cloud lab part for guardrails | Not added | The list of ADR-015 is closed, and it keeps networks and identity out. F18 names the services in text |

## The four asks in each lesson of module F

The owner asks for 4 things. Each one has a fixed place in the nine anatomy parts. The rules apply to F1, F3 to F13 and F14 to F23.

| Ask | Part | Rule |
|---|---|---|
| How to use it | 4, The fix | The last step of part 4 is the step `build`: a table with the order, the part and one test for each row. It has 4 to 7 rows. A team can run each test. G3 is the example |
| When to use it | 6, Trade-off table, and 9, Decide | The table gets the row "Select it when", for the fix and for each alternative. One "decide" question has the fix as its answer. One has an alternative or "no control" as its answer |
| When not to use it | 7, When not to use | No change. Each line names what to use in its place, with a lesson link |
| Pros and cons | 6, Trade-off table | The table gets the rows "Main gain" and "Main cost", above the 5 fixed dimensions |
| Alternatives | 5, Alternatives | 2 alternatives or more. Each one has a sentence that starts "Better when" |

- **No tenth part.** Parts 6 and 7 are prose in the schema (`crates/lesson-schema/src/lesson.rs`). The 3 new rows need no schema change.
- **Concept lessons.** F14 and F20 include part 4 with the step `build`. Parts 2 and 3 stay optional.
- **Check.** P0-98 adds an `sdc check` rule for module F: the step `build` exists, and the 3 rows exist. P1-350 adds the rules to the authoring guide.
- **P1-37 (F1, F3 to F6) and P1-52 (F7 to F13)** get 4 lines in "Implementation notes" and one acceptance check:
  - Each script has the step `build` with one test for each row. One row is the control that prevents the money or data failure.
  - The trade-off table has the rows "Main gain", "Main cost" and "Select it when".
  - Each alternative has a "Better when" sentence. The "decide" questions follow the rule above.
  - `lesson.toml` has `group`: `data` for F1, F3, F4, F5; `applications` for F6, F10, F11, F12; `infrastructure` for F8; `govern-respond` for F7, F9, F13. P1-37 can finish before P0-98. Then P0-98 adds the field to these lessons. P1-52 waits for P0-98.
  - Acceptance: `cargo run -p sdc -- check` gives no error of the new rule.
- The hours of P1-37 and P1-52 do not change. A build table is about 5 rows for each script.

## The new lessons

All names, dates and amounts are invented. "Commonly mapped to" names a control family that teams often link to the design. It is not a statement about any audit result. Each requirement number needs the check "(verify with SME)" unless the Sources section says that it was read. Scene limit: 9 boxes and 12 edges.

### F14 The security map: which control goes where, and which to build first

- **Group, kind:** Start here; `concept` (parts 1 and 4 to 9; part 4 has only `build`).
- **Question:** You have one year and a small team. Which controls do you build first?
- **Failure:** A wallet firm bought a WAF and one penetration test. A database password was in a code repository. The network was flat, and no alert existed. An intruder stayed 23 days: 310 000.00 EUR.
- **Naive design:** The team buys the controls that it knows, in the order that vendors offer them.
- **The fix:** One map of a payment path with 3 layers (application, infrastructure, data) and the govern-and-respond ring. Each control has a place on the map and a link to its lesson. A baseline comes first. Then the threat model (F7) sets the order by money at risk.
- **How to use:** 1. Draw your payment path and mark each data class (test: each store has a class). 2. Mark each baseline control as present or absent (test: each "present" has a test or a record as evidence). 3. Run F7 on the path (test: the top 5 threats each name a layer). 4. Select the next 3 controls by money at risk and effort (test: one decision record for each, TK1). 5. Repeat at each large change (test: the map has a date that is later than the last release of a new flow).
- **Baseline, first proposal (verify with SME):** strong sign-in for staff (F19), no secret in code (F19, F9), patches before a deadline (F9), an isolated backup with a restore test (F22), central logs with 5 rules and an owner (F23), separate production and test accounts (F18). The baseline is for the staff and the systems of the firm. The sign-in of customers (F11) is a legal duty in some regions, so it is not a choice of order.
- **When to use:** At the start of a product. Before a security budget. When a new flow or data class arrives.
- **When not to use:** As a risk assessment, as an audit scope, or as proof that a control works. The map shows places, not strength.
- **Pros:** One page that product, engineering and risk teams can read. It shows a layer with no control. **Cons:** It hides depth. A box with a tick can be a weak control.
- **Alternatives:** (a) Checklist of one standard first. Better when an assessment has a date and a fixed scope, such as card data. (b) Edge products first. Better when an attack is in progress on a public API. (c) Incident-led order. Better when an incident just ended, and only for its cause.
- **Prerequisites:** A1. Links, not prerequisites: each lesson of module F, TK1, TK3.
- **Borders:** F7 is responsible for the method that finds threats. F14 and F7 show defence in depth. The Security playbook (P1-46, P1-47) is responsible for frameworks for each system. F14 teaches no control. It runs no new model: its stills use the model of F7.
- **Scene, 9 boxes:** Customer app, Edge, Payments service, Identity and policy, Database, Backup vault, Build pipeline, Logs and alerts, Staff access. The 3 layers are zones.
- **Commonly mapped to:** NIST CSF 2.0 (the 6 functions are the legend). CIS Controls v8.1, the first implementation group as a baseline (verify with SME).
- **Cloud views:** Names only. Each box shows the service that its own lesson names.

### F15 Sessions and tokens in web and mobile apps

- **Group, kind:** Applications; `design`.
- **Question:** After sign-in, what does the browser or the phone hold, and how does the bank end it?
- **Failure:** A web app kept its tokens in browser storage. A script on the page copied them. The customer signed out and changed the password. The refresh token stayed good for 30 days: 3 transfers to payees that the customer trusted before, 4 200.00 EUR.
- **Naive design:** The browser app holds an access token and a 30-day refresh token. Sign-out deletes the local copy only.
- **The fix:** A backend for the frontend holds the tokens. The browser holds a session cookie that a script cannot read. The server keeps a session record and can end it. Access tokens are short. A refresh token is good one time. The phone keeps its token in the hardware-backed store.
- **How to use:** 1. Server session record with an end operation (test: after sign-out, the old cookie gets a refusal). 2. Backend for the frontend, with `Secure`, `HttpOnly` and `SameSite` on the cookie (test: no token is in browser storage). 3. Cross-site request defence (test: a POST from a different site is refused). 4. Short access token and one-time refresh token (test: a second use of an old refresh token ends the session). 5. End each session at a password change and at a device removal (test: 2 devices, one change, 0 live sessions). 6. Phone: the token is in the keystore, not in app preferences (test: an app data backup holds no token). 7. Payment page: a list of permitted scripts and a strict content policy (test: a script that is not on the list does not run).
- **When to use:** Each app with a sign-in for customers or staff. The user can move money or read personal data.
- **When not to use:** Service-to-service calls (F8). Third-party access (F12). A public page with no sign-in.
- **Pros:** A malicious page script gets no token. The bank can end a browser session at once. **Cons:** A malicious script can still send requests while the page is open, so the step-up of F11 and step 7 stay necessary. An access token that an API checks locally stays good until it ends, so keep it short or check the session record. One more service and a session store to run and scale. One-time refresh tokens can sign out a customer on a bad network.
- **Alternatives:** (a) Token-mediating backend: the backend gets the tokens and the browser calls the APIs. Better when a proxy for each call is not possible. (b) Browser-only client with sender-constrained tokens. Better for a low-risk app with no backend. (c) A classic server session with no OAuth. Better for one monolith with one sign-in page.
- **Prerequisites:** F11. Links: A4, F12, F19.
- **Borders:** F11 is responsible for the factors and the step-up. F12 is responsible for third-party tokens and the sender constraint. F15 is responsible for the session from sign-in to its end. P4-23 and the Swift labs are its labs.
- **Scene, 6 boxes:** Browser app, Mobile app, Backend for the frontend, Session store, Identity provider, Payments API. The page script is a threat marker (P1-48).
- **Commonly mapped to:** RFC 10017 (browser-based apps) and RFC 9700. NIST SP 800-63B-4 (session management). OWASP ASVS 5.0: Session Management, Self-contained Tokens, OAuth and OIDC. OWASP MASVS 2.1: STORAGE and AUTH. PCI DSS v4.0.1 Requirement 8, and 6.4.3 with 11.6.1 for payment page scripts.
- **Cloud views:** Box "Identity provider": Amazon Cognito, Microsoft Entra External ID, Google Identity Platform (names not checked today). The other boxes are "Your code".

### F16 Authorisation in the service: roles, attributes, relations and one decision point

- **Group, kind:** Applications; `design`.
- **Question:** The user is authenticated. Who decides if this user can do this action on this account?
- **Failure:** A corporate customer has 2 companies in one banking profile. A clerk of company A has the role "payer". The service checked the role and not the account. The clerk paid 48 000.00 EUR from an account of company B.
- **Naive design:** Each screen and each endpoint has its own role check. No check asks "whose account?" or "up to which amount?".
- **The fix:** One decision point answers each request: subject, action, resource, context. The default is deny. A role permits the action. A relation ties the subject to the resource. An attribute sets the limit. Each decision goes to a log with the policy version.
- **How to use:** 1. One table of actions and resources (test: each API route maps to one action, and a route with no action is refused). 2. One enforcement point with default deny (test: a new route with no rule is refused). 3. Relation check (test: a user of company A on an account of company B is refused). 4. Attribute limits (test: 10 000.01 is refused for a limit of 10 000.00). 5. Decision log with the policy version (test: a person can replay one decision). 6. Policy tests in the pipeline, and a second person for each policy change (F10) (test: a change with a failing policy test cannot merge).
- **When to use:** More than one customer type or staff role. Corporate banking with delegated rights and limits. Support tools that show customer data.
- **When not to use:** An app with one role and one owner for each account: an ownership check in code is sufficient. Fewer than about 10 rules: a policy engine adds a dependency with small gain (verify with SME).
- **Pros:** One place to read, test and audit the rules. **Cons:** The decision call adds latency to each request. If the decision point is down and fails closed, payments stop. The policy language is one more skill.
- **Alternatives:** (a) Checks in code with a shared library. Better for one service with few rules. (b) Roles only, from groups of the identity provider. Better for staff tools with coarse actions. (c) A relation-based service. Better when rights follow relations at scale: joint accounts, delegates, company trees. (d) Row-level security in the database (F21). Better when you need a second layer behind the decision point.
- **Prerequisites:** F11. Links: F8, F10, F12, F21.
- **Borders:** F8 is responsible for which service can call which service. F12 is responsible for consent and the object check of the open-banking API. F10 is responsible for the second person. F16 is responsible for the decision model for customers and staff. The object-level lab of P4-18 is its lab.
- **Scene, 7 boxes:** Clerk, Banking app, Payments API, Decision point, Policy store, Accounts database, Decision log.
- **Commonly mapped to:** OWASP API Security Top 10 2023: API1, API3, API5. OWASP Top 10:2025 A01. OWASP ASVS 5.0 Authorization. PCI DSS v4.0.1 Requirement 7. NIST SP 800-162 (not read today).
- **Cloud views:** Box "Decision point": Amazon Verified Permissions on AWS. Azure and Google Cloud: no managed service confirmed, so the box is "Your code" with an open-source engine (not verified).

### F17 The API edge: gateway, WAF, bot and DDoS defence, and what each one never does

- **Group, kind:** Infrastructure; `design`.
- **Question:** Which bad traffic must stop before your service, and which checks must stay in your service?
- **Failure:** Many senders sent sign-in requests. Each sender stayed below its client quota (E2). The sign-in service had no capacity for 40 minutes. 1 900 payments did not start: a volume of 152 000.00 EUR, not a loss.
- **Naive design:** The service has a public address and a limit for each client. A second path goes to the service and not through the gateway.
- **The fix:** A chain: flood defence, then the WAF with bot signals, then the gateway (TLS, route list, schema, quotas). The service accepts calls from the gateway only. The service still validates and authorises each request.
- **How to use:** 1. A route list from the API description (test: a route that is not on the list is rejected at the gateway). 2. Origin lock with an authenticated connection, not only an address range (test: a direct call to the service is rejected). 3. Schema validation (test: an unknown field or a body above the size limit is rejected). 4. WAF in count mode first, then in block mode (test: recorded good traffic gives 0 blocks before the change, and a standard test request is blocked after it). 5. Flood defence and a reserved share for sign-in and payment routes (E3) (test: in a load test with many senders, known customers can sign in and pay). 6. The service repeats its own checks (test: with the WAF off, the bad request still fails in the service). 7. Edge events go to F23 (test: one blocked request gives one event).
- **When to use:** Each API and each web app on the internet.
- **When not to use:** Calls between your own services (F8): a WAF there adds latency and little protection. As a replacement for authorisation or validation in the service.
- **Pros:** Bulk bad traffic stops early and at low cost. TLS, routes and schemas have one place. **Cons:** A false block stops a real customer. An outage of the edge provider is your outage. If the provider ends TLS, the provider sees the data, and can enter the card data scope (verify with SME).
- **Alternatives:** (a) Gateway only, with mTLS for each client. Better when each client is a known partner (F12). (b) A reverse proxy and a WAF that you run. Better when data must not pass a third party. (c) Limits in the service only (E2). Better for an internal API.
- **Prerequisites:** E2. Links: A1, A4, E3, F12, F18, F23.
- **Borders:** E2 is responsible for the rate-limit mechanisms. E3 is responsible for load shedding. F12 is responsible for tokens at the gateway. A4 is responsible for load balancing. F17 is responsible for the order of the edge controls and the limit of each one. The cloud lab part "API gateway" (P4-80, P4-81) is its code.
- **Scene, 7 boxes:** Customers, Many senders, Edge defence, API gateway, Sign-in service, Payments service, Edge log.
- **Commonly mapped to:** PCI DSS v4.0.1 Requirements 1 and 6.4. OWASP API Security Top 10 2023: API4, API6, API8, API9. OWASP ASVS 5.0 API and Web Service.
- **Cloud views:** Edge defence: AWS WAF with AWS Shield; Azure Web Application Firewall with Azure DDoS Protection; Google Cloud Armor. Gateway: Amazon API Gateway; Azure API Management; Apigee (names not checked today).

### F18 Limit the reach of one breach: network segments, private access and account boundaries

- **Group, kind:** Infrastructure; `design`.
- **Question:** One small service is breached. What can it reach, and where can it send data?
- **Failure:** A reporting service had a bad dependency (F9). The network was flat. The service read the card store and sent 80 000 card records to an unknown host. The reissue of the cards cost 400 000.00 EUR.
- **Naive design:** One network and one cloud account for production and test. Each service can connect to each database and to the internet.
- **The fix:** Separate accounts for production, test, logs and backups. Guardrail rules above the accounts that no account administrator can remove. Segments with default deny. Private endpoints for managed services. One outbound path with a list of permitted hosts.
- **How to use:** 1. List the necessary connections from the data-flow diagram of F7 (test: each permit rule names one flow). 2. Split the accounts (test: a role of the test account cannot use a production role). 3. Guardrails (test: an account administrator cannot make a store public or stop the audit log). 4. Segments with default deny (test: a scheduled probe from reporting to the card store fails). 5. Private endpoints (test: the database has no public address). 6. Outbound list (test: a connection to an unknown host fails and gives an alert, F23). The list limits the exit and does not close it: a permitted host can still receive data. 7. Rule review (test: a rule with no traffic for 90 days is on a removal list).
- **When to use:** Card data or other regulated data. More than one team in one cloud. A production system and a test system.
- **When not to use:** As a replacement for service identity (F8): an address is not an identity. A segment for each service in a team of 5: the rules cost more than they give. Keep the account split and coarse segments.
- **Pros:** A breach of one service reaches less. With F1, fewer systems are commonly in card data scope; the assessor decides. **Cons:** A wrong rule stops payments, and the caller sees a timeout (A2). A guardrail can block an urgent change. Private endpoints and more accounts cost money and time.
- **Alternatives:** (a) Identity only: mTLS and policy for each call (F8) on a flat network. Better when workloads move often and the mesh is mature. The full network is then commonly in card data scope. (b) A dedicated environment for card data. Better when the scope must be as small as possible. (c) Host firewalls managed by an agent. Better for older virtual machines and on-premises systems.
- **Prerequisites:** F7, F8. Links: F1, F9, F17, F21, F23, G8.
- **Borders:** F8 is responsible for identity and the policy for each call. F1 is responsible for scope reduction by tokenisation. F17 is responsible for inbound traffic. P4-25 is responsible for the NetworkPolicy lab. F18 is responsible for reachability, account boundaries and the outbound path.
- **Scene, 8 boxes:** Unknown host, Outbound proxy, Payments service, Reporting service, Card store, Test account, Guardrail rules, Edge.
- **Commonly mapped to:** PCI DSS v4.0.1 Requirements 1.3 and 1.4, and the segmentation tests of Requirement 11. NIST SP 800-207. CIS Benchmarks. CSA CCM.
- **Cloud views:** Guardrails: AWS Organizations service control policies and resource control policies; Azure Policy with management groups; Organization Policy Service. Private access: AWS PrivateLink; Azure Private Link; Private Service Connect. Data perimeter on Google Cloud: VPC Service Controls (most names not checked today).

### F19 Secrets and privileged access: no standing password, no unnamed administrator

- **Group, kind:** Infrastructure; `design`.
- **Question:** Who knows the production database password today, and how do you know?
- **Failure:** One administrator password was in a configuration file. 12 engineers and one former contractor knew it. Someone changed 5 payout accounts: 36 500.00 EUR. No log named a person.
- **Naive design:** One static password for the service and for each administrator. It is in a file, and it never changes.
- **The fix:** A secrets store gives the service a short-lived credential, by the identity of the service (F8). No person knows a production password. A person requests access for a limited time. A second person approves high-risk access (F10). An access proxy records the session. A break-glass account is sealed and gives an alert.
- **How to use:** 1. Find each secret in code, pipelines and files (test: a secret scan gives 0 findings). 2. Change each secret and put the new one in the store (test: the old value is rejected, and a service with a different identity gets no secret). 3. Rotation with an overlap of 2 credentials (test: a rotation under load gives 0 failed payments). 4. Remove standing access of persons (test: a direct sign-in to the database fails). 5. Staff sign-in with one identity for each person and a phishing-resistant factor, then access for a limited time (test: a password with a one-time code is rejected, a person who left is rejected, and the session ends at the time limit). 6. Session record in the audit log (F3) (test: each administrator command has a person and a ticket). 7. Break-glass drill (test: its use gives an alert in 1 minute, and it works when the secrets store is down).
- **When to use:** Each production system.
- **When not to use:** Short-lived credentials for an old system that cannot connect again: use a scheduled change with 2 accounts. Encryption keys: F4. Customer credentials: F11.
- **Pros:** A leaked secret stops working soon. Each administrator action has a name. **Cons:** The secrets store is a dependency for each service start. A rotation can stop payments if a service holds the old credential. An approval makes incident work slower.
- **Alternatives:** (a) No secret: the platform identity of the service signs in to the database. Better when the platform and the database support it. (b) A static secret with a scheduled change. Better for old systems. (c) Standing access with strong sign-in and a full session record. Better for a small on-call team that cannot wait for an approval.
- **Prerequisites:** F4, F8. Links: F3, F9, F10, F13, F23.
- **Borders:** F4 is responsible for encryption keys and HSMs. F8 is responsible for the workload identity. F10 is responsible for the approval rule and the break-glass rule. F9 is responsible for secrets in the pipeline. F11 is responsible for how each factor works, and F19 applies a phishing-resistant factor to staff. F19 is responsible for the life of a secret, the sign-in of staff and the path of a human administrator. The lab pattern "Secrets from a vault" (P4-18) is its lab.
- **Scene, 8 boxes:** Engineer, Approver, Access proxy, Secrets store, Payments service, Database, Audit log, Configuration file (naive design only).
- **Commonly mapped to:** PCI DSS v4.0.1 Requirements 7, 8 and 10. SWIFT CSCF. ISO/IEC 27001:2022 privileged access controls. CIS Controls v8.1.
- **Cloud views:** Secrets store: AWS Secrets Manager; Azure Key Vault; Secret Manager. Access for a limited time: IAM Identity Center; Microsoft Entra Privileged Identity Management; Privileged Access Manager (names not checked today, except the title of the Google page). IAM Identity Center alone possibly gives no access with a time limit: P1-362 must check it.

### F20 Choose a data protection method: which threat each method stops

- **Group, kind:** Data; `concept` (parts 1 and 4 to 9, with a short run for parts 2 and 3).
- **Question:** "The database is encrypted." Against whom?
- **Failure:** A firm encrypted its disks. An intruder used the credential of a reporting account. Each query returned clear text: account numbers and identity numbers of 120 000 customers. Notices and response cost 600 000.00 EUR.
- **Naive design:** Disk encryption only. Each account that can query the database reads each field in clear text.
- **The fix:** A table of methods against threats. Storage encryption stops a lost disk or backup medium. Field encryption in the service stops a database administrator and a stolen database credential. A token removes the value from the system (F1). A mask shows a person one part. A keyed hash lets a system join records and not read them. Data that is not stored needs no protection (F5).
- **How to use:** 1. Give each field a class (test: the pipeline fails on a column with no class). 2. Remove fields that no purpose needs (F5) (test: each field names a purpose). 3. Storage encryption on each store and backup (test: a policy check finds 0 stores without it). 4. Field encryption for the top class, with the key in the key service (F4) (test: a database dump shows no clear value). 5. Tokens for card data (F1). 6. Masks for persons (F21). 7. Check each search and sort before you encrypt a field (test: the query set still passes).
- **When to use:** Storage encryption: always. Field encryption: identity numbers, credentials, and data that an administrator must not read.
- **When not to use:** Field encryption on a field that the database must search, sort or sum. For an exact match, add a keyed hash as an index. For a sort, a range or a sum, keep the field in a separate store with few readers (F21), or calculate in the service. A token does not help here: it permits only an exact match or a join. A hash with no key on a value with few possible values. A mask as protection of stored data: the full value is still in the store.
- **Pros and cons:** The trade-off table has one column for each method: what it stops, what it does not stop, and what it costs in latency, search and key work.
- **Alternatives (compare mode, in pairs):** Disk against field encryption. Field encryption against a token. A mask against a token. Each pair has a "Better when" sentence.
- **Prerequisites:** F1, F4. Links: F5, F21, F22.
- **Borders:** F1 is responsible for tokenisation and card data scope. F4 is responsible for keys, envelope encryption, rotation and HSMs. F5 is responsible for minimisation and residency. F21 is responsible for who reads. F20 is responsible only for the selection.
- **Scene, 7 boxes:** Payments service, Reporting user, Database administrator, Database (4 fields with a class), Disk and backup, Key service, Token vault.
- **Commonly mapped to:** PCI DSS v4.0.1 Requirement 3 (3.5.1 for a stored card number, 3.5.1.2 for the limit of disk encryption, 3.4.1 for display). OWASP ASVS 5.0: Data Protection, Cryptography. OWASP Top 10:2025 A04. GDPR Article 32 and RA 10173 (verify with SME).
- **Cloud views:** Names only. Key service: AWS Key Management Service, Azure Key Vault, Cloud KMS (rows exist for F4).

### F21 Data access and copies: database roles, masked views, test data and exports

- **Group, kind:** Data; `design`.
- **Question:** Which rows and fields can each service and each person read, and where do copies go?
- **Failure:** A team copied the production database to a test system for a load test. The test system had weak access rules. 45 000 customer records were exposed. The response cost 180 000.00 EUR.
- **Naive design:** Each service and each person uses the owner account of the database. The support tool shows full values. An export has no limit.
- **The fix:** One database role for each service, with only its tables and operations. Row-level security as a second layer. Persons read masked views. To see a full value, a person gives a reason, and the log keeps it. An export has a row limit. A pipeline makes test data: masked or synthetic. A guardrail (F18) refuses a production copy in a test account.
- **How to use:** 1. One role for each service (test: an update from the reporting role fails). 2. Row-level security (test: a session of tenant A gets 0 rows of tenant B from a query with no filter, and the service role is not the table owner). In PostgreSQL, superusers and `BYPASSRLS` roles always bypass it, and the table owner does by default. 3. Masked views for staff (test: the support role sees only the last 4 digits, and a direct read of the base table is refused). 4. Full value with a reason (test: each such read has a person and a case in the log). 5. Export limit for each person and each day (test: row 10 001 of one day is refused without approval, also in a second export, and gives an alert). 6. Test data pipeline (test: a scan of the test database finds 0 real identifiers, and debits still equal credits).
- **When to use:** A database that more than one service or team reads. Staff tools with personal data. Each test system.
- **When not to use:** A mask for a service that needs the value. Synthetic data for a test that needs the real distribution: use a masked copy with an approval. Row-level security on the hot write path of a ledger before you measure it (verify with SME).
- **Pros:** A stolen service credential reads only the tables of that service. A breach of a test system exposes much less. **Cons:** More roles, and each schema change (G5) must keep them correct. A wrong row rule hides rows with no error, so a report can show a wrong total. Masked data can break a test.
- **Alternatives:** (a) One database for each service (J6). Better isolation, at a higher cost. (b) No direct database access for persons: only an API. Better for support tools. (c) A test copy with format-preserving tokens. Better when tests need real formats.
- **Prerequisites:** F5, F20. Links: C5, F3, F16, F18, F19, F23, G5.
- **Borders:** F5 is responsible for purpose, minimisation and retention. F16 is responsible for the decision in the application. F19 is responsible for the administrator path. F3 is responsible for the log. C5 is responsible for read views for scale. F21 is responsible for database roles, masks, test copies and exports.
- **Scene, 9 boxes:** Payments service, Reporting service, Support agent, Database, Masked view, Export job, Test database, Masking pipeline, Access log.
- **Commonly mapped to:** PCI DSS v4.0.1 Requirement 7, 3.4.1 (display) and 6.5.5 (no live card numbers in test). GDPR Article 5 and RA 10173 (verify with SME). OWASP ASVS 5.0 Data Protection.
- **Cloud views:** Database rows exist. Data discovery: Amazon Macie, Microsoft Purview, Sensitive Data Protection (names not checked today, except the title of the Google page).

### F22 A backup that a stolen administrator account cannot delete: isolated, locked and proved by a restore

- **Group, kind:** Data; `design`.
- **Question:** An intruder has your production administrator rights. Which copy of the ledger can the intruder not delete?
- **Failure:** An intruder encrypted the ledger database and deleted the backups in the same account. The replica copied the damage in 1 second. The firm had no payments for 6 days. It rebuilt 14 200 postings, 3 150 000.00 EUR, from an old copy and the rail files.
- **Naive design:** Backups are in the production account. The production administrator can delete them. The team counts the replica as a backup. No person did a restore.
- **The fix:** Backup copies go to a vault in a separate account, with a retention lock. Production credentials cannot delete them. A change of the vault needs more than one person. A clean recovery environment exists. A scheduled restore drill checks the ledger. The keys of the backup have their own path (F4).
- **How to use:** 1. State the recovery point and the recovery time for this attack (C1, G3) (test: an approved record has the 2 numbers). 2. Separate vault and credentials (test: a delete by the production administrator fails). 3. Retention lock (test: a delete by the vault administrator before the end date fails). 4. Key path (test: a restore passes with the production key service out of reach). 5. Restore drill (test: debits equal credits, the audit chain of F3 verifies, and the time is inside the recovery time). 6. Rebuild of the gap from rail files (test: the reconciliation of G1 shows 0 breaks). 7. Clean point (test: the retention is longer than the approved longest time that an intruder can stay unseen. In a drill with a known bad change, the team finds and restores the last point before it).
- **When to use:** Each book of record, and each store that the firm cannot rebuild from a different source.
- **When not to use:** A long lock on personal data that the firm must delete (F5): set the lock to the retention rule. A lock before you know the size and the cost: some lock modes cannot be made shorter. In place of a replica: a restore takes hours.
- **Pros:** An intruder with administrator rights cannot remove the last good copy. The drill gives a measured recovery time. **Cons:** Locked storage costs money for the full period. A restore is much slower than a failover. The drill needs an isolated environment and people.
- **Alternatives:** (a) Replication and failover (G3). Better for the loss of a machine or a region. It does not stop a delete or an encryption. (b) Snapshots in the same account. Better for a fast repair of an operator error. (c) An offline copy or a vendor vault. Better when isolation is more important than restore time (verify with SME). A vendor is one more dependency. (d) A rebuild from an event log (C6). Better when a log that the intruder cannot change holds each posting.
- **Prerequisites:** C1, G3. Links: C6, F3, F4, F5, F13, F23, G1.
- **Borders:** C1 is responsible for the recovery point and replication. G3 is responsible for failover. F3 is responsible for tamper evidence. F13 is responsible for the response. G1 is responsible for reconciliation. F22 is responsible for the copy that survives and the proof by a restore.
- **Scene, 8 boxes:** Stolen administrator rights (threat marker as a box), Ledger database, Replica, Backup job, Backup vault, Recovery environment, Restore check, Rail files.
- **Commonly mapped to:** NIST IR 8374 Rev. 1 (ransomware profile of CSF 2.0). NIST CSF 2.0 Recover. DORA Article 12 (verify with SME). BSP rules (verify with SME).
- **Cloud views:** Vault: AWS Backup logically air-gapped vault, or a vault with Vault Lock; Azure Backup with an immutable vault; Backup and DR Service backup vault [S7] [S8] [S9]. Each provider page was read today.

### F23 Security monitoring: from an event to an alert that a person reads

- **Group, kind:** Govern and respond; `design`.
- **Question:** An intruder uses a stolen administrator credential tonight. Who knows, and when?
- **Failure:** An intruder used a stolen credential at night for 21 days. The intruder made 63 small payout changes: 94 500.00 EUR. Each system had logs. No rule read them, and the one alert went to a shared mailbox.
- **Naive design:** Each system keeps its own logs. A person reads them after a customer complaint.
- **The fix:** Security events go to one store in a separate account. The sources are the edge, the identity provider, the decision point, the database and the cloud control plane. Each top threat of F7 has a rule or more. Each alert has an owner, a severity, a runbook and an on-call route. An alarm shows a source that stopped. Test events prove each rule.
- **How to use:** 1. For each top threat of F7, name the event that shows it (test: each threat row has a source and a rule). 2. Collect to a separate store with one clock and an approved retention time (test: a source that stops gives an alarm in 10 minutes, and an event of the oldest retained day can be read). 3. No secret and no card number in a log (test: a scan gives 0 findings). 4. One test event for each rule (test: the injected event gives an alert in 5 minutes). 5. Route with an owner and a runbook (test: a drill page is acknowledged in 15 minutes). 6. Keep the alert count below what the team can read (test: each alert of the week is closed with a reason). 7. Hand over to F13 (test: one drill starts the incident record).
- **When to use:** Each bank and each payment firm, from the first production system. Start with few rules and one owner.
- **When not to use:** A log platform before you have an on-call person and the first 10 rules. All debug logs in the security store: the cost goes up and the rules get slower.
- **Pros:** The intruder has less time. F13 gets evidence with times. **Cons:** The cost follows the log volume. False alerts tire people, and then they miss a true alert. The log store holds sensitive data and becomes a target.
- **Alternatives:** (a) Only the threat detection of the cloud provider. Better for a small system on one cloud. (b) A managed detection provider. Better with no team at night. (c) Alerts in each system with no central store. Better for one or two systems.
- **Prerequisites:** F3, F7. Links: F13, F16 to F19, F21, G2, Q10.
- **Borders:** F3 is responsible for the tamper-evident log. G2 is responsible for traces for performance. F13 is responsible for the work after the alert. Q10 is responsible for the alert queue and capacity, and F23 uses it through a link. Module Q watches payments. F23 watches systems.
- **Scene, 9 boxes:** Edge, Identity provider, Database, Cloud control plane, Collector, Log store, Detection rules, Alert router, On-call person.
- **Commonly mapped to:** PCI DSS v4.0.1 Requirement 10 and 11.5. NIST CSF 2.0 Detect. OWASP Top 10:2025 A09. OWASP ASVS 5.0 Security Logging and Error Handling. DORA Article 10 (verify with SME).
- **Cloud views:** Control plane log: AWS CloudTrail, Azure Monitor activity log, Cloud Audit Logs. Detection: Amazon GuardDuty with AWS Security Hub; Microsoft Defender for Cloud with Microsoft Sentinel; Security Command Center with Google Security Operations (names not checked today).

## Catalogue entries

The nearest existing entries are MF-45, MF-87, MF-99 and MF-113. They are webhook spoofing, alerts that stay in the queue, a missing monitoring feed, and a server that trusts a client result. None covers the rows below. A search of the catalogue for backup, secret, password, session, export, segment and encryption found no other entry.

| ID | Failure | How it happens | Symptom | Hard to see | Why hard to see | Fix patterns | Lesson |
|---|---|---|---|---|---|---|---|
| MF-152 | Controls bought in the wrong order | The team adds the controls that it knows. No map shows a layer with no control. | An intruder uses the layer that has no control. | Yes | Each control that exists passes its test. | A map of controls on the payment path; a baseline first; then the order of the threat model. | F14, F7 |
| MF-153 | A stolen session stays good after sign-out | The browser holds long-lived tokens. Sign-out deletes the local copy only. | Payments come from a session that the customer ended. | Yes | The requests carry a good token. | Tokens on the server; a session record that the server can end; one-time refresh tokens. | F15, F11 |
| MF-154 | A role check with no account check | The service checks the role of the user and not the relation to the account, or not the limit. | A user reads or pays from an account of a different customer or company. | Yes | Each request has a good sign-in and a good role. | One decision point with default deny; a relation check; attribute limits; a decision log. | F16, F12 |
| MF-155 | A path that goes round the edge | The service has a public address, or a second route does not pass the gateway. | Requests arrive with no schema check and no quota. | Partly | The gateway logs show nothing. | Origin lock; a route list; the service repeats its own checks. | F17, F18 |
| MF-156 | A flood below each client limit | Many senders each stay below the client quota. The sum is above the capacity. | Sign-in or payments stop for all customers. | No | The outage is visible. Its cause looks like a peak. | Flood defence before the gateway; a reserved share for sign-in and payment routes. | F17, E2, E3 |
| MF-157 | A flat network | Each service can connect to each store and to the internet. Production and test share one account. | A breach of a small service reads regulated data and sends it out. | Yes | The traffic uses permitted routes. | Account split; guardrails; segments with default deny; an outbound list. | F18, F8 |
| MF-158 | A shared password that never changes | One static secret is in a file. Many persons know it. | A change has no named person. A person who left still has access. | Yes | The sign-in is successful and looks normal. | A secrets store with short-lived credentials; access for a limited time; a session record. | F19, F4, F10 |
| MF-159 | Disk encryption taken for data protection | Only the storage is encrypted. Each database account reads clear text. | A stolen query credential returns full personal data. | Yes | The control list says "encrypted". | A method for each field class; field encryption or a token for the top class. | F20, F1, F4 |
| MF-160 | Real customer data in a test system | A team copies production data for a test. The test system has weaker rules. | Personal data leaks from a system that nobody watches. | Yes | The copy is a routine job. | A test data pipeline; a guardrail that refuses the copy; a scan of test stores. | F21, F5, F18 |
| MF-161 | An export that nobody sees | A person or a service account reads a full table. No limit and no alert exist. | A full customer list leaves the bank. | Yes | Each row read is permitted. | One role for each service; masked views; an export limit with approval and an alert. | F21, F23 |
| MF-162 | The backup is in the production account | Backups are in the production account. The production administrator can delete them. A replica copies each change. | After an attack, no clean copy exists. | Yes | Each backup job is green until the attack. | A vault in a separate account; a retention lock; more than one person for a vault change. | F22, C1, G3 |
| MF-163 | A backup that nobody restored | No restore drill runs. The key, the order of steps or the time is unknown. | The restore fails or takes days. The ledger does not balance after it. | Yes | The backup job reports success. | A scheduled restore in a clean environment; ledger checks; a rebuild of the gap with reconciliation. | F22, G1, F4 |
| MF-164 | An alert that no person received | Logs exist in each system. No rule reads them, a source stopped, or the alert has no owner. | An intruder works for weeks. A customer complaint is the first sign. | Yes | Nothing fails. | Central events; a rule for each top threat; a test event for each rule; an owner and an on-call route. | F23, F3, F13 |

## New overlap rules for "Phase 1: general system design"

- F14 is the entry lesson of module F. It teaches the map and the order of controls, and it teaches no control. F7 is responsible for the method that finds threats. The Security playbook is responsible for frameworks for each system.
- F11 is responsible for the authentication of a customer and the step-up. F15 starts after sign-in. It teaches where the session and the tokens are, and how the server ends a session. F12 is responsible for third-party tokens.
- F8 is responsible for which service can call which service. F12 is responsible for consent and the object check of the open-banking API. F10 is responsible for the second person. F16 teaches the decision model for customers and staff: role, relation, attribute and one decision point.
- E2 is responsible for rate-limit mechanisms, and E3 is responsible for load shedding. F17 uses them through links. It teaches the flood and bot defence, the WAF, the gateway checks and their order, the origin lock, and what the edge never checks.
- F8 is responsible for identity. F18 is responsible for reachability: segments, private access, the outbound path and account boundaries. F1 is responsible for scope reduction by tokenisation. Cluster rules stay in F8, F9, P2-18 and P4-25.
- F4 is responsible for encryption keys and HSMs. F19 is responsible for other secrets and the path of a human administrator. F19 is also responsible for the sign-in of staff. F10 is responsible for the approval rule and the break-glass rule, and F19 applies them through a link.
- F1 is responsible for tokenisation and F4 is responsible for envelope encryption. F20 teaches only how to select a method for a field. It repeats no mechanism.
- F5 is responsible for purpose, minimisation and retention. F16 is responsible for the decision in the application. F21 is responsible for database roles, masked views, test copies and export limits.
- C1 is responsible for replication and the recovery point. G3 and G4 are responsible for failover. F22 teaches the copy that an administrator cannot delete, and the restore proof. It uses G1 for the rebuild through a link.
- F3 is responsible for the tamper-evident log. F13 is responsible for the response after an alert. F23 teaches the path from an event to an alert that a person reads. Q10 is responsible for alert capacity. Module Q watches payments, and F23 watches systems.
- Each lesson of module F has the step `build` in part 4. Its trade-off table has the rows "Main gain", "Main cost" and "Select it when".

## Tasks

P0-98, P1-350 to P1-371, P2-65 and P4-100 to P4-102 are free in `full-plan.md` and in `docs/plan/tasks/`. Hours follow the existing tasks of the same persona, model and effort. Wiring is 3.75 h for each lesson.

| ID | Task | Owner | Model | Effort | Depends on | Milestone | Hours |
|---|---|---|---|---|---|---|---|
| P1-350 | Authoring guide: the four asks for module F, the `build` step, the 3 table rows, the checklist lines | Technical Writer | Sonnet 5.5 | medium | P0-22 | M3a | 3.8 |
| P0-98 | Schema and compiler: optional `group` in `lesson.toml`, the group list of a module, and the `sdc check` rule for `build` and the 3 rows in module F | Principal Software Engineer | Opus 5.5 | medium | P1-350 | M3b | 4.3 |
| P1-351 | Module F page: F14 first, then 4 groups in reading order; the group name beside the lesson title; planned rows for F14 to F23 | Senior Front-End Developer | Sonnet 5.5 | medium | P0-98 | M3b | 3.8 |
| P1-355 | Knowledge notes for the sources of F14 to F23, with version, source and review date | Knowledge Curator | Sonnet 5.5 | medium | P1-43 | M3b | 3.8 |
| P1-352 | Script for F14 (concept): the map, the baseline, the order table, the `build` step. Entry MF-152. Cloud rows, names only | Fintech Domain SME and Content Author | Fable 5.2 | high | P1-350, P1-50, P1-52, P1-355 | M3b | 9.4 |
| P1-353 | Scene and motion specification for F14: 9 boxes in 3 layer zones, control marks, links to lessons | Motion and Visual Designer | Fable 5.2 | medium | P1-352, P1-48 | M3b | 4.7 |
| P1-354 | Wire F14: bindings to the F7 model, stills, golden traces | Product Engineer | Sonnet 5.5 | medium | P1-353, P1-49, P1-50, P1-351 | M3b | 3.75 |
| P1-356 | Models for F15, F16 and F17: session and token states, the decision point, the edge chain | Principal Software Engineer | Opus 5.5 | high | P1-50, P1-51 | M3c | 8.6 |
| P1-357 | Models for F18, F19 and F22: reachability and guardrails, secret life and timed access, backup vault and restore check | Principal Software Engineer | Opus 5.5 | high | P1-50, P1-108, P1-36 | M3c | 8.6 |
| P1-358 | Models for F20, F21 and F23: field classes and methods, database roles and copies, events to alerts | Product Engineer | Sonnet 5.5 | high | P1-108, P1-51 | M3c | 7.5 |
| P1-359 | Scripts for F15 to F19, all nine parts, with the build table and the trade-off rows. Entries MF-153 to MF-158 | Fintech Domain SME and Content Author | Fable 5.2 | xhigh | P1-350, P1-356, P1-357, P1-52, P1-48, P1-355 | M3c | 18.8 |
| P1-360 | Scripts for F20 to F23, with the method table of F20. Entries MF-159 to MF-164 | Fintech Domain SME and Content Author | Fable 5.2 | high | P1-350, P1-357, P1-358, P1-37, P1-52, P1-355 | M3c | 9.4 |
| P1-361 | Cloud rows for F15, F16 and F17: new jobs, a claim for each run, each name with a source | Fintech Domain SME and Content Author | Fable 5.2 | high | P1-359, P1-311, P1-320 | M3c | 9.4 |
| P1-362 | Cloud rows for F18, F19 and F22: guardrails, private access, secrets, timed access, backup vaults | Fintech Domain SME and Content Author | Fable 5.2 | high | P1-359, P1-360, P1-311, P1-320 | M3c | 9.4 |
| P1-363 | Cloud rows for F20, F21 and F23 | Fintech Domain SME and Content Author | Fable 5.2 | medium | P1-360, P1-311, P1-320 | M3c | 4.7 |
| P1-364 | Scenes and motion specifications for F15 to F19 in the threat grammar | Motion and Visual Designer | Fable 5.2 | high | P1-359, P1-48, P1-12 | M3c | 9.4 |
| P1-365 | Scenes and motion specifications for F20 to F23 | Motion and Visual Designer | Fable 5.2 | medium | P1-360, P1-48, P1-12 | M3c | 4.7 |
| P1-366 | Wire F15 to F23, one sub-issue for each lesson: bindings, scenarios, faults, golden traces | Product Engineer | Sonnet 5.5 | medium | P1-356 to P1-358, P1-361 to P1-365, P1-49, P1-351 | M3c | 33.75 |
| P1-367 | Property tests for the 9 models and MF-152 to MF-164: both directions, 1,000 seeds | QA and QE Lead | Sonnet 5.5 | high | P1-356 to P1-360 | M3c | 7.5 |
| P1-368 | SME gate for F15 to F23, the entries and the cloud claims. The Platform Engineer co-signs F17 to F19 and F22. The Application Security Engineer co-signs F15, F16, F19 to F21 and F23 | Fintech SME Reviewer | Fable 5.2 | high | P1-366, P1-367 | M3c | 9.4 |
| P1-369 | Compliance wording and content-safety review of F15 to F23 | Security and Compliance Reviewer | Opus 5.5 | high | P1-368, P1-44 | M3c | 8.6 |
| P1-370 | Adversarial read of F15 to F23: try to use each lesson, marker and compare view as attack guidance. Co-sign or return findings | Security Red-Team Reviewer | Fable 5.2 | high | P1-369 | M3c | 9.4 |
| P1-371 | Accessibility pass on F15 to F23 and their cloud pages: tables, the `build` step, threat markers, transcript, reduced motion | Accessibility Reviewer | Sonnet 5.5 | high | P1-366 | M3c | 7.5 |
| P2-65 | Fit notes: the 9 designs of F15 to F23 against secrets managers, policy engines, gateways and WAFs, identity providers, backup stores and log platforms | Fintech Domain SME and Content Author | Opus 5.5 | medium | P2-01, P2-18, P1-359, P1-360 | M4 | 4.3 |
| P4-100 | Data access lab on PostgreSQL, Java first: roles, row-level security, a masked view, an export limit, a masked test copy. Failing tests for MF-160 and MF-161 first | Lab Engineer (Java) | Sonnet 5.5 | high | P4-02, P4-03, P4-17, P1-358 | M5 | 7.5 |
| P4-101 | Restore drill lab, Java first: a restore into an empty PostgreSQL, the ledger checks, the rebuild of the gap. Failing test for MF-163 first | Lab Engineer (Java) | Sonnet 5.5 | high | P4-02, P4-03, P4-17, P1-357 | M5 | 7.5 |
| P4-102 | Expert and security review of the 2 labs: no real data, no secret, correct checks, idiom | Application Security Engineer | Opus 5.5 | high | P4-100, P4-101 | M5 | 8.6 |

Exact sums: M3a 3.75 h, M3b 29.6 h, M3c 166.5 h, M4 4.3 h, M5 23.6 h. Total 227.8 h for 27 tasks. The specs are in `docs/plan/tasks/`. They are the source of truth for the tasks.

**Why these milestones.** F14 ships with F7 to F13 in M3b. So module F has its entry lesson when its first large batch ships. F14 needs no new model. F15 to F23 need F4, F8, F11, F12 and F13, which ship in M3a and M3b. M3b has 23 lessons and the threat grammar already. So the 9 lessons are batch 11b of M3c, after G8. One existing task moves: P1-42 (cheat sheets) ends on day 12.3, not 12.1.

**Labs.** The real gaps are 2: database roles with masked data, and a restore that is checked. Existing labs cover the others: P4-18 (object-level authorisation, secrets from a vault, safe logging), P4-23 (backend for the frontend, token storage), P4-25 (NetworkPolicy), and the cloud lab parts "API gateway" and "Object store" (retention lock).

**Existing tasks that change.**

| Task | Change |
|---|---|
| P1-37, P1-52 | New dependency P1-350. P1-52 also gets P0-98. The 4 lines and the acceptance check of "The four asks". P1-52: F7 links to F14, F11 to F15, F12 to F16 and F17, F8 to F18 and F19, F13 to F23. P1-37: F1 and F4 link to F20, F5 to F21, F3 to F23 |
| P1-54, P1-121, P1-71 | F14 enters the scope. New dependency P1-354 |
| P1-46, P1-47 | The matrix rows link to F14 to F23. The playbook page links to F14 as the entry lesson. Text only |
| P1-42 | New dependencies P1-354 and P1-366. The module F sheet has 4 groups and 22 rows |
| P1-52 | The script of F9 gets one build row: a patch deadline by severity |
| P1-55, P4-21 | No new dependency. P4-21 runs the coverage audit again with the 10 lessons |
| P1-50, P1-51, P1-108 | No change of scope. P1-356 to P1-358 measure the module F WASM bundle against 150 KB. If it is larger, the Solution Architect rules on a second bundle |
| P2-18 | One line: the categories link to F15 to F23 |
| P4-18, P4-23, P4-25 | One line each: the linked lessons (F16, F19 and F23; F15; F18) |
| "Cloud code for infrastructure parts" | "Object store" gets F22. "API gateway" gets F17. "Key service" gets F20. No code changes |
| Plan text | The module F row, the count of 108 lessons, the batch table, sub-phase 1d, S4, "The plan in numbers", and the identifier table of `AGENTS.md` (MF-164). The tables of S3 do not change here: P1-46 links them |

## Decisions

The Fable lead made these decisions under delegation. The owner can change each one.

| Decision | Selected | Reason | The owner can |
|---|---|---|---|
| Shape | One module, one entry lesson, 4 groups | The request says "main Security lesson" with "sub-lessons". The IDs of the 12 planned lessons stay | Ask for 3 modules, one for each area |
| Group "Govern and respond" | A fourth group | F7, F9, F13 and F23 belong to no single layer | Put them into the 3 areas |
| Number of new lessons | 10 | Each one closes a row "Gap" of the coverage table. 3 candidates are merged | Cut F16 or F20 (the nearest to existing lessons), or split F18 |
| F18 holds 2 subjects | Network segments and account guardrails in one lesson | One question: what can one breach reach? The scene has 8 boxes | Split it: the guardrail lesson gets the next free ID |
| F19 holds 2 subjects | Secrets of services and access of persons | One idea: no standing credential | Split it |
| The four asks | In parts 4, 5, 6, 7 and 9. No tenth part | The parts exist. G3, G7, G8 and N5 already have a build table | Ask for a visible tenth part "How to use it" |
| Scope of the four asks | All 22 lessons of module F | The request says "sub-lessons", so old and new | Extend the rule to all modules, or keep it to the 10 new lessons |
| Milestones | F14 in M3b. F15 to F23 in M3c, batch 11b | See "Why these milestones" | Move the batch before batch 8, or to a new M3g |
| Labs | 2 new labs and one review (23.6 h) | Only 2 real gaps | Cut the labs: 204.2 h remain |
| Cloud guardrails as code | Text only | ADR-015 has a closed list | Ask for a fifth cloud lab part, with a new ADR ruling |
| Baseline of F14 | 6 controls, as a first proposal | It gives the learner a start. It is flagged "(verify with SME)" | Change the list |
| Amounts | Invented, one failure for each lesson | The plan rule for stakes | Change any story |

## Limits and not verified

- No SME checked this record. Each "commonly mapped to" line is a starting point for P1-368 and P1-369.
- **PCI DSS requirement numbers.** A fetch of a public copy of v4.0.1 confirmed 3 items only: the headings of 1.3 and 1.4, and a mention of 3.5.1. The numbers 3.4.1, 6.4, 6.4.3, 6.5.5, 7, 8, 10, 11.5 and the segmentation test are from memory: (verify with SME).
- **OWASP ASVS 5.0 chapter names** are from memory. The fetch confirmed only version 5.0.0 (May 2025) and chapter 1.
- **Cloud service names.** Read today: the 3 backup pages [S7] [S8] [S9]. Seen as a page title in a search result only: AWS resource control policies, Amazon Verified Permissions, Google Privileged Access Manager, Google Sensitive Data Protection. All other names are from memory and are not verified. P1-361 to P1-363 give each name a source, as ADR-017 demands.
- **Not read:** NIST SP 800-162, SP 800-92, SP 800-207, RFC 9700, DORA Articles 10 and 12, GDPR Articles 5 and 32, CIS Controls v8.1, SWIFT CSCF, ISO/IEC 27001:2022, every BSP rule.
- 4 notes are judgements: (verify with SME). They are the "10 rules" note in F16, the provider scope note in F17, the row-level security note in F21 and the offline vault note in F22.
- No scene ran through `sdc check`. The box counts are 6 to 9, and no edge count is above 12 by a hand count. P1-353, P1-364 and P1-365 prove the fit.
- F22 draws the stolen administrator rights as a box. P1-364 decides if the threat grammar of P1-48 has a marker for it.
- The module F WASM bundle has a limit of 150 KB. 9 more models can pass it. Nobody measured it.
- **Red-Team co-sign.** P1-114 has it for F1 and F3 to F6. P1-54 has it for F7 to F13, and now for F14. P1-370 has it for F15 to F23.

## Sources

Read on 2026-12-27 through a fetch tool. The tool gave stored copies, and a summary, not the page. The task authors open each source again.

- [S1] PCI SSC, [request for comments on PCI DSS v4.0.1](https://www.pcisecuritystandards.org/rfc_instructions_pci-dss-v4-0-1-june2026/). The current version is v4.0.1. The comment period ran from 3 June to 20 July 2026. The page names no later version.
- [S2] IETF, [OAuth 2.0 for Browser-Based Applications](https://datatracker.ietf.org/doc/draft-ietf-oauth-browser-based-apps/). The tracker page says RFC 10017, August 2026, part of BCP 212. It names 3 patterns: backend for frontend, token-mediating backend, browser-based client. It strongly recommends the first for sensitive applications. Section 8 (storage) was not read.
- [S3] OWASP, [ASVS README](https://raw.githubusercontent.com/OWASP/ASVS/master/README.md). Latest stable version 5.0.0, May 2025.
- [S4] OWASP, [Top 10:2025, introduction](https://top10.owasp.org/2025/0x00_2025-Introduction/). The 10 categories, with A01 Broken Access Control, A04 Cryptographic Failures and A09 Security Logging and Alerting Failures. The page does not say "final" or "release candidate".
- [S5] OWASP, [API Security Project](https://owasp.org/www-project-api-security/). The latest edition is 2023. API1 to API10 as used above. No newer edition is announced.
- [S6] OWASP, [MASVS releases](https://github.com/OWASP/owasp-masvs/releases). Latest release v2.1.0, which adds MASVS-PRIVACY. The year of the release was not shown. NIST, [SP 800-63B-4](https://csrc.nist.gov/pubs/sp/800/63/B/4/final): final, 31 July 2025, supersedes SP 800-63B. Its session section was not read.
- [S7] AWS, [Logically air-gapped vault](https://docs.aws.amazon.com/aws-backup/latest/devguide/logicallyairgappedvault.html). The vault is always locked in compliance mode. The minimum retention is 7 days. The service is responsible for the storage account. Multi-party approval permits a restore when the owner account is out of reach.
- [S8] Microsoft, [Immutable vault for Azure Backup](https://learn.microsoft.com/azure/backup/backup-azure-immutable-vault-concept). It blocks operations that lose recovery points. The locked state cannot be reversed. The page did not mention multi-user authorization.
- [S9] Google Cloud, [Backup vault](https://docs.cloud.google.com/backup-disaster-recovery/docs/concepts/backup-vault). A vault has a minimum enforced retention from 0 days to 99 years. After the lock date, nobody can decrease it.
- [S10] NIST, [IR 8374 Rev. 1](https://csrc.nist.gov/pubs/ir/8374/r1/final). Final, 11 June 2026: a ransomware community profile of CSF 2.0. Only the abstract was read. A search result shows SP 800-209 Rev. 1 as a draft of July 2026; the page was not read.
- Repository: `docs/plan/full-plan.md` ("Lesson anatomy", "Phase 1", "Cloud view of the lessons", sub-phase 1d, S1 to S6, "Cloud code for infrastructure parts", the failure catalogue), `docs/plan/tasks/phase-1.md` (P1-37, P1-50 to P1-52, P1-108 and the scopes of P1-42, P1-46, P1-54, P1-55, P1-116, P1-117, P1-120, P1-121), `docs/plan/research/kubernetes-lesson.md`, `docs/authoring-guide.md`, `crates/lesson-schema/src/lesson.rs`.
