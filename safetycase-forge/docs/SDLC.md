# SDLC and incident runbook

## Environments

| Environment | Who deploys | Used for |
| --- | --- | --- |
| development | Kiro or founder, via `forge deploy -e development` / `forge tunnel` | Daily work on your dev site |
| staging | Founder only | Fresh-install tests and the **judges' install link** for Codegeist |
| production | Founder only | The Marketplace listing (licensing on) |

Every staging and production deploy comes from a tagged commit on `main`. The Codegeist submission uses tag `v1.0.0`. Staging is treated as licensed in code (Requirement 14), so judges see the full app.

## Agent identity (Later list, after Gate 1)

Required code-owner review only protects you if the agent pushes as a different GitHub identity, because GitHub won't let you approve your own PR. Options, simplest first:

1. **Machine user** with a fine-grained personal access token limited to this one repo (contents: read/write, pull requests: read/write; no admin). Simple, but one more account to manage.
2. **GitHub App** installed on this repo only, with the same permissions and short-lived installation tokens. More setup, and tokens expire on their own.

After either is in place, run `node scripts/github-setup.mjs <owner>/<repo> --require-reviews` and proof tests G5–G6. Until then, protection comes from CI, the ruleset, Kiro permissions and the guard hook.

## Release (Dec 20)

1. `main` is green. Tag `v1.0.0`.
2. Deploy that tag to staging, then install on the clean test site and run the fresh-install test (≤10 minutes to a safety case).
3. Generate the staging install link for the Devpost form.
4. Deploy the same tag to production for the Marketplace submission.

## Incidents

| Situation | Do this |
| --- | --- |
| A bad PR merged | Revert the PR on GitHub, let CI pass, redeploy the last good tag |
| Staging broken before judging | `git checkout v1.0.0` → `forge deploy -e staging`. Don't change the judges' link |
| Errors in the app | `forge logs -e <environment>`. No third-party error reporting (it would count as egress) |
| A secret or token was committed | Revoke and rotate it first, then remove it from history. Assume it's compromised |
| Patient-like data found anywhere | Remove it, check the audit trail for where it came from, and tell the affected customer |
| Kiro did something it shouldn't | Stop the session, check `git diff` and the hook logs, add a guard rule or permission, and re-run the proof tests |
