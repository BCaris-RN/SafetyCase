import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LICENSING_ENABLED, decideLicence } from '../../src/domain/licence';
import { HANDLERS, run, setDepsFactory } from '../../src/resolvers/index';
import { CSO, DEV, seededWorld, validHazard, type World } from '../fakes';

vi.mock('@forge/resolver', () => ({
  default: class {
    define() {}
    getDefinitions() {
      return () => undefined;
    }
  },
}));

let w: World;
beforeEach(async () => {
  w = await seededWorld();
  setDepsFactory(() => w.deps);
});

const ctx = (accountId: string, project = 'WARD', issue?: string) => ({
  accountId,
  extension: { project: { key: project }, ...(issue ? { issue: { key: issue } } : {}) },
});

describe('resolver wrapper', () => {
  it('takes the project from the Forge context, not the payload', async () => {
    const r = await run(HANDLERS.createHazard, { hazard: validHazard, projectKey: 'OTHER' }, ctx(DEV));
    expect(r).toMatchObject({ ok: true, data: { projectKey: 'WARD', reference: 'HAZ-001' } });
  });

  it('maps app errors to messages and hides internal errors', async () => {
    const denied = await run(HANDLERS.transitionHazard, { id: 'nope', to: 'Open' }, ctx(DEV));
    expect(denied).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const boom = await run(async () => {
      throw new Error('secret detail');
    }, {}, ctx(DEV));
    expect(boom).toMatchObject({ ok: false, code: 'INTERNAL' });
    expect(JSON.stringify(boom)).not.toContain('secret');
    expect(JSON.stringify(spy.mock.calls)).not.toContain('secret');
    spy.mockRestore();
  });

  it('needs a signed-in user and a project', async () => {
    expect(await run(HANDLERS.hazardLog, {}, { extension: { project: { key: 'WARD' } } })).toMatchObject({ ok: false, code: 'INVALID' });
    expect(await run(HANDLERS.hazardLog, {}, { accountId: DEV })).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('bootstrap reports the role, licence and reference data', async () => {
    const r = await run(HANDLERS.bootstrap, {}, ctx(CSO));
    expect(r).toMatchObject({ ok: true, data: { isCso: true, isAdmin: false, licence: { licensed: true } } });
  });

  it('issue panel handlers use the issue from the context', async () => {
    const r = await run(HANDLERS.submitScreening, { answers: { 'alerts-notifications': true }, rationale: 'Sends alerts' }, ctx(DEV, 'WARD', 'WARD-1'));
    expect(r).toMatchObject({ ok: true, data: { screening: { issueKey: 'WARD-1', outcome: 'Clinical impact possible' } } });
    const panel = await run(HANDLERS.screeningPanel, {}, ctx(DEV, 'WARD', 'WARD-1'));
    expect(panel).toMatchObject({ ok: true, data: { latest: { issueKey: 'WARD-1' } } });
  });
});

describe('decideLicence', () => {
  it('treats development and staging as licensed', () => {
    expect(decideLicence('DEVELOPMENT', { isActive: false }).licensed).toBe(true);
    expect(decideLicence('staging', undefined).licensed).toBe(true);
  });
  it('with licensing on, production needs an active licence; a missing licence is read-only (Req 14.3)', () => {
    expect(decideLicence('PRODUCTION', { isActive: true }, true).licensed).toBe(true);
    expect(decideLicence('PRODUCTION', { active: true }, true).licensed).toBe(true);
    expect(decideLicence('PRODUCTION', { isActive: false }, true).licensed).toBe(false);
    expect(decideLicence('PRODUCTION', undefined, true).licensed).toBe(false);
    expect(decideLicence('production', {}, true).licensed).toBe(false);
  });
  it('with licensing off, production is a free app and fully usable (Req 14.3)', () => {
    expect(decideLicence('PRODUCTION', undefined, false)).toEqual({ licensed: true, environment: 'PRODUCTION' });
    expect(decideLicence('PRODUCTION', { isActive: false }, false).licensed).toBe(true);
  });
  it('defaults to the LICENSING_ENABLED setting', () => {
    expect(decideLicence('PRODUCTION', undefined).licensed).toBe(!LICENSING_ENABLED);
  });
});
