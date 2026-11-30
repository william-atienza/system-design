# Dev container for agents and CI (P0-01). Every tool is pinned; see docs/standards.md (Toolchain pins).
# Base image pinned by digest: debian:trixie-slim.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0

ARG RUST_VERSION=1.100.1
ARG NODE_VERSION=24.22.3
ARG NODE_SHA256_AMD64=4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb
ARG NODE_SHA256_ARM64=6e51a2ada00f0011cc266f65d98922b403d7ad88f809ca2aa615a5fe1ce6e86c
ARG PNPM_VERSION=10.34.9
ARG VALE_VERSION=3.29.0
ARG VALE_SHA256_AMD64=00356ae1bacd1160aa415664f3ed0d34ce9ef5319c61d31123a97366ea1a2f64
ARG VALE_SHA256_ARM64=ffff63b3aaf97ca3c7e0a0c5226a8ddf7c21f21f1695e40461b0037d2189ba74
ARG RUSTUP_VERSION=1.29.3
ARG RUSTUP_SHA256_AMD64=b1c8cb14e30889e7e2999e6b69e62d9e9b9ffc0f4df8180564d306d9680e6c55
ARG RUSTUP_SHA256_ARM64=9f608c142e0e38a78957d0661ba1dfaf0b6fb37184cfaa4b9a0aa57af6184282
ARG CARGO_DENY_VERSION=0.22.2
ARG CARGO_AUDIT_VERSION=0.23.0
ARG CARGO_INSTA_VERSION=1.49.0
ARG TWIGGY_VERSION=0.8.0
ARG LYCHEE_VERSION=0.24.2
ARG WASM_OPT_VERSION=0.133.0

ENV DEBIAN_FRONTEND=noninteractive \
    RUSTUP_HOME=/usr/local/rustup \
    CARGO_HOME=/usr/local/cargo \
    PATH=/usr/local/cargo/bin:/usr/local/node/bin:$PATH

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git make pandoc python3 shellcheck \
      xz-utils build-essential pkg-config libssl-dev cmake \
 && rm -rf /var/lib/apt/lists/*

# Rust: rustup-init at an exact version, verified against a pinned SHA-256, then the exact toolchain.
RUN arch="$(dpkg --print-architecture)" \
 && case "$arch" in amd64) t=x86_64-unknown-linux-gnu; sum="$RUSTUP_SHA256_AMD64";; arm64) t=aarch64-unknown-linux-gnu; sum="$RUSTUP_SHA256_ARM64";; *) exit 1;; esac \
 && curl -fsSLo /tmp/rustup-init "https://static.rust-lang.org/rustup/archive/${RUSTUP_VERSION}/${t}/rustup-init" \
 && echo "${sum}  /tmp/rustup-init" | sha256sum -c - \
 && chmod +x /tmp/rustup-init \
 && /tmp/rustup-init -y --no-modify-path --profile minimal --default-toolchain "${RUST_VERSION}" \
      -c rustfmt -c clippy -t wasm32-unknown-unknown \
 && rm /tmp/rustup-init

# Node: official tarball, verified against the pinned checksum.
RUN arch="$(dpkg --print-architecture)" \
 && case "$arch" in amd64) n=x64; sum="$NODE_SHA256_AMD64";; arm64) n=arm64; sum="$NODE_SHA256_ARM64";; *) exit 1;; esac \
 && curl -fsSLo /tmp/node.tar.xz "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${n}.tar.xz" \
 && echo "${sum}  /tmp/node.tar.xz" | sha256sum -c - \
 && mkdir -p /usr/local/node && tar -xJf /tmp/node.tar.xz -C /usr/local/node --strip-components=1 && rm /tmp/node.tar.xz \
 && corepack enable && corepack prepare "pnpm@${PNPM_VERSION}" --activate

# Rust-based checks, built from crates.io at exact versions with their lockfiles.
RUN cargo install --locked "cargo-deny@${CARGO_DENY_VERSION}" "cargo-audit@${CARGO_AUDIT_VERSION}" \
      "cargo-insta@${CARGO_INSTA_VERSION}" "twiggy@${TWIGGY_VERSION}" "lychee@${LYCHEE_VERSION}" \
      "wasm-opt@${WASM_OPT_VERSION}" \
 && rm -rf "$CARGO_HOME/registry" "$CARGO_HOME/git"

# Vale: release archive verified against a pinned SHA-256.
RUN arch="$(dpkg --print-architecture)" \
 && case "$arch" in amd64) v=Linux_64-bit; sum="$VALE_SHA256_AMD64";; arm64) v=Linux_arm64; sum="$VALE_SHA256_ARM64";; *) exit 1;; esac \
 && f="vale_${VALE_VERSION}_${v}.tar.gz" \
 && curl -fsSLo "/tmp/$f" "https://github.com/errata-ai/vale/releases/download/v${VALE_VERSION}/$f" \
 && echo "${sum}  /tmp/$f" | sha256sum -c - \
 && tar -xzf "/tmp/$f" -C /usr/local/bin vale && rm -f "/tmp/$f"

# Agents run lesson and lab code as an unprivileged user.
RUN useradd --create-home --uid 1000 --shell /bin/bash dev \
 && chown -R dev:dev "$RUSTUP_HOME" "$CARGO_HOME"
USER dev

WORKDIR /workspaces/system-design
