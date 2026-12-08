---
inclusion: always
---
# Tech stack and hard limits

## Stack

- Atlassian Forge, TypeScript, the Node.js runtime that `forge create` generates. Don't pin an older one.
- UI Kit only (`@forge/react`, `@forge/bridge`). No Custom UI in the MVP.
- Storage: Forge key-value store with custom entities (`@forge/kvs`), indexed by project and by issue. The hazard library ships as read-only JSON in `src/data/`. No Forge SQL, no external database.
- AI: one `rovo:agent` (`clinical-safety-screener`) and four `action` modules: `get-story-context`, `search-hazard-library`, `list-project-hazards`, `propose-draft-hazard`.
- Tests: Vitest. `npm run verify` runs lint, typecheck, tests and `forge lint`.

## Never

- The Forge LLMs API. It bills the developer, including for judges' test runs.
- External fetch, remotes, `permissions.external`, or `rovo:agentConnector`.
- Third-party SDKs that send data out: Sentry, PostHog, analytics, telemetry, error reporting.
- Patient fields or patient data, even in fixtures.
- An agent action that approves, accepts, rejects, signs or deletes.
- Authorization checked only in the UI.
- Teamwork Graph, `rovo:mcp` or any Preview/EAP feature inside P0 code.

## Always

- The screen, the 5×5 matrix and the safety case export work with Rovo turned off.
- Read Jira content as the user (`asUser()`). Write app storage only after a backend role check in `src/guards/`.
- Each invocation finishes within 25 seconds.
- One entity per hazard. Values under 240 KiB. At most 25 operations per transaction. Write only on change.
- Treat development and staging as licensed. In production, check `license.active` and fall back to read-only.
- Append an audit event for every write.
- Run `forge eligibility` after any deploy that changes the manifest. It must report eligible.
- Check the current Forge docs before using any module or API.
