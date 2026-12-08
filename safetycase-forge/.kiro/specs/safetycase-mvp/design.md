# Design Document

## Overview

SafetyCase is a Forge app for Jira Cloud. It screens user stories for clinical hazards, keeps a DCB0129-style hazard log linked to Jira work, computes clinical risk from the NHS 5×5 matrix, and generates a clinical safety case report. A Rovo agent proposes Draft hazards. Only a named Clinical Safety Officer (CSO) approves hazards or signs a safety case.

This design covers the P0 requirements (1–15) in detail. P1 requirements (12.3, 13 toggles, 16, 17, 18) are noted where they affect structure, and are otherwise deferred.

### Design principles

These come from `brief/PROJECT_BRIEF.md` and `.kiro/steering/tech.md`, and they drive every decision below.

1. **No PHI.** The data model has no patient fields (Req 12.2).
2. **No egress.** No external fetch, remotes, telemetry or third-party SDKs (Req 15.1, 15.2).
3. **No Forge LLMs.** AI runs only through the Rovo agent and its four actions (Req 9).
4. **Humans decide.** Approval is enforced in backend code, never only in the UI (Req 7.4).
5. **Works without Rovo.** Every P0 flow except the agent works with Rovo off (Req 4.7).
6. **Pure core.** Risk, state-machine, matcher and PHI logic live in `src/domain/` with no Forge imports, so they are unit-tested without mocks (Req 2.4, 5.4, 12.4).

## Architecture

### Layers

```
frontend (UI Kit)  ──invoke──▶  resolvers  ──▶  guards  ──▶  storage  ──▶  Forge KVS (custom entities)
                                   │                │
Rovo agent ──▶ actions ────────────┘                └──▶ audit writer (append-only)
                                   │
                                   └──▶ domain (pure)         Jira REST via asUser()
```

| Layer | Path | Responsibility | May import |
| --- | --- | --- | --- |
| Domain | `src/domain/` | Pure logic: risk matrix, hazard state machine, library matcher, PHI detector, DCB0129 types | Nothing from `@forge/*` |
| Guards | `src/guards/` | Role checks (CSO, admin), audit-event writer, PHI warning wrapper | domain, storage |
| Storage | `src/storage/` | Repositories: hazard, screening, safetyCase, audit, settings | `@forge/kvs`, domain types |
| Resolvers | `src/resolvers/` | UI Kit backend: issue panel, Hazard Log page, settings page | guards, storage, domain |
| Actions | `src/actions/` | The four Rovo actions, Draft-only | guards, storage, domain |
| Frontend | `src/frontend/` | UI Kit screens | `@forge/react`, `@forge/bridge` |
| Data | `src/data/` | `hazard-library.json`, read-only | none |

### Rules that hold across layers

- Every write goes resolver or action → guard → storage. Storage is never called directly from a resolver or action (Req 15.4).
- Jira content is read with `asUser()`. App storage is written only after a guard passes (Req 15.4).
- Every write appends an audit event (Req 8.1). The guard layer owns this, so a write path cannot skip it.
- Each invocation finishes within 25 seconds (Req 15.5).

### Forge modules

| Module | Purpose | Req |
| --- | --- | --- |
| `jira:projectPage` "Hazard Log" | List, filters, heat grids, onboarding, safety case generation | 3, 10, 11 |
| `jira:issuePanel` "Clinical safety screen" | Screening flow, hazard creation from library | 4 |
| `jira:projectSettingsPage` | CSO IDs, in-scope work types | 13 |
| `rovo:agent` `clinical-safety-screener` | Agent definition and instructions | 9 |
| `action` ×4 | `get-story-context`, `search-hazard-library`, `list-project-hazards`, `propose-draft-hazard` | 9 |

The manifest declares no `permissions.external`, no remotes and no `rovo:agentConnector`. Licensing is set via `licensing.enabled: true` before Marketplace submission (Req 14.1).

## Components and Interfaces

### Risk engine (`src/domain/riskMatrix.ts`) — Req 2

The risk engine is the function `computeClinicalRisk(consequence, likelihood)`, exported from `src/domain/riskMatrix.ts`. It returns an integer from 1 to 5 per Requirement 2. It takes an optional third parameter so that the custom-matrix rule (Req 2.5) lives in the same function:

```ts
export const CONSEQUENCES = ['Minor', 'Significant', 'Considerable', 'Major', 'Catastrophic'] as const;
export const LIKELIHOODS = ['Very low', 'Low', 'Medium', 'High', 'Very high'] as const;

export type Consequence = (typeof CONSEQUENCES)[number];
export type Likelihood = (typeof LIKELIHOODS)[number];
export type ClinicalRisk = 1 | 2 | 3 | 4 | 5;
export type RiskMatrix = Readonly<Record<Likelihood, Readonly<Record<Consequence, ClinicalRisk>>>>;

export const DEFAULT_MATRIX: RiskMatrix; // the Requirement 2.2 table

export function computeClinicalRisk(
  consequence: Consequence,
  likelihood: Likelihood,
  matrix: RiskMatrix = DEFAULT_MATRIX,
): ClinicalRisk;
```

Behaviour:

- **Pure.** No I/O, no Forge imports, no clock, no randomness (Req 2.4).
- **Default matrix.** `DEFAULT_MATRIX` holds exactly the Requirement 2.2 values. It is frozen so no caller can mutate it.
- **Two-argument calls.** `tests/domain/riskMatrix.test.ts` calls `computeClinicalRisk(consequence, likelihood)` with two arguments. The default parameter keeps that call valid and returns the default-matrix rating.
- **Custom matrix.** When a project has a custom matrix in settings, the caller passes it as the third argument (Req 2.5). The function does not read settings. Resolvers load the project's matrix and pass it in.
- **Unknown labels.** TypeScript rejects bad labels at compile time. Values from the UI or from an agent action can still be wrong at runtime, so the function throws a `RangeError` naming the bad value if the consequence or likelihood is not in the matrix. It never returns a guessed rating.
- **Matrix validation.** A separate pure helper, `validateRiskMatrix(input: unknown): RiskMatrix`, checks a candidate custom matrix before it is saved: all 25 cells present, each an integer from 1 to 5. The settings resolver calls it, and rejects the save with the failing cells named.

Initial and residual risk are computed independently (Req 2.3): the caller invokes the function once for the initial consequence and likelihood and once for the residual pair. Both ratings are stored on the hazard.

Test obligations: `tests/domain/riskMatrix.test.ts` covers all 25 default cells (Req 2.4). The implementation must pass it once it lands on `main`. Further tests, written alongside the implementation, cover the custom-matrix parameter, `validateRiskMatrix`, and the `RangeError` on unknown labels.

### Hazard state machine (`src/domain/hazardStateMachine.ts`) — Req 1, 6, 7

Pure function `canTransition(from, to, context)` returns `{ ok: true }` or `{ ok: false, reason }`.

| From → To | Allowed when | Role |
| --- | --- | --- |
| (new) → Draft | Always; source is `manual`, `library` or `agent` | Contributor |
| Draft → Open | Required fields present | CSO |
| Draft → rejected | n/a | CSO |
| Open → Controlled | At least one control, residual consequence and likelihood set (Req 6.3) | Contributor or CSO |
| Controlled → Accepted | n/a | CSO |
| Any → Closed | n/a | CSO |

The state machine decides whether a transition is valid. The guard decides who may attempt it. Both must pass. Closed is terminal in the MVP.

### Library matcher (`src/domain/libraryMatcher.ts`) — Req 5.4

`matchLibrary(entries, { categories, text, limit? })` returns entries ranked first by category match, then by keyword overlap with the supplied text. Ties break on entry ID so output is stable. Pure, covered by unit tests.

### PHI pattern detector (`src/domain/phiDetector.ts`) — Req 12.4 (P1)

`detectPhiPatterns(text)` returns the pattern *kinds* found (for example `nhs-number`, `dob`) and never the matched value, so callers cannot log or store it (Req 12.3). Tested with positive and negative fixtures made only of synthetic strings.

### Guards (`src/guards/`) — Req 7, 8, 13

- `resolveRole(context, projectKey)` returns `Contributor`, `CSO` or `Admin`. CSO comes from the account IDs in project settings. Admin comes from Jira's project-admin permission check, called as the user.
- `requireCso(context, projectKey)` and `requireAdmin(context, projectKey)` throw a typed `AuthorizationError` with a clear message.
- On a rejected approval attempt by a non-CSO, `requireCso` writes an audit event recording the attempt before it throws (Req 7.5).
- `writeAudit(event)` is the only function that touches the audit repository. It exposes append only. There is no update or delete function anywhere in the codebase (Req 8.2).
- `guardedWrite(ctx, requirement, fn)` wraps a storage write: role check, optional PHI warning, write only if the value changed (Req 15.7), then the audit append with a field-level diff (Req 8.1).

### Resolvers (`src/resolvers/`)

| Resolver | Operations |
| --- | --- |
| Hazard | create, update, link to issue, transition, add control (creates Jira Task as the user, Req 6.1), list, get with audit history |
| Screening | get latest, submit (computes outcome, matches library), create hazard from library entry |
| Hazard Log | list with filters, heat-grid counts, onboarding state |
| Onboarding | load sample project, make me CSO. Both call `requireAdmin` (Req 3.8) |
| Settings | get, update (CSO IDs, in-scope work types, custom matrix) with audit |
| Safety case | generate, get, export Markdown, sign (`requireCso`) |
| Licence | read `license.active`; in production without it, set the view to read-only (Req 14) |

If the user cannot create work items in the project, the add-control resolver surfaces Jira's permission error and creates nothing (Req 6.4).

### Rovo actions (`src/actions/`) — Req 9

Exactly four actions, each validating its inputs and reading Jira as the invoking user:

| Action | Writes? |
| --- | --- |
| `get-story-context(issueKey)` | No |
| `search-hazard-library(query, category?)` | No |
| `list-project-hazards(projectKey, status?)` | No |
| `propose-draft-hazard(projectKey, issueKey, title, cause, effect, harm, libraryId?, suggestedConsequence?, suggestedLikelihood?, rationale)` | Draft hazard only, source `agent`, rationale stored |

`propose-draft-hazard` goes through `guardedWrite` like any other write. No action approves, accepts, rejects, signs or deletes (Req 9.3). The agent instructions require stated uncertainty, no claim that a story is safe, hazards presented as proposals, and a stop-and-ask when story text looks patient-identifiable (Req 9.5, 9.6). Any suggested consequence and likelihood are stored as suggestions and rated by `computeClinicalRisk`, not by the agent.

### Frontend (`src/frontend/`)

UI Kit only. Every screen shows the banner "Do not enter patient-identifiable information." (Req 12.1). Screens: Hazard Log (table, filters, two heat grids, onboarding), hazard detail with audit history (Req 8.3), Clinical safety screen panel, settings, safety case view. The heat grid is a 5×5 table of counts built from `CONSEQUENCES` and `LIKELIHOODS`, so its axes cannot drift from the risk engine. Selecting a cell filters the list (Req 3.5).

The consequence and likelihood definitions shown to users are copied from the published standard. Wording is marked `[VERIFY]` until the founder checks it (Req 2.6).

## Data Models

All records use Forge KVS custom entities via `@forge/kvs`. Each hazard is its own entity (Req 1.6). No entity has a patient field (Req 12.2). Every value stays under 240 KiB and every transaction at or under 25 operations (Req 15.6).

### Hazard

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Entity key |
| `projectKey` | string | Index |
| `reference` | string | `HAZ-001`, project-unique, allocated from a per-project counter |
| `title`, `cause`, `effect`, `harm` | string | Required (Req 1.5) |
| `category` | enum | One of the 7 categories |
| `owner` | string | Account ID |
| `status` | enum | Draft, Open, Controlled, Accepted, Closed. Index |
| `source` | enum | `manual`, `library`, `agent` |
| `issueKeys` | string[] | Linked work items |
| `initial` | `{ consequence, likelihood, rating }` | Rating from `computeClinicalRisk` |
| `residual` | `{ consequence, likelihood, rating }` | Computed independently |
| `controls` | string[] | Jira Task keys |
| `rationale` | string? | Agent rationale |
| `libraryId` | string? | |
| `createdAt`, `updatedAt` | ISO string | |

Indexes: by `projectKey` and by `status` (Req 1.6). Linked issue lookups use an issue-key index so the issue panel can list a work item's hazards (Req 1.4).

The stored `rating` is derived data. It is recomputed by the resolver on every change to a consequence or likelihood, and when a project changes its matrix, existing hazards are re-rated in a batched, audited job that respects the 25-operation limit.

### Screening

`id`, `projectKey`, `issueKey` (indexed), `answers` (7 booleans keyed by category), `outcome` (`No clinical impact identified` or `Clinical impact possible`), `rationale`, `screener`, `createdAt`, `hazardIds`. A re-screen creates a new record. The panel shows the latest (Req 4.8).

### SafetyCase

`id`, `projectKey`, `version`, `generatedAt`, `status` (`Generated` or `Signed`), `snapshot` (hazard snapshot, split across chunk records if over the value limit, Req 10.2), `signedBy`, `signedAt`, `confluencePageId?` (P1). Once `status` is `Signed`, the repository rejects any update.

### AuditEvent

`id`, `entityType`, `entityId`, `action`, `actor` (account ID), `timestamp`, `diff` (field-level, before and after). Append only (Req 8). Diffs of hazard text never include values that the PHI detector flagged (P1).

### Settings

`projectKey`, `csoAccountIds`, `inScopeWorkTypes`, `customMatrix?` (validated by `validateRiskMatrix`), `validatorEnabled` (P1), `phiWarningsEnabled` (P1).

### Hazard library

`src/data/hazard-library.json`: 25–30 entries, each with `id`, `category`, `title`, `typicalCauses`, `typicalEffects`, `potentialHarm`, `suggestedControls`, `keywords`. Founder-authored. No patient data (Req 5).

## Error Handling

| Situation | Behaviour | Req |
| --- | --- | --- |
| Required hazard field empty | Reject the save, name the missing fields | 1.5 |
| Non-CSO calls an approval operation | Reject with a clear message, write an audit event for the attempt | 7.5 |
| Non-admin calls an onboarding action | Reject in the backend | 3.8 |
| User lacks permission to create a Task | Show Jira's error, create nothing | 6.4 |
| Invalid transition (for example Controlled with no control) | Reject, state the unmet condition | 6.3 |
| Unknown consequence or likelihood at runtime | `computeClinicalRisk` throws `RangeError`; resolver returns a validation error | 2 |
| Invalid custom matrix | Reject the settings save, name the failing cells | 2.5 |
| Edit to a Signed safety case | Reject | 10.4 |
| Production without an active licence | Read-only view with licence message, no data deleted | 14.3 |
| Confluence unavailable (P1) | Fall back to Markdown export and explain why | 16.2 |
| Storage value over 240 KiB | Split across records (snapshots) or reject (other entities) | 15.6 |

Errors returned to the UI are typed and carry a user-readable message. They never include stack traces or field values from hazard text.

## Testing Strategy

Vitest. `npm run verify` runs lint, typecheck, tests and `forge lint`. A task is done only when it passes. `tests/` mirrors `src/` one-to-one.

| Area | Tests |
| --- | --- |
| Risk engine | Table-driven test of all 25 default cells (`tests/domain/riskMatrix.test.ts`). Custom matrix as third argument. `validateRiskMatrix` accepts and rejects. `RangeError` on unknown labels. Two-argument call returns the default rating. |
| State machine | Every allowed and disallowed transition, including the controls and residual-risk precondition |
| Library matcher | Category-first then keyword ranking, stable ties, empty input |
| PHI detector | Positive and negative synthetic fixtures; returns kinds, never values |
| Guards | Every CSO and non-CSO path, admin-only onboarding, rejected-attempt audit event, no update or delete on audit |
| Resolvers and actions | Input validation, Draft-only agent writes, write-only-on-change, `asUser()` used for Jira reads |
| Safety case | Report contents, Markdown output, Signed immutability, snapshot splitting |
| Performance | 50 hazards render in under 2 seconds on a developer site (manual check, Req 3.6) |
| Agent evaluation | Founder's 20-story set; target ≥80% agreement and 0 agent-approved hazards (Req 9.8) |

Test data is synthetic. No patient data appears in any fixture.

## Requirement traceability

| Requirement | Design section |
| --- | --- |
| 1 Hazard records | Data Models: Hazard; Resolvers: Hazard; state machine |
| 2 Clinical risk | Components: Risk engine; Data Models: Settings |
| 3 Hazard Log page | Forge modules; Resolvers: Hazard Log, Onboarding; Frontend |
| 4 Clinical safety screen | Resolvers: Screening; Data Models: Screening; library matcher |
| 5 Hazard library | Data Models: Hazard library; library matcher |
| 6 Controls | Resolvers: Hazard (add control); state machine |
| 7 Roles and approval | Guards |
| 8 Audit trail | Guards: `writeAudit`; Data Models: AuditEvent |
| 9 Rovo agent | Rovo actions |
| 10 Safety case | Resolvers: Safety case; Data Models: SafetyCase |
| 11 Sample data | Resolvers: Onboarding |
| 12 No-PHI | Frontend banner; PHI detector; data models |
| 13 Settings | Resolvers: Settings; Guards |
| 14 Licensing | Resolvers: Licence; Forge modules |
| 15 Platform constraints | Architecture rules; Data Models; Error Handling |
