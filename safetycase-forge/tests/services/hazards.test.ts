import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/guards/errors';
import { JiraError } from '../../src/integrations/jira';
import { addControl, createHazard, createHazards, hazardDetail, hazardsForIssue, listHazards, transitionHazard, updateHazard } from '../../src/services/hazards';
import { ENTITY } from '../../src/storage/db';
import { CSO, DEV, seededWorld, validHazard } from '../fakes';

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof AppError ? e.code : `THREW ${String(e)}`;
  }
};

describe('createHazard', () => {
  it('creates a Draft with a project-unique reference, and writes the entity with its audit event in one transaction', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), { ...validHazard, issueKeys: ['WARD-1'] });
    expect(h).toMatchObject({ reference: 'HAZ-001', status: 'Draft', source: 'manual', createdBy: DEV, owner: DEV });
    expect(w.db.commits).toHaveLength(1);
    const [tx] = w.db.commits;
    expect(tx.puts.map((p) => p.entity)).toEqual([ENTITY.hazard, ENTITY.audit]);
    expect(tx.counter).toEqual({ projectKey: 'WARD', expected: 0, next: 1 });
    const h2 = await createHazard(w.deps, await w.as(DEV), validHazard);
    expect(h2.reference).toBe('HAZ-002');
  });

  it('names missing required fields and rejects bad categories and issue keys', async () => {
    const w = await seededWorld();
    const actor = await w.as(DEV);
    await expect(createHazard(w.deps, actor, { ...validHazard, cause: '  ', harm: '' })).rejects.toThrow('Fill in: cause, harm.');
    expect(await code(createHazard(w.deps, actor, { ...validHazard, category: 'vibes' }))).toBe('INVALID');
    expect(await code(createHazard(w.deps, actor, { ...validHazard, issueKeys: ['not a key'] }))).toBe('INVALID');
    expect(w.db.commits).toHaveLength(0);
  });

  it('allocates unique references under concurrent creates', async () => {
    const w = await seededWorld();
    w.db.interleave = true;
    const actor = await w.as(DEV);
    let conflicts = 0;
    const commit = w.db.commit.bind(w.db);
    w.db.commit = async (tx) => {
      try {
        await commit(tx);
      } catch (e) {
        conflicts++;
        throw e;
      }
    };
    const made = await Promise.all(Array.from({ length: 6 }, () => createHazard(w.deps, actor, validHazard)));
    expect(conflicts).toBeGreaterThan(0); // the race really happened
    const refs = made.map((h) => h.reference).sort();
    expect(refs).toEqual(['HAZ-001', 'HAZ-002', 'HAZ-003', 'HAZ-004', 'HAZ-005', 'HAZ-006']);
    expect(w.db.counters.get('WARD')).toBe(6);
    expect(await listHazards(w.deps, actor)).toHaveLength(6);
  });

  it('gives up with CONFLICT instead of reusing a reference when the counter never settles', async () => {
    const w = await seededWorld();
    const actor = await w.as(DEV);
    w.db.readCounter = async () => -1; // every claim is stale
    expect(await code(createHazards(w.deps, actor, [{ ...validHazard, category: 'clinical-data-display' }], 'manual'))).toBe('CONFLICT');
    expect(w.db.all(ENTITY.hazard)).toHaveLength(0);
  });

  it('warns about patient-like text without echoing it, and saves after confirmation', async () => {
    const w = await seededWorld();
    const actor = await w.as(DEV);
    const text = { ...validHazard, cause: 'Seen with NHS number 943 476 5919' };
    try {
      await createHazard(w.deps, actor, text);
      expect.unreachable();
    } catch (e) {
      expect((e as AppError).code).toBe('PHI_WARNING');
      expect(JSON.stringify((e as AppError).details)).not.toContain('5919');
      expect((e as AppError).message).not.toContain('5919');
    }
    expect(w.db.commits).toHaveLength(0);
    const saved = await createHazard(w.deps, actor, text, true);
    expect(saved.reference).toBe('HAZ-001');
    // The matched value is replaced before storage, so neither the hazard nor its audit event holds it.
    expect((await w.db.getHazard(saved.id))!.cause).toBe('Seen with NHS number [removed]');
    expect(JSON.stringify(w.db.all('hazard'))).not.toContain('5919');
    expect(JSON.stringify(w.db.audit())).not.toContain('5919');
  });

  it('creates the reference counter only after the licence and role checks pass', async () => {
    const w = await seededWorld();
    w.licence = { licensed: false, environment: 'PRODUCTION' };
    expect(await code(createHazard(w.deps, await w.as(DEV), validHazard))).toBe('UNLICENSED');
    w.licence = { licensed: true, environment: 'DEVELOPMENT' };
    expect(await code(createHazards(w.deps, await w.as(DEV), [{ ...validHazard, category: 'clinical-data-display' }], 'manual', { requirement: 'cso' }))).toBe('FORBIDDEN');
    expect(w.db.counters.has('WARD')).toBe(false);
    expect(w.db.all('hazard')).toHaveLength(0);
    await createHazard(w.deps, await w.as(DEV), validHazard);
    expect(w.db.counters.get('WARD')).toBe(1);
  });

  it('refuses writes when the site is unlicensed in production, but reads still work', async () => {
    const w = await seededWorld();
    const actor = await w.as(DEV);
    await createHazard(w.deps, actor, validHazard);
    w.licence = { licensed: false, environment: 'PRODUCTION' };
    expect(await code(createHazard(w.deps, actor, validHazard))).toBe('UNLICENSED');
    expect(await listHazards(w.deps, actor)).toHaveLength(1);
  });
});

describe('approval and editing rules', () => {
  const rated = { ...validHazard, initial: { consequence: 'Major', likelihood: 'High' } };

  it('a Contributor cannot approve; the attempt is refused and audited, and the hazard is unchanged', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), rated);
    expect(await code(transitionHazard(w.deps, await w.as(DEV), h.id, 'Open'))).toBe('FORBIDDEN');
    expect((await w.db.getHazard(h.id))!.status).toBe('Draft');
    const denied = w.db.audit().filter((a) => a.action === 'denied:transition:Open');
    expect(denied).toHaveLength(1);
    expect(denied[0]).toMatchObject({ actor: DEV, entityId: h.id, entityType: 'access' });
  });

  it('a CSO approves a complete, rated Draft and the approval is recorded', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), rated);
    const open = await transitionHazard(w.deps, await w.as(CSO), h.id, 'Open');
    expect(open).toMatchObject({ status: 'Open', approvedBy: CSO });
    expect(open.initial).toEqual({ consequence: 'Major', likelihood: 'High', rating: 4 });
    const { audit } = await hazardDetail(w.deps, await w.as(DEV), h.id);
    expect(audit[0]).toMatchObject({ action: 'transition:Draft->Open', actor: CSO });
    expect(audit[0].diff.status).toEqual({ before: 'Draft', after: 'Open' });
  });

  it('rejecting a Draft closes it with closedReason "rejected"', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), validHazard);
    expect(await code(transitionHazard(w.deps, await w.as(DEV), h.id, 'Closed'))).toBe('FORBIDDEN');
    const closed = await transitionHazard(w.deps, await w.as(CSO), h.id, 'Closed');
    expect(closed).toMatchObject({ status: 'Closed', closedReason: 'rejected' });
    expect(await code(updateHazard(w.deps, await w.as(CSO), h.id, { title: 'x' }))).toBe('INVALID');
  });

  it('Contributors edit Drafts only; after approval every field change is CSO-only', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), rated);
    await updateHazard(w.deps, await w.as(DEV), h.id, { title: 'Stale potassium on banner' });
    await transitionHazard(w.deps, await w.as(CSO), h.id, 'Open');
    expect(await code(updateHazard(w.deps, await w.as(DEV), h.id, { harm: 'changed' }))).toBe('FORBIDDEN');
    expect(await code(updateHazard(w.deps, await w.as(DEV), h.id, { residual: { consequence: 'Major', likelihood: 'Low' } }))).toBe('FORBIDDEN');
    const edited = await updateHazard(w.deps, await w.as(CSO), h.id, { residual: { consequence: 'Major', likelihood: 'Low' } });
    expect(edited.residual).toEqual({ consequence: 'Major', likelihood: 'Low', rating: 3 });
  });

  it("a write computed from a stale read can't undo a CSO's approval", async () => {
    const w = await seededWorld();
    const draft = await createHazard(w.deps, await w.as(DEV), rated);
    const stale = (await w.db.getHazard(draft.id))!;
    await transitionHazard(w.deps, await w.as(CSO), draft.id, 'Open');
    // The contributor's edit was read before the approval landed.
    const realGet = w.db.getHazard.bind(w.db);
    w.db.getHazard = async () => stale;
    expect(await code(updateHazard(w.deps, await w.as(DEV), draft.id, { title: 'Edited from a stale copy' }))).toBe('CONFLICT');
    w.db.getHazard = realGet;
    expect(await w.db.getHazard(draft.id)).toMatchObject({ status: 'Open', approvedBy: CSO, title: rated.title });
  });

  it('increments the revision on every write', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), validHazard);
    expect((await w.db.getHazard(h.id))!.rev).toBe(1);
    await updateHazard(w.deps, await w.as(DEV), h.id, { title: 'Renamed' });
    expect((await w.db.getHazard(h.id))!.rev).toBe(2);
    const last = w.db.commits.at(-1)!;
    expect(last.puts[0].expectRev).toBe(1);
  });

  it('writes only on change', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), validHazard);
    const before = w.db.commits.length;
    await updateHazard(w.deps, await w.as(DEV), h.id, { title: validHazard.title, category: validHazard.category });
    expect(w.db.commits.length).toBe(before);
  });

  it('runs the full lifecycle: control, residual, Controlled, Accepted', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), { ...rated, issueKeys: ['WARD-1'] });
    await transitionHazard(w.deps, await w.as(CSO), h.id, 'Open');
    expect(await code(transitionHazard(w.deps, await w.as(DEV), h.id, 'Controlled'))).toBe('INVALID'); // no control yet
    const withControl = await addControl(w.deps, await w.as(DEV), h.id, { summary: 'Show result time on the banner' });
    const controlKey = withControl.controls[0];
    expect(w.jira.issues.get(controlKey)).toMatchObject({ summary: '[HAZ-001] Show result time on the banner', issueType: 'Task' });
    expect(w.jira.links).toContainEqual([controlKey, 'WARD-1']);
    await updateHazard(w.deps, await w.as(CSO), h.id, { residual: { consequence: 'Major', likelihood: 'Very low' } });
    const controlled = await transitionHazard(w.deps, await w.as(DEV), h.id, 'Controlled');
    expect(controlled.status).toBe('Controlled');
    expect(await code(transitionHazard(w.deps, await w.as(DEV), h.id, 'Accepted'))).toBe('FORBIDDEN');
    expect((await transitionHazard(w.deps, await w.as(CSO), h.id, 'Accepted')).status).toBe('Accepted');
    expect((await hazardsForIssue(w.deps, await w.as(DEV), controlKey)).map((x) => x.reference)).toEqual(['HAZ-001']);
  });

  it("shows Jira's error and records nothing when the control can't be created", async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), validHazard);
    w.jira.failCreate = new JiraError(403, 'Creating the work item failed (403): You do not have permission to create issues in this project.');
    try {
      await addControl(w.deps, await w.as(DEV), h.id, { summary: 'Add a refresh indicator' });
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({ code: 'JIRA' });
      expect((e as Error).message).toContain('permission');
    }
    expect((await w.db.getHazard(h.id))!.controls).toEqual([]);
  });

  it('hides hazards from other projects', async () => {
    const w = await seededWorld();
    const h = await createHazard(w.deps, await w.as(DEV), validHazard);
    expect(await code(hazardDetail(w.deps, await w.as(DEV, 'OTHER'), h.id))).toBe('NOT_FOUND');
  });
});
