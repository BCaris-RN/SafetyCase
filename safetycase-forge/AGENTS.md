# AGENTS.md — SafetyCase

Read by Kiro (always included) and by Codex. Keep it short; details live in `.kiro/steering/` and `brief/PROJECT_BRIEF.md`.

## What this is

A Forge app for Jira Cloud: clinical safety screening of user stories, a DCB0129-style hazard log, a 5×5 NHS risk matrix, and a generated safety case report. A Rovo agent proposes draft hazards. Only a named Clinical Safety Officer (CSO) approves.

## Non-negotiables

1. No patient data, ever, including test fixtures. Synthetic data only.
2. No data leaves Atlassian: no external fetch, remotes, telemetry, analytics or error-reporting SDKs.
3. No Forge LLMs. AI runs through the Rovo agent only.
4. CSO-only approval is enforced in backend code (`src/guards/`). The agent can only create Draft hazards.
5. Every P0 flow except the agent works with Rovo turned off.

## Commands

- `npm run verify` — lint, typecheck, unit tests, `forge lint`. A task is done only when this passes.
- `forge tunnel` — local development against the dev site.
- Never run `forge deploy -e production`. Production deploys are done by the founder.

## Where things are

- Spec: `.kiro/specs/safetycase-mvp/` (requirements.md, design.md, tasks.md)
- Brief: `brief/PROJECT_BRIEF.md`
- Layout rules: `.kiro/steering/structure.md`

## Who does what

- **Kiro** writes production code from `tasks.md`, one task per branch.
- **Codex** reviews PR diffs and writes unit tests from `requirements.md`, not from the implementation. Codex does not edit `src/` unless a task assigns it.
- **The founder** writes the hazard library and screening questions, and approves every merge.

## When unsure

Stop and ask. A question costs less than a merged mistake.
