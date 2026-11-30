# Input: the commits API array for one pull request (GET /repos/{o}/{r}/pulls/{n}/commits).
# Arg $pr_author: the pull request author's login. Output: the SHAs exempt from the DCO check.
# A commit is exempt only if all of these hold, so no field a contributor controls is enough:
# - the pull request itself was opened by the same bot (dependabot[bot] or github-actions[bot]);
# - GitHub links the commit's author to that bot;
# - GitHub committed it (committer login web-flow, email noreply@github.com), and
# - GitHub verified the signature (reason "valid"), which for a web-flow commit means GitHub's key.
# verification.verified alone checks only the committer's key, which any account can hold.
def bots: ["dependabot[bot]", "github-actions[bot]"];
.[]
| select(($pr_author | IN(bots[]))
    and .author.login == $pr_author
    and .committer.login == "web-flow"
    and .commit.committer.email == "noreply@github.com"
    and .commit.verification.verified == true
    and .commit.verification.reason == "valid")
| .sha
