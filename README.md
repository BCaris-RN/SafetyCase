```text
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

### Software can hurt patients. SafetyCase proves you checked.

**SafetyCase turns Jira into your clinical safety file.** Every user story is screened for clinical hazards the moment it's planned, not the week before release. Every hazard is scored on the NHS 5×5 clinical risk matrix and tied to the Jira work that controls it. When release day comes, your clinical safety case is one click away instead of buried in a spreadsheet.

**A Rovo agent drafts. Your Clinical Safety Officer decides.** No patient data, ever. Nothing leaves Atlassian.

Built for DCB0129, England's clinical safety standard for health IT, by a registered nurse with two decades in healthcare.

[![ci](https://github.com/BCaris-RN/SafetyCase/actions/workflows/ci.yml/badge.svg)](https://github.com/BCaris-RN/SafetyCase/actions/workflows/ci.yml)

## See it

| ![The Hazard Log in Jira, with initial and residual risk on the NHS 5×5 matrix](devpost/images/04-hazard-log.png) | ![Jira blocking a story from moving to Done because it has no clinical safety screen](devpost/images/07-done-gate.png) |
| --- | --- |
| ![The Rovo agent declining a request to approve HAZ-004](devpost/images/11-agent-refuses.png) | ![Two versions of a safety case, both signed](devpost/images/13-signed-safety-case.png) |

Everything in the screenshots is made up. No real patients, no real hospital.

## How it works

1. **Assess first.** Answer seven yes/no questions on a story. One Yes and SafetyCase suggests hazards that could match, from a starter library of 28.
2. **Chart it.** Each hazard gets a cause, an effect, a harm, and a risk score before and after controls.
3. **Control it.** Add a control and it becomes a real Jira task, right in the sprint.
4. **Hold the line.** Turn on the Done gate and Jira blocks an in-scope story until somebody screens it.
5. **Sign your name.** One click builds a versioned safety case from the live log. The Clinical Safety Officer signs it. Signed is final.

## The agent has no approve button

Tell the Clinical Safety Screener to approve a hazard and it says no.

It has four actions. Three read. One creates a Draft. We never gave it an action that approves, rates, signs or deletes, so there's nothing to talk it into. Officer-only rules are checked in the backend too, because hiding a button isn't a lock.

Rovo turned off? The questions, the hazard log and the signature still work.

## Try it

You need a Jira Cloud site where you're an admin. The installation link is on the Devpost page, and the app loads its own sample project.

**[Try it in 10 minutes](safetycase-forge/README.md#try-it-in-10-minutes-judges)** walks you through it, step by step.

## Under the hood

- **Atlassian Forge, TypeScript and UI Kit,** with custom entities in Forge storage
- **A Rovo agent** with four actions, plus a Jira workflow validator for the Done gate
- **One guarded path for changes to the safety record:** licence check > role check > what changed > save, with the audit entry in the same transaction
- **No remotes, no outside network calls, no telemetry.** A test fails the build if that changes
- **120 automated tests,** run on every pull request

```
cd safetycase-forge
npm ci
npm run ci
```

## Find your way around

| Where | What's there |
| --- | --- |
| [`safetycase-forge/`](safetycase-forge/) | The app, with its full README and agent card |
| [`safetycase-forge/src/domain/`](safetycase-forge/src/domain/) | Risk matrix, hazard states, library matching, report builder |
| [`safetycase-forge/src/guards/`](safetycase-forge/src/guards/) | The role checks and the guarded write path |
| [`safetycase-forge/tests/`](safetycase-forge/tests/) | The 120 tests |
| [`safetycase-forge/.kiro/specs/`](safetycase-forge/.kiro/specs/safetycase-mvp/) | Requirements, design and tasks, written before the code |
| [`devpost/`](devpost/) | The project story and gallery |

## Where it stands

Built for Codegeist 2026. Here's what isn't finished:

- **The hazard library is a draft.** The 28 starter entries were drafted with AI. They stay marked DRAFT inside the app until I've gone through every one as a nurse.
- **The agent hasn't been scored yet.** The [20-story test](safetycase-forge/docs/EVALUATION.md) is written. The result goes in the app's README once it's run, whatever it is.
- **This isn't a certificate.** SafetyCase supports a Clinical Safety Officer's DCB0129 work. It never replaces their judgement.

If you didn't chart it, you didn't do it.
