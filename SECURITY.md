# Security policy

Thank you for helping keep System-Design Animator and its users safe. This page says how to report a vulnerability and what happens next. The full triage process is in [`docs/security/disclosure-process.md`](docs/security/disclosure-process.md).

## Report a vulnerability

Use GitHub private vulnerability reporting:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Fill in the form and submit it.

Only the maintainers can see the report. Please do not open a public issue, pull request or discussion for a security problem.

We do not have a security email address yet. We will publish one only when someone monitors it.

## What to include

- What is affected: a file, a URL, a workflow, or a release version.
- What an attacker could do, and what they need first.
- Steps to reproduce, or a proof of concept that does no harm.
- Any fix or mitigation you suggest.
- Whether and how you would like to be credited.

Please test only against your own copy or a local build. Never use real account, card or personal data.

## What to expect

These are targets, not guarantees:

| Step                                 | Target                                                   |
| ------------------------------------ | -------------------------------------------------------- |
| We acknowledge your report           | within 3 working days                                    |
| We send a first assessment           | within 10 working days                                   |
| We publish an advisory after the fix | within 90 days of your report, unless we agree otherwise |

We keep you informed while we work on it. If we decide a report is not a vulnerability, we say why.

## Supported versions

The project has no release yet. Until the first release, only the `main` branch is supported. After it, the latest release and `main` get security fixes.

## Scope

In scope:

- This repository: the code, the lesson content pipeline and the configuration.
- The build and release pipeline: GitHub Actions workflows and release artifacts.
- The deployed site.
- The embeddable lesson player.

Out of scope:

- Mistakes in lesson content, such as a wrong figure or a banking practice that is out of date. Please open a normal issue for those.
- Sites that embed the player: report those to their owners.
- Reports from automated scanners with no shown impact.
- Social engineering, physical attacks and denial of service by traffic volume.

There is no bug bounty.

## Safe harbour

We will not pursue legal action against you for research that follows this policy in good faith. Good faith means three things. You avoid harm to users and their data. You stop once you confirm a problem. You give us a reasonable time to fix it before you tell anyone else.
