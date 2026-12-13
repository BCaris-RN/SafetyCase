#!/usr/bin/env node
// Validates manifest.yml with Forge's own schema validator, offline and without `forge login`.
// CI runs this; `npm run verify` also runs `forge lint`, which needs a login.
import { validate } from '@forge/manifest';
import { resolve } from 'node:path';

const file = resolve(process.argv[2] ?? 'manifest.yml');
const result = await validate(false, file);
for (const e of result.errors ?? []) console.error(`${e.level ?? 'error'}: ${e.message} (line ${e.line ?? '?'})`);
if (!result.success) process.exit(1);
console.log('manifest.yml is valid.');
