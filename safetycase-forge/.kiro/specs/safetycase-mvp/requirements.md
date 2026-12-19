# Requirements Document

## Introduction

SafetyCase is a Forge app for Jira Cloud that helps health IT teams run DCB0129-style clinical risk management where their work is planned. It screens user stories for clinical hazards, keeps a hazard log linked to Jira work, computes clinical risk from the NHS 5×5 matrix, and generates a clinical safety case report. A Rovo agent can screen stories and propose draft hazards. Only a named Clinical Safety Officer (CSO) can approve hazards or sign a safety case.

Read `PROJECT_BRIEF.md` first. Its hard constraints apply to every requirement below.

Priorities: **P0** = must ship by the Dec 16 feature freeze. **P1** = only if gates G1 and G2 are met. P2 items are out of scope for this spec.

Terms: "the app" = SafetyCase. "In-scope work item" = a Jira work item whose type is listed as in scope in project settings. "Non-production environment" = Forge development or staging.

## Requirements

### Requirement 1 — Hazard records (P0)

**User Story:** As a CSO, I want to record hazards with their cause, effect and harm, so that the hazard log reflects how the software could hurt a patient.

#### Acceptance Criteria

1. WHEN a user creates a hazard THEN the app SHALL store it with: a project-unique reference (HAZ-001, HAZ-002, …), title, cause, effect, harm, category, owner, status, source, and created/updated timestamps.
2. WHEN a hazard is created by a user THEN the app SHALL set its status to Draft and its source to `manual` or `library`.
3. THE app SHALL support the statuses Draft, Open, Controlled, Accepted and Closed.
4. WHEN a user links a hazard to a Jira work item THEN the app SHALL store the issue key on the hazard and show the hazard on that work item's issue panel.
5. IF a required field (title, cause, effect, harm) is empty THEN the app SHALL reject the save and name the missing fields.
6. THE app SHALL store each hazard as a separate custom-entity record, indexed by project and by status.

### Requirement 2 — Clinical risk calculation (P0)

**User Story:** As a CSO, I want initial and residual clinical risk calculated the same way every time, so that ratings are consistent and auditable.

#### Acceptance Criteria

1. THE app SHALL offer consequence values Minor, Significant, Considerable, Major, Catastrophic and likelihood values Very low, Low, Medium, High, Very high.
2. WHEN consequence and likelihood are both set THEN the app SHALL compute a clinical risk rating from 1 to 5 using this matrix:

   | Likelihood ↓ / Consequence → | Minor | Significant | Considerable | Major | Catastrophic |
   | --- | --- | --- | --- | --- | --- |
   | Very high | 3 | 4 | 4 | 5 | 5 |
   | High | 2 | 3 | 3 | 4 | 5 |
   | Medium | 2 | 2 | 3 | 3 | 4 |
   | Low | 1 | 2 | 2 | 3 | 4 |
   | Very low | 1 | 1 | 2 | 2 | 3 |

3. THE app SHALL compute initial risk and residual risk independently and store both.
4. THE risk engine SHALL be a pure function with no I/O, covered by a table-driven test of all 25 cells.
5. WHERE a project has a custom matrix in settings THEN the app SHALL use it instead of the default; the default SHALL be the matrix above.
6. THE app SHALL display the consequence and likelihood definitions copied from the published standard. [VERIFY wording against the standard before shipping.]

### Requirement 3 — Hazard Log project page (P0)

**User Story:** As a CSO, I want one page showing every hazard and where risk sits, so that I can see the state of clinical safety at a glance.

#### Acceptance Criteria

1. THE app SHALL provide a Jira project page named "Hazard Log".
2. WHEN the page opens THEN it SHALL list hazards with reference, title, status, initial risk, residual risk, owner and linked work items.
3. THE page SHALL filter by status, category and residual risk rating.
4. THE page SHALL show two 5×5 heat grids, initial and residual, each cell showing the count of hazards in it.
5. WHEN a user selects a heat-grid cell THEN the list SHALL filter to the hazards in that cell.
6. WHEN the project holds 50 hazards THEN the page SHALL render in under 2 seconds on a developer site.
7. WHEN the project has no hazards and no CSO THEN the page SHALL show onboarding with two actions: "Load sample project" and "Make me the CSO for this project".
8. Both onboarding actions SHALL be available only to Jira project admins, checked in the backend, so that no ordinary user can make themselves a CSO.

### Requirement 4 — Clinical safety screen (P0)

**User Story:** As a product manager, I want to screen a story for clinical impact while planning it, so that safety review happens before work starts.

#### Acceptance Criteria

1. THE app SHALL provide a Jira issue panel named "Clinical safety screen".
2. THE panel SHALL ask 7 yes/no questions, one per category: patient identification; display of clinical data; orders and medication; alerts and notifications; decision support and calculations; availability and downtime; integration and data migration. Question wording is supplied by the founder.
3. WHEN all answers are No THEN the app SHALL record the outcome "No clinical impact identified".
4. WHEN one or more answers are Yes THEN the app SHALL record the outcome "Clinical impact possible" and show hazard library entries matching those categories and the story's summary and description keywords.
5. WHEN the user selects a library entry THEN the app SHALL create a Draft hazard prefilled from it and linked to the story.
6. THE app SHALL store each screen with answers, outcome, rationale, screener, timestamp and resulting hazard IDs.
7. WHILE Rovo is not enabled on the site THE panel SHALL provide the full screening flow without the agent.
8. WHEN the work item already has a screen THEN the panel SHALL show the latest screen and offer "Re-screen".

### Requirement 5 — Hazard library (P0)

**User Story:** As a CSO, I want a starting library of common health IT hazards, so that I don't begin every hazard log from a blank page.

#### Acceptance Criteria

1. THE app SHALL bundle a read-only hazard library as JSON in the app package.
2. EACH library entry SHALL contain: id, category (one of the 7), title, typical causes, typical effects, potential harm, suggested controls and keywords.
3. THE library SHALL contain 25 to 30 entries written and reviewed by the founder.
4. THE library matcher SHALL be a pure function returning entries ranked by category match and then keyword overlap, covered by unit tests.
5. THE library SHALL contain no patient data and no examples drawn from real patients.

### Requirement 6 — Controls as Jira work (P0)

**User Story:** As a CSO, I want each control tracked as real work, so that mitigation is visible to the delivery team and traceable.

#### Acceptance Criteria

1. WHEN a user selects "Add control" on a hazard THEN the app SHALL create a Jira Task in the same project, as that user, with a summary and a link back to the hazard reference.
2. THE app SHALL store the Task's key in the hazard's control list.
3. WHEN at least one control exists and residual consequence and likelihood are set THEN the app SHALL allow the hazard to move to Controlled.
4. IF the user lacks permission to create work items in the project THEN the app SHALL show Jira's permission error and create nothing.

### Requirement 7 — Roles and CSO approval (P0)

**User Story:** As a CSO, I want only designated clinicians to approve hazards and sign safety cases, so that accountability stays with a person.

#### Acceptance Criteria

1. THE app SHALL support three roles per project: Contributor (any user with project access), CSO (account IDs listed in settings) and Admin (Jira project admin).
2. Contributors SHALL be able to screen stories and create or edit Draft hazards.
3. ONLY a CSO SHALL be able to move a hazard from Draft to Open, set it to Accepted, reject a Draft, or sign a safety case.
4. THE role check SHALL run in the backend resolver on every write. A UI-only check is not sufficient.
5. IF a non-CSO calls an approval operation THEN the backend SHALL reject it with a clear message and write an audit event recording the rejected attempt.

### Requirement 8 — Audit trail (P0)

**User Story:** As a CSO, I want an unchangeable history of who changed what, so that I can evidence the process to an assessor.

#### Acceptance Criteria

1. WHEN any hazard, screen, setting or safety case is created or changed THEN the app SHALL append an audit event with entity type, entity ID, action, actor account ID, timestamp and a field-level diff.
2. THE app SHALL provide no UI or backend operation that edits or deletes audit events.
3. THE hazard detail view SHALL show that hazard's audit history, newest first.

### Requirement 9 — Rovo agent "Clinical Safety Screener" (P0)

**User Story:** As a CSO, I want an agent that screens a story or a sprint and proposes hazards with reasons, so that screening scales without removing my judgement.

#### Acceptance Criteria

1. THE app SHALL declare one Rovo agent, "Clinical Safety Screener", with these actions and no others:
   - `get-story-context(issueKey)` — returns summary, description, work type and any existing screen.
   - `search-hazard-library(query, category?)` — returns ranked library entries.
   - `list-project-hazards(projectKey, status?)` — returns hazards with ratings.
   - `propose-draft-hazard(projectKey, issueKey, title, cause, effect, harm, libraryId?, suggestedConsequence?, suggestedLikelihood?, rationale)` — creates a Draft hazard.
2. WHEN `propose-draft-hazard` runs THEN the app SHALL create the hazard with status Draft, source `agent`, and the agent's rationale stored on it.
3. THE app SHALL NOT expose any action that approves, accepts, rejects, signs or deletes.
4. IF a user asks the agent to approve or sign THEN the agent SHALL explain that a CSO must do this in the Hazard Log page.
5. THE agent's instructions SHALL require it to state uncertainty, never claim a story is safe, and present all hazards as proposals for CSO review.
6. IF a story's text appears to contain patient-identifiable information THEN the agent SHALL stop and ask the user to remove it before screening.
7. Every action SHALL validate its inputs, read Jira data as the invoking user, and return within the Forge invocation limit.
8. THE founder SHALL run a 20-story evaluation set (10 clinically relevant, 10 not); target ≥80% agreement and 0 hazards approved by the agent. The actual result SHALL be published in the README.

### Requirement 10 — Safety case report (P0)

**User Story:** As a CSO, I want a current safety case report generated from live data, so that release evidence takes minutes, not days.

#### Acceptance Criteria

1. WHEN a user selects "Generate safety case" THEN the app SHALL build a report containing: project name, generation date, version number, hazard summary by status, both heat grids as tables, all hazards with ratings and controls, open hazards rated 4 or 5, and a sign-off block.
2. THE app SHALL store each generated report as a SafetyCase record with a hazard snapshot. If the snapshot exceeds the storage value limit, it SHALL be split across records.
3. THE app SHALL offer the report as Markdown for download or copy.
4. WHEN a CSO signs a report THEN the app SHALL record signer and timestamp and mark the report Signed. A Signed report SHALL NOT change.
5. THE report SHALL state that it supports the CSO's DCB0129 process and is not a certification.

### Requirement 11 — Sample data and first-run experience (P0)

**User Story:** As a Codegeist judge, I want to see the app working within a minute of installing it, so that I can evaluate it without setup.

#### Acceptance Criteria

1. WHEN a project admin selects "Load sample project" THEN the app SHALL create 5 synthetic stories in the current project for a fictional "Ward Results" app, set the current user as CSO, and create 3 example hazards at different statuses.
2. THE sample content SHALL contain no real names, identifiers or patient data.
3. WHEN loading completes THEN the Hazard Log SHALL show populated heat grids.
4. A judge following only the README SHALL reach a generated safety case in 10 minutes or less on a clean developer site.

### Requirement 12 — No-PHI safeguards (P0 banner, P1 pattern warning)

**User Story:** As a supplier, I want the app to keep patient data out, so that using it never creates a HIPAA or UK GDPR problem.

#### Acceptance Criteria

1. (P0) Every app screen SHALL show a short banner: "Do not enter patient-identifiable information."
2. (P0) THE data model SHALL contain no patient fields.
3. (P1) WHEN a user saves hazard text matching patterns resembling an NHS number, MRN or date of birth THEN the app SHALL warn before saving and SHALL NOT store or log the matched value.
4. THE PHI pattern detector SHALL be a pure function with positive and negative unit-test fixtures.

### Requirement 13 — Project settings (P0)

**User Story:** As a project admin, I want to configure who the CSOs are and which work is in scope, so that the app fits our process.

#### Acceptance Criteria

1. THE app SHALL provide a project settings page.
2. Admins SHALL be able to set the CSO account IDs, the in-scope work types, the validator on or off (P1), and PHI warnings on or off (P1).
3. WHEN settings change THEN the app SHALL write an audit event.

### Requirement 14 — Licensing and environments (P0)

**User Story:** As the founder, I want one codebase to serve judges and paying customers, so that the Codegeist build and the Marketplace build never diverge.

#### Acceptance Criteria

1. THE manifest SHALL set `licensing.enabled: true`, and the code's `LICENSING_ENABLED` SHALL be set to match, before the Marketplace submission. A test SHALL fail the build when the two differ.
2. WHILE the app runs in a non-production environment THE app SHALL treat the installation as licensed.
3. WHILE the app runs in production with licensing enabled and `license.active` is not true THE app SHALL show a read-only view with a licence message and SHALL NOT delete data. WHILE licensing is not enabled THE app SHALL treat a production installation as licensed (a free app).
4. THE judges' installation link SHALL be the production environment's sharing link, deployed from the tagged submission commit with licensing not enabled. (Revised Dec 17: Forge installation links come from production, and an app with licensing enabled can't be shared by link. The Marketplace listing follows judging.)

### Requirement 15 — Platform constraints (P0, non-functional)

**User Story:** As a customer with strict data rules, I want the app to keep my data inside Atlassian, so that I can approve it quickly.

#### Acceptance Criteria

1. THE manifest SHALL declare no external fetch permissions and no remotes.
2. THE app SHALL NOT use Forge LLMs or any third-party SDK that sends data out (error reporting, analytics, telemetry).
3. `forge eligibility` SHALL report the deployed version as eligible for Runs on Atlassian; CI or the release checklist SHALL check this.
4. THE app SHALL read Jira content as the invoking user and write app storage only after a backend authorisation check.
5. Every backend invocation SHALL complete within the Forge runtime limit (25 seconds for UI and action modules).
6. THE app SHALL keep each stored value under 240 KiB and each transaction at or under 25 operations.
7. THE app SHALL avoid redundant storage writes (write only on change).

### Requirement 16 — Publish to Confluence (P1)

**User Story:** As a CSO, I want the safety case on a Confluence page, so that assessors and colleagues can read it where documents live.

#### Acceptance Criteria

1. WHERE the app can call Confluence on the same site THEN "Publish to Confluence" SHALL create or update a page in a space the user chooses, as that user.
2. IF Confluence is unavailable or the call fails THEN the app SHALL fall back to Markdown export and explain why.
3. THE app SHALL store the Confluence page ID on the SafetyCase record.

### Requirement 17 — Workflow validator (P1)

**User Story:** As a CSO, I want in-scope work blocked from Done until it has been screened, so that nothing clinically relevant ships unreviewed.

#### Acceptance Criteria

1. WHERE the validator is enabled THEN moving an in-scope work item to a Done-category status SHALL fail if it has no recorded screen.
2. THE failure message SHALL say what is missing and point to the "Clinical safety screen" panel.

### Requirement 18 — MCP exposure (P1)

**User Story:** As a power user, I want the same four tools available to MCP clients, so that other agents can screen through SafetyCase.

#### Acceptance Criteria

1. WHERE rovo:mcp is enabled THE app SHALL expose exactly the four actions from Requirement 9, with the same restrictions.
2. THE core app SHALL NOT depend on rovo:mcp.
