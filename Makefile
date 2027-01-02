# Standard checks (plan: "Standard acceptance-check commands").
# `make verify` runs only the checks that apply to paths changed against BASE (default origin/main).
# `make verify ALL=1` runs everything. If the changed paths cannot be worked out, it runs everything.
# Paths are classified by tools/ci/changed-paths.sh, the same script CI uses, so a local pass
# predicts the CI result.
BASE ?= origin/main
# Fail closed: when BASE is missing or has no merge base, or HEAD is BASE with a clean tree,
# run everything. ALL=0 is treated as unset, so it cannot switch the fail-closed rules off.
override ALL := $(filter 1,$(ALL))
MERGE_BASE := $(shell git merge-base $(BASE) HEAD 2>/dev/null)
HEAD_SHA := $(shell git rev-parse HEAD 2>/dev/null)
ifeq ($(MERGE_BASE),)
override ALL := 1
endif
ifeq ($(MERGE_BASE),$(HEAD_SHA))
ifeq ($(shell git status --porcelain 2>/dev/null),)
override ALL := 1
endif
endif
ifeq ($(ALL),1)
FLAGS := rust=true web=true docs=true plan=true lint=true
else
FLAGS := $(shell { git diff --name-only $(MERGE_BASE); git ls-files --others --exclude-standard; } 2>/dev/null | tools/ci/changed-paths.sh --stdin || echo CLASSIFIER_FAILED)
# Fail closed: a crashed or malformed classifier stops the build instead of selecting nothing.
ifneq ($(words $(filter rust=% web=% docs=% plan=% lint=%,$(FLAGS))) $(filter CLASSIFIER_FAILED,$(FLAGS)),5 )
$(error tools/ci/changed-paths.sh failed or printed malformed flags: $(FLAGS))
endif
endif
flag = $(if $(filter $(1)=true,$(FLAGS)),1,)
RUST := $(call flag,rust)
WEB := $(call flag,web)
DOCS := $(call flag,docs)
PLAN := $(call flag,plan)
LINT := $(call flag,lint)

.PHONY: verify rust golden content web budget-size budget-perf budget-perf-frame lighthouse docs-lint ci-lint plan-site plan-check

verify: $(if $(RUST),rust golden content) $(if $(WEB),web) $(if $(or $(RUST),$(WEB)),budget-size budget-perf) $(if $(PLAN),plan-check) $(if $(DOCS),docs-lint) $(if $(LINT),ci-lint)
	@echo "verify: done (rust=$(or $(RUST),0) web=$(or $(WEB),0) plan=$(or $(PLAN),0) docs=$(or $(DOCS),0) lint=$(or $(LINT),0))"

rust:
	cargo fmt --all -- --check
	cargo clippy --workspace --all-targets --locked -- -D warnings
	cargo test --workspace --locked
	cargo build --locked -p sim-core -p sim-models -p sim-wasm -p sim-wasm-abi -p napkin --features napkin/wasm --target wasm32-unknown-unknown
	tools/ci/check-unsafe.sh
	tools/ci/check-unsafe.test.sh
	tools/ci/check-wasm-exports.sh
	tools/ci/check-suppressions.sh

# Golden traces (P0-42): the snapshot check never accepts a change, and the golden bytes are the
# same before and after (docs/golden-traces.md). Needs cargo-insta (the dev container has it).
golden:
	$(call need,cargo-insta)
	mkdir -p target
	tools/ci/golden-digest.sh --save target/golden.digest
	cargo insta test --workspace --check
	tools/ci/golden-digest.sh --check target/golden.digest

content:
	cargo run --quiet --locked -p sdc -- check
	cargo run --quiet --locked -p sdc -- build
	cargo run --quiet --locked -p sdc -- graph --check

web:
	pnpm install --frozen-lockfile
	pnpm format:check
	pnpm contracts:check
	pnpm lesson:check
	pnpm typecheck
	pnpm lint
	pnpm test
	cargo run --quiet --locked -p sdc -- build
	pnpm --filter site build
	pnpm wasm:build
	tools/ci/check-suppressions.sh
	REQUIRE_PRETTIER_CHECK=1 tools/ci/changed-paths.test.sh >/dev/null

# Size budgets on built output (P0-41, docs/budgets.md): the site, then the WASM bundles.
budget-size:
	pnpm install --frozen-lockfile
	cargo run --quiet --locked -p sdc -- build
	pnpm --filter site build
	pnpm wasm:build
	node --test tools/budget/size.test.mjs
	pnpm budget:size

# Performance budgets (P0-41 slice 2, docs/budgets.md): scene lint, frame work at 1x and 4x CPU
# throttle, idle while paused, heap after ten replays, simulation run. The browser is Playwright's
# Chromium (`pnpm --filter @sda/site exec playwright install --with-deps --only-shell chromium`, or
# E2E_CHROMIUM). The negative tests run first: perf.mjs clears target/perf on every run.
# `sdc build` first: the scene lint reads built lesson output, so without it A1, A2 and B1 are skipped.
budget-perf:
	pnpm install --frozen-lockfile
	cargo run --quiet --locked -p sdc -- build
	pnpm --filter site build
	pnpm wasm:build
	node --test tools/budget/perf.test.mjs tools/budget/row-key.test.mjs
	pnpm budget:perf

# The two frame rows, in their own job (budget-perf-frame in ci.yml): worst frame and p95 at 1x and
# 4x CPU throttle, on the toy lesson, A1, A2 and B1 as a reader meets them, on B1 in compare mode, and
# on the full play of each published lesson, and the frame profile (reported). In ci-ok: a row
# with a baseline is on the ratchet of tools/budget/frame-baseline.json (docs/budgets.md, Ratchet). A
# full play with no baseline is report only. All of them take about 90 minutes: PERF_SHARD=i/n
# measures one part, as CI does. Not in `verify`. `sdc build` first: without it the site builds the toy fixture only and has no lesson page.
budget-perf-frame:
	pnpm install --frozen-lockfile
	cargo run --quiet --locked -p sdc -- build
	pnpm --filter site build
	pnpm wasm:build
	node --test tools/budget/perf.test.mjs tools/budget/row-key.test.mjs
	pnpm budget:perf:frame

# Lighthouse scores of the home page and lesson B1 (P0-97, docs/ci.md), in its own job (lighthouse
# in ci.yml). Not in ci-ok yet, and not in `verify`. Build the site first:
# tools/preview/build-site.sh preview. The browser is Playwright's Chromium, as for budget-perf.
lighthouse:
	pnpm install --frozen-lockfile
	node --test tools/ci/lighthouse.test.mjs
	node tools/ci/lighthouse.mjs

# A check that cannot run is a failure: a missing tool stops the build with a clear message.
need = @command -v $(1) >/dev/null 2>&1 || { echo "error: $(1) is not installed; use the dev container or tools/ci/install-doc-tools.sh"; exit 1; }

docs-lint:
	$(call need,vale)
	$(call need,lychee)
	vale --minAlertLevel=error README.md docs lessons kb guides
	lychee --config lychee.toml --no-progress './**/*.md'

ci-lint:
	$(call need,actionlint)
	$(call need,shellcheck)
	actionlint
	shellcheck $$(git ls-files '*.sh')
	tools/ci/changed-paths.test.sh >/dev/null
	tools/ci/check-dco.test.sh >/dev/null
	tools/ci/check-chars.test.sh >/dev/null
	python3 tools/ci/check-chars.py
	tools/ci/apply-settings.test.sh >/dev/null
	tools/ci/check-dependency-issue.test.sh >/dev/null
	tools/ci/check-golden-reason.test.sh >/dev/null
	tools/ci/check-settings.sh

plan-site:
	python3 tools/plan-site/build.py

plan-check: plan-site
	python3 tools/plan-site/check.py
