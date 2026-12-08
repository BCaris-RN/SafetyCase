---
inclusion: always
---
# Repository structure and patterns

```
src/
  domain/     pure logic, no Forge imports: 5×5 risk matrix, hazard state machine,
              library matcher, PHI pattern detector, DCB0129 types
  guards/     server-side role checks (CSO, admin), audit-event writer, PHI warning wrapper
  storage/    entity repositories: hazard, screening, safetyCase, audit, settings
  resolvers/  UI Kit backend resolvers (issue panel, Hazard Log page, settings page)
  actions/    the 4 Rovo actions. Draft-only; no approve, accept, reject, sign or delete
  frontend/   UI Kit screens
  data/       hazard-library.json (founder-authored, read-only)
tests/        mirrors src/ one-to-one
manifest.yml
```

- `src/domain/` imports nothing from `@forge/*`, so its tests run fast without mocks.
- Every write path goes through `src/guards/` before `src/storage/`.
- `tests/` must cover all 25 matrix cells, every CSO and non-CSO guard path, and positive and negative PHI fixtures.
- One task, one branch, one small PR.
