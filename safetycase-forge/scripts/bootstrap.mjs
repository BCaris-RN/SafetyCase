#!/usr/bin/env node
// Founder-run after cloning. Checks tools, installs the locked dependencies, and self-tests the Kiro shell guard.
// Usage (PowerShell or any shell), from safetycase-forge: node scripts/bootstrap.mjs

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: true, ...opts });
  if (r.status !== 0) {
    console.error(`\nFailed: ${cmd} ${args.join(' ')}`);
    process.exit(r.status ?? 1);
  }
};

const has = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore', shell: true }).status === 0;

console.log('1/3 Checking tools');
const [major] = process.versions.node.split('.').map(Number);
if (major < 22) { console.error(`Node ${process.versions.node} is too old; install Node 22 or 24.`); process.exit(1); }
for (const tool of ['git', 'npm']) {
  if (!has(tool)) { console.error(`Missing: ${tool}. Install it, then re-run.`); process.exit(1); }
}
if (!has('forge')) console.warn('Forge CLI not found globally. npm ci installs a local copy; use `npx forge` or `npm install -g @forge/cli`.');
if (!existsSync('manifest.yml') || !existsSync('package.json') || !existsSync('package-lock.json')) {
  console.error('Run this from the safetycase-forge folder (manifest.yml, package.json and package-lock.json must be here).');
  process.exit(1);
}
if (readFileSync('manifest.yml', 'utf8').includes('app/00000000-0000-0000-0000-000000000000')) {
  console.log('   manifest.yml still has the placeholder app ID. Run `forge register` before deploying (BOOTSTRAP.md step 2).');
}

console.log('2/3 Installing locked dependencies (TypeScript is pinned to ~5.9 for typescript-eslint)');
run('npm', ['ci', '--no-audit', '--no-fund']);

console.log('3/3 Self-testing the Kiro shell guard');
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

console.log('\nDone. Next: npm run ci, then BOOTSTRAP.md step 2 (forge register and deploy).');
