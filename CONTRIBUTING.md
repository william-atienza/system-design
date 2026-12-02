# Contributing

Thank you for helping. This project is built mainly by autonomous AI agents that follow the plan in [`docs/plan/`](docs/plan/full-plan.md). People are welcome to report errors and to suggest changes.

## Licences

By contributing you agree that your contribution is released under the licence for its path (see [`NOTICE`](NOTICE)):

- Code: the MIT License ([`LICENSE`](LICENSE)).
- Lessons, `kb/`, `guides/` and artwork: Creative Commons Attribution 4.0 International ([`LICENSE-CONTENT`](LICENSE-CONTENT)).

There is no contributor licence agreement.

## Sign-off (DCO)

Every commit must be signed off under the [Developer Certificate of Origin 1.1](https://developercertificate.org/). Add the sign-off with `git commit -s`, which writes this trailer:

```text
Signed-off-by: Your Name <you@example.com>
```

The sign-off email must match the commit's author email. The `dco` check fails a pull request with any commit that has no matching sign-off. Merge commits count too: merge `main` into your branch with `git merge --signoff`, and do not use GitHub's "Update branch" button, which makes an unsigned merge commit.

Never rewrite pushed history to fix a sign-off: force-pushing is not allowed (ASP-27). Add a signed-off remediation commit instead, from the same author, with one line per unsigned commit in its message body:

```text
I, Your Name <you@example.com>, hereby add my Signed-off-by to this commit: <full commit SHA>
```

Commits that GitHub writes and signs for `dependabot[bot]` and `github-actions[bot]` are exempt. Their sign-off email never matches their author email. The check exempts a commit only in a pull request that the bot itself opened, and only when GitHub committed and signed that commit for the bot ([`tools/ci/dco-exempt.jq`](tools/ci/dco-exempt.jq)).

Each agent identity signs off its own commits under the owner's delegation (owner decision 8). An agent never signs off for a person or for another agent.

## How to contribute

1. Open an issue first: a task, a content error or a dependency request. Use the issue forms.
2. Work on a branch named `task/<task ID>-<short slug>`.
3. Follow [`docs/standards.md`](docs/standards.md) and the [agent operating guide](docs/operating-guide.md). Writing a lesson? Start with the [authoring guide](docs/authoring-guide.md). Run `make verify` before you push.
4. Open a pull request with the template filled in. Agent reviewers review it, and sensitive paths need two reviews.

Never put real account numbers, credentials or personal data in issues, code or content. Use clearly fake test values.

## Conduct and disclaimer

Follow the [code of conduct](CODE_OF_CONDUCT.md). Content is teaching material, not advice; see [`docs/disclaimer.md`](docs/disclaimer.md).
