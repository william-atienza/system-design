# ADR-001: Technology stack

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** Solution Architect (author), Product and Team Lead, Principal Software Engineer
- **Task:** P0-04
- **Review date:** 2027-05-31
- **Supersedes / Superseded by:** none
- **Amendments:**
  - 2026-12-23 (P1-04, #341): point 2, one bundle per curriculum module, has one named exception. Lesson B3 has its own bundle, `module-b3`, for the isolation model, because `module-b` with this model was 136,610 B of the 150,000 B limit, and a page loads only the models it needs. The Solution Architect accepted it in the review of #341. It is not a precedent: another bundle for one lesson needs its own size figures and its own ruling. The rule stays for each other module. `module-c` (P1-36, #358) follows the rule and is not an exception. The list of bundles is in [`docs/wasm-abi.md`](../wasm-abi.md).
  - 2026-12-26 (P1-39 slice B5, #419): a second named exception to point 2. Lesson B5 has its own bundle, `module-b5`, for the holds model. Measured by `pnpm budget:size`: `module-b` is 146,005 B. With this model it is 158,955 B, which is over the 150,000 B limit. `module-b5` alone is 88,400 B, with the ledger model built in. `module-b` and each other bundle keep their bytes. Two other options were measured and rejected: to move the decimals model out of `module-b` (this is also a bundle for one lesson, and it changes live bundles), and to put the holds model in `module-b3` (113,136 B, so the page of B3 loads 15,099 B more for a model that it does not use). The Solution Architect accepted it in the review of #419. It is not a precedent: another bundle for one lesson needs its own size figures and its own ruling. The rule stays for each other module.
  - 2026-12-26 (P1-100 slice D4, #435): a third named exception to point 2. Lesson D4 has its own bundle, `module-d4`, for the inbox model. Measured by `pnpm budget:size`: `module-d` is 148,851 B. With this model it is 162,668 B, which is over the 150,000 B limit. `module-d4` alone is 90,777 B, with the ledger model and a small broker built in. `module-d` and each other bundle keep their bytes. The Solution Architect gave the ruling in [#403](https://github.com/william-atienza/system-design/issues/403#issuecomment-8091971198) and rejected four other options, which were not measured: to move a model out of `module-d` (this is also a bundle for one lesson, and it changes a live bundle), to split `module-d` in two (this changes the bundle of live lessons, and D4 does not need it), to put the model in `module-b5` (B5 then carries a model that it does not use), and to use the broker of the outbox model or of the queue and log model (this builds a full second model into the bundle). It is not a precedent: another bundle for one lesson needs its own size figures and its own ruling. The ruling for D6 must compare a split of `module-d`. The rule stays for each other module.
  - 2027-01-02 (P1-100 slice D6): a fifth named exception to point 2. Lesson D6 has its own bundle, `module-d6`, for the batch cut-off model. The sizes are gzip level 9. They are from `pnpm budget:size` and the same method, on a local build without `wasm-opt`. `module-d` is 148,761 B. With this model it is 162,422 B, which is over the 150,000 B limit. `module-d6` alone is 89,579 B, and its own limit is 115,000 B. The model keeps the balance of the customer in its service, so the bundle has no ledger model. `module-d` and each other bundle keep their bytes. The ruling for batch 29 rejected two other options. The first one is to put the model in `module-d4`. That bundle is then 108,888 B, and D4 carries a model that it does not use. The second one is to divide `module-d` in two, which the ruling for D4 asked us to compare. A local build, which is not merged, gave these sizes: 119,923 B for the outbox and saga models, and 117,224 B for the event format and the queue and log models. The second part with this model is 131,350 B. The division changes the bundle of four live lessons (D1, D2, D3 and D7), and each one needs its checks again. D6 does not need it. Lesson D5 can use these figures. It is not a precedent: another bundle for one lesson needs its own size figures and its own ruling. The rule stays for each other module.

## Context

The product animates system designs for banking and fintech teams. A scene has a handful of actors (about nine nodes at most), packets moving between them, faults that break the design, and an invariant bar such as "charged exactly once" or "debits equal credits". Learners scrub, step, inject faults and compare two designs side by side.

Requirements that shape the stack:

- **Correctness of money.** A lesson that teaches double-entry must never lose a minor unit to a float.
- **Determinism.** The same lesson, seed and faults must give the same run everywhere: in CI, at build time and in the browser. Golden traces are reviewed like code.
- **Low CPU and memory.** No idle work. A paused lesson costs nothing. It must run on old laptops and inside locked-down bank networks.
- **Accessibility.** WCAG 2.2 AA, a text transcript, keyboard control and reduced motion.
- **Static hosting.** GitHub Pages behind a custom domain, plus a local container (P0-81). No backend, no cross-origin isolation headers, no threads.
- **Reuse.** The simulation feeds Phase 4 parity checks against real code labs.

## Decision

1. **Simulation core in Rust**, compiled to `wasm32-unknown-unknown`: a discrete-event engine with a simulated clock, a seeded PRNG, ordered maps only, and integer minor-unit money. Library crates are `no_std` plus `alloc`; tests use `std`. Toolchain pinned in `rust-toolchain.toml` (1.100.1 at the time of writing).
2. **Crates:** `sim-core` (engine, money, PRNG, faults, invariants, trace recorder; no I/O), `sim-models` (one module per design, grouped by Cargo features per curriculum module), `sim-wasm` (thin export, one bundle per curriculum module), `lesson-schema` (shared types, JSON Schema emit), `sdc` (content compiler CLI). Later: `sim-blocks` (Phase 5) and `napkin`.
3. **Player in framework-free TypeScript**, published as the custom element `<sd-player>`. It renders SVG in the DOM and animates with the Web Animations API, animating only `transform` and `opacity`. No timers or animation frames run while paused.
4. **Shell in Astro**, generating static HTML. Lesson prose ships with zero JavaScript; the player hydrates only where present. **Svelte 5 islands only** for the stack wizard, fit matrices and map view. The player never depends on Svelte, so it embeds anywhere.
5. **Build-time reuse:** the same Rust crates run natively in `sdc` to execute every scenario, bind narration to trace markers and produce golden traces. The site build runs the player's renderer in Node to prerender each lesson's first frame, so there is one renderer.
6. **Hosting:** static output on GitHub Pages behind a custom domain, with a service worker for offline use, and the same output served from the local container image.
7. **Contributor friction is contained** with a prebuilt WASM artefact (P0-44): front-end and content contributors need no Rust toolchain.

## Options considered

| Option                                                 | CPU and memory                                           | Bundle                                     | Accessibility                                    | Contributor friction                        | Verdict                                              |
| ------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------ | ------------------------------------------- | ---------------------------------------------------- |
| Rust WASM sim core, TypeScript SVG player, Astro shell | Low; idle is zero                                        | About 150 KB WASM per lesson plus 60 KB JS | Strong; real DOM and SVG                         | Medium; Rust only for model authors         | **Chosen**                                           |
| Pure Rust UI (Leptos or Dioxus)                        | Low to medium; many small boundary calls for DOM work    | 300 to 600 KB WASM typical                 | Good in principle; more effort for SVG animation | High; small contributor pool, slower builds | Rejected                                             |
| Rust with wgpu or a canvas engine                      | Low per frame, but a constant render loop and GPU memory | 1 MB or more                               | Poor; canvas needs a parallel accessibility tree | High                                        | Rejected: wrong tool for nine-node diagrams          |
| Plain TypeScript for everything                        | Similar in practice                                      | Smallest                                   | Strong                                           | Lowest                                      | Runner-up: loses native reuse and money-type rigour  |
| React with a flow-diagram and motion library           | Medium; reconciliation plus library overhead             | 200 KB JS or more                          | Good                                             | Low                                         | Rejected: heavy, and library aesthetics leak through |
| Prerendered video or Lottie                            | Low                                                      | Large per lesson                           | Poor; not inspectable                            | Low                                         | Rejected: no fault injection or compare mode         |

**An honest note on CPU.** For this workload, plain TypeScript would use about the same CPU: browser rendering dominates, not our code. Low resource use comes mainly from discipline: no idle loop, `transform` and `opacity` animation only, small scenes. Rust earns its place through determinism, type safety for money, native reuse in `sdc` and Phase 4 parity, and the owner's preference. Its cost is contributor friction, which point 7 contains.

Smaller choices:

- **Astro over a single-page app:** static prose, partial hydration, built-in i18n routing.
- **Svelte 5 for islands only:** compiles small and reads easily; kept out of the player.
- **No threads:** Pages cannot set cross-origin isolation headers, and the design needs none.

## Consequences

- Easier: exact money arithmetic, reproducible runs, golden-trace review, native execution in CI, Phase 4 parity checks, small idle cost.
- Harder: two languages in the core path; a WASM boundary to keep narrow (ADR-002); Rust skills needed for model authors.
- Follow-up: P0-10 (trace schema), P0-11 to P0-17 (engine), P0-16 (`sim-wasm`), P0-23 (player architecture), P0-30 (site shell), P0-44 (prebuilt WASM), P0-41 (size budgets).

## Compatibility

New project; nothing to migrate. Replacing any of the five layers needs a superseding ADR.

## Open points

- Exact bundle budgets per module: P0-41.
- Player internals (scheduler, scene graph, WAAPI driver): P0-23.
