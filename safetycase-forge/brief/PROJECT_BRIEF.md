# SafetyCase — Project Brief

Shared context for every agent on this project (Kiro, Codex, Claude, Gemini, NotebookLM). Read this before any task. If a request conflicts with this brief, stop and ask the founder.

Last updated: 2026-12-07

## One line

A Jira app that screens user stories for clinical hazards, keeps a DCB0129-style hazard log linked to the work, and produces a clinical safety case report in minutes. It runs entirely on Atlassian, stores no patient data, and never approves a hazard without a human Clinical Safety Officer (CSO).

## Problem

Health IT suppliers selling into NHS England must run clinical risk management under DCB0129: a named CSO, a hazard log and a clinical safety case report kept current for the product's life. Most teams keep the hazard log in spreadsheets, away from Jira where changes are planned. Safety review lands late, and release evidence is assembled by hand. (The spreadsheet claim is an assumption to test in discovery calls.)

## Users and buyer

- **Primary user:** the CSO (a registered clinician) at a health IT supplier.
- **Other users:** product managers and engineers who write and screen stories.
- **Economic buyer:** head of clinical safety, clinical director, or head of quality and regulatory at a 20–300 person digital-health supplier. At small firms, the CTO.

## Codegeist 2026 facts that constrain the build

- Deadline: Tue Dec 22, 2026, 12:00 PT (10:00 Hawaii). Internal submit target: Sun Dec 20.
- Category: Apps for Specialized Industries (healthcare).
- Judging: 5 equal criteria — Technological Implementation, Design, Potential Impact, Innovation/Idea, Presentation. A working, non-trivial app, not a hardcoded demo.
- A submission wins at most one Grand Prize and one Bonus Prize. Claim the Rovo agents bonus and the Marketplace-published bonus; only one can be won.
- Judges install from an installation link. Forge installation links come from the production environment, and an app with licensing enabled can't be shared by link, so **judges get the production link with licensing off** (revised Dec 17; the earlier staging-link plan doesn't work).
- Video: public on YouTube, under 5 minutes, end-to-end.

## Hard constraints (never break these)

1. **No PHI.** No patient fields anywhere. Hazards describe software behaviour, not patients.
2. **No egress.** No external fetch permissions, no remotes, no third-party SDKs (Sentry, PostHog, analytics, error reporting). Keep the app eligible for Runs on Atlassian.
3. **No Forge LLMs.** AI runs only through the Rovo agent and actions (customer's Rovo credits).
4. **Humans decide.** Only named CSOs approve hazards, accept residual risk or sign a safety case. The agent can create Draft hazards only. Enforce this server-side.
5. **Works without Rovo.** Every P0 flow except the agent must work with Rovo turned off.
6. **Stack:** Forge, TypeScript, UI Kit, Forge key-value store with custom entities. No Custom UI, Forge SQL, Teamwork Graph or remote agents in the MVP.
7. **Not certification.** The app supports a CSO's DCB0129 work. It never claims compliance or completeness.

## Scope

**P0 (must ship by Dec 16 freeze)**

- Hazard log: create, edit, link to Jira issues; statuses Draft, Open, Controlled, Accepted, Closed.
- Risk engine: initial and residual clinical risk (1–5) from the NHS 5×5 matrix.
- Project page "Hazard Log": table, filters, initial and residual heat grids.
- Issue panel "Clinical safety screen": 7 yes/no questions, outcome, library matches, create or link a hazard.
- Controls as Jira work: "Add control" creates and links a Task.
- CSO roles and sign-off; append-only audit trail.
- Rovo agent "Clinical Safety Screener" with 4 actions.
- Safety case report with Markdown export.
- Sample-data loader and no-PHI banner.
- Licensing handling across environments.

**P1 (only if gates are met)**: Confluence publish; workflow validator on Done; PHI pattern warning; rovo:mcp exposure of the 4 actions.

**P2 (after Codegeist)**: Teamwork Graph links; DCB0160 deployer mode; Excel import; versioned snapshots; US clinical-AI template.

**Cut order if behind:** Confluence publish → validator → reduce agent to 2 actions. Never cut the deterministic screen or the report.

## Risk matrix (from NHS standards; copy definitions from the standard before shipping)

Clinical risk rating, 1 (lowest) to 5 (highest):

| Likelihood ↓ / Consequence → | Minor | Significant | Considerable | Major | Catastrophic |
| --- | --- | --- | --- | --- | --- |
| Very high | 3 | 4 | 4 | 5 | 5 |
| High | 2 | 3 | 3 | 4 | 5 |
| Medium | 2 | 2 | 3 | 3 | 4 |
| Low | 1 | 2 | 2 | 3 | 4 |
| Very low | 1 | 1 | 2 | 2 | 3 |

## Who does what

| Role | Owns | Never |
| --- | --- | --- |
| Founder | Hazard library (25–30 entries, 7 categories), screening question wording, 20-story eval labels, merge approvals, sign-ups, video | Ship clinical content an AI wrote without review |
| Kiro | Spec and all production code; hooks run lint and tests | Set scope; merge its own PRs |
| Codex | PR review; unit tests written from this spec, not from Kiro's code | Edit files Kiro is working on |
| Claude | Red team of scopes, permissions, agent prompt; README, judge instructions, Devpost text | Write bulk feature code |
| Gemini | Check live Forge docs before an API is used; UI screenshot critique; video storyboard | Architecture decisions |
| NotebookLM | Source-grounded answers on Codegeist rules and DCB0129/DCB0160 | Answer from general knowledge |

## Gates and Kiro credit ceilings (3,700 total, 400 locked reserve)

| Gate | Date | Go if | Kiro spent ≤ |
| --- | --- | --- | --- |
| G0 | Dec 7 | Employment agreement doesn't claim outside healthcare software | — |
| G1 | Dec 10 | Hazards created and listed on dev site | 1,300 |
| G2 | Dec 13 | Full demo path works with Rovo off; agent uses ≥1 action | 2,300 |
| G3 | Dec 16 | Fresh install reaches the safety case in ≤10 minutes. Feature freeze | 3,000 |
| G4 | Dec 20 | Submitted on Devpost | — |

## Open questions

- G0: employment agreement IP and outside-work clauses (founder, Dec 7).
- Exact consequence and likelihood definitions and acceptability wording: copy from the published standard.
- App name availability on the Marketplace and trademark search.
- Whether Confluence publishing works when the app is installed only in Jira (test Dec 15; export is the fallback).
- Whether "free for up to 10 users" is offered to a new partner in the listing form.

## Glossary

- **DCB0129:** NHS England standard for clinical risk management by manufacturers of health IT.
- **DCB0160:** the matching standard for organisations deploying health IT.
- **CSO:** Clinical Safety Officer, a registered clinician accountable for clinical safety sign-off.
- **Hazard:** a potential source of harm to a patient arising from the software.
- **Control:** a measure that reduces a hazard's likelihood or consequence; tracked as Jira work.
- **Initial / residual risk:** clinical risk before and after controls.
- **Safety case report:** the summary argument and evidence that clinical risk is acceptable for release.
