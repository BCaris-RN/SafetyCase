---
inclusion: always
---
# Repository structure and patterns

```
src/
  domain/        pure logic, no Forge imports: 5×5 risk matrix, hazard state machine, library matcher,
                 PHI pattern detector, screening, heat grid, diff, licence decision, report builder, types
  guards/        loadActor, authorize (audited denials), guardedWrite (the only write path), typed errors
  storage/       Db port (db.ts) and the Forge KVS implementation (kvsDb.ts)
  services/      use cases: hazards, screenings, settings, safetyCases, onboarding, input validation
  integrations/  Jira REST adapter (asUser only) and forgeDeps.ts, which wires the real services
  resolvers/     one Forge resolver for every UI Kit module
  actions/       the 4 Rovo actions. Draft-only; no approve, accept, reject, sign or delete
  frontend/      UI Kit screens: hazardLog, issuePanel, settingsPage (+ shared, hazardForms)
  data/          hazard-library.json (founder-reviewed, read-only), sampleProject.ts (synthetic)
resources/       agent/prompt.md (agent instructions), icons/
tests/           mirrors src/; fakes.ts holds the in-memory Db and Jira used by service tests
manifest.yml
```

- `src/domain/` imports nothing from `@forge/*`, so its tests run fast without mocks.
- Every write path goes through `guardedWrite` in `src/guards/`. Services never call `Db.commit` directly.
- Services take a `Deps` object. Only `src/integrations/forgeDeps.ts` builds the real one.
- `tests/` must cover all 25 matrix cells, every CSO and non-CSO guard path, and positive and negative PHI fixtures.
- One task, one branch, one small PR.
