import { describe, expect, it } from 'vitest';
import { fieldDiff, hasChanges } from '../../src/domain/diff';
import { heatGrid, unratedCount } from '../../src/domain/heatGrid';
import { matchLibrary } from '../../src/domain/libraryMatcher';
import { detectPhiInFields, detectPhiPatterns, redactPhi } from '../../src/domain/phiDetector';
import { buildSafetyCaseMarkdown, openHighRisk } from '../../src/domain/report';
import { emptyAnswers, normalizeAnswers, screeningOutcome, yesCategories } from '../../src/domain/screening';
import { hazard, library } from '../fixtures';

describe('matchLibrary', () => {
  it('ranks category matches first, then keyword hits, with stable ties', () => {
    const r = matchLibrary(library, { categories: ['patient-identification'], text: 'show latest result on patient banner' });
    expect(r.map((m) => m.entry.id)).toEqual(['LIB-PID-01', 'LIB-DSP-01']);
  });
  it('matches multi-word keywords as phrases', () => {
    const r = matchLibrary(library, { text: 'route the critical result to the ward' });
    expect(r.map((m) => m.entry.id)).toContain('LIB-ALT-01');
  });
  it('returns nothing for empty input and respects the limit', () => {
    expect(matchLibrary(library, {})).toEqual([]);
    expect(matchLibrary(library, { categories: ['clinical-data-display', 'patient-identification', 'alerts-notifications'], limit: 2 })).toHaveLength(2);
  });
});

describe('detectPhiPatterns', () => {
  it('finds kinds, never values', () => {
    const kinds = detectPhiPatterns('Patient MRN: AB12345, DOB 01/02/1960, NHS 943 476 5919');
    expect(kinds).toEqual(expect.arrayContaining(['mrn', 'date-of-birth', 'nhs-number']));
    expect(JSON.stringify(kinds)).not.toContain('AB12345');
  });
  it('stays quiet on ordinary hazard text', () => {
    expect(detectPhiPatterns('Result shown without its time; sprint 12 release on 2026-12-20')).toEqual([]);
    expect(detectPhiInFields({ title: 'Stale potassium value', count: 3 })).toEqual({});
  });
  it('redacts every match and leaves other text alone', () => {
    expect(redactPhi('MRN: AB12345 and NHS 943 476 5919, then 943 476 5918')).toBe('[removed] and NHS [removed], then [removed]');
    expect(redactPhi('Stale potassium value')).toBe('Stale potassium value');
    expect(detectPhiPatterns(redactPhi('email a.b@example.com'))).toEqual([]);
  });

  it('reports per field', () => {
    expect(detectPhiInFields({ cause: 'email me at a.b@example.com' })).toEqual({ cause: ['email'] });
  });
});

describe('screening', () => {
  it('all No means no clinical impact; any Yes means possible', () => {
    expect(screeningOutcome(emptyAnswers())).toBe('No clinical impact identified');
    const a = normalizeAnswers({ 'clinical-data-display': true, junk: true });
    expect(screeningOutcome(a)).toBe('Clinical impact possible');
    expect(yesCategories(a)).toEqual(['clinical-data-display']);
  });
  it('treats anything but literal true as No', () => {
    expect(yesCategories(normalizeAnswers({ 'orders-medication': 'yes' }))).toEqual([]);
  });
});

describe('fieldDiff', () => {
  it('records before and after for changed fields only, ignoring updatedAt', () => {
    const d = fieldDiff({ a: 1, b: [1], updatedAt: 'x' }, { a: 1, b: [2], c: 'new', updatedAt: 'y' });
    expect(d).toEqual({ b: { before: [1], after: [2] }, c: { before: null, after: 'new' } });
    expect(hasChanges(fieldDiff({ a: 1 }, { a: 1 }))).toBe(false);
  });
});

describe('heatGrid and report', () => {
  const hz = [
    hazard({ status: 'Open', initial: { consequence: 'Major', likelihood: 'High', rating: 4 } }),
    hazard({ id: 'h2', reference: 'HAZ-002', status: 'Controlled', initial: { consequence: 'Major', likelihood: 'High', rating: 4 }, residual: { consequence: 'Major', likelihood: 'Very low', rating: 2 }, controls: ['WARD-9'] }),
    hazard({ id: 'h3', reference: 'HAZ-003', status: 'Closed', closedReason: 'rejected', initial: { consequence: 'Minor', likelihood: 'Low', rating: 1 } }),
  ];
  it('counts active hazards per cell', () => {
    expect(heatGrid(hz, 'initial').High.Major).toBe(2);
    expect(heatGrid(hz, 'initial').Low.Minor).toBe(0); // closed excluded
    expect(heatGrid(hz, 'residual')['Very low'].Major).toBe(1);
  });
  it('counts active hazards that have no rating yet', () => {
    expect(unratedCount(hz, 'initial')).toBe(0);
    expect(unratedCount(hz, 'residual')).toBe(1); // HAZ-001 is Open with no residual; closed HAZ-003 is excluded
    expect(unratedCount([...hz, hazard({ id: 'h4', reference: 'HAZ-004' })], 'initial')).toBe(1);
  });

  it('flags hazards still rated 4 or 5', () => {
    expect(openHighRisk(hz).map((h) => h.reference)).toEqual(['HAZ-001']);
  });
  it('builds a report with summary, grids, log and sign-off', () => {
    const md = buildSafetyCaseMarkdown({ projectKey: 'WARD', projectName: 'Ward | Results', version: 2, generatedAt: '2026-12-08T10:00:00Z', generatedBy: 'CSO', hazards: hz });
    expect(md).toContain('Clinical Safety Case Report — Ward \\| Results (WARD)');
    expect(md).toContain('Version 2');
    expect(md).toContain('not a certification');
    expect(md).toContain('| HAZ-002 |');
    expect(md).toContain('Closed (rejected)');
    expect(md).toContain('## Sign-off');
    expect(md).toContain('Not yet rated: 1');
  });
});
