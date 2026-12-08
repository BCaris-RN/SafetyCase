#!/usr/bin/env node
// Founder-only. Protects the default branch with a GitHub ruleset.
// Needs the GitHub CLI logged in as a repo admin. The Kiro guard blocks `gh api`, so the agent can't run this.
//
// Usage:
//   node scripts/github-setup.mjs <owner>/<repo>                    # PR + passing "verify" check, no force-push, no deletion
//   node scripts/github-setup.mjs <owner>/<repo> --require-reviews  # also 1 approval + code-owner review
//
// Only use --require-reviews once the agent pushes as its own GitHub identity (see docs/SDLC.md).
// GitHub won't let you approve a PR you opened, so required reviews would block your own PRs.
// On GitHub Free, rulesets are enforced only on public repositories.

import { spawnSync } from 'node:child_process';

const repo = process.argv[2];
if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
  console.error('Usage: node scripts/github-setup.mjs <owner>/<repo> [--require-reviews]');
  process.exit(1);
}
const requireReviews = process.argv.includes('--require-reviews');

const ruleset = {
  name: 'protect-main',
  target: 'branch',
  enforcement: 'active',
  conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
  rules: [
    { type: 'deletion' },
    { type: 'non_fast_forward' },
    {
      type: 'pull_request',
      parameters: {
        required_approving_review_count: requireReviews ? 1 : 0,
        dismiss_stale_reviews_on_push: true,
        require_code_owner_review: requireReviews,
        require_last_push_approval: false,
        required_review_thread_resolution: false,
        allowed_merge_methods: ['squash'],
      },
    },
    {
      type: 'required_status_checks',
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: [{ context: 'verify' }],
      },
    },
  ],
};

const r = spawnSync('gh', ['api', '--method', 'POST', `repos/${repo}/rulesets`, '--input', '-'], {
  input: JSON.stringify(ruleset),
  stdio: ['pipe', 'inherit', 'inherit'],
  shell: process.platform === 'win32',
});
process.exit(r.status ?? 1);
