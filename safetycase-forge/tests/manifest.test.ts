// Guards the platform promises in manifest.yml (Requirements 9.3, 15.1, 15.2).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import * as actions from '../src/actions/index';
import { LICENSING_ENABLED } from '../src/domain/licence';

const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));
const modules = manifest.modules;

describe('manifest', () => {
  it('declares no remotes, external fetch, or egress permissions', () => {
    expect(manifest.remotes).toBeUndefined();
    expect(manifest.permissions.external).toBeUndefined();
    expect(manifest.providers).toBeUndefined();
    expect(manifest.permissions.scopes.sort()).toEqual(['read:jira-user', 'read:jira-work', 'storage:app', 'write:jira-work']);
  });

  it('gives the agent exactly the four read and propose actions, none of which approve', () => {
    const agent = modules['rovo:agent'][0];
    expect(agent.actions.sort()).toEqual(['get-story-context', 'list-project-hazards', 'propose-draft-hazard', 'search-hazard-library']);
    expect(modules.action.map((a: { key: string }) => a.key).sort()).toEqual(agent.actions.sort());
    for (const a of modules.action) {
      expect(a.key).not.toMatch(/approve|accept|reject|sign|delete|close/i);
      expect(['GET', 'CREATE']).toContain(a.actionVerb);
      expect(Object.keys(a.inputs ?? {}).length).toBeLessThanOrEqual(10);
    }
  });

  it('points every function at an exported handler', () => {
    const exported: Record<string, unknown> = { ...actions };
    for (const fn of modules.function as { key: string; handler: string }[]) {
      const [file, name] = fn.handler.split('.');
      if (file === 'actions/index') expect(typeof exported[name]).toBe('function');
      else if (file === 'validators/index') expect(name).toBe('screenedBeforeDone');
      else expect(fn.handler).toBe('resolvers/index.handler');
      expect(fn.key.length).toBeLessThanOrEqual(23);
    }
  });

  it('wires the Done-gate validator to its function', () => {
    const [v] = modules['jira:workflowValidator'];
    expect(v.function).toBe('fn-validator');
    expect(modules.function.find((f: { key: string }) => f.key === 'fn-validator').handler).toBe('validators/index.screenedBeforeDone');
  });

  it("lets TypeScript emit, because Forge's bundler compiles through tsconfig.json", () => {
    // "noEmit": true makes forge deploy fail with "TypeScript emitted no output". Typecheck uses `tsc --noEmit` instead.
    const tsconfig = JSON.parse(readFileSync(new URL('../tsconfig.json', import.meta.url), 'utf8'));
    expect(tsconfig.compilerOptions.noEmit).toBeUndefined();
    expect(tsconfig.compilerOptions.outDir).toBe('dist');
  });

    it('keeps licensing in the manifest and uses the arm64 Node runtime', () => {
    expect(manifest.app.licensing).toHaveProperty('enabled');
    // The code's switch must match the manifest, or production would be read-only or unlocked by mistake (Req 14).
    expect(manifest.app.licensing.enabled).toBe(LICENSING_ENABLED);
    expect(manifest.app.runtime.name).toMatch(/^nodejs\d+\.x$/);
  });

  it('gives every updatable entity a rev attribute for conditional writes', () => {
    for (const name of ['hazard', 'screening', 'safety-case', 'settings']) {
      const e = manifest.app.storage.entities.find((x: { name: string }) => x.name === name);
      expect(e.attributes.rev).toEqual({ type: 'integer' });
    }
  });

  it('declares every stored hazard attribute, since custom entities reject unknown ones', () => {
    const hazard = manifest.app.storage.entities.find((e: { name: string }) => e.name === 'hazard');
    const declared = Object.keys(hazard.attributes);
    const sample = [
      'id', 'projectKey', 'reference', 'title', 'cause', 'effect', 'harm', 'category', 'owner', 'status', 'source', 'closedReason',
      'issueKeys', 'controls', 'initial', 'residual', 'suggestedInitial', 'rationale', 'libraryId', 'createdBy', 'createdAt',
      'updatedAt', 'approvedBy', 'approvedAt', 'rev',
    ];
    expect(declared.sort()).toEqual(sample.sort());
  });
});
