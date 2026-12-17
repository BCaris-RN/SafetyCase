import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECK_FAILED_MESSAGE, SCREEN_MISSING_MESSAGE, decideValidation } from '../../src/domain/validator';
import { submitScreening } from '../../src/services/screenings';
import { ENTITY } from '../../src/storage/db';
import { screenedBeforeDone, setValidatorDepsFactory } from '../../src/validators/index';
import { DEV, seededWorld, type World } from '../fakes';

const DONE = '10002';
const IN_PROGRESS = '3';

class FakeJiraApp {
  types = new Map<string, string>([['WARD-1', 'Story']]);
  fail = false;
  async getIssueMeta(key: string) {
    if (this.fail) throw new Error('down');
    return { projectKey: key.split('-')[0], issueType: this.types.get(key) ?? 'Story' };
  }
  async getStatusCategory(id: string) {
    if (this.fail) throw new Error('down');
    return id === DONE ? 'done' : 'indeterminate';
  }
}

let w: World;
let app: FakeJiraApp;
const event = (key = 'WARD-1', to = DONE) => ({ issue: { key }, transition: { to: { id: to } } });
const setSettings = (over: Record<string, unknown>) =>
  w.db.commit({
    puts: [
      {
        entity: ENTITY.settings,
        key: 'WARD',
        value: { projectKey: 'WARD', csoAccountIds: ['acc-cso'], inScopeWorkTypes: [], validatorEnabled: true, phiWarningsEnabled: true, ...over },
      },
    ],
  });

beforeEach(async () => {
  w = await seededWorld();
  app = new FakeJiraApp();
  setValidatorDepsFactory(() => ({ db: w.db, jiraApp: app, licence: async () => w.licence }));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('decideValidation', () => {
  const base = { enabled: true, inScopeWorkTypes: [] as string[], issueType: 'Story', targetCategory: 'done', hasScreen: false };
  it('blocks only enabled, in-scope moves into Done without a screen', () => {
    expect(decideValidation(base)).toEqual({ result: false, errorMessage: SCREEN_MISSING_MESSAGE });
    expect(decideValidation({ ...base, hasScreen: true }).result).toBe(true);
    expect(decideValidation({ ...base, enabled: false }).result).toBe(true);
    expect(decideValidation({ ...base, targetCategory: 'indeterminate' }).result).toBe(true);
    expect(decideValidation({ ...base, inScopeWorkTypes: ['Bug'] }).result).toBe(true);
    expect(decideValidation({ ...base, inScopeWorkTypes: [' story '] }).result).toBe(false);
  });
  it('names what is missing and where to fix it (Req 17.2)', () => {
    expect(SCREEN_MISSING_MESSAGE).toContain('clinical safety screen');
    expect(SCREEN_MISSING_MESSAGE).toContain('"Clinical safety screen" panel');
    // The message must name the panel's real button, so people can find it.
    expect(SCREEN_MISSING_MESSAGE).toContain('"Save screening"');
  });
});

describe('screenedBeforeDone', () => {
  it('lets everything through while the gate is off', async () => {
    expect(await screenedBeforeDone(event())).toEqual({ result: true }); // seeded settings: validatorEnabled false
  });

  it('blocks Done for an unscreened in-scope item, then allows it once screened', async () => {
    await setSettings({});
    expect(await screenedBeforeDone(event())).toEqual({ result: false, errorMessage: SCREEN_MISSING_MESSAGE });
    expect(await screenedBeforeDone(event('WARD-1', IN_PROGRESS))).toEqual({ result: true });
    await submitScreening(w.deps, await w.as(DEV), 'WARD-1', {}, 'Copy change only');
    expect(await screenedBeforeDone(event())).toEqual({ result: true });
  });

  it('ignores work types that are out of scope', async () => {
    await setSettings({ inScopeWorkTypes: ['Bug'] });
    expect(await screenedBeforeDone(event())).toEqual({ result: true });
  });

  it("doesn't gate anyone while the app is read-only for licensing", async () => {
    await setSettings({});
    w.licence = { licensed: false, environment: 'PRODUCTION' };
    expect(await screenedBeforeDone(event())).toEqual({ result: true });
  });

  it('blocks with a try-again message when the gate is on but Jira cannot be read', async () => {
    await setSettings({});
    app.fail = true;
    expect(await screenedBeforeDone(event())).toEqual({ result: false, errorMessage: CHECK_FAILED_MESSAGE });
  });

  it('lets the move through when settings cannot be read, so one outage cannot block every workflow', async () => {
    w.db.getSettings = async () => {
      throw new Error('storage down');
    };
    expect(await screenedBeforeDone(event())).toEqual({ result: true });
  });

  it('ignores malformed events and never writes', async () => {
    expect(await screenedBeforeDone({})).toEqual({ result: true });
    expect(await screenedBeforeDone({ issue: { key: 'nope' }, transition: { to: { id: DONE } } })).toEqual({ result: true });
    await setSettings({});
    const before = w.db.commits.length;
    await screenedBeforeDone(event());
    expect(w.db.commits.length).toBe(before);
  });
});
