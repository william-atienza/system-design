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

### Gates

- [ ] Peer review by a different persona and bot account
- [ ] Other gates on the issue: <!-- list them -->
- [ ] Two-key approval, if this touches `.github/`, lockfiles, CSP, the service worker, the lab runner, licence or security files

### Out of scope

<!-- What this pull request deliberately does not do. -->

### Definition of done

- [ ] Checks pass in CI
- [ ] Documentation updated
- [ ] Task status updated (`python3 tools/plan-site/set_status.py <ID> "Under testing"`)
