#!/usr/bin/env node
// Founder-run, once, after the forge create template has been merged in (see BOOTSTRAP.md step 2).
// Installs dev tools, adds npm scripts, and self-tests the Kiro shell guard.
// Usage (PowerShell or any shell): node scripts/bootstrap.mjs

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: true, ...opts });
  if (r.status !== 0) {
    console.error(`\nFailed: ${cmd} ${args.join(' ')}`);
    process.exit(r.status ?? 1);
  }
};

const has = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore', shell: true }).status === 0;

console.log('1/4 Checking tools');
const [major] = process.versions.node.split('.').map(Number);
if (major < 20) { console.error(`Node ${process.versions.node} is too old; install Node 22 or 24.`); process.exit(1); }
for (const tool of ['git', 'npm', 'forge']) {
  if (!has(tool)) { console.error(`Missing: ${tool}. Install it, then re-run.`); process.exit(1); }
}
if (!existsSync('manifest.yml') || !existsSync('package.json')) {
  console.error('manifest.yml or package.json not found. Merge the forge create template first (BOOTSTRAP.md step 2).');
  process.exit(1);
}

console.log('2/4 Installing dev tools');
run('npm', ['install', '--save-dev', 'typescript', 'vitest', 'eslint', 'typescript-eslint', '@forge/cli']);

console.log('3/4 Adding npm scripts');
const scripts = {
  lint: 'eslint src tests',
  typecheck: 'tsc --noEmit',
  test: 'vitest run --passWithNoTests',
  'forge:lint': 'forge lint',
  verify: 'npm run lint && npm run typecheck && npm test && npm run forge:lint',
};
for (const [name, value] of Object.entries(scripts)) {
  run('npm', ['pkg', 'set', `scripts.${name}=${JSON.stringify(value)}`]);
}

console.log('4/4 Self-testing the Kiro shell guard');
const cases = [
  ['git push --force origin feat/x', 2],
  ['git push origin main', 2],
  ['gh pr merge 3 --squash', 2],
  ['curl https://example.com', 2],
  ['forge deploy -e production', 2],
  ['git push -u origin feat/3-risk-engine', 0],
  ['npm run verify', 0],
  ['forge deploy -e development', 0],
];
let failed = 0;
for (const [command, expected] of cases) {
  const r = spawnSync(process.execPath, ['scripts/kiro-guard.mjs'], {
    input: JSON.stringify({ tool_input: { command } }),
    stdio: ['pipe', 'ignore', 'ignore'],
  });
  const ok = r.status === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  exit ${r.status} (want ${expected})  ${command}`);
}
if (failed) { console.error(`\n${failed} guard test(s) failed. Fix before using Kiro.`); process.exit(1); }

console.log('\nDone. Next: npm run verify, then BOOTSTRAP.md step 3 (GitHub).');
