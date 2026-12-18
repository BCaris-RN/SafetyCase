# BOOTSTRAP — from this repo to a running app on your dev site

The app code is in place (Dec 8 build sprint). What's left is the part only you can do: accounts, the deploy, and the clinical content. Commands work in PowerShell from `G:\codegeist\safetycase-forge`.

## 0. Gate G0 (before you deploy anything)

Read your employment agreement's IP, invention-assignment and outside-work clauses. If anything claims healthcare software you build on your own time, stop and get written permission first.

## 1. Install and check (10 min)

```powershell
npm install -g @forge/cli
cd G:\codegeist\safetycase-forge
node scripts/bootstrap.mjs   # checks tools, runs npm ci, self-tests the Kiro guard
npm run ci                   # lint, typecheck, 120 tests, offline manifest check
```

## 2. Register and deploy to your developer site (15 min)

```powershell
forge login
forge register               # writes your app ID into manifest.yml (replaces the 000… placeholder)
npm run verify               # now includes forge lint
forge deploy -e development
forge install -e development # pick Jira and your developer site
forge eligibility -e development   # must say eligible for Runs on Atlassian
```

Custom entities and their indexes can't be removed or changed after the first deploy. `manifest.yml` was reviewed for this, but read the `app.storage` block once before you run `forge deploy`.

Then work through section 9 of `.kiro/specs/safetycase-mvp/tasks.md` on the site.

## 3. GitHub CI (5 min)

The repo root is `G:\codegeist`, so the workflow has to run inside `safetycase-forge`. Copy `ci.yml` from the hand-off zip to `G:\codegeist\.github\workflows\ci.yml`. It runs `npm run ci`, which needs no Forge login.

## 4. Clinical content (yours, not an agent's)

- Rewrite the 28 draft entries in `src/data/hazard-library.json`, then change its `status` line.
- Rewrite the 7 screening questions in `src/domain/screening.ts`.
- Copy the standard's consequence, likelihood and acceptability wording (tasks 5.4 and 5.5).
- Run the 20-story agent evaluation and put the real result in `README.md` (task 4.3).

## Later

- Production deploy from a tagged commit, licensing off, for the judges' installation link (`docs/RELEASE_CHECKLIST.md`). `licensing.enabled: true` only for the Marketplace submission after judging.
- Agent GitHub identity and required code-owner reviews (`docs/SDLC.md`).
- The remaining proof tests (K2, K3, K5, K8–K10, G1–G6) in `docs/PROOF_TESTS.md`.
