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

- `npm run ci` — lint, typecheck, unit tests, offline manifest check. Needs no login; GitHub Actions runs this.
- `npm run verify` — `npm run ci` plus `forge lint`. A task is done only when this passes.
- `forge tunnel` — local development against the dev site.
- Never run `forge deploy -e production`. Production deploys are done by the founder.

## Where things are

- Spec: `.kiro/specs/safetycase-mvp/` (requirements.md, design.md, tasks.md)
- Brief: `brief/PROJECT_BRIEF.md`
- Layout rules: `.kiro/steering/structure.md`

## Who does what

- **Kiro** writes production code from `tasks.md`, one task per branch.
- **Codex** reviews PR diffs and writes unit tests from `requirements.md`, not from the implementation. Codex does not edit `src/` unless a task assigns it, and never pushes to a branch it didn't create.
- **The founder** writes the hazard library and screening questions, and approves every merge.
- One agent owns a branch at a time.

## Code Review Rules

Treat as P0:
- Any outbound network call, remote, `permissions.external`, or telemetry, analytics or error-reporting SDK.
- Patient-like data anywhere in code, tests or fixtures.
- A storage write that doesn't go through `src/guards/`, or approval logic checked only in the UI.
- A Rovo action that can approve, accept, reject, sign or delete.
- Use of the Forge LLMs API.

Treat as P1:
- A changed requirement with no matching test, or a test or check that was weakened, skipped or deleted.
- Unvalidated input from the UI or from an agent action.
- Jira content read as the app where it should be read as the user. The one allowed `asApp()` read is `src/integrations/jiraApp.ts`, used by the workflow validator for project, work type and status category only (see design.md).
- Risk-matrix values that differ from Requirement 2.

## When unsure

Stop and ask. A question costs less than a merged mistake.
