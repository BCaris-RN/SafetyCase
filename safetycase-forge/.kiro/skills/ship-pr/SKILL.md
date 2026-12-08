---
name: ship-pr
description: Use when a task is finished and ready to become a pull request. Verifies, reviews, opens the PR and stops for the founder.
---
# Ship a PR

1. Confirm the current branch is not `main`. If it is, stop and ask.
2. Run `npm run verify`. If anything fails, fix the cause and run it again. Never weaken a check.
3. Run the `reviewer` agent. Fix every High finding; list Medium and Low findings in the PR.
4. Fill in `.github/pull_request_template.md`: requirement numbers covered, risk, sensitive paths touched, verify result.
5. Push the branch and open the PR with `gh pr create`.
6. Stop. Do not merge, approve or enable auto-merge. The founder reviews and merges every PR.
