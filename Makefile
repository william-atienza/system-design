# Standard checks (plan: "Standard acceptance-check commands").
# `make verify` runs only the checks that apply to paths changed against BASE (default origin/main).
# `make verify ALL=1` runs everything. If the changed paths cannot be worked out, it runs everything.
BASE ?= origin/main
# Fail closed: when BASE is missing or has no merge base, or HEAD is BASE, run everything.
MERGE_BASE := $(shell git merge-base $(BASE) HEAD 2>/dev/null)
HEAD_SHA := $(shell git rev-parse HEAD 2>/dev/null)
ifeq ($(MERGE_BASE),)
ALL := 1
endif
ifeq ($(MERGE_BASE),$(HEAD_SHA))
ifeq ($(shell git status --porcelain 2>/dev/null),)
ALL := 1
endif
endif
CHANGED := $(shell git diff --name-only $(MERGE_BASE) 2>/dev/null; git ls-files --others --exclude-standard)
ifeq ($(ALL),1)
RUST := 1
WEB := 1
PLAN := 1
else
ANYWHERE := Makefile .devcontainer/% .editorconfig
RUST := $(if $(filter crates/% Cargo.toml Cargo.lock rust-toolchain.toml rustfmt.toml clippy.toml deny.toml $(ANYWHERE),$(CHANGED)),1,)
WEB := $(if $(filter packages/% package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json eslint.config.js .prettierrc.json .prettierignore .npmrc .nvmrc tools/% %.md %.json %.yml %.yaml %.js %.mjs %.ts $(ANYWHERE),$(CHANGED)),1,)
PLAN := $(if $(filter docs/plan/% tools/plan-site/% $(ANYWHERE),$(CHANGED)),1,)
endif

.PHONY: verify rust content web docs-lint plan-site plan-check

verify: $(if $(RUST),rust content) $(if $(WEB),web) $(if $(PLAN),plan-check)
	@echo "verify: done (rust=$(or $(RUST),0) web=$(or $(WEB),0) plan=$(or $(PLAN),0))"

rust:
	cargo fmt --all -- --check
	cargo clippy --workspace --all-targets --locked -- -D warnings
	cargo test --workspace --locked
	cargo build --locked -p sim-core -p sim-models -p sim-wasm --target wasm32-unknown-unknown

content:
	cargo run --quiet --locked -p sdc -- check
	cargo run --quiet --locked -p sdc -- build
	cargo run --quiet --locked -p sdc -- graph --check

web:
	pnpm install --frozen-lockfile
	pnpm format:check
	pnpm typecheck
	pnpm lint
	pnpm test

docs-lint:
	vale --minAlertLevel=error README.md docs lessons kb guides
	lychee --config lychee.toml --no-progress './**/*.md'

plan-site:
	python3 tools/plan-site/build.py

plan-check: plan-site
	python3 tools/plan-site/check.py
