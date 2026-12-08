---
inclusion: always
---
# How work moves

- Never commit to `main`. Branch as `feat/<task-number>-<slice>`, commit small, open a PR.
- A task is done only when `npm run verify` passes. If a check fails, fix the cause. Never disable, skip or weaken a check or a test.
- Push only with the credential the founder set up for the agent. Never look for, print or ask for another credential.
- Before opening a PR, run the `reviewer` agent and address its high-severity findings.
- If the PR touches a sensitive path (see `sensitive-paths.md`), open it and stop. The founder reviews and merges.
- Never deploy to production.
- Unsure? Stop and ask.
