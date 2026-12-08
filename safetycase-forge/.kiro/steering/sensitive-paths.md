---
inclusion: fileMatch
fileMatchPattern: ["manifest.yml", "src/guards/**", "src/actions/**", ".github/**", ".kiro/steering/**", ".kiro/hooks/**", ".kiro/agents/**", ".kiro/skills/**", ".kiroignore", "scripts/**", "package.json", "tsconfig.json", "eslint.config.mjs", "AGENTS.md"]
---
# You are editing a sensitive path

- These changes need the founder's review on GitHub. Open the PR, then stop. Never approve or merge your own PR.
- `manifest.yml`: keep scopes least-privilege. Never add `permissions.external`, remotes or `rovo:agentConnector`.
- `src/guards/`: never loosen CSO-only approval, admin-only onboarding or the append-only audit trail.
- `src/actions/`: the agent stays Draft-only. Never add approve, accept, reject, sign or delete actions.
- `eslint.config.mjs`: never remove or relax the no-egress and no-telemetry rules.
- `.github/`, `.kiro/steering/`, `.kiro/hooks/`, `.kiro/agents/`, `.kiro/skills/`, `.kiroignore`, `scripts/`, `package.json`, `tsconfig.json`, `AGENTS.md`: ask in chat first, naming the exact change.
- Spec files under `.kiro/specs/` are not sensitive. Edit them as part of the normal spec workflow.
