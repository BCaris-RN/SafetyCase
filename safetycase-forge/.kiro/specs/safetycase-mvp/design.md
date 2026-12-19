# Design Document

## Overview

SafetyCase is a Forge app for Jira Cloud. It screens user stories for clinical hazards, keeps a DCB0129-style hazard log linked to Jira work, computes clinical risk from the NHS 5×5 matrix, and generates a clinical safety case report. A Rovo agent proposes Draft hazards. Only a named Clinical Safety Officer (CSO) approves hazards or signs a safety case.

This design covers the P0 requirements (1–15) in detail. P1 requirements (12.3, 13 toggles, 16, 17, 18) are noted where they affect structure, and are otherwise deferred.

**Status (Dec 8 build sprint):** this document now describes the code as built. Six review fixes are folded in and marked **[fix N]**: no automatic re-rating (1), rejection is Closed with `closedReason: "rejected"` (2), Contributors edit Draft hazards only (3), entity and audit event in one transaction with a named requirement per operation (4), atomic HAZ numbering (5), dev and staging treated as licensed (6). Progress lives in `tasks.md`.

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
frontend (UI Kit) ──invoke──▶ resolvers ─┐
                                         ├──▶ services ──▶ guards (authorize, guardedWrite) ──▶ storage (Db port) ──▶ Forge KVS
Rovo agent ──▶ actions ──────────────────┘        │                                                    one transaction:
                                                  ├──▶ domain (pure)                                    entity + audit event
                                                  └──▶ integrations/jira (asUser) ──▶ Jira REST
```

| Layer | Path | Responsibility | May import |
| --- | --- | --- | --- |
| Domain | `src/domain/` | Pure logic: risk matrix, hazard state machine, library matcher, PHI detector, DCB0129 types | Nothing from `@forge/*` |
| Guards | `src/guards/` | Actor loading, role checks (`authorize`), `guardedWrite` (licence, role, diff, audit, one transaction), typed errors | domain, storage port |
| Storage | `src/storage/` | `Db` port (`db.ts`) and its Forge KVS implementation (`kvsDb.ts`) | `@forge/kvs`, domain types |
| Services | `src/services/` | Use cases: hazards, screenings, settings, safety cases, onboarding, input validation | domain, guards, storage port, Jira port |
| Integrations | `src/integrations/` | Jira REST adapter (always `asUser()`), Forge wiring (`forgeDeps.ts`) | `@forge/api`, storage |
| Resolvers | `src/resolvers/` | One resolver for all UI Kit modules. Project and work item come from the Forge context, never the payload | services, guards |
| Actions | `src/actions/` | The four Rovo actions, Draft-only. The user comes from the platform context argument | services, guards |
| Frontend | `src/frontend/` | UI Kit screens | `@forge/react`, `@forge/bridge` |
| Data | `src/data/` | `hazard-library.json`, read-only | none |

### Rules that hold across layers

- Every write goes resolver or action → service → `guardedWrite` → storage. Nothing else calls `Db.commit`, except the denied-attempt audit write inside `authorize` (Req 15.4).
- Services take a `Deps` object (`db`, `jira`, `now`, `newId`, `licence`, `library`), so tests run against in-memory fakes with no Forge mocks.
- Jira content is read with `asUser()`. App storage is written only after a guard passes (Req 15.4).
- Every write appends an audit event (Req 8.1). The guard layer owns this, so a write path cannot skip it.
- Each invocation finishes within 25 seconds (Req 15.5).

### Forge modules

| Module | Purpose | Req |
| --- | --- | --- |
| `jira:projectPage` "Hazard Log" | List, filters, heat grids, onboarding, safety case generation | 3, 10, 11 |
| `jira:issuePanel` "Clinical safety screen" | Screening flow, hazard creation from library | 4 |
| `jira:projectSettingsPage` "SafetyCase" | CSO IDs, in-scope work types, PHI warnings, custom matrix (CSO) | 13, 2.5 |
| `jira:workflowValidator` "SafetyCase: screened before Done" (Preview module, P1) | Blocks in-scope work from a Done-category status until it has a screen | 17 |
| `rovo:agent` `clinical-safety-screener` | Agent definition and instructions | 9 |
| `action` ×4 | `get-story-context`, `search-hazard-library`, `list-project-hazards`, `propose-draft-hazard` | 9 |

The manifest declares no `permissions.external`, no remotes and no `rovo:agentConnector`. Scopes: `read:jira-work`, `write:jira-work`, `read:jira-user`, `storage:app`. Runtime `nodejs24.x` on arm64. `licensing.enabled` stays `false` for Codegeist, so judges can install from the production sharing link; it becomes `true`, with `LICENSING_ENABLED` in `src/domain/licence.ts`, for the Marketplace submission after judging (Req 14.1). `tests/manifest.test.ts` pins all of this.

Platform limits found while building: an action takes at most 10 inputs, and a function key is at most 23 characters. `npm run manifest:check` runs Forge's own schema validator offline, so CI doesn't need `forge login`.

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

Three pure checks, each returning `{ ok: true }` or `{ ok: false, reason }`:

- `checkTransition(hazard, to, role)`
- `checkFieldEdit(hazard, role)` **[fix 3]**: Contributors edit Draft hazards only. Any field change on Open, Controlled or Accepted is CSO-only. Closed is final.
- `checkAddControl(hazard)`: controls can be added to Draft, Open and Controlled hazards by any user with project access (Req 6.1).

| From → To | Allowed when | Role |
| --- | --- | --- |
| (new) → Draft | Always; source is `manual`, `library` or `agent` | Contributor |
| Draft → Open | Title, cause, effect, harm present and initial risk set | CSO |
| Draft → Closed (`closedReason: "rejected"`) **[fix 2]** | Always | CSO |
| Open → Controlled | At least one control, residual consequence and likelihood set (Req 6.3) | Contributor or CSO |
| Controlled → Accepted | Always | CSO |
| Accepted → Controlled (reopen) | At least one control and residual set | CSO |
| Open, Controlled, Accepted → Closed (`resolved` or `not-applicable`) | Always | CSO |
| Anything → Draft | Never | — |

The state machine decides whether a transition is valid. `authorize` decides who may attempt it, and runs first, so a non-CSO's approval attempt is refused and audited even when the hazard isn't ready (Req 7.5).

### Library matcher (`src/domain/libraryMatcher.ts`) — Req 5.4

`matchLibrary(entries, { categories, text, limit? })` returns entries ranked first by category match, then by keyword overlap with the supplied text. Ties break on entry ID so output is stable. Pure, covered by unit tests.

### PHI pattern detector (`src/domain/phiDetector.ts`) — Req 12.4 (P1)

`detectPhiPatterns(text)` returns the pattern *kinds* found (`nhs-number`, `mrn`, `date-of-birth`, `ssn`, `email`, `phone`) and never the matched value, so callers cannot log or store it (Req 12.3). Tested with positive and negative fixtures made only of synthetic strings.

### Guards (`src/guards/`) — Req 7, 8, 13, 14, 15

- `loadActor(deps, accountId, projectKey)` validates both, loads project settings and sets `isCso` from `settings.csoAccountIds`. The project key comes from the Forge context of the calling module.
- `authorize(deps, actor, requirement, op, entityId)` with `requirement` one of `contributor`, `cso`, `admin`. Admin is Jira's `ADMINISTER_PROJECTS` (or `ADMINISTER`) permission, checked as the user via `/rest/api/3/mypermissions` and cached for the invocation. A refusal writes an `access` audit event `denied:<op>` against the target entity, then throws `FORBIDDEN` (Req 7.5).
- `guardedWrite(deps, actor, requirement, op, changes, { counter?, raw? })` is the only write path **[fix 4]**. In order: licence check (read-only in production when licensing is enabled and the licence isn't active, Req 14.3), `authorize`, field-level diff per change, drop changes with no diff (Req 15.7), then ONE `Db.commit` holding every entity and its audit event, plus any counter claim and snapshot chunks. There is never a change without its audit record.
- `requireLicensed` uses `decideLicence(environmentType, license)` **[fix 6]**: any non-production environment is licensed. In production with licensing enabled, the app is read-only unless the licence is active, including when no licence object is present (Req 14.3, review fix Dec 8). With licensing off (`LICENSING_ENABLED = false`, matching the manifest) a production install is a free app and fully usable; this is how judges install (Req 14.4, revised Dec 17).
- The audit trail has no update or delete operation anywhere (Req 8.2).
- **Conditional writes (review fix, Dec 8).** Hazards, screens, safety cases and settings carry an integer `rev`. `guardedWrite` sets `rev = before.rev + 1` and makes the write conditional on the stored `rev` still equalling `before.rev`. A write computed from a stale read (for example a Contributor's edit that started before a CSO approved the hazard) fails with `CONFLICT` instead of undoing the newer change.
- **Counter creation after authorization (review fix, Dec 8).** `Db.readCounter` only reads. `guardedWrite` calls `Db.ensureCounter` after the licence and role checks, so an unlicensed or unauthorized call writes nothing at all.

Named requirement per operation:

| Operation | Requirement |
| --- | --- |
| Create hazard, screen, add control, generate safety case, edit a Draft, Open → Controlled | `contributor` |
| Edit a non-Draft hazard, approve, reject, accept, reopen, close, sign, set custom matrix | `cso` |
| Update settings, make me CSO, load sample project | `admin` |

### Resolvers (`src/resolvers/`)

| Resolver | Operations |
| --- | --- |
| Shared | `bootstrap`: role, admin flag, licence state, settings, reference data (categories, matrix, questions) |
| Hazard | `createHazard`, `updateHazard`, `transitionHazard`, `addControl` (creates a Jira Task as the user, links it to the hazard's stories, Req 6.1), `hazardDetail` (with audit history, newest first) |
| Hazard Log | `hazardLog`: all hazards sorted by reference, plus both heat-grid counts |
| Screening | `screeningPanel` (latest screen, suggestions, linked hazards), `submitScreening`, `createHazardFromLibrary` (hazard and screen update in one transaction), `createHazardForIssue` |
| Onboarding | `loadSampleProject`, `makeMeCso`. Both admin-only (Req 3.8) |
| Settings | `updateSettings` (admin), `setCustomMatrix` (CSO) |
| Safety case | `listSafetyCases`, `generateSafetyCase`, `safetyCaseMarkdown`, `signSafetyCase` (CSO) |

Every resolver returns `{ ok: true, data }` or `{ ok: false, code, error, details? }`. Unexpected errors return a generic message; the log records only the error's class name, never user text.

If the user cannot create work items in the project, the add-control resolver surfaces Jira's permission error and creates nothing (Req 6.4).

### Rovo actions (`src/actions/`) — Req 9

Exactly four actions, each validating its inputs and reading Jira as the invoking user:

| Action | Writes? |
| --- | --- |
| `get-story-context(issueKey)` | No |
| `search-hazard-library(query, category?)` | No |
| `list-project-hazards(projectKey?, status?)` | No |
| `propose-draft-hazard(issueKey, title, cause, effect, harm, rationale, libraryId?, category?, suggestedConsequence?, suggestedLikelihood?)` | Draft hazard only, source `agent`, rationale stored |

Forge allows at most 10 inputs per action, so `propose-draft-hazard` takes the project from the work item instead of a separate `projectKey` input. Both work-item actions use the project and current key from Jira's answer, not the text of the key, because Jira still resolves a moved work item's old key (review fix Dec 8). `category` is needed only when there is no `libraryId`. The acting user is `context.principal.accountId` from the function's context argument, never an input. Proposals with patient-like text are refused outright (no override for agents), and `get-story-context` returns a STOP warning instead of the text when the story looks patient-identifiable.

`propose-draft-hazard` goes through `guardedWrite` like any other write. No action approves, accepts, rejects, signs or deletes (Req 9.3). The agent instructions require stated uncertainty, no claim that a story is safe, hazards presented as proposals, and a stop-and-ask when story text looks patient-identifiable (Req 9.5, 9.6). Any suggested consequence and likelihood are stored as `suggestedInitial` only. The hazard has no rating until a person sets one, which `computeClinicalRisk` then computes.

### Workflow validator (`src/validators/`) — Req 17

`screenedBeforeDone(event)` runs inside a Jira transition. It reads the project's settings from app storage first. If the gate is off, the app is unlicensed, or settings can't be read, it allows the move, so one outage can't block every workflow. If the gate is on, it reads the target status category and the work type from Jira and the screens from app storage, then calls the pure `decideValidation`. Only moves into a Done-category status are gated. An empty in-scope list means every work type. If Jira can't be read while the gate is on, it blocks with a try-again message. It never writes.

**The one deliberate `asApp()` read.** A validator runs inside a transition, not a user's request, so `src/integrations/jiraApp.ts` uses the app's access. It reads three metadata fields (project, work type, status category) and no work item content. Everything else still reads Jira as the user.

### Frontend (`src/frontend/`)

UI Kit only, three entry points: `hazardLog.tsx`, `issuePanel.tsx`, `settingsPage.tsx`, sharing `shared.tsx` and `hazardForms.tsx`. Every screen shows the banner "Do not enter patient-identifiable information." (Req 12.1). Screens: Hazard Log (table, filters, two heat grids, onboarding), hazard detail with audit history (Req 8.3), Clinical safety screen panel, settings, safety case view. The heat grid is a 5×5 table of counts built from `CONSEQUENCES` and `LIKELIHOODS`, so its axes cannot drift from the risk engine. Selecting a cell filters the list (Req 3.5).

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

Also stored: `closedReason?` (`rejected`, `resolved`, `not-applicable`), `suggestedInitial?` (agent hint), `createdBy`, `approvedBy?`, `approvedAt?`. Every attribute is declared in the manifest, because custom entities reject undeclared ones.

Indexes: `by-project` (partition `projectKey`, range `reference`) and `by-project-status` (partition `projectKey`, range `status`) (Req 1.6). Array attributes can't be indexed, so the issue panel finds a work item's hazards by filtering the project's list on `issueKeys` and `controls` (Req 1.4). That is one or two pages of reads for projects of the size this MVP targets.

**[fix 1]** The stored `rating` is computed when a consequence or likelihood is saved. Nothing re-rates existing hazards. A custom matrix can be set only by a CSO and only while every hazard in the project is still Draft (or was rejected), so an approved rating never changes underneath its approval.

**[fix 5]** References come from a `hazard-counter` entity per project. A create reads the counter (creating it once with `FAIL_IF_EXISTS`), then commits the hazards, their audit events and `next = n + count` in one transaction with the condition `next == n`. If another write got there first, the condition fails and the create retries (up to 8 times) with a fresh number. `tests/services/hazards.test.ts` runs six concurrent creates and checks that the race happened and the references are still HAZ-001 to HAZ-006.

### Screening

`id`, `projectKey`, `issueKey` (indexed), `answers` (7 booleans keyed by category), `outcome` (`No clinical impact identified` or `Clinical impact possible`), `rationale`, `screener`, `createdAt`, `hazardIds`. A re-screen creates a new record. The panel shows the latest (Req 4.8).

### SafetyCase

`id`, `projectKey`, `version`, `generatedAt`, `generatedBy`, `status` (`Generated` or `Signed`), `chunkCount`, `hazardCount`, `openHighRiskCount`, `signedBy?`, `signedAt?`, `confluencePageId?` (P1). The report Markdown and the hazard snapshot are stored together as JSON split into plain key-value chunks of at most 50,000 characters (`safety-case-snapshot:<id>:<n>`), written in the same transaction as the record (Req 10.2). Only the latest version can be signed, and a Signed record is never written again (Req 10.4).

### AuditEvent

`id` (`<timestamp>-<uuid>`), `projectKey`, `entityType` (`hazard`, `screening`, `settings`, `safety-case`, `access`), `entityId`, `action`, `actor` (account ID), `timestamp`, `diff` (field-level, before and after). Indexes: `by-entity` and `by-project`, both ranged on `timestamp`. Append only (Req 8). When a user saves after a PHI warning, every match is replaced with `[removed]` before the write, so neither the record nor its audit diff ever holds the matched value (Req 12.3).

### Settings

`projectKey`, `csoAccountIds`, `inScopeWorkTypes`, `customMatrix?` (validated by `validateRiskMatrix`), `validatorEnabled` (P1, stored but not yet used), `phiWarningsEnabled` (P1), `sampleLoadedAt?`.

### HazardCounter

`projectKey`, `next` (integer). Keyed by project key. See [fix 5] above.

### Hazard library

`src/data/hazard-library.json`: 25–30 entries, each with `id`, `category`, `title`, `typicalCauses`, `typicalEffects`, `potentialHarm`, `suggestedControls`, `keywords`. 28 entries across the 7 categories, drafted by Claude and flagged DRAFT in the file until the founder reviews and rewrites them. No patient data (Req 5).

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
| Production, licensing enabled, no active licence | Read-only view with licence message, no data deleted | 14.3 |
| Confluence unavailable (P1) | Fall back to Markdown export and explain why | 16.2 |
| Storage value over 240 KiB | Split across chunks (snapshots); other entities are bounded by input limits (2,000 characters per text field, 50 linked items) | 15.6 |
| Patient-like text in a save | Warn with field names and pattern kinds, never the value; save only after the user confirms. Agent proposals are refused | 12.3 |
| Two creates race for the same HAZ number | Counter condition fails; retry with a fresh number | 1.1 |

Errors returned to the UI are typed and carry a user-readable message. They never include stack traces or field values from hazard text.

## Testing Strategy

Vitest. `npm run ci` runs lint, typecheck, tests and the offline manifest check, and needs no login, so GitHub Actions runs it. `npm run verify` adds `forge lint`, which needs `forge login`. A task is done only when `verify` passes. Service tests use `tests/fakes.ts` (in-memory `Db` and Jira) instead of Forge mocks.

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
| 8 Audit trail | Guards: `guardedWrite`, `authorize`; Data Models: AuditEvent |
| 9 Rovo agent | Rovo actions |
| 10 Safety case | Resolvers: Safety case; Data Models: SafetyCase |
| 11 Sample data | Resolvers: Onboarding; `src/data/sampleProject.ts` |
| 12 No-PHI | Frontend banner; PHI detector; data models |
| 13 Settings | Resolvers: Settings; Guards |
| 14 Licensing | Guards: `requireLicensed`, `decideLicence`; Forge modules |
| 15 Platform constraints | Architecture rules; Data Models; Error Handling |
