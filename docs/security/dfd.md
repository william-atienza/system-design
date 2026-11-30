# Data-flow diagram

Owner: P0-46. Companion to the [threat model](threat-model.md), which has one or more STRIDE rows for every element (`E`) and flow (`F`) below. Decisions are in [ADR-005](../adr/ADR-005-security-architecture.md).

The diagram is Mermaid text, which GitHub renders. Dashed boxes are trust boundaries.

```mermaid
flowchart LR
  subgraph TB1["TB1 Authoring (GitHub)"]
    E1["E1 Agent sessions<br/>(author, reviewer, owner)"]
    E2[("E2 Repository<br/>main, PRs, issues, advisories")]
  end
  subgraph TB2["TB2 Build (GitHub Actions)"]
    E3["E3 CI runners"]
    E5[("E5 Build artefact<br/>site, WASM, search index")]
  end
  E4["E4 Package registries<br/>crates.io, npm"]
  E18["E18 Security reporter"]
  subgraph TB3["TB3 Hosting (custom domain)"]
    E6["E6 GitHub Pages"]
  end
  subgraph TB4["TB4 Learner's browser, course origin"]
    E7["E7 Site pages<br/>Astro islands, player"]
    E8["E8 WASM engine<br/>no imports"]
    E9["E9 Service worker<br/>and Cache Storage"]
    E10[("E10 Local storage<br/>progress")]
    E17[("E17 Search index<br/>Pagefind")]
  end
  subgraph TB5["TB5 Opaque-origin sandboxes"]
    E11["E11 Embed iframe<br/>sandbox=allow-scripts"]
    E13["E13 Lab runner iframe<br/>and blob worker (Phase 4)"]
  end
  E12["E12 Host page<br/>(a bank's intranet)"]
  E14["E14 Learner"]
  E15[("E15 Progress file<br/>exported or imported")]
  E16[("E16 Container registry<br/>GHCR image, attestations")]

  E1 -- "F1 push, pull request, review" --> E2
  E2 -- "F15 issue, PR and comment text" --> E1
  E18 -- "F16 private report" --> E2
  E2 -- "F3 workflows and code" --> E3
  E4 -- "F2 dependencies" --> E3
  E3 -- "F4a build" --> E5
  E5 -- "F4b deploy (OIDC)" --> E6
  E3 -- "F17 release, attestations" --> E16
  E6 -- "F5 HTTPS assets" --> E9
  E9 -- "F8 cached or fresh assets" --> E7
  E7 -- "F6 scenario JSON in, trace JSON out" --> E8
  E14 -- "F7 URL and fragment state" --> E7
  E7 <-- "F9 progress read and write" --> E10
  E15 -- "F10 import" --> E7
  E7 -- "F10b export" --> E15
  E17 -- "F14 search results" --> E7
  E12 -- "F11 iframe URL, postMessage in" --> E11
  E11 -- "F12 postMessage out" --> E12
  E6 -- "F5b embed assets" --> E11
  E7 -- "F13 precompiled lab bundle in, output out" --> E13
```

## Elements

| ID  | Element                          | Kind           | Notes                                                                                                       |
| --- | -------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------- |
| E1  | Agent sessions                   | Actor          | Author, reviewer and lead agents, and the owner. Until P0-75 they share the owner's account.                |
| E2  | Repository                       | Data store     | `main`, pull requests, issues, draft security advisories, settings as code.                                 |
| E3  | CI runners                       | Process        | GitHub-hosted runners. Pull-request jobs get a read-only token and no secrets.                              |
| E4  | Package registries               | External       | crates.io and the npm registry, the only allowed sources.                                                   |
| E5  | Build artefact                   | Data store     | The static site, hashed assets, WASM bundles, the Pagefind index, the build manifest.                       |
| E6  | GitHub Pages                     | Process        | Serves the artefact over HTTPS on the custom domain. Cannot set response headers.                           |
| E7  | Site pages                       | Process        | Prerendered HTML, Astro islands, the player. Runs under the meta CSP.                                       |
| E8  | WASM engine                      | Process        | `sim-wasm-abi`: no imports, exports `memory`, `alloc`, `dealloc`, `run`, `version` (ADR-002).               |
| E9  | Service worker and Cache Storage | Process, store | Precaches the shell and visited lessons. Scope is the course origin.                                        |
| E10 | Local storage                    | Data store     | Progress only. No personal data.                                                                            |
| E11 | Embed iframe                     | Process        | `/embed/v1/...` in `sandbox="allow-scripts"`, so it has an opaque origin, no storage and no secrets.        |
| E12 | Host page                        | External       | A page that embeds the player. Untrusted from the course's side, and the course is untrusted from its side. |
| E13 | Lab runner                       | Process        | Phase 4. Sandboxed iframe with an opaque origin; its worker starts from a blob URL; `connect-src 'none'`.   |
| E14 | Learner                          | Actor          | Uses the site anonymously. Can craft URLs and files.                                                        |
| E15 | Progress file                    | Data store     | A file the learner exports and may later import, possibly edited or from someone else.                      |
| E16 | Container registry               | Data store     | The signed multi-arch image and attestations (P0-52).                                                       |
| E17 | Search index                     | Data store     | Pagefind fragments built from site output.                                                                  |
| E18 | Security reporter                | Actor          | Files reports through private vulnerability reporting (P0-47).                                              |

## Flows

| ID  | From → to  | Data                                                     | Crosses                   |
| --- | ---------- | -------------------------------------------------------- | ------------------------- |
| F1  | E1 → E2    | Commits, pull requests, reviews                          | TB1                       |
| F2  | E4 → E3    | Crates and npm packages                                  | into TB2                  |
| F3  | E2 → E3    | Workflow files, source, lockfiles                        | TB1 → TB2                 |
| F4a | E3 → E5    | Build output                                             | within TB2                |
| F4b | E5 → E6    | Pages deployment through OIDC                            | TB2 → TB3                 |
| F5  | E6 → E9/E7 | HTML, JS, CSS, WASM, fonts over HTTPS                    | TB3 → TB4                 |
| F5b | E6 → E11   | Embed assets                                             | TB3 → TB5                 |
| F6  | E7 → E8    | Scenario JSON in linear memory; trace JSON back          | within TB4 (WASM sandbox) |
| F7  | E14 → E7   | URL path, query and fragment (scenario state)            | into TB4                  |
| F8  | E9 → E7    | Cached or network assets                                 | within TB4                |
| F9  | E7 ↔ E10   | Progress records                                         | within TB4                |
| F10 | E15 → E7   | Imported progress file; F10b is the export               | into TB4                  |
| F11 | E12 → E11  | Iframe URL, inbound `postMessage`                        | into TB5                  |
| F12 | E11 → E12  | Outbound `postMessage`                                   | out of TB5                |
| F13 | E7 → E13   | Precompiled lab bundle and its output                    | TB4 → TB5                 |
| F14 | E17 → E7   | Search results                                           | within TB4                |
| F15 | E2 → E1    | Issue, pull request and comment text, dependency READMEs | into TB1 (agents)         |
| F16 | E18 → E2   | Private vulnerability reports                            | into TB1                  |
| F17 | E3 → E16   | Release image, SBOM, attestations                        | TB2 → registry            |

## Trust boundaries

| ID  | Boundary                     | What it separates                                                                                         |
| --- | ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| TB1 | Authoring                    | Agents and the repository from everyone else on GitHub, who can still open issues and comment.            |
| TB2 | Build                        | CI from the repository: pull-request code runs with no secrets; deploy and settings jobs run from `main`. |
| TB3 | Hosting                      | Pages from the build: only the deploy job can publish.                                                    |
| TB4 | Course origin in the browser | The course's own origin. Shares nothing with other sites because of the custom domain.                    |
| TB5 | Opaque-origin sandboxes      | The embed and the lab runner from the course origin and from host pages.                                  |
