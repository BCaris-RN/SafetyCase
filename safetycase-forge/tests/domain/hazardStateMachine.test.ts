import { describe, expect, it } from 'vitest';
import { checkAddControl, checkFieldEdit, checkTransition, missingFields } from '../../src/domain/hazardStateMachine';
import { hazard } from '../fixtures';

const initial = { consequence: 'Major', likelihood: 'High', rating: 4 } as const;
const residual = { consequence: 'Major', likelihood: 'Very low', rating: 2 } as const;

describe('checkTransition', () => {
  it('only a CSO can approve a Draft, and only when complete and rated', () => {
    const h = hazard({ initial });
    expect(checkTransition(h, 'Open', 'Contributor').ok).toBe(false);
    expect(checkTransition(h, 'Open', 'Admin').ok).toBe(false);
    expect(checkTransition(h, 'Open', 'CSO').ok).toBe(true);
    expect(checkTransition(hazard(), 'Open', 'CSO').ok).toBe(false); // not rated
    expect(checkTransition(hazard({ initial, cause: ' ' }), 'Open', 'CSO').ok).toBe(false);
  });

  it('Controlled needs a control and a residual rating', () => {
    const open = hazard({ status: 'Open', initial });
    expect(checkTransition(open, 'Controlled', 'Contributor').ok).toBe(false);
    expect(checkTransition({ ...open, controls: ['WARD-9'] }, 'Controlled', 'Contributor').ok).toBe(false);
    expect(checkTransition({ ...open, controls: ['WARD-9'], residual }, 'Controlled', 'Contributor').ok).toBe(true);
  });

  it('only a CSO accepts residual risk', () => {
    const c = hazard({ status: 'Controlled', initial, residual, controls: ['WARD-9'] });
    expect(checkTransition(c, 'Accepted', 'Contributor').ok).toBe(false);
    expect(checkTransition(c, 'Accepted', 'CSO').ok).toBe(true);
    expect(checkTransition(hazard({ status: 'Open', initial }), 'Accepted', 'CSO').ok).toBe(false);
  });

  it('only a CSO can reopen an Accepted hazard', () => {
    const a = hazard({ status: 'Accepted', initial, residual, controls: ['WARD-9'] });
    expect(checkTransition(a, 'Controlled', 'Contributor').ok).toBe(false);
    expect(checkTransition(a, 'Controlled', 'CSO').ok).toBe(true);
  });

  it('rejection is Closed, CSO only, and Closed is final', () => {
    expect(checkTransition(hazard(), 'Closed', 'Contributor').ok).toBe(false);
    expect(checkTransition(hazard(), 'Closed', 'CSO').ok).toBe(true);
    const closed = hazard({ status: 'Closed', closedReason: 'rejected' });
    expect(checkTransition(closed, 'Open', 'CSO').ok).toBe(false);
  });

  it('nothing returns to Draft and no-op moves are refused', () => {
    expect(checkTransition(hazard({ status: 'Open', initial }), 'Draft', 'CSO').ok).toBe(false);
    expect(checkTransition(hazard(), 'Draft', 'CSO').ok).toBe(false);
  });
});

describe('checkFieldEdit', () => {
  it('contributors edit Drafts only; CSOs edit until Closed', () => {
    expect(checkFieldEdit(hazard(), 'Contributor').ok).toBe(true);
    for (const status of ['Open', 'Controlled', 'Accepted'] as const) {
      expect(checkFieldEdit(hazard({ status }), 'Contributor').ok).toBe(false);
      expect(checkFieldEdit(hazard({ status }), 'CSO').ok).toBe(true);
    }
    expect(checkFieldEdit(hazard({ status: 'Closed' }), 'CSO').ok).toBe(false);
  });
});

describe('checkAddControl and missingFields', () => {
  it('controls can be added until Accepted', () => {
    expect(checkAddControl(hazard({ status: 'Open' })).ok).toBe(true);
    expect(checkAddControl(hazard({ status: 'Accepted' })).ok).toBe(false);
  });
  it('names missing required fields', () => {
    expect(missingFields({ title: 'x', cause: '', effect: ' ', harm: 'y' })).toEqual(['cause', 'effect']);
  });
});
