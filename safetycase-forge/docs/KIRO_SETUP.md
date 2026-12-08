# Kiro setup (done by hand, once)

Permissions live in your home folder, not in this repo, so a cloned repo can't grant itself trust.

- Global: `~/.kiro/settings/permissions.yaml` (on Windows: `%USERPROFILE%\.kiro\settings\permissions.yaml`)
- This workspace only: `~/.kiro/workspace-roots/<hash>/permissions.yaml`. The easiest way to create it is through Kiro's approval prompt: choose **Always allow** or **Always deny**, then set **Apply to** to **This workspace**.

When rules conflict, the most restrictive wins: deny > ask > allow.

## Recommended rules for SafetyCase

Paste into the workspace file (or the global file if you only use Kiro for this project):

```yaml
rules:
  # Reading is fine everywhere except secrets (.kiroignore also hides them)
  - capability: fs_read
    effect: allow
  - capability: fs_read
    match: ["**/.env*", "**/*.pem", "**/*.key"]
    effect: deny

  # Writing: code, tests and specs only
  - capability: fs_write
    match: ["src/**", "tests/**", ".kiro/specs/**", "docs/**"]
    effect: allow
  - capability: fs_write
    match: ["manifest.yml", "package.json", "package-lock.json", "tsconfig.json", "eslint.config.mjs"]
    effect: ask
  - capability: fs_write
    match: ["**/.env*", "**/*.pem", "**/*.key", ".github/**", ".kiro/steering/**", ".kiro/hooks/**", ".kiro/agents/**", ".kiro/skills/**", ".kiroignore", "scripts/**", "AGENTS.md", "brief/**"]
    effect: deny

  # Shell: day-to-day commands allowed, everything else asks
  - capability: shell
    match: ["npm run *", "npm test*", "npm ci", "git status*", "git diff*", "git log*", "git add *", "git commit *", "git switch *", "git checkout -b *", "git push -u origin feat/*", "gh pr create*", "gh pr view*", "forge lint*", "forge tunnel*", "forge deploy -e development*", "forge logs*"]
    effect: allow
  - capability: shell
    match: ["npm install*", "npm i *", "npx *", "forge deploy*", "forge install*"]
    effect: ask
  - capability: shell
    match: ["git push --force*", "git push -f*", "git push origin main*", "gh auth*", "gh secret*", "gh repo edit*", "gh api*", "gh pr merge*", "curl *", "wget *", "Invoke-WebRequest*", "Invoke-RestMethod*", "forge deploy -e production*", "forge deploy --environment production*"]
    effect: deny

  # Web: look things up, but ask first
  - capability: web_fetch
    effect: ask
  - capability: web_search
    effect: allow
```

The PreToolUse hook (`scripts/kiro-guard.mjs`) is the second line behind these rules. CI on GitHub is the real merge lock.

## Session settings

- Mode: **Supervised** until Gate 2 (Dec 13). Consider Autopilot for routine tasks after that, only if the guard tests in `docs/PROOF_TESTS.md` pass.
- Model: **Auto** for task execution. Premium model only for the first spec pass and for bugs that survive two Auto attempts.
- Start spec tasks with **Start task** in `tasks.md`, not by typing in chat.
- Keep MCP servers off unless a task needs one. Each server adds tool definitions to every request.
