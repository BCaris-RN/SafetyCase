import { describe, expect, it } from 'vitest';
import { DEFAULT_MATRIX, LIKELIHOODS, CONSEQUENCES } from '../../src/domain/riskMatrix';
import { AppError } from '../../src/guards/errors';
import { createHazard, listHazards, transitionHazard } from '../../src/services/hazards';
import { loadSampleProject } from '../../src/services/onboarding';
import { generateSafetyCase, listSafetyCases, readSnapshot, signSafetyCase } from '../../src/services/safetyCases';
import { createHazardFromLibrary, screeningPanel, submitScreening } from '../../src/services/screenings';
import { makeMeCso, setCustomMatrix, updateSettings } from '../../src/services/settings';
import { ENTITY } from '../../src/storage/db';
import { ADMIN, CSO, DEV, seededWorld, validHazard, world } from '../fakes';

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof AppError ? e.code : `THREW ${String(e)}`;
  }
};

const allFour = () => Object.fromEntries(LIKELIHOODS.map((l) => [l, Object.fromEntries(CONSEQUENCES.map((c) => [c, 4]))]));

describe('settings', () => {
  it('only an admin can change settings; a refused attempt is audited', async () => {
    const w = await seededWorld();
    expect(await code(updateSettings(w.deps, await w.as(DEV), { csoAccountIds: [DEV] }))).toBe('FORBIDDEN');
    expect(w.db.audit().some((a) => a.action === 'denied:update-settings' && a.actor === DEV)).toBe(true);
    const s = await updateSettings(w.deps, await w.as(ADMIN), { csoAccountIds: [CSO, DEV, DEV], phiWarningsEnabled: false });
    expect(s.csoAccountIds).toEqual([CSO, DEV]);
    const ev = w.db.audit().find((a) => a.action === 'update-settings')!;
    expect(ev.diff.csoAccountIds).toEqual({ before: [CSO], after: [CSO, DEV] });
  });

  it('an admin can make themselves CSO; nobody else can', async () => {
    const w = world();
    w.jira.admins.add(ADMIN);
    expect(await code(makeMeCso(w.deps, await w.as(DEV)))).toBe('FORBIDDEN');
    expect((await makeMeCso(w.deps, await w.as(ADMIN))).csoAccountIds).toEqual([ADMIN]);
    expect((await w.as(ADMIN)).isCso).toBe(true);
  });

  it('a custom matrix is CSO-only, validated, and blocked once any hazard is approved', async () => {
    const w = await seededWorld();
    expect(await code(setCustomMatrix(w.deps, await w.as(ADMIN), allFour()))).toBe('FORBIDDEN');
    expect(await code(setCustomMatrix(w.deps, await w.as(CSO), { High: { Minor: 9 } }))).toBe('INVALID');
    const s = await setCustomMatrix(w.deps, await w.as(CSO), allFour());
    expect(s.customMatrix?.['Very low'].Minor).toBe(4);
    // Drafts are rated with the custom matrix.
    const h = await createHazard(w.deps, await w.as(DEV), { ...validHazard, initial: { consequence: 'Minor', likelihood: 'Very low' } });
    expect(h.initial?.rating).toBe(4);
    await transitionHazard(w.deps, await w.as(CSO), h.id, 'Open');
    expect(await code(setCustomMatrix(w.deps, await w.as(CSO), DEFAULT_MATRIX))).toBe('INVALID');
  });
});

describe('screening', () => {
  it('records the outcome, suggests library entries, and links a hazard created from one', async () => {
    const w = await seededWorld();
    const dev = await w.as(DEV);
    const blank = await submitScreening(w.deps, dev, 'WARD-1', {}, '   ');
    expect(blank.screening.rationale).toBeUndefined(); // blank rationale is stored as absent, not ''
    const none = await submitScreening(w.deps, dev, 'WARD-1', {}, 'Copy change only');
    expect(none.screening.outcome).toBe('No clinical impact identified');
    expect(none.suggestions).toEqual([]);

    const { screening, suggestions } = await submitScreening(w.deps, dev, 'WARD-1', { 'clinical-data-display': true }, 'Changes what the banner shows');
    expect(screening.outcome).toBe('Clinical impact possible');
    expect(suggestions[0].entry.id).toBe('LIB-DSP-01'); // category match plus "result", "banner", "cache" keywords

    const h = await createHazardFromLibrary(w.deps, dev, 'WARD-1', 'LIB-DSP-01', screening.id);
    // The same library entry can't be logged twice for one work item (double click or stale panel).
    expect(await code(createHazardFromLibrary(w.deps, dev, 'WARD-1', 'LIB-DSP-01', screening.id))).toBe('INVALID');
    expect(h).toMatchObject({ status: 'Draft', source: 'library', libraryId: 'LIB-DSP-01', issueKeys: ['WARD-1'] });
    const panel = await screeningPanel(w.deps, dev, 'WARD-1');
    expect(panel.latest?.hazardIds).toEqual([h.id]);
    // Hazard and screen update were one transaction.
    const created = w.db.commits.find((c) => c.puts.some((p) => p.entity === ENTITY.hazard && p.key === h.id))!;
    expect(created.puts.map((p) => p.entity)).toEqual([ENTITY.hazard, ENTITY.audit, ENTITY.screening, ENTITY.audit]);
  });

  it('stores a confirmed screening rationale with patient-like values removed', async () => {
    const w = await seededWorld();
    const dev = await w.as(DEV);
    const why = 'Bug seen for DOB 01/02/1960 on the banner';
    expect(await code(submitScreening(w.deps, dev, 'WARD-1', {}, why))).toBe('PHI_WARNING');
    const { screening } = await submitScreening(w.deps, dev, 'WARD-1', {}, why, true);
    expect(screening.rationale).toBe('Bug seen for [removed] on the banner');
    expect(JSON.stringify(w.db.audit())).not.toContain('1960');
  });

  it("a stale signature attempt fails instead of overwriting the signed record", async () => {
    const w = await seededWorld();
    const sc = await generateSafetyCase(w.deps, await w.as(DEV));
    const stale = (await w.db.getSafetyCase(sc.id))!;
    await signSafetyCase(w.deps, await w.as(CSO), sc.id);
    w.db.getSafetyCase = async () => stale;
    expect(await code(signSafetyCase(w.deps, await w.as(CSO), sc.id))).toBe('CONFLICT');
  });

  it("refuses work items from another project and ones the user can't see", async () => {
    const w = await seededWorld();
    expect(await code(submitScreening(w.deps, await w.as(DEV), 'OTHER-1', {}, ''))).toBe('INVALID');
    expect(await code(submitScreening(w.deps, await w.as(DEV), 'WARD-999', {}, ''))).toBe('NOT_FOUND');
  });
});

describe('safety case', () => {
  it('generates versions, stores a chunked snapshot, and only a CSO signs the latest; signed is final', async () => {
    const w = await seededWorld();
    const dev = await w.as(DEV);
    // Long text so the snapshot spans several chunks.
    for (let i = 0; i < 8; i++) await createHazard(w.deps, dev, { ...validHazard, cause: `Cause ${i} `.padEnd(1900, 'x'), effect: 'e'.repeat(1900), harm: 'h'.repeat(1900) });
    const v1 = await generateSafetyCase(w.deps, dev);
    const v2 = await generateSafetyCase(w.deps, dev);
    expect([v1.version, v2.version]).toEqual([1, 2]);
    expect(v2.chunkCount).toBeGreaterThan(1);
    const snap = await readSnapshot(w.deps, dev, v2.id);
    expect(snap.hazards).toHaveLength(8);
    expect(snap.markdown).toContain('Version 2');

    expect(await code(signSafetyCase(w.deps, dev, v2.id))).toBe('FORBIDDEN');
    expect(await code(signSafetyCase(w.deps, await w.as(CSO), v1.id))).toBe('INVALID'); // not the latest
    const signed = await signSafetyCase(w.deps, await w.as(CSO), v2.id);
    expect(signed).toMatchObject({ status: 'Signed', signedBy: CSO });
    expect(await code(signSafetyCase(w.deps, await w.as(CSO), v2.id))).toBe('INVALID');
    expect((await listSafetyCases(w.deps, dev)).map((s) => s.version)).toEqual([2, 1]);
    // People read names, not account IDs; the signature record is added to the frozen report once signed.
    expect(snap.markdown).toContain('by Dana Dev');
    const { safetyCaseMarkdown } = await import('../../src/services/safetyCases');
    const signedText = await safetyCaseMarkdown(w.deps, dev, v2.id);
    expect(signedText).toContain('Version 2 signed by Casey CSO, Clinical Safety Officer');
    expect(signedText.startsWith(snap.markdown)).toBe(true);
    expect(await safetyCaseMarkdown(w.deps, dev, v1.id)).not.toContain('Signature record');
  });
});

describe('sample project', () => {
  it('admin-only; creates 5 stories, makes the admin CSO, and seeds Draft, Open and Controlled hazards', async () => {
    const w = world();
    w.jira.admins.add(ADMIN);
    expect(await code(loadSampleProject(w.deps, await w.as(DEV)))).toBe('FORBIDDEN');
    const r = await loadSampleProject(w.deps, await w.as(ADMIN));
    expect(r.storyKeys).toHaveLength(5);
    expect(r.controlKeys).toHaveLength(1);
    const admin = await w.as(ADMIN);
    expect(admin.isCso).toBe(true);
    const list = await listHazards(w.deps, admin);
    expect(list.map((h) => [h.reference, h.status])).toEqual([
      ['HAZ-001', 'Draft'],
      ['HAZ-002', 'Open'],
      ['HAZ-003', 'Controlled'],
    ]);
    expect(list[2]).toMatchObject({ controls: r.controlKeys, residual: { rating: 2 } });
    expect(list.every((h) => h.initial)).toBe(true);
    expect(await code(loadSampleProject(w.deps, admin))).toBe('INVALID');
    // No sample text looks like patient data.
    const { detectPhiPatterns } = await import('../../src/domain/phiDetector');
    for (const k of r.storyKeys) {
      const s = w.jira.issues.get(k)!;
      expect(detectPhiPatterns(`${s.summary} ${s.description}`)).toEqual([]);
    }
  });
});
