# Release checklist: Codegeist 2026

Do these in order. Every merge, tag, push and deploy is the founder's, each time. Run commands in `G:\codegeist\safetycase-forge` unless a step says otherwise.

Forge installation links come from the **production** environment, and an app with licensing enabled can't be shared by link. So judges install from the production link with licensing off, and the app runs there as a free app (Requirement 14, revised Dec 17).

## A. Before the tag

1. **Merge.** Codex has reviewed each open PR and every P0 and P1 is fixed. Then:
   ```powershell
   git checkout main; git pull
   npm run verify
   ```
2. **Clinical content is final.** `src/data/hazard-library.json` no longer starts with a DRAFT status line, the screening questions are yours, and the README's Status section says so.
3. **Deploy to development and look.**
   ```powershell
   forge deploy -e development
   ```
   Open a WARD story. The screening panel's button reads **Save screening**.
4. **Checks with the second user.** Sign in as Test Contributor in the second Chrome profile, and as yourself (the CSO) in your own.

   | Check | Do this | Passes when |
   | --- | --- | --- |
   | 9.1, second half | As Test Contributor, open the Hazard Log | **Load sample project** is greyed out |
   | 9.2 | As Test Contributor, open a Draft hazard, then an Open one | The banner says "You are a contributor". No Approve, Reject, Accept residual risk, Close as resolved or Sign. The backend refusal and its audit entry are covered by unit tests, because the screen never offers the action |
   | 9.3 | In both profiles, select **New hazard**, fill it in, and select **Save Draft** at the same moment | The two hazards get different HAZ numbers |
   | 9.8 | Narrow the browser to about half the screen | Heat grids and dialogs still read clearly |
   | 9.4, 9.5 | Optional | Skip if short of time; leave them unticked in tasks.md |

5. **Evaluation.** Run the 20-story set in `docs/EVALUATION.md` and put the real result in the README's agent card.
6. **Tag.**
   ```powershell
   git tag -a v1.0.0 -m "Codegeist 2026 submission"
   git push origin v1.0.0
   ```

## B. Production and the installation link

1. Check that `manifest.yml` still says `licensing: enabled: false`.
2. Deploy the tag:
   ```powershell
   git checkout v1.0.0
   forge deploy -e production
   git checkout main
   ```
3. Open the developer console at developer.atlassian.com/console/myapps and choose **SafetyCase**.
4. Select **Distribution**, then **Edit** under "Distribution controls".
5. Choose **Sharing**, fill in the details it asks for, and select **Save changes**.
6. Choose **Jira**, then copy the installation link. This is the link for Devpost.

A later deploy updates installed copies, so a fix after the tag doesn't need a new link.

## C. Fresh-install test (9.6)

1. Use a **clean** Jira Cloud site, not `one-atlas-qxzy`. A new free site under the Caris Industries account works.
2. Open the installation link, choose the clean site and install.
3. Start a timer. Follow only the README's "Try it in 10 minutes" steps, as a judge would.
4. Stop when the safety case is signed. It passes at 10 minutes or less.
5. If a step confused you, fix the README. Change code only for a showstopper.

## D. Devpost

- Installation link from B6.
- Setup steps: paste the README's "Try it in 10 minutes" section.
- Video: public on YouTube, under 5 minutes.
- What it's built with: Forge (UI Kit, custom entities, workflow validator), Rovo agent and actions, TypeScript, Vitest.

## If something breaks after the tag

Fix it on a branch, get it reviewed, merge, tag `v1.0.1`, and deploy that tag to production. Keep the same installation link.

## After judging: Marketplace

Turn licensing on in both places together, `licensing.enabled: true` in `manifest.yml` and `LICENSING_ENABLED = true` in `src/domain/licence.ts`. The manifest test fails if only one changes. Tag, deploy to production, and submit the listing. From then on the installation link no longer works for this app.
