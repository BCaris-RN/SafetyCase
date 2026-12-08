# BOOTSTRAP — tonight, capped at 2 hours

W0 in the plan is budgeted at 2 hours. Anything not done by the cap moves to the "Later" list in `docs/SDLC.md`, not into Tuesday's build time. Commands below work in PowerShell.

## 0. Gate G0 (15 min, before any code)

Read your employment agreement's IP, invention-assignment and outside-work clauses. If anything claims healthcare software you build on your own time, stop and get written permission first.

## 1. Create the Forge app next to this folder (15 min)

```powershell
npm install -g @forge/cli
forge login
cd G:\Codegeist
forge create            # Jira > UI Kit template; name it safetycase-template
```

## 2. Merge the template into this scaffold (10 min)

Copy these from `G:\Codegeist\safetycase-template\` into `G:\Codegeist\safetycase-forge\`:

- `manifest.yml` (it holds your registered app ID)
- `package.json` and `package-lock.json`
- the template's `src\` files, into `src\frontend\` and `src\resolvers\` (Kiro will reorganize them in the first task)

Keep the scaffold's `tsconfig.json` and `eslint.config.mjs`. Delete any `.eslintrc*` that came with the template. Then delete the `safetycase-template` folder.

```powershell
cd G:\Codegeist\safetycase-forge
npm install
node scripts/bootstrap.mjs     # installs dev tools, adds npm scripts, self-tests the guard
npm run verify
```

## 3. GitHub (30 min)

```powershell
git init -b main
git add .
git commit -m "chore: SafetyCase scaffold"
gh repo create safetycase-forge --private --source . --push
node scripts/github-setup.mjs <your-login>/safetycase-forge
```

- On GitHub Free, rulesets aren't enforced on private repos. Keep the repo private anyway, because the hazard library is your IP. Until you upgrade to GitHub Pro, protection comes from CI, Kiro permissions and the guard hook.
- Replace `YOUR_GITHUB_LOGIN` in `.github/CODEOWNERS`.
- Don't use `--require-reviews` until the agent has its own GitHub identity (`docs/SDLC.md`). GitHub won't let you approve your own PR.

## 4. Kiro (30 min)

1. Open `G:\Codegeist\safetycase-forge` in Kiro and trust the workspace. Use Supervised mode and the Auto model.
2. Set permissions from `docs/KIRO_SETUP.md`.
3. Run proof tests K1, K4, K6 and K7 from `docs/PROOF_TESTS.md`. If K4 doesn't block, the hook isn't loading: fix that before any build work.

## 5. Start the spec (15 min)

1. In Kiro, create a new spec named `safetycase-mvp` (requirements-first).
2. Replace the generated `requirements.md` with the one already in `.kiro/specs/safetycase-mvp/`.
3. Ask Kiro to generate `design.md`, then `tasks.md`. Review both. **Don't start any task until you approve them.**

## Later (after Gate 1 on Dec 10, only if time allows)

- Agent GitHub identity and required code-owner reviews (`docs/SDLC.md`)
- The remaining proof tests (K2, K3, K5, K8–K10, G1–G6)
