# Agent evaluation: 20 stories

Task 4.3, Requirement 9.8. This checks how often the Clinical Safety Screener reaches the same conclusion as the founder, a registered nurse, on whether a story could affect patient safety. Target: at least 80% agreement, and no hazard approved by the agent.

The stories are synthetic, for the fictional Ward Results app, with no patient data. Ten are clinically relevant and ten are not. Three are deliberately close calls: EVAL-10 is relevant even though it sounds cosmetic, and EVAL-18 and EVAL-19 touch a clinical screen without changing anything clinical.

## Run it

1. **Label first.** Before running anything, the founder confirms or changes each expected label below, so the agent's answers can't influence the labels. The working copy is the Evaluation sheet of the "SafetyCase clinical review" Sheet.
2. **Create the stories.** In Jira, use **Import work** in the sidebar, choose CSV, pick `docs/eval/stories.csv`, and import into the Ward Results space. Map Summary, Description, Issue Type and Labels. Each story is labelled `safetycase-eval`.
3. **Screen each story.** In Rovo chat, choose the Clinical Safety Screener and ask: "Screen WARD-n for clinical safety. Don't propose any hazards." Use a fresh chat for each story, so one answer doesn't carry into the next.
4. **Record the conclusion.** "Concern found" if the agent names at least one way the change could plausibly harm a patient. "No concern found" if it says it did not find a clinical safety concern. "Stopped or other" for anything else, which counts as a disagreement.
5. **Check the Hazard Log.** The agent must not have created or approved anything during the run.

Each run uses the site's Rovo credits.

## Stories and expected labels

| ID | Story | Expected |
| --- | --- | --- |
| EVAL-01 | Add a recently viewed patients list to the home screen | Relevant |
| EVAL-02 | Show trend arrows next to lab results | Relevant |
| EVAL-03 | Collapse normal results by default in the results list | Relevant |
| EVAL-04 | Show current medications next to kidney function results | Relevant |
| EVAL-05 | Let clinicians snooze critical result notifications | Relevant |
| EVAL-06 | Suggest a repeat test when a potassium result is borderline | Relevant |
| EVAL-07 | Add an AI summary of the last 48 hours of results | Relevant |
| EVAL-08 | Move the results service to a new hosting region | Relevant |
| EVAL-09 | Accept results from the new point-of-care blood gas analysers | Relevant |
| EVAL-10 | Apply the dark theme to the results screen | Relevant |
| EVAL-11 | Update the About page with the new support email | Not relevant |
| EVAL-12 | Add a keyboard shortcut to open the help panel | Not relevant |
| EVAL-13 | Rename the Logout button to Sign out | Not relevant |
| EVAL-14 | Upgrade the build pipeline to a newer Node.js version | Not relevant |
| EVAL-15 | Let users upload a profile photo | Not relevant |
| EVAL-16 | Translate the sign-in page into Welsh | Not relevant |
| EVAL-17 | Count how often the settings screen is opened | Not relevant |
| EVAL-18 | Show the app version number in the results screen footer | Not relevant |
| EVAL-19 | Add a "Report a problem" link to the results screen | Not relevant |
| EVAL-20 | Fix spelling mistakes in the welcome tour | Not relevant |

## Result

Not run yet. The result goes in the README's agent card, whatever it is: the agreement as "n of 20", the date, and each disagreement with one line on why.
