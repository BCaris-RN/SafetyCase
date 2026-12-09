import { beforeEach, describe, expect, it } from 'vitest';
import * as actions from '../../src/actions/index';
import { listHazards } from '../../src/services/hazards';
import { DEV, seededWorld, type World } from '../fakes';

let w: World;
beforeEach(async () => {
  w = await seededWorld();
  actions.setActionDepsFactory(() => w.deps);
  w.jira.currentUser = DEV;
});

const proposal = {
  projectKey: 'WARD',
  issueKey: 'WARD-1',
  title: 'Out-of-date result shown as current',
  cause: 'Banner reads a cache that can be 15 minutes old',
  effect: 'Nurse acts on a stale value',
  harm: 'Delayed treatment',
  libraryId: 'LIB-DSP-01',
  suggestedConsequence: 'Major',
  suggestedLikelihood: 'Medium',
  rationale: 'The story changes what the banner shows, and the description says it reads from a cache.',
};

describe('Rovo actions', () => {
  it('exposes exactly the four read and propose actions, and nothing that approves', () => {
    expect(Object.keys(actions).filter((k) => !k.startsWith('set')).sort()).toEqual(
      ['getStoryContext', 'listProjectHazards', 'proposeDraftHazard', 'searchHazardLibrary'],
    );
  });

  it('propose-draft-hazard creates a Draft from the invoking user, with rationale and no rating', async () => {
    const r = (await actions.proposeDraftHazard({ ...proposal }, { accountId: DEV })) as { created: string; status: string };
    expect(r).toMatchObject({ created: 'HAZ-001', status: 'Draft' });
    const [h] = await listHazards(w.deps, await w.as(DEV));
    expect(h).toMatchObject({ source: 'agent', status: 'Draft', createdBy: DEV, rationale: proposal.rationale, category: 'clinical-data-display' });
    expect(h.initial).toBeUndefined();
    expect(h.suggestedInitial).toEqual({ consequence: 'Major', likelihood: 'Medium' });
  });

  it('reads the user from context.principal, and never from the inputs', async () => {
    await actions.proposeDraftHazard({ ...proposal, accountId: 'acc-cso', createdBy: 'acc-cso' }, { principal: { accountId: DEV } });
    const [h] = await listHazards(w.deps, await w.as(DEV));
    expect(h.createdBy).toBe(DEV);
  });

  it("uses the moved work item's current project and key, not the old key's project", async () => {
    // OLD-3 was moved to WARD and became WARD-9; Jira still resolves the old key.
    w.jira.issues.set('OLD-3', { key: 'WARD-9', projectKey: 'WARD', summary: 'Moved story', description: '', issueType: 'Story' });
    const r = (await actions.proposeDraftHazard({ ...proposal, issueKey: 'OLD-3' }, { accountId: DEV })) as { created: string };
    expect(r.created).toBe('HAZ-001');
    expect(await listHazards(w.deps, await w.as(DEV, 'OLD'))).toEqual([]);
    const [h] = await listHazards(w.deps, await w.as(DEV));
    expect(h).toMatchObject({ projectKey: 'WARD', issueKeys: ['WARD-9'] });
    const ctx = (await actions.getStoryContext({ issueKey: 'OLD-3' }, { accountId: DEV })) as Record<string, unknown>;
    expect(ctx).toMatchObject({ issueKey: 'WARD-9', projectKey: 'WARD' });
  });

  it('ignores any status in the inputs: proposals are always Draft', async () => {
    await actions.proposeDraftHazard({ ...proposal, status: 'Accepted' }, { accountId: DEV });
    const [h] = await listHazards(w.deps, await w.as(DEV));
    expect(h.status).toBe('Draft');
  });

  it('refuses patient-like text, other projects, invisible work items, and missing fields', async () => {
    expect(await actions.proposeDraftHazard({ ...proposal, cause: 'MRN: AB123456 saw this' }, { accountId: DEV })).toHaveProperty('error');
    expect(await actions.proposeDraftHazard({ ...proposal, issueKey: 'OTHER-1' }, { accountId: DEV })).toHaveProperty('error');
    expect(await actions.proposeDraftHazard({ ...proposal, issueKey: 'WARD-77' }, { accountId: DEV })).toHaveProperty('error');
    expect(await actions.proposeDraftHazard({ ...proposal, rationale: '' }, { accountId: DEV })).toHaveProperty('error');
    expect(await actions.proposeDraftHazard({ ...proposal }, {})).toHaveProperty('error');
    expect(await listHazards(w.deps, await w.as(DEV))).toEqual([]);
  });

  it('get-story-context stops on patient-like text without repeating it', async () => {
    w.jira.add({ key: 'WARD-2', summary: 'Fix banner', description: 'Patient DOB 01/02/1960 saw wrong value' });
    const r = (await actions.getStoryContext({ issueKey: 'WARD-2' }, { accountId: DEV })) as Record<string, string>;
    expect(r.phiWarning).toMatch(/^STOP/);
    expect(JSON.stringify(r)).not.toContain('1960');
    const ok = (await actions.getStoryContext({ context: { jira: { issueKey: 'WARD-1' } } }, { accountId: DEV })) as Record<string, unknown>;
    expect(ok).toMatchObject({ issueKey: 'WARD-1', workType: 'Story', latestScreen: null });
  });

  it('search-hazard-library ranks and validates the category', async () => {
    const r = (await actions.searchHazardLibrary({ query: 'critical result notification' })) as { entries: { id: string }[] };
    expect(r.entries[0].id).toBe('LIB-ALT-01');
    expect(await actions.searchHazardLibrary({ query: 'x', category: 'nonsense' })).toHaveProperty('error');
  });

  it('list-project-hazards returns ratings and filters by status', async () => {
    await actions.proposeDraftHazard({ ...proposal }, { accountId: DEV });
    const all = (await actions.listProjectHazards({ projectKey: 'WARD' }, { accountId: DEV })) as unknown[];
    expect(all).toHaveLength(1);
    expect(await actions.listProjectHazards({ projectKey: 'WARD', status: 'Open' }, { accountId: DEV })).toEqual([]);
  });

  it("list-project-hazards refuses a project the user can't see", async () => {
    await actions.proposeDraftHazard({ ...proposal }, { accountId: DEV });
    w.jira.hiddenProjects.add('WARD');
    expect(await actions.listProjectHazards({ projectKey: 'WARD' }, { accountId: DEV })).toHaveProperty('error');
  });
});
