## <Task ID> <task summary>

Closes #<issue>

### Outcome

<!-- One sentence. -->

### Checks run

<!-- Every acceptance command from the issue, with a summary of its output. A check that cannot run is a blocker, not a skip. -->

```

```

### Budgets

<!-- Size, performance, word limits, tokens used against the ceiling. -->

### Golden changes

<!-- Only when this pull request changes a file under lessons/*/golden/. Say what changed in behaviour and why the new trace is right (docs/golden-traces.md). CI fails a golden change with no text here. Otherwise delete this section. -->

### Gates

- [ ] Peer review by a different persona and bot account
- [ ] Other gates on the issue: <!-- list them -->
- [ ] Two-key approval, if this touches a sensitive path (ASP-35 in `docs/security/agent-security-policy.md`): `.github/`, `tools/ci/`, lockfiles, build and toolchain configuration (`Cargo.toml`, `package.json`, `.npmrc`, `deny.toml` and similar), the files that instruct agents (`AGENTS.md`, `CLAUDE.md`, `docs/standards.md`, `docs/operating-guide.md`, `docs/plan/`, `docs/adr/`, `docs/security/`), licence files, CSP, the service worker or the lab runner

### Out of scope

<!-- What this pull request deliberately does not do. -->

### Definition of done

- [ ] Checks pass in CI
- [ ] Documentation updated
- [ ] Task status updated (`python3 tools/plan-site/set_status.py <ID> "Under testing"`)
