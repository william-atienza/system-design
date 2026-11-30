# Toolchain pins

Chosen on 2026-11-30 by P0-01 as the newest stable releases that work together. P0-74 folds this table into `docs/standards.md`. A pin changes only through a dependency issue (product-security gate applies).

| Tool                                            | Version                                                                                      | Pinned in                                             |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Rust                                            | 1.100.1, with `rustfmt`, `clippy`, target `wasm32-unknown-unknown`                           | `rust-toolchain.toml`, dev container                  |
| Rust edition                                    | 2024                                                                                         | `Cargo.toml`                                          |
| Node                                            | 24.22.3 (LTS "Krypton")                                                                      | `.nvmrc`, `engines`, dev container (SHA-256 verified) |
| pnpm                                            | 10.34.9                                                                                      | `packageManager`, dev container                       |
| TypeScript                                      | 6.0.3                                                                                        | `pnpm-lock.yaml`                                      |
| ESLint                                          | 10.16.0, with `@eslint/js` 10.0.1 and `typescript-eslint` 8.74.0                             | `pnpm-lock.yaml`                                      |
| Prettier                                        | 3.10.1                                                                                       | `pnpm-lock.yaml`                                      |
| `@types/node`                                   | 24.19.4                                                                                      | `pnpm-lock.yaml`                                      |
| `cargo-deny`                                    | 0.22.2                                                                                       | dev container                                         |
| `cargo-audit`                                   | 0.23.0                                                                                       | dev container                                         |
| `cargo-insta`                                   | 1.49.0                                                                                       | dev container                                         |
| `twiggy`                                        | 0.8.0                                                                                        | dev container                                         |
| `wasm-opt` (Binaryen, via the `wasm-opt` crate) | 0.133.0                                                                                      | dev container                                         |
| lychee                                          | 0.24.2                                                                                       | dev container                                         |
| Vale                                            | 3.29.0                                                                                       | dev container                                         |
| Dev container base image                        | `debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0` | `.devcontainer/Dockerfile`                            |

Notes:

- **TypeScript 6, not 7.** TypeScript 7.0.2 is newer, but `typescript-eslint` 8.74.0 supports only TypeScript below 6.1, and the plan requires ESLint with type-aware rules. Move to 7 when `typescript-eslint` supports it.
- **pnpm 10.** pnpm 12 exists, but the plan pins pnpm 10. Upgrading is a dependency issue.
- **`wasm-opt`** comes from the `wasm-opt` crate on crates.io (Binaryen built from source), so every Rust-side tool installs the same way, with `cargo install --locked`.
- **Not yet pinned here:** Astro, Svelte, Playwright, axe-core and Pagefind (added by P0-30, P0-32 and P0-43); `proptest` and `insta` crates (added by P0-17 and P0-42); lab toolchains (Phase 4).
- **Not verified in this task:** the dev container was not built, because the build environment had no container daemon. CI (P0-39) builds it on every change to `.devcontainer/`.
