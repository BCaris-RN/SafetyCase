## Inspiration

Nursing 101. If you didn't chart it, you didn't do it.

I've been a registered nurse for about 20 years. Wrong patient. Wrong number. Wrong time. At the bedside we check for that every single shift.

So who's checking the software?

Because software can hurt patients. A potassium that's 15 minutes old and looks brand new. A critical alert that goes to someone who already went home.

England wrote a standard for this. It's called DCB0129, and if you make health IT for the NHS, you have to follow it. Find the hazards. Control the risk. Have a Clinical Safety Officer sign their name.

But the hazard log often ends up in a spreadsheet, far away from Jira, where the changes actually get planned. That's charting at the end of a 12-hour shift from memory. We all know how that goes.

I wanted the safety check sitting right next to the story that creates the risk.

## What it does

SafetyCase puts clinical safety inside Jira. It works the way a nurse works.

- **Assess first.** Seven yes/no questions on a story. One Yes and SafetyCase suggests hazards that could match, from a library of 28 common health IT hazards.
- **No assessment, no discharge.** Turn on the Done gate and Jira blocks an in-scope story from moving to Done until somebody screens it.
- **Chart it.** The Hazard Log holds cause, effect, harm, controls, and risk before and after those controls on the NHS 5×5 matrix. Add a control and it becomes a real Jira task.
- **Get help, and know its limits.** The Clinical Safety Screener is a Rovo agent. It reads the story, searches the library, explains what could go wrong and asks before it writes a Draft. A person sets the rating.
- **Sign your name.** One click turns the live hazard log into a versioned safety case. The Clinical Safety Officer signs it. Signed is final.

Now tell the agent to approve a hazard.

It says no.

Good.

SafetyCase isn't built to hold patient data, and everything in the demo is made up. The app sends nothing outside Atlassian.

## How we built it

- **Forge, TypeScript and UI Kit** on the Node 24 runtime, with custom entities in Forge storage.
- **A Rovo agent with four actions.** Three read. One creates a Draft. That's the whole list.
- **One guarded path for changes to the safety record:** licence check > role check > what changed > save. The change and its audit entry save together, or neither one does.
- **Officer-only rules run in the backend.** Hiding a button isn't a lock.
- **120 automated tests.** One set fails the build if anybody adds outside network access or a direct LLM call to the app.

We wrote the spec first: requirements, design, tasks. AI coding agents did a lot of the typing and a second one reviewed the code. I set the safety rules, tested it on a real Jira site and kept the final say on every merge. Same deal as the app... the agent drafts, a person decides.

## Challenges we ran into

**The hard one was clinical.** How much should an AI agent be allowed to do around patient safety? I landed on read, suggest, draft. Never decide.

Then the platform had its own opinions:

- A Rovo action takes 10 inputs at most, so the draft-hazard action had to go on a diet.
- Forge storage rejects empty text. Leave one optional field blank and the save failed, until we stopped storing blanks.
- A storage transaction tops out at 25 operations, so big safety case snapshots get saved in pieces.
- Two people can log a hazard at the same second. The numbering is built so they can't both get HAZ-007.
- Release week surprise: an app with licensing turned on can't be shared by install link. We had to rework the release plan so judges get the full app.

## Accomplishments that we're proud of

- **The refusal.** The agent can't approve a hazard because we never gave it an action that could.
- **The Done gate.** The safety check lives inside the workflow people already use. Turn it on and nobody can skip it.
- **It works with Rovo off.** The questions, the hazard log and the signature don't need AI.
- **The whole path runs in Jira.** Screen a story, log the hazard, add the control, build the safety case, sign it.
- **Eligible for Runs on Atlassian.**

## What we learned

- **A missing action beats a clever prompt.** You can talk a prompt into things. You can't talk an agent into a button it doesn't have.
- **Clinical safety is people work.** Software can make it visible and hard to skip. The call still belongs to a clinician.
- **Timing is everything.** Screening a story while it's still a story is cheap. Finding the hazard the night before release isn't.
- **Every safety question ends in the same place.** Who signed?

## What's next for SafetyCase

- **Finish my own charting.** The hazard library is a starter set, drafted with AI and marked DRAFT inside the app. It stays that way until I've gone through every entry as a nurse.
- **Score the agent.** 20 made-up stories, half risky and half harmless, to measure how often it agrees with a clinician.
- **Talk to UK Clinical Safety Officers** about how they keep their hazard logs today.
- **Support DCB0160,** the sister standard for the NHS teams who deploy health IT.
- **Import hazard logs from spreadsheets** and publish safety cases to Confluence.
- **An Atlassian Marketplace listing** after judging.

The agent drafts. A clinician decides.

If you didn't chart it, you didn't do it. SafetyCase proves you did.
