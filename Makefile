# Standard checks (plan: "Standard acceptance-check commands").
# `make verify` runs only the checks that apply to paths changed against BASE (default origin/main).
# `make verify ALL=1` runs everything.
BASE ?= origin/main
CHANGED := $(shell git diff --name-only $(BASE)... 2>/dev/null; git diff --name-only HEAD 2>/dev/null; git ls-files --others --exclude-standard)
ifeq ($(ALL),1)
RUST := 1
WEB := 1
PLAN := 1
else
RUST := $(if $(filter crates/% Cargo.toml Cargo.lock rust-toolchain.toml rustfmt.toml clippy.toml deny.toml,$(CHANGED)),1,)
WEB := $(if $(filter packages/% package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json eslint.config.js .prettierrc.json tools/%,$(CHANGED)),1,)
PLAN := $(if $(filter docs/plan/% tools/plan-site/%,$(CHANGED)),1,)
endif

.PHONY: verify rust web plan-site plan-check

verify: $(if $(RUST),rust) $(if $(WEB),web) $(if $(PLAN),plan-check)
	@echo "verify: done (rust=$(or $(RUST),0) web=$(or $(WEB),0) plan=$(or $(PLAN),0))"

rust:
	cargo fmt --all -- --check
	cargo clippy --workspace --all-targets --locked -- -D warnings
	cargo test --workspace --locked
	cargo build --locked -p sim-core -p sim-models -p sim-wasm --target wasm32-unknown-unknown

web:
	pnpm install --frozen-lockfile
	pnpm format:check
	pnpm typecheck
	pnpm lint
	pnpm test

plan-site:
	python3 tools/plan-site/build.py

plan-check: plan-site
	python3 tools/plan-site/check.py
