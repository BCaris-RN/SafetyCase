```
 ____                 ___       __             ____
/\  _`\             /'___\     /\ \__         /\  _`\
\ \,\L\_\     __   /\ \__/   __\ \ ,_\  __  __\ \ \/\_\     __      ____     __
 \/_\__ \   /'__`\ \ \ ,__\/'__`\ \ \/ /\ \/\ \\ \ \/_/_  /'__`\   /',__\  /'__`\
   /\ \L\ \/\ \L\.\_\ \ \_/\  __/\ \ \_\ \ \_\ \\ \ \L\ \/\ \L\.\_/\__, `\/\  __/
   \ `\____\ \__/.\_\\ \_\\ \____\\ \__\\/`____ \\ \____/\ \__/.\_\/\____/\ \____\
    \/_____/\/__/\/_/ \/_/ \/____/ \/__/ `/___/> \\/___/  \/__/\/_/\/___/  \/____/
                                            /\___/
                                            \/__/
```

**Software can hurt patients. SafetyCase proves you checked.**

Built for DCB0129: a clinical safety screen on every Jira story, a hazard log that lives next to the work, the NHS 5×5 clinical risk matrix computed the same way every time, and a safety case report your Clinical Safety Officer can sign. All of it runs on Atlassian. No data leaves your site.

> SafetyCase supports your Clinical Safety Officer's DCB0129 process. It does not certify anything, and it never replaces clinical judgement.

## What it does

| | |
| --- | --- |
| **Clinical safety screen** (issue panel) | Seven yes/no questions per story. Any Yes suggests starting points from a hazard library and creates Draft hazards linked to the story. Works with Rovo off. |
| **Hazard Log** (project page) | Every hazard with cause, effect, harm, initial and residual risk, controls and linked work. Two clickable 5×5 heat grids. |
| **Done gate** (workflow validator) | Optional. In-scope work can't move to Done until it has a clinical safety screen, right inside the Jira workflow people already use. |
| **Controls as real work** | "Add control" creates a Jira Task as you, so mitigation shows up in the sprint. |
| **CSO approval, enforced in the backend** | Only named CSOs approve, reject, accept residual risk or sign. Every refused attempt is recorded. |
| **Audit trail** | Every change writes a field-level audit event in the same transaction as the change. Nothing edits or deletes audit events. |
| **Safety case report** | One click builds a versioned Markdown report from live data. A signed report never changes. |
| **Clinical Safety Screener** (Rovo agent) | Reads a story, searches the library, and proposes Draft hazards with its reasons. It has no action that approves, rates, accepts, signs or deletes. |
| **No patient data** | Every screen says so, and text that looks like an NHS number, MRN or date of birth triggers a warning that never repeats the value. |

## Try it in 10 minutes (judges)

1. Install SafetyCase from the staging link on the Devpost page into a Jira Cloud developer site.
2. Open any software project where you are a project admin. In the project sidebar, open **Hazard Log**.
3. Select **Load sample project**. SafetyCase creates five stories for a fictional "Ward Results" app, makes you the Clinical Safety Officer, and adds three hazards at Draft, Open and Controlled.
4. Click a heat-grid cell to filter. Open **HAZ-001** (a Draft proposed from the library) and select **Approve**.
5. Open one of the new stories and use the **Clinical safety screen** panel. Answer Yes to "display of clinical data" and create a Draft from a suggestion.
6. Back on the Hazard Log, open the **Safety case** tab, select **Generate safety case**, then **View Markdown** and **Sign**.
7. Optional: with Rovo on, open the **Clinical Safety Screener** agent and ask it to screen one of the stories.
8. Optional Done gate: in project settings → **SafetyCase**, turn on "Block Done until in-scope work has a clinical safety screen". Then add the **SafetyCase: screened before Done** validator to the Done transition in the workflow editor. Try moving an unscreened story to Done.

## Agent card: Clinical Safety Screener

| | |
| --- | --- |
| **Purpose** | Reads a Jira story and suggests how the change could hurt a patient, for a Clinical Safety Officer to review. |
| **Actions** | `get-story-context`, `search-hazard-library` and `list-project-hazards` read. `propose-draft-hazard` creates a Draft, nothing more. |
| **Can't do** | Approve, reject, rate, accept, close, sign or delete. No action exists for these, and the backend refuses them anyway. |
| **Acts as** | The person using it. It sees only what their Jira permissions allow. |
| **Known risks** | It sees the story's text only. Not the code, not the users, not the clinical setting. It can miss a hazard or suggest one that doesn't apply. |
| **Mitigations** | Every proposal stays a Draft until a CSO approves it. A person sets every rating. If a story looks like it holds patient data, the agent stops and asks for it to be removed. |
| **Data** | Nothing leaves Atlassian. No Forge LLM calls. |
| **Evaluation** | 20-story test set, 10 clinically relevant and 10 not. Result published here once it's run. |

## How it's built

- Atlassian Forge, TypeScript, UI Kit, Forge key-value storage with custom entities. Node 24 runtime.
- `src/domain` is pure logic with no Forge imports: risk matrix, state machine, library matcher, PHI detector, report builder.
- Every write goes through `src/guards/guardedWrite.ts`: licence check, role check, diff, then one transaction holding the change and its audit event.
- HAZ numbers come from a per-project counter claimed with a conditional transaction, so concurrent creates never share a number.
- No remotes, no external fetch, no telemetry, no Forge LLMs. `tests/manifest.test.ts` fails the build if any of that changes.

```
npm ci
npm run ci        # lint, typecheck, 117 unit tests, offline manifest validation
npm run verify    # the above plus forge lint (needs forge login)
```

## Status

Built during Codegeist 2026. The hazard library and screening questions are drafts awaiting clinical review by the founder, a registered nurse. The Rovo agent's 20-story evaluation has not been run yet; its result will be published here, whatever it is.
