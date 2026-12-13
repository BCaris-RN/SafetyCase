// Hazard lifecycle rules (Requirements 1, 6, 7). Pure.
// The state machine decides whether a change is valid; guards decide who may attempt it. Both must pass.

import type { Hazard, HazardStatus, Role } from './types';

export type Decision = { ok: true } | { ok: false; reason: string };

const ok: Decision = { ok: true };
const no = (reason: string): Decision => ({ ok: false, reason });

const isCso = (role: Role) => role === 'CSO';

export const REQUIRED_FIELDS = ['title', 'cause', 'effect', 'harm'] as const;

export function missingFields(h: Partial<Pick<Hazard, (typeof REQUIRED_FIELDS)[number]>>): string[] {
  return REQUIRED_FIELDS.filter((f) => !h[f] || !String(h[f]).trim());
}

/** Whether `role` may move `hazard` to `to`. Rejection of a Draft is Closed with closedReason "rejected". */
export function checkTransition(hazard: Hazard, to: HazardStatus, role: Role): Decision {
  const from = hazard.status;
  if (from === to) return no(`Hazard is already ${to}.`);
  if (from === 'Closed') return no('Closed hazards are final in this version.');

  switch (to) {
    case 'Open': {
      if (from !== 'Draft') return no('Only a Draft hazard can be opened.');
      if (!isCso(role)) return no('Only a Clinical Safety Officer can approve a Draft hazard.');
      const missing = missingFields(hazard);
      if (missing.length) return no(`Fill in: ${missing.join(', ')}.`);
      if (!hazard.initial) return no('Set the initial consequence and likelihood first.');
      return ok;
    }
    case 'Controlled': {
      if (from !== 'Open' && from !== 'Accepted') return no('Only an Open hazard can move to Controlled.');
      if (from === 'Accepted' && !isCso(role)) return no('Only a Clinical Safety Officer can reopen an Accepted hazard.');
      if (!hazard.controls.length) return no('Add at least one control first.');
      if (!hazard.residual) return no('Set the residual consequence and likelihood first.');
      return ok;
    }
    case 'Accepted': {
      if (from !== 'Controlled') return no('Only a Controlled hazard can be accepted.');
      if (!isCso(role)) return no('Only a Clinical Safety Officer can accept residual risk.');
      return ok;
    }
    case 'Closed':
      if (!isCso(role)) return no('Only a Clinical Safety Officer can close or reject a hazard.');
      return ok;
    case 'Draft':
      return no('A hazard cannot return to Draft.');
    default:
      return no('Unknown status.');
  }
}

/** Contributors edit Draft hazards only. Any field change after approval is CSO-only (Req 7.2–7.3). */
export function checkFieldEdit(hazard: Hazard, role: Role): Decision {
  if (hazard.status === 'Closed') return no('Closed hazards cannot be edited.');
  if (hazard.status === 'Draft') return ok;
  return isCso(role) ? ok : no('Only a Clinical Safety Officer can change a hazard after it is approved.');
}

/** Adding a control is allowed on Open or Controlled hazards for any role with project access. */
export function checkAddControl(hazard: Hazard): Decision {
  if (hazard.status === 'Open' || hazard.status === 'Controlled' || hazard.status === 'Draft') return ok;
  return no(`Controls can't be added to a ${hazard.status} hazard.`);
}
