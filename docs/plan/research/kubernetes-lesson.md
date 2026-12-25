# Lesson G8, run a payment service on Kubernetes: design record (2026-12-25)

The owner asked on 2026-12-25: "do we have lesson for kubernetes? I think most payment services are using it". The coordinator proposed one lesson: health checks, safe updates, scaling, and a pod that stops in the middle of a payment. The owner said: "add it". This page holds the design, its limits and the source of each fact. No SME has checked it. No build work starts until the owner says continue.

## In short

| Item | Value |
|---|---|
| ID and title | G8 Run a payment service on Kubernetes: probes, updates, scale and a pod that stops |
| Module and kind | G. Operations; `design`, all nine parts; 26 steps, 12 minutes |
| Prerequisites | A4 (stateless services), B1 (idempotency keys). Links, not prerequisites: A2, D1, E1, E3, G5, G6, N3 |
| Question for the learner | What must a payment service tell Kubernetes, and what must it never keep in a pod? |
| Scene | 6 boxes and 8 edges (limit: 9 and 12). No renderer change. No new fault kind: `dependency-slow`, `crash-before-commit` and `crash-after-commit` exist in `sim-core` |
| Failures | New: MF-139 to MF-143. Applied: MF-18 (A2) |
| Milestone | M3c, batch 11, after G7. One lesson, not two |
| Tasks | P1-321 to P1-329 (52.3 h), lab P4-90 and P4-91 (16.1 h): 68.4 agent-hours. P1-321 is first |

**The main point.** Kubernetes stops pods each day: for a release, for a node upgrade, for a failed check, and with no warning when a node fails. A pod is not a record. The idempotency key and the outcome in the database decide if a payment is done. The service tells Kubernetes three things: "I started", "send me payments" and "restart me". It tells them apart.

## The story

A payment firm runs the service `payments` as 2 pods. All names, dates and amounts are invented. Model time: day n starts at (n − 1) × 1 000 ms, and 1 s is 10 ms from the start of the incident. The lesson sets each probe value in the manifest. It uses no Kubernetes default.

| Day, start | Fault | Naive design | Fix |
|---|---|---|---|
| Monday 7, 10:00:00 (0 ms) | `dependency-slow`: each query takes 3 s, for 60 s | The one health check runs a query with a time-out of 1 s. It fails at 10:00:05, :15 and :25. Kubernetes restarts the 2 pods at 10:00:25 (250 ms). A start takes 20 s. Payment p-1 of 60.00 EUR at 10:00:30 fails | Liveness asks only the process. No restart. p-1 is done at 10:00:33 |
| Tuesday 8, 11:00:00 (1 000 ms) | A release replaces pod 2, then pod 1 | Pod 2 exits on the stop signal. p-2 of 45.00 EUR, in flight from 10:59:59, is cut before its commit. The load balancer lists pod 2 until 11:00:03: p-3 of 30.00 EUR at 11:00:02 fails. The new pod is listed at 11:00:04 and can serve at 11:00:24: p-4 of 25.00 EUR at 11:00:10 fails | Pod 2 serves for 5 s more (`preStop`). The load balancer removes it at 11:00:03. Stop signal at 11:00:05, exit at 11:00:06. The new pod is ready and listed at 11:00:27. p-2, p-3 and p-4 are done |
| Wednesday 9, 15:00:00 (2 000 ms) | A node upgrade. The 2 pods are on that node | The 2 pods are evicted together. No pod serves for 20 s. p-5 of 35.00 EUR at 15:00:10 fails | Budget: 1 pod away at most. Pod 1 leaves. The eviction of pod 2 is refused until 15:00:27, and permitted at 15:00:30. p-5 is done on pod 2 |
| Thursday 10, 07:30:00 (3 000 ms) | Payday load. The database permits 100 connections, and 10 are for operations: 90 | Autoscaler: 1 to 6 pods, pool of 60. Pod 1 holds 60. Pod 2 starts at 07:30:15 and gets 30 of 60. p-6 of 80.00 EUR at 07:30:40 gets no connection and fails | Autoscaler: 2 to 4 pods, pool of 18. A pod that ends can still hold its pool, so the rule counts 5 pods: 5 × 18 = 90 ≤ 90. p-6 is done on pod 2 |
| Friday 11, 18:00:00 (4 000 ms) | `crash-after-commit`: the node of pod 1 fails at 18:00:01, after the debit of p-7 (120.00 EUR, key k-7) | Each pod keeps its keys in memory. The retry at 18:00:06 goes to pod 2. Pod 2 debits again: 240.00 EUR | The key and the outcome are in the database, in the transaction of the debit. Pod 2 finds k-7 `done` and sends the stored reply: 120.00 EUR one time |

A script checked the amounts in integer minor units and the times. Naive week: 6 failed payments, 60.00 + 45.00 + 30.00 + 25.00 + 35.00 + 80.00 = 275.00 EUR, and 240.00 EUR debited for an order of 120.00 EUR. Fix week: 7 payments, 395.00 EUR, each debited one time. Grace period: 5 s + 10 s (longest payment) + 2 s (close) = 17 s ≤ 30 s. The good day is one payment of 80.00 EUR.

- **When not to use.** A small team with one service: a managed container service has fewer settings (verify with SME). A payment that runs longer than the grace period: a queue and the outbox (D1), not a drain. A scheduled job: N3. A database in a pod: out of this lesson.
- **Compliance notes.** Evidence: the manifests in version control with a review (F9), the release history, the restart and eviction events, the payment record with its key. A test that stops a pod in a payment is evidence for operational resilience rules such as DORA (verify with SME). Cluster hardening is not in this lesson (F8, F9).
- **Decide, 4 questions.** Readiness with or without the database. The grace period for your longest payment. The maximum number of pods for your database. A budget of zero pods away, which blocks each node upgrade. In reserve: no drain, only the key ("crash-only").

The 2 alternatives are steps 17 and 18. Alternative (a) is better when only one pod cannot get to the database. Trade-off table, indicative (verify with SME):

| Dimension | Local probes and a pod limit (the fix) | Readiness calls the database | Connection pooler |
|---|---|---|---|
| Consistency | The database record decides, in each design | The same | The same. Session state on a connection can be lost (verify with SME) |
| Latency | A slow database gives slow payments: 3 s | A slow database gives fast errors | A payment can wait for a connection at a peak |
| Cost | 2 to 4 pods. The database sets the maximum | The same | More pods are possible. One more service to run |
| Operations | 3 endpoints and one stop handler to test in each release | A database fault removes all pods together | The pooler needs its own probes, budget and drain |
| Failure | A pod with a broken database route stays in the load balancer | 60 s with no pod on Monday | The pooler is a new single point if it has one copy |

## The parts

| Part | What it does | It must never |
|---|---|---|
| Startup probe (`/started`) | Says that the process started. Kubernetes runs no other probe before it passes. If it fails, Kubernetes restarts the pod [S1] | Be absent when a start is longer than the liveness limit |
| Readiness probe (`/ready`) | Says "send me payments". False removes the pod from the Service [S1] | Stay true after the TERM signal |
| Liveness probe (`/live`) | Says "restart me". Only for a fault that a restart repairs, such as a deadlock [S1] | Call the database or another service |
| Stop handler (`preStop`, then the TERM signal) | Serves until the load balancer removed the pod. Then it completes the payments in flight, closes the pool and exits [S2] | Start a payment after TERM, or need more time than the grace period |
| Disruption budget | Refuses an eviction that leaves too few pods [S4] | Be zero pods away. Be the only protection: it does not stop a node failure [S3] or limit a release [S3] |
| Autoscaler and pool | Sets the number of pods. Rule: (maximum pods + surge + pods that end) × pool ≤ connection limit − reserve | Have a maximum that the database cannot serve |
| Payment record (database) | Holds the key and the outcome in the transaction of the debit (B1) | Be in the memory or on the disk of a pod (A4) |

Each part has a break step and a fix step (see "Steps"). Cases with no step:

| Case | Design answer | Place |
|---|---|---|
| The retry comes while the first attempt is in progress | The key is unique in the database. The second insert waits or fails, and pod 2 sends the stored reply or "in progress" (MF-13, B1) | Property test, lab |
| A slow start is killed by liveness | A startup probe with 60 s | Property test, lab |
| A payment is longer than the grace period | KILL comes. Then the case is a kill: the key decides | Scenario `grace-short`, lab |
| Kill before the commit | After a process kill, the connection closes and the database ends the transaction. After a node loss, the database can hold the transaction and its locks until a time-out. Set the keepalive and transaction time-outs (verify with SME). Then the retry does the payment one time | Scenario `kill-before-commit`, lab |
| Kill in a call to a processor, or after the commit and before the event | Unknown outcome: ask, do not send again (A2, I9). Outbox (D1) | One link each. Not in the model |
| Retries after a restart overload the pods | Backoff (A2), load shedding (E3) | One link |
| A scale-in removes a pod with a payment in flight | The stop handler, as in a release | Property test |

## The scene: 6 boxes, 8 edges

| Actor id | Name | Zone | Drawn as | Centre x, y |
|---|---|---|---|---|
| `app` | Mobile app | customer | node | 600, 64 |
| `lb` | Load balancer | edge | store: `targets`, 2 rows (`ready`, `out`) | 600, 216 |
| `pod-1` | Payments pod 1 | services | node with a state chip | 200, 368 |
| `kube` | Kubernetes | services | node | 600, 368 |
| `pod-2` | Payments pod 2 | services | node with a state chip | 1000, 368 |
| `db` | Payments database | data | store: `payments` (`status`, amount), 4 rows at most | 600, 544 |

- **Edges and `op` words.** `app-to-lb` (`pay`), `lb-to-app` (`ok`, `err`), `lb-to-pod-1` and `lb-to-pod-2` (`pay`), `pod-1-to-db` and `pod-2-to-db` (`debit`, `find`, `ping`, `open`): sync. `kube-to-pod-1` and `kube-to-pod-2` (`start`, `ready`, `live`, `evict`, `term`, `kill`): async. Only `app` and `lb` have a pair. A pod has no reply rail: the reply is on `lb-to-app`.
- **Chip words.** Pods: `starting`, `ready`, `not-ready`, `ending`, `ended`. P1-324 checks each word against the state vocabulary (ST-25).
- **Two pods, not three.** The load balancer, Kubernetes and the database each need a rail to each pod. The route code gives a row of boxes one fan from above and one from below. Kubernetes is between the 2 pods and uses the side ports. A third pod has no free side.
- **Checked.** A scratch port of `route` (`crates/sdc/src/check/scene.rs`) ran with the store heights of 1 and 2 rows for `lb` and 1 to 4 rows for `db`. It found no error in the margins, the 8 px grid, the zone gap or a route through a box. `cargo run -p sdc -- check` ran on a copy of the repository in `/tmp`, with the `[scene]` block in a copy of G1. It gave no error from SDC090 to SDC095. It gave SDC024 and SDC117 only, because no G8 model exists. Two deliberate errors gave SDC090, SDC091 and SDC094, so the check was active.
- **Not checked.** The renderer, chips, tags, scale 0.72, the phone window, Compare mode and the budgets. The 2 rails from `lb` share 32 px below the store, and the 2 rails to `db` share 16 px at its top. The fan from `lb` passes 16 px above the Kubernetes box. The gap for a probe packet is 128 px (ST-18 asks 208 px for a packet with 2 tags; a probe has none).

## Steps and first card text

Each body has 60 words or fewer, and each sentence 20 words or fewer. A script counted them.

| # | Step id | Part | Title | Body |
|---|---|---|---|---|
| 1 | `stakes` | 1 | A node failed, and a customer paid 240.00 EUR for 120.00 EUR | Kubernetes is software that starts, stops and replaces copies of a service on many computers. A payment firm uses it. On Friday one computer, a node, lost power in the middle of a payment. The customer paid 240.00 EUR for an order of 120.00 EUR. In the same week, 6 more payments failed: 275.00 EUR in total. |
| 2 | `two-pods` | 2 | The naive design: 2 pods and one health check | A pod is one running copy of the payments service. The firm runs 2 pods. A load balancer sends each payment to one pod. The pods write to one database. Each 10 s, Kubernetes runs a health check on each pod. The check needs a database query. Each pod keeps the keys of its payments in its memory. |
| 3 | `good-day` | 2 | A day with no fault | The app sends a payment of 80.00 EUR. The load balancer sends it to pod 1. Pod 1 writes the debit to the database and sends a reply. The health check of each pod passes. |
| 4 | `liveness-restart` | 3 | A slow database restarts 2 healthy pods | On Monday at 10:00:00 the database becomes slow for 60 s. The health check waits 1 s for its query and fails 3 times. At 10:00:25 Kubernetes restarts the 2 pods. A start takes 20 s. At 10:00:30 a payment of 60.00 EUR finds no pod. The pods were not broken (MF-139). |
| 5 | `release-cuts` | 3 | A release cuts 3 payments | On Tuesday at 11:00:00 a release replaces pod 2. Pod 2 stops immediately, in the middle of a payment of 45.00 EUR. For 3 s the load balancer still sends payments to it: 30.00 EUR fails. The new pod gets a payment 14 s before it can serve: 25.00 EUR fails (MF-140). |
| 6 | `both-evicted` | 3 | A node upgrade removes the 2 pods together | On Wednesday at 15:00:00 the platform team upgrades a node. The 2 pods run on that node. Kubernetes removes the 2 pods at the same time. For 20 s no pod can serve. A payment of 35.00 EUR fails (MF-141). |
| 7 | `pool-full` | 3 | A new pod finds the database full | On Thursday, payday, one pod runs at 07:30:00. It holds 60 database connections. The database permits 90 for payments. Kubernetes adds pod 2. Pod 2 asks for 60 connections and gets 30. All 30 are in use when a payment of 80.00 EUR arrives. The payment gets no connection and fails (MF-142). |
| 8 | `killed-paid-twice` | 3 | A node fails, and the retry pays again | On Friday at 18:00:01 pod 1 commits a debit of 120.00 EUR. Then its node loses power. No reply goes out. The app retries with the same key. The load balancer sends it to pod 2. Pod 2 does not know the key. The customer pays 240.00 EUR (MF-143). |
| 9 | `three-probes` | 4 | The fix starts with 3 checks, not one | Kubernetes can run 3 checks on a pod. Startup: did you start? Readiness: can you take a payment now? Liveness: must I restart you? A failed readiness check stops new payments to the pod. A failed startup or liveness check restarts the pod. So the liveness check must depend on the pod only. |
| 10 | `liveness-local` | 4 | The liveness check does not call the database | On Monday the database is slow again. The liveness check asks only the process of the pod, so it passes. Kubernetes restarts no pod. At 10:00:30 the payment of 60.00 EUR goes to pod 1. The query takes 3 s, and the payment is complete at 10:00:33. Lesson E3 teaches what a pod does under load. |
| 11 | `drain` | 4 | A pod that ends completes its payments first | On Tuesday at 11:00:00 Kubernetes marks pod 2 as ending. Pod 2 serves for 5 s more, and the load balancer removes it at 11:00:03. The payments of 45.00 EUR and 30.00 EUR are complete. At 11:00:05 pod 2 gets the stop signal. It closes its connections and stops at 11:00:06. |
| 12 | `ready-gate` | 4 | A new pod gets no payment before it is ready | The new pod 2 starts at 11:00:06. Its startup check passes at 11:00:26, and then its readiness check. At 11:00:27 the load balancer adds it. The payment of 25.00 EUR at 11:00:10 goes to pod 1. Kubernetes replaces pod 1 only after pod 2 is ready. |
| 13 | `budget` | 4 | A disruption budget keeps one pod in service | The firm adds a disruption budget: only one pod can be away. On Wednesday the node upgrade removes pod 1. Kubernetes refuses to remove pod 2 until the new pod 1 is ready, at 15:00:27. The payment of 35.00 EUR goes to pod 2. A budget does not stop a node failure. So the pods also run on different nodes. |
| 14 | `pool-budget` | 4 | The database sets the maximum number of pods | Each pod now holds 18 connections at most. The autoscaler sets the number of pods: 2 to 4. In a release, 1 more pod can end at the same time: 5 × 18 = 90. The database permits 90 for payments. On Thursday, pod 2 is ready early. The payment of 80.00 EUR is complete. The scene has no pod 3 or 4. |
| 15 | `kill-key-found` | 4 | After a kill, the database has the answer | On Friday the node of pod 1 fails after the commit. The app retries with key k-7. Pod 2 finds k-7 in the database, with the status done. It sends the stored reply. The customer pays 120.00 EUR one time. Lesson B1 teaches the key. Lesson A2 teaches the unknown outcome. |
| 16 | `build` | 4 | Build it in this order | Each part has one test. The payment record is first: it prevents a second debit. (Still, with the build table.) |
| 17 | `alt-deep-ready` | 5 | Alternative: the readiness check also calls the database | On Monday the readiness check fails on the 2 pods at 10:00:05. The load balancer has no pod for 60 s, and the payment of 60.00 EUR fails. No pod restarts. This check helps when only one pod cannot get to the database. |
| 18 | `alt-pooler` | 5 | Alternative: a connection pooler before the database | A pooler holds 40 database connections for all pods. Each pod opens 20 connections to the pooler. So 10 pods open 200 connections to the pooler and use 40 at the database. The pooler is one more hop, and it can fail. At a peak, a payment waits for a free connection. |

Steps 19 to 26: `costs`, `when-not`, `evidence`, `rules`, `decide-ready-db`, `decide-grace`, `decide-max-pods`, `decide-budget`. The question `decide-crash-only` is in reserve. Predict questions: `liveness-restart`, `drain`, `kill-key-found`.

Scenarios, 6: `good`, `week-naive` (break), `week-fix` (fix), `deep-ready` (step 17, Monday only), and for tests `kill-before-commit` and `grace-short`. Step 18 is a still of the fix run. Invariants: "Each payment is debited one time". "Kubernetes restarts no pod that can serve". "A payment goes only to a pod that can serve". "One pod or more is ready".

## How to build it

| Order | Part | Test |
|---|---|---|
| 1 | Payment record with the key (B1) | Kill the process after the commit. The retry on a second instance returns the stored reply, and the ledger has one debit |
| 2 | Stop handler | Send TERM with a payment in flight. The payment completes, and the process exits before the grace period ends |
| 3 | `/started`, `/ready`, `/live` | With a database that answers in 3 s, `/live` passes in less than 1 s. After TERM, `/ready` is false |
| 4 | Deployment: probes, `preStop`, grace period | A release under load, with a load balancer that removes a pod 3 s late: no payment fails |
| 5 | Disruption budget and spread | A second eviction is refused while one pod is not ready |
| 6 | Autoscaler and pool | A policy test: (maximum pods + surge + pods that end) × pool ≤ connection limit − reserve |

This sketch has the values of the fix. `kubernetes-validate --strict` passes for the three objects against the schema of Kubernetes 1.37. A script checked the labels, the target name and the connection rule. No cluster ran it. P4-90 tests it. This manifest is not hardened: F8, F9 and the lab of P4-25 have the security settings.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: payments }
spec:  # no `replicas`: the autoscaler owns the count [S18]
  selector: { matchLabels: { app: payments } }
  strategy: { type: RollingUpdate, rollingUpdate: { maxSurge: 0, maxUnavailable: 1 } }
  template:
    metadata: { labels: { app: payments } }
    spec:
      terminationGracePeriodSeconds: 30  # 5 s preStop + 10 s longest payment + 2 s close = 17 s
      topologySpreadConstraints: [ { maxSkew: 1, topologyKey: kubernetes.io/hostname, whenUnsatisfiable: DoNotSchedule, labelSelector: { matchLabels: { app: payments } } } ]
      containers:
        - name: payments
          image: registry.example/payments@sha256:0000000000000000000000000000000000000000000000000000000000000000  # a digest, not a tag
          ports: [ { containerPort: 8080 } ]
          env: [ { name: DB_POOL_MAX, value: "18" } ]  # (4 pods + 1 that ends) x 18 = 90, and the database permits 90
          resources: { requests: { cpu: 500m, memory: 512Mi }, limits: { memory: 512Mi } }
          startupProbe: { httpGet: { path: /started, port: 8080 }, periodSeconds: 2, failureThreshold: 30 }  # 60 s to start
          readinessProbe: { httpGet: { path: /ready, port: 8080 }, periodSeconds: 2, failureThreshold: 1 }  # false after the stop starts
          livenessProbe: { httpGet: { path: /live, port: 8080 }, periodSeconds: 10, timeoutSeconds: 1, failureThreshold: 3 }  # no database, no other service
          lifecycle: { preStop: { sleep: { seconds: 5 } } }
---
{ apiVersion: policy/v1, kind: PodDisruptionBudget, metadata: { name: payments }, spec: { maxUnavailable: 1, selector: { matchLabels: { app: payments } } } }
---
{ apiVersion: autoscaling/v2, kind: HorizontalPodAutoscaler, metadata: { name: payments }, spec: { scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: payments }, minReplicas: 2, maxReplicas: 4, metrics: [ { type: Resource, resource: { name: cpu, target: { type: Utilization, averageUtilization: 60 } } } ] } }
```

- **Lab.** `labs/pod-lifecycle/<language>/` in the five lab languages, Java first (P4-90, with the expert review P4-91), in M5. The failing test comes first: a kill after the commit, then a retry on a second instance, gives 2 debits. Then the fix, then the stop handler and the 3 endpoints. A fake load balancer and a database with a connection limit are in the tests. No cluster runs in CI. A parity test compares the event log with `week-fix` (P4-04).
- **Relation to P4-25.** P4-25 is the security lab: Pod Security, NetworkPolicy, RBAC, admission. P4-90 is the reliability lab. `labs/pod-lifecycle/manifests/` starts from `manifests/hardened/` of P4-25 and adds the probes, the stop handler, the budget and the autoscaler. The admission tests of P4-25 must pass on it. So P4-90 depends on P4-25.
- **The breakdown test.** "Payments service" as one box passes: it becomes its 2 pods. A pod stops at question 2: its chip shows its decisions. Kubernetes and the load balancer stop at question 1. The cloud code test of ADR-015 for the manifest was not done here: P1-322 does it.

## In the AWS, Azure and Google Cloud views

Treatment: `existing-runs`. The card text is one text. The pods are "Your code". The mobile app keeps its name. The table has the names, the first reading of each claim, and what differs for a payment.

| Box or run | AWS | Azure | Google Cloud |
|---|---|---|---|
| Box `kube`, new job `kubernetes` | Amazon EKS | AKS (official: Azure Kubernetes Service) | GKE (official: Google Kubernetes Engine) |
| Box `lb`, new job `load-balancer` | Application LB (official: Application Load Balancer) [S6] | Application Gateway [S12] | Cloud Load Balancing (an Application Load Balancer from GKE Ingress) [S14] |
| Box `db`, job `records` (existing rows) | Aurora PostgreSQL | Azure SQL Database | Cloud SQL |
| Runs `good`, `deep-ready` | `same` [S1] | `same` [S1] | `same` [S1] |
| Run `week-naive` | `same` [S1] [S2] | `differs`: "Azure SQL Database: the limits are concurrent workers and sessions, and each service objective has its own values." [S13] | `same` [S1] [S2] |
| Run `week-fix` | `same`. Setting: IP targets, pod readiness gates, a node group update with no force flag [S6] [S7] [S8] | `differs`: the sentence of `week-naive` [S13]. The node upgrade obeys the budget, with a drain time-out of 30 minutes [S10] [S11] | `differs`: "GKE: a node upgrade obeys the disruption budget for one hour, then it removes the pods." [S15] |
| Differs: a pod that ends | The controller starts to deregister the pod. The load balancer then sends it no new request. The deregistration delay is 300 s by default. AWS describes the race with the stop signal and proposes a `preStop` sleep [S6] | Connection draining is off by default in the ingress controller. An annotation sets it, with a time-out of 30 s by default [S12]. How fast an ending pod leaves the backend: not verified | Connection draining lets requests in progress complete after an endpoint leaves a NEG, for 0 to 3 600 s. With no value, connections end as fast as possible [S16] |
| Differs: a new pod | Pod readiness gates keep the old pod until the target is healthy at the load balancer [S6] | Not verified | The readiness gate `cloud.google.com/load-balancer-neg-ready` is automatic with container-native load balancing through Ingress [S14] |
| Differs: node upgrade and the budget | A managed node group update obeys the budget. If a pod does not leave in 15 minutes, the update fails with `PodEvictionFailure`. The force flag deletes the pods [S7] [S8] | The drain time-out is 30 minutes by default. Then the upgrade stops [S10] | The budget and the grace period apply for one hour at most. Then the pods are removed by force. The delete phase of a blue-green upgrade ignores the budget [S15] |
| Differs: other node removal | A scale-in or `AZRebalance` ignores the budget, and the node ends after 15 minutes. A pod on a Spot node can get no stop signal [S7] | Not verified | Not verified |
| Differs: database connections | `max_connections` comes from the memory of the instance. AWS recommends RDS Proxy for many connections [S9] | Each service objective has a maximum of concurrent workers and of sessions, for example 75 and 30 000 [S13]. The result at the limit: not verified | `max_connections` is a flag. Its default comes from the machine type [S17]. Managed connection pooling: not verified |

A `same` claim on a probe, a stop or a budget rests on the Kubernetes documentation. ADR-017 rule 9 needs a dated line for this, as it has for PostgreSQL.

## Limits

- **A4** teaches stateless services and load balancing. G8 applies them to a pod that stops. It teaches no balancing method and no session state.
- **B1** teaches the key, its scope and the stored reply. **A2** and **I9** teach the unknown outcome and the inquiry. G8 teaches only where the record must be: in the database, not in a pod. Its model has no call to a processor.
- **E3** teaches backpressure and load shedding. **E1** teaches the circuit breaker. G8 links to them for a slow database and for the time before a new pod is ready.
- **G6** teaches which version gets traffic, the canary and the rollback. **G5** teaches a schema change in a release. G8 teaches only how one pod leaves and one pod joins.
- **D1** has the event after a commit. **N3** has scheduled jobs and the run ledger. G8 has one link for each.
- **F8**, **F9**, P2-18 and P4-25 have the security of a cluster. G8 has one line and a link.
- Out: a service mesh, node autoscaling, a database in a pod, more than one cluster (G3, G4), package and release tools, and cost (NM4).

## Catalogue entries

No existing entry covers these. The nearest are MF-18 (a retry after a time-out), MF-08 (a key that expires) and MF-13 (a race on one key). MF-18 gets G8 as a third lesson.

| ID | Failure | How it happens | Symptom | Hard to see | Why hard to see | Fix patterns | Lesson |
|---|---|---|---|---|---|---|---|
| MF-139 | A health check restarts healthy pods | The liveness probe calls the database. The database becomes slow. | All pods restart together, and payments fail for longer than the database fault. | Partly | The restarts look like the result of the database fault. | Liveness asks the process only; a startup probe; readiness for "send me traffic". | G8 |
| MF-140 | A release cuts payments | A pod exits on the stop signal, or gets traffic before it is ready. The load balancer removes and adds a pod late. | Some payments fail at each release. A payment in flight has an outcome that the customer does not see. | Yes | The error rate of one release is small, and the release is successful. | A wait before the stop; complete the payments in flight; a grace period longer than the longest payment; a readiness probe. | G8 |
| MF-141 | All copies leave in one node upgrade | The pods are on one node, and no disruption budget exists. | No pod serves for the time of a start. | Partly | The upgrade is planned work, and it completes. | A disruption budget; pods on different nodes and zones. | G8 |
| MF-142 | More pods than the database permits | The autoscaler adds pods. Each pod opens its pool. The sum is larger than the connection limit. | New pods cannot serve, and payments fail at the peak. | Partly | The autoscaler shows a successful scale-out. | A maximum from the connection limit; a smaller pool; a connection pooler. | G8 |
| MF-143 | The idempotency record is in the memory of a pod | A pod keeps the keys that it saw. The pod stops after a commit. The retry goes to a different pod. | The customer is debited twice. | Yes | Each test with one pod passes. | The key and the outcome in the database, in the transaction of the debit. | G8, B1, A4 |

## Where the lesson simplifies

- **Model:** 2 pods, and a release that replaces a pod in place (`maxSurge: 0`). **Real system:** 3 pods or more in 2 zones or more. A surge pod keeps the capacity, and it counts in the connection rule. The default is 25% for `maxSurge` and for `maxUnavailable` [S18].
- **Model:** A box is one pod position. The new pod has the name of the old pod. **Real system:** Each pod has a new name.
- **Model:** Kubernetes restarts "a pod". **Real system:** The kubelet restarts the container [S1].
- **Model:** The new pod starts when the old pod has ended. **Real system:** Kubernetes can start it while the old pod ends. Then there are more pods than the maximum for that time [S18]. The connection rule counts them.
- **Model:** The load balancer removes a pod after 3 s, and sends the retry to pod 2 on Friday. **Real system:** The time depends on the cloud and its settings. A dead node can get requests until a health check fails.
- **Model:** The 2 pods fail the probe in the same second. **Real system:** Each pod has its own probe times.
- **Model:** One pod ends at a time. **Real system:** If a stop takes longer than a start, 2 pods can end together. A scale-in or an eviction during a release does the same. A failed node can also leave connections open. Count them in the rule.
- **Model:** On Wednesday, the 2 pods are on one node, to show the budget alone. **Real system:** The spread rule of the manifest usually prevents this. It applies only when a pod is scheduled. Use 3 nodes or more, so that a new pod has a place during an upgrade.
- **Model:** Pod 2 takes the retry immediately. **Real system:** Kubernetes can need minutes to replace the pods of a failed node (verify with SME). The other pods must carry the load.
- **Model:** A payment is one database transaction. **Real system:** A call to a processor can be in flight at a kill (A2, I9).
- **Model:** The database refuses a connection at a fixed limit. **Real system:** The limit and the result at the limit depend on the product [S9] [S13] [S17].

## Decisions

The Fable lead made these decisions. The owner can change each one.

| Decision | Selected | Reason |
|---|---|---|
| Id and place | G8, module G, M3c, batch 11, after G7 | The running batches do not change. The prerequisites are M3a lessons |
| One lesson or two | One | 6 boxes, 26 steps and 6 scenarios are inside the limits. Two lessons are possible: probes and updates, then scale and a pod that stops |
| Pods in the scene | 2 | The route code has no free side for a third pod |
| Processor, and readiness | No processor box. Readiness in the fix does not call the database | A2 and I9 have the unknown outcome. The alternative shows the other readiness, with its cost |
| Lab | `labs/pod-lifecycle/`, 5 languages, no cluster in CI | A cluster in CI is a new dependency and a slow job |
| Model | Effort high (8.6 h), one week as one run | With a third pod or a processor, the effort is xhigh (17.2 h) |
| Cloud names | The HTTP load balancer of each cloud. Labels "AKS" and "GKE" | The official names have 24 characters. Microsoft proposes Application Gateway for Containers for new work [S12]: its name does not fit |
| Technology list | No new entry. The row `kubernetes` gets G8 | ADR-006 keeps 28 entries |

Plan numbers that change: 106 lessons, module G has 8, M3c ships 19, the catalogue has 141 live entries, and the identifier table of `AGENTS.md` ends at MF-143.

## Sources

Read on 2026-12-25 through a fetch tool. The tool gave stored copies from 2026-10-27 to 2026-12-24, and a summary with quotations, not the page. The task authors open each source again. Not read: the probe defaults, the stabilization window of the autoscaler, and the page on PostgreSQL connections. A direct download of `kubernetes.io` was refused by the network rules of the session.

- [S1] Kubernetes, [Liveness, readiness and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/). A failed startup or liveness probe restarts the container. A failed readiness probe removes the pod from the EndpointSlices. No other probe runs before the startup probe passes. "Incorrect implementation of liveness probes can lead to cascading failures."
- [S2] Kubernetes, [Termination of Pods](https://kubernetes.io/docs/concepts/workloads/pods/pod-termination/). The default grace period is 30 s. The `preStop` hook runs first and counts in the grace period, then TERM, then KILL. The control plane removes the pod from the EndpointSlices at the same time as the stop starts.
- [S3] Kubernetes, [Disruptions](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/). A budget cannot prevent an involuntary disruption. A rolling update is not limited by a budget. An eviction obeys the grace period.
- [S4] Kubernetes, [Specifying a disruption budget](https://kubernetes.io/docs/tasks/run-application/configure-pdb/), read in part. A budget applies only to an eviction through the API.
- [S5] Kubernetes, [Horizontal pod autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/), read in part. The check runs each 15 s by default. A pod that is not ready is set aside in the CPU calculation. The API version `autoscaling/v2` exists.
- [S6] AWS, [Amazon EKS best practices: load balancing](https://docs.aws.amazon.com/eks/latest/best-practices/load-balancing.html). [S7] AWS, [Managed node groups](https://docs.aws.amazon.com/eks/latest/userguide/managed-node-groups.html). [S8] AWS, [Each phase of node updates](https://docs.aws.amazon.com/eks/latest/userguide/managed-node-update-behavior.html). [S9] AWS, [Performance and scaling for Aurora PostgreSQL](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraPostgreSQL.Managing.html).
- [S10] Microsoft, [Rolling upgrades for AKS node pools](https://learn.microsoft.com/en-us/azure/aks/upgrade-aks-node-pools-rolling). [S11] Microsoft, [Deployment and cluster reliability best practices for AKS](https://learn.microsoft.com/en-us/azure/aks/best-practices-app-cluster-reliability). [S12] Microsoft, [Application Gateway Ingress Controller annotations](https://learn.microsoft.com/en-us/azure/application-gateway/ingress-controller-annotations). [S13] Microsoft, [vCore resource limits of single databases](https://learn.microsoft.com/en-us/azure/azure-sql/database/resource-limits-vcore-single-databases?view=azuresql), read to character 100 000 of 120 000.
- [S14] Google Cloud, [GKE Ingress routing and security](https://docs.cloud.google.com/kubernetes-engine/docs/concepts/ingress-routing-security). [S15] Google Cloud, [Node upgrade strategies](https://docs.cloud.google.com/kubernetes-engine/docs/concepts/node-pool-upgrade-strategies), read to character 100 000 of 110 631. [S16] Google Cloud, [Connection draining](https://docs.cloud.google.com/load-balancing/docs/enabling-connection-draining). [S17] Google Cloud, [Cloud SQL for PostgreSQL quotas and limits](https://docs.cloud.google.com/sql/docs/postgres/quotas).
- [S18] Kubernetes, [Deployments](https://github.com/kubernetes/website/blob/main/content/en/docs/concepts/workloads/controllers/deployment.md), a stored copy of 2026-10-22. `maxSurge` and `maxUnavailable` are 25% by default. In a rollout there can be more pods than expected, until the grace period of the pods that end expires. Do not set `replicas` when an autoscaler owns the count.

## Tasks

P1-321 to P1-329, P4-90 and P4-91 are free in `full-plan.md` and in `docs/plan/tasks/`. MF-139 to MF-143 are free. Hours follow the existing tasks of the same persona, model and effort.

| ID | Task | Owner | Model | Effort | Hours | Depends on |
|---|---|---|---|---|---|---|
| P1-321 | Model `pod-lifecycle` for G8 (`crates/sim-models/src/pod_lifecycle.rs`, `module-g`): 6 actors, the week, 2 designs, 6 scenarios, 4 invariants | Principal Software Engineer | Opus 5.5 | high | 8.6 | P1-01, P1-02, P1-39 |
| P1-322 | Script for G8, all nine parts, with the build table and the trade-off table. Entries MF-139 to MF-143. The cloud code test of ADR-015 | Fintech Domain SME and Content Author | Fable 5.2 | high | 9.4 | P1-321, P1-102, P1-104, P1-105, P1-289, P1-11, P0-58 |
| P1-323 | Cloud rows for G8 in `lessons/clouds.toml`: 2 new jobs, a claim for each run, each "not verified" cell closed or with no name. The dated line for ADR-017 rule 9 | Fintech Domain SME and Content Author | Fable 5.2 | medium | 4.7 | P1-322, P1-311, P1-320 |
| P1-324 | Scene and motion specification for G8: 6 boxes, 8 edges, 2 tables, chips, the compare layout | Motion and Visual Designer | Fable 5.2 | medium | 4.7 | P1-322, P1-12 |
| P1-325 | Wire G8: bindings, 6 scenarios, faults, golden traces | Product Engineer | Sonnet 5.5 | medium | 3.8 | P1-321, P1-323, P1-324 |
| P1-326 | Property tests for the G8 model and MF-139 to MF-143: both directions, 1 000 seeds, a kill at each point of a payment | QA and QE Lead | Sonnet 5.5 | medium | 3.8 | P1-321, P1-322 |
| P1-327 | SME gate for G8, MF-139 to MF-143 and the cloud claims: each claim against its source. The Platform Engineer co-signs the Kubernetes facts | Fintech SME Reviewer | Fable 5.2 | high | 9.4 | P1-323, P1-325, P1-326 |
| P1-328 | Compliance wording review of G8: evidence and operational resilience claims | Security and Compliance Reviewer | Opus 5.5 | medium | 4.3 | P1-327 |
| P1-329 | Accessibility pass on G8 and its 3 cloud pages: 2 tables, chip words, transcript, reduced motion | Accessibility Reviewer | Sonnet 5.5 | medium | 3.8 | P1-325 |
| P4-90 | Pod lifecycle lab in the five lab languages, Java first, with the manifests, a schema check of them, and parity with `week-fix` | Lab Engineer (Java, Kotlin, Rust, Go, TypeScript) | Sonnet 5.5 | high | 7.5 | P4-02, P4-03, P4-04, P4-11, P4-17, P4-25, P1-321 |
| P4-91 | Expert review of the pod lifecycle lab: correct after a kill at each point, correct stop, idiom | Principal Software Engineer | Opus 5.5 | high | 8.6 | P4-90 |

Hours are rounded. The exact sum is 68.4375 h.

Existing tasks that change: P1-42 gets the dependency P1-325. P4-26 gets the dependency P4-90 and one line (the manifests of P4-90 against the S6 list). P4-25 gets one "Out" line: probes, budget and autoscaler (P4-90). P1-105 gets one line: G6 links to G8 for how a pod leaves. P1-102 gets one line: A4 links to G8. P2-18 and P2-45 get one line: the stack note for Kubernetes links to G8. No security review task for the lesson: the manifest has no secret and no privilege setting, and P4-26 reviews the lab.
