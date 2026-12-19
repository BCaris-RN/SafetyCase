# Implementation Plan

Status as of Dec 17. `[x]` means built and covered by `npm run ci` (120 tests passing). Sections 8 and 9 record the date each check passed on the dev site (one-atlas-qxzy, space WARD).

Owner tags: **[Kiro]** code, **[Codex]** review and tests written from requirements, **[Founder]** clinical content, accounts and anything irreversible.

## 1. Domain (pure)

- [x] 1.1 Risk engine: `computeClinicalRisk`, frozen `DEFAULT_MATRIX`, `RangeError` on unknown labels, `validateRiskMatrix`. Passes Codex's 25-cell test unchanged. _Req 2.1–2.5_
- [x] 1.2 Hazard state machine: `checkTransition`, `checkFieldEdit`, `checkAddControl`, `missingFields`. _Req 1.3, 1.5, 6.3, 7.2–7.3_
- [x] 1.3 Library matcher, category first then keywords, phrase keywords, stable ties. _Req 5.4_
- [x] 1.4 PHI detector returning kinds only. _Req 12.3–12.4_
- [x] 1.5 Screening outcome, heat-grid counts, field diff, licence decision, safety case Markdown builder. _Req 3.4, 4.3–4.4, 8.1, 10.1, 10.5, 14.2–14.3_

## 2. Guards and storage

- [x] 2.1 `Db` port, Forge KVS implementation, in-memory fake for tests. _Req 1.6, 15.6_
- [x] 2.2 `loadActor`, `authorize` with audited denials, `guardedWrite` writing entity and audit in one transaction, write only on change. _Req 7.4–7.5, 8.1–8.2, 15.4, 15.7_
- [x] 2.3 Atomic HAZ numbering with a conditional counter and retries, plus a real concurrency test. _Req 1.1_
- [x] 2.5 Review fixes (Codex, Dec 8): counter created only after authorization (P0), conditional writes on `rev` so stale writes can't undo approvals (P0), confirmed PHI matches replaced with `[removed]` before storage and audit (P1). _Req 7.4, 12.3, 15.4_
- [x] 2.6 Remaining Dec 8 review P1s: agent actions use the moved work item's current project and key; blank optional text is never stored as an empty string; production without an active licence is read-only. _Req 9.7, 14.3, 15.6_
- [ ] 2.4 [VERIFY] On the dev site, confirm the error code Forge returns when a transaction condition fails, and tighten `isConditionFailure` in `src/storage/kvsDb.ts` to it. **[Kiro]**

## 3. Services and resolvers

- [x] 3.1 Hazards: create, edit, transitions, add control as a Jira Task, list, detail with audit. _Req 1, 6, 7, 8.3_
- [x] 3.2 Screening: submit, latest, suggestions, create from library with the screen updated in the same transaction. _Req 4_
- [x] 3.3 Settings (admin), make me CSO (admin), custom matrix (CSO, Drafts only). _Req 2.5, 3.7–3.8, 13_
- [x] 3.4 Safety case: generate with chunked snapshot, read Markdown, sign latest only, Signed is final. _Req 10.1–10.5_
- [x] 3.5 Sample project: 5 synthetic stories, caller becomes CSO, 3 hazards at Draft, Open and Controlled. _Req 11.1–11.3_
- [x] 3.6 Single resolver for all modules; project and issue from the Forge context. _Req 15.4_

## 4. Rovo agent

- [x] 4.1 Four actions, Draft-only, user from `context.principal.accountId`, inputs validated, STOP on patient-like story text. _Req 9.1–9.3, 9.6–9.7_
- [x] 4.2 Agent prompt in `resources/agent/prompt.md`. _Req 9.4–9.5_
- [ ] 4.3 Run the 20-story evaluation set (10 clinically relevant, 10 not) and put the real result in the README. Target ≥80% agreement, 0 agent-approved hazards. **[Founder]** _Req 9.8_

## 5. UI Kit screens

- [x] 5.1 Hazard Log: banner, onboarding, two clickable heat grids, filters, table, new-hazard form, detail with lifecycle buttons, controls and history, safety case tab. _Req 3, 8.3, 10, 12.1_
- [x] 5.2 Clinical safety screen panel: 7 questions, rationale, PHI confirm, suggestions, create Draft, re-screen, linked hazards. _Req 4, 12.1_
- [x] 5.3 Settings page: CSOs, in-scope work types, PHI warnings, matrix view and CSO-only custom matrix. _Req 13, 2.5_
- [x] 5.6 "Not yet rated" count under each heat grid, clickable to filter, and in the report, so new unrated Drafts are never invisible. _Req 3.4–3.5_
- [x] 5.7 Safety case report shows people's names, not account IDs, and adds a signature record once signed. _Req 10_
- [x] 5.8 Agent card for the Clinical Safety Screener in the README. _Req 9_
- [x] 5.9 Screening button renamed "Record screen" → "Save screening" (read like screen recording on video); the Done-gate message names the same button, with a test. _Req 17.2_
- [ ] 5.4 Show consequence and likelihood definitions copied from the published standard next to the rating pickers. **[Founder]** supplies wording, **[Kiro]** adds it. _Req 2.6_
- [ ] 5.5 Replace the `RISK_LABELS` wording in `src/domain/riskMatrix.ts` with the standard's acceptability wording. **[Founder]** _Req 2.6_

## 6. Content

- [x] 6.1 Hazard library draft: 28 entries across 7 categories in `src/data/hazard-library.json`, flagged DRAFT.
- [ ] 6.2 Review and rewrite every library entry, then change the file's `status` line so the DRAFT notice disappears. **[Founder]** _Req 5.3_
- [ ] 6.3 Review and rewrite the 7 screening questions in `src/domain/screening.ts`. **[Founder]** _Req 4.2_

## 7. Manifest and tooling

- [x] 7.1 `manifest.yml`: three UI modules, agent, four actions, entities with every attribute declared, least-privilege scopes, no egress. Passes Forge's own validator offline. _Req 15.1_
- [x] 7.2 `npm run ci` (no login) and `npm run verify` (adds `forge lint`). `tests/manifest.test.ts` pins the platform promises.
- [x] 7.3 `.github/workflows/ci.yml` runs `npm run ci` with `working-directory: safetycase-forge`. PR #3 merged green.

## 8. Release (P0)

- [x] 8.1 `forge register`, `forge deploy -e development`, `forge install` on the dev site. Passed Dec 9.
- [x] 8.2 `forge eligibility` reports eligible for Runs on Atlassian. Passed Dec 9. _Req 15.3_
- [ ] 8.3 Deploy the tagged commit to production with licensing off; set Distribution to Sharing; the judges' installation link is that link. **[Founder]** _Req 14.4_ (revised Dec 17: installation links are production-only)
- [ ] 8.4 After judging: set `licensing.enabled: true` and `LICENSING_ENABLED = true` together before the Marketplace submission. **[Founder]** _Req 14.1_
- [x] 8.5 Production with licensing off runs as a free app; `tests/manifest.test.ts` fails if the code's switch and the manifest disagree. _Req 14.3_

## 9. Checks on a real site (after 8.1)

- [ ] 9.1 Load sample project as a project admin; heat grids populate; a non-admin can't load it. Admin half passed Dec 9; the non-admin half runs with the second user in 9.2. _Req 3.7–3.8, 11.3_
- [ ] 9.2 Contributor can't approve; the denial shows in the hazard's history. _Req 7.5_
- [ ] 9.3 Two browsers create hazards at the same moment; references stay unique (see 2.4). _Req 1.1_
- [ ] 9.4 Add control with a user who can't create work items: Jira's error shows and nothing is stored. _Req 6.4_
- [ ] 9.5 50 hazards render in under 2 seconds. _Req 3.6_
- [ ] 9.6 A judge following only the README reaches a generated safety case in 10 minutes or less on a clean developer site. _Req 11.4_
- [x] 9.7 With Rovo off, screen, rate, approve and export still work. Passed Dec 9–11. _Req 4.7_
- [ ] 9.8 Check UI layout of the heat grid and modals on a narrow window; adjust `xcss` if cells wrap.

## 10. P1 (only after section 9 passes)

- [x] 10.1 Workflow validator "SafetyCase: screened before Done" (built Dec 8, moved up because Atlassian said judges favour gates inside existing workflows). Settings toggle, Done-category only, empty in-scope list means all types. Dev-site check passed Dec 11: an unscreened WARD-5 was blocked at Done, then allowed after a screen. _Req 17_
- [ ] 10.2 Publish to Confluence with Markdown fallback. _Req 16_
- [ ] 10.3 MCP exposure. _Req 18_
