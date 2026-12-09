// Hazard operations (Requirements 1, 2, 6, 7, 8). Every write goes through guardedWrite.

import { checkAddControl, checkFieldEdit, checkTransition, missingFields } from '../domain/hazardStateMachine';
import { detectPhiInFields } from '../domain/phiDetector';
import { computeClinicalRisk, DEFAULT_MATRIX, type Consequence, type Likelihood } from '../domain/riskMatrix';
import type { AuditEvent, Category, ClosedReason, Hazard, HazardSource, HazardStatus, RiskRating, Settings } from '../domain/types';
import { HAZARD_STATUSES } from '../domain/types';
import { authorize, type Requirement } from '../guards/authorize';
import { assertIssueKey, roleOf, type Actor, type Deps } from '../guards/context';
import { AppError, invalid, notFound } from '../guards/errors';
import { guardedWrite, type Change } from '../guards/guardedWrite';
import { JiraError } from '../integrations/jira';
import { ConflictError, ENTITY } from '../storage/db';
import { LIMITS, category, issueKeyList, optionalRatingInput, optionalText, phiCheck, requiredText } from './validate';

export interface HazardDraftInput {
  title: string;
  cause: string;
  effect: string;
  harm: string;
  category: Category;
  owner?: string;
  issueKeys?: string[];
  libraryId?: string;
  rationale?: string;
  suggestedInitial?: { consequence: Consequence; likelihood: Likelihood };
  initial?: { consequence: Consequence; likelihood: Likelihood };
  /** Sample data only: the status to seed. Normal creation is always Draft. */
  seedStatus?: HazardStatus;
  controls?: string[];
  residual?: { consequence: Consequence; likelihood: Likelihood };
}

export const formatReference = (n: number) => `HAZ-${String(n).padStart(3, '0')}`;
export const referenceNumber = (ref: string) => Number(ref.replace(/^HAZ-/, '')) || 0;
export const byReference = (a: Hazard, b: Hazard) => referenceNumber(a.reference) - referenceNumber(b.reference);

export const matrixFor = (settings: Settings) => settings.customMatrix ?? DEFAULT_MATRIX;

export function rate(settings: Settings, input: { consequence: Consequence; likelihood: Likelihood }): RiskRating {
  return { ...input, rating: computeClinicalRisk(input.consequence, input.likelihood, matrixFor(settings)) };
}

/** Validates raw input from the UI for a new hazard. */
export function parseDraftInput(raw: unknown): HazardDraftInput {
  const r = (raw ?? {}) as Record<string, unknown>;
  const input: HazardDraftInput = {
    title: requiredText(r.title, 'Title', LIMITS.title),
    cause: requiredText(r.cause, 'Cause'),
    effect: requiredText(r.effect, 'Effect'),
    harm: requiredText(r.harm, 'Harm'),
    category: category(r.category),
    issueKeys: issueKeyList(r.issueKeys),
    initial: optionalRatingInput(r.initial, 'Initial risk'),
    rationale: optionalText(r.rationale, 'Rationale'),
  };
  const missing = missingFields(input);
  if (missing.length) throw invalid(`Fill in: ${missing.join(', ')}.`, { missing });
  return input;
}

async function projectHazard(deps: Deps, actor: Actor, id: unknown): Promise<Hazard> {
  if (typeof id !== 'string' || !id) throw invalid('A hazard ID is required.');
  const h = await deps.db.getHazard(id);
  if (!h || h.projectKey !== actor.projectKey) throw notFound('That hazard');
  return h;
}

const MAX_ATTEMPTS = 8;

/**
 * Creates hazards with project-unique references in one transaction. The reference counter is claimed with a
 * condition on its current value, so two concurrent creates can't get the same HAZ number: the loser retries.
 */
export async function createHazards(
  deps: Deps,
  actor: Actor,
  inputs: HazardDraftInput[],
  source: HazardSource,
  options: { requirement?: Requirement; op?: string; alsoChange?: (created: Hazard[]) => Change[] | Promise<Change[]> } = {},
): Promise<Hazard[]> {
  if (!inputs.length) return [];
  if (inputs.length > 10) throw invalid('Create at most 10 hazards at a time.');
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const current = await deps.db.readCounter(actor.projectKey);
    const now = deps.now();
    const created: Hazard[] = inputs.map((input, i) => {
      const status = input.seedStatus ?? 'Draft';
      const h: Hazard = {
        id: deps.newId(),
        projectKey: actor.projectKey,
        reference: formatReference(current + i + 1),
        title: input.title,
        cause: input.cause,
        effect: input.effect,
        harm: input.harm,
        category: input.category,
        owner: input.owner ?? actor.accountId,
        status,
        source,
        issueKeys: input.issueKeys ?? [],
        controls: input.controls ?? [],
        initial: input.initial ? rate(actor.settings, input.initial) : undefined,
        residual: input.residual ? rate(actor.settings, input.residual) : undefined,
        suggestedInitial: input.suggestedInitial,
        rationale: input.rationale,
        libraryId: input.libraryId,
        createdBy: actor.accountId,
        createdAt: now,
        updatedAt: now,
        ...(status !== 'Draft' ? { approvedBy: actor.accountId, approvedAt: now } : {}),
      };
      return h;
    });
    const changes: Change[] = created.map((h) => ({
      put: { entity: ENTITY.hazard, key: h.id, value: h },
      entityType: 'hazard',
      action: options.op ?? `create:${source}`,
    }));
    changes.push(...((await options.alsoChange?.(created)) ?? []));
    try {
      await guardedWrite(deps, actor, options.requirement ?? 'contributor', options.op ?? 'create-hazard', changes, {
        counter: { projectKey: actor.projectKey, expected: current, next: current + inputs.length },
      });
      return created;
    } catch (e) {
      if (e instanceof ConflictError && attempt < MAX_ATTEMPTS - 1) continue;
      if (e instanceof ConflictError) throw new AppError('CONFLICT', 'Could not number the new hazard because others were saving at the same time. Try again.');
      throw e;
    }
  }
  throw new AppError('CONFLICT', 'Could not number the new hazard. Try again.');
}

export async function createHazard(deps: Deps, actor: Actor, raw: unknown, acknowledgePhi = false): Promise<Hazard> {
  const parsed = parseDraftInput(raw);
  const text = phiCheck(actor.settings, { title: parsed.title, cause: parsed.cause, effect: parsed.effect, harm: parsed.harm, rationale: parsed.rationale }, acknowledgePhi);
  const input: HazardDraftInput = { ...parsed, ...text, seedStatus: undefined };
  const [h] = await createHazards(deps, actor, [input], 'manual');
  return h;
}

/** Field edits. Contributors edit Drafts only; after approval any change is CSO-only (Requirement 7). */
export async function updateHazard(deps: Deps, actor: Actor, id: unknown, rawPatch: unknown, acknowledgePhi = false): Promise<Hazard> {
  const hazard = await projectHazard(deps, actor, id);
  if (hazard.status === 'Closed') throw invalid('Closed hazards cannot be edited.');
  const requirement: Requirement = hazard.status === 'Draft' ? 'contributor' : 'cso';
  await authorize(deps, actor, requirement, 'edit-hazard', hazard.id);
  const edit = checkFieldEdit(hazard, roleOf(actor));
  if (!edit.ok) throw invalid(edit.reason);

  const p = (rawPatch ?? {}) as Record<string, unknown>;
  const next: Hazard = { ...hazard };
  const text = (k: 'title' | 'cause' | 'effect' | 'harm' | 'rationale', label: string, max?: number) => {
    if (k in p) {
      const v = optionalText(p[k], label, max) ?? '';
      if (k === 'rationale') next.rationale = v || undefined;
      else next[k] = v;
    }
  };
  text('title', 'Title', LIMITS.title);
  text('cause', 'Cause');
  text('effect', 'Effect');
  text('harm', 'Harm');
  text('rationale', 'Rationale');
  if ('category' in p) next.category = category(p.category);
  if ('issueKeys' in p) next.issueKeys = issueKeyList(p.issueKeys);
  if ('owner' in p) {
    if (typeof p.owner !== 'string' || !p.owner) throw invalid('Owner must be a user.');
    next.owner = p.owner;
  }
  if ('initial' in p) next.initial = p.initial === null ? undefined : rate(actor.settings, optionalRatingInput(p.initial, 'Initial risk')!);
  if ('residual' in p) next.residual = p.residual === null ? undefined : rate(actor.settings, optionalRatingInput(p.residual, 'Residual risk')!);

  const missing = missingFields(next);
  if (missing.length) throw invalid(`Fill in: ${missing.join(', ')}.`, { missing });
  Object.assign(next, phiCheck(actor.settings, { title: next.title, cause: next.cause, effect: next.effect, harm: next.harm, rationale: next.rationale }, acknowledgePhi));

  next.updatedAt = deps.now();
  await guardedWrite(deps, actor, requirement, 'edit-hazard', [
    { put: { entity: ENTITY.hazard, key: hazard.id, value: next }, before: hazard, entityType: 'hazard', action: 'update' },
  ]);
  return next;
}

const CLOSED_REASONS: ClosedReason[] = ['resolved', 'not-applicable'];

export function transitionRequirement(from: HazardStatus, to: HazardStatus): Requirement {
  if (to === 'Open' || to === 'Accepted' || to === 'Closed') return 'cso';
  if (to === 'Controlled' && from === 'Accepted') return 'cso';
  return 'contributor';
}

export async function transitionHazard(deps: Deps, actor: Actor, id: unknown, rawTo: unknown, rawReason?: unknown): Promise<Hazard> {
  const hazard = await projectHazard(deps, actor, id);
  if (typeof rawTo !== 'string' || !(HAZARD_STATUSES as readonly string[]).includes(rawTo)) throw invalid('Unknown status.');
  const to = rawTo as HazardStatus;
  const requirement = transitionRequirement(hazard.status, to);
  await authorize(deps, actor, requirement, `transition:${to}`, hazard.id);
  const decision = checkTransition(hazard, to, roleOf(actor));
  if (!decision.ok) throw invalid(decision.reason);

  const now = deps.now();
  const next: Hazard = { ...hazard, status: to, updatedAt: now };
  if (to === 'Open') {
    next.approvedBy = actor.accountId;
    next.approvedAt = now;
  }
  if (to === 'Closed') {
    if (hazard.status === 'Draft') next.closedReason = 'rejected';
    else {
      const reason = (rawReason ?? 'resolved') as ClosedReason;
      if (!CLOSED_REASONS.includes(reason)) throw invalid('Closing reason must be resolved or not-applicable.');
      next.closedReason = reason;
    }
  }
  const action = to === 'Closed' && hazard.status === 'Draft' ? 'reject' : `transition:${hazard.status}->${to}`;
  await guardedWrite(deps, actor, requirement, `transition:${to}`, [
    { put: { entity: ENTITY.hazard, key: hazard.id, value: next }, before: hazard, entityType: 'hazard', action },
  ]);
  return next;
}

/** Adds a control: creates a Jira Task as the user (or uses an existing work item) and records its key (Requirement 6). */
export async function addControl(deps: Deps, actor: Actor, id: unknown, raw: unknown): Promise<Hazard> {
  const hazard = await projectHazard(deps, actor, id);
  const can = checkAddControl(hazard);
  if (!can.ok) throw invalid(can.reason);
  const r = (raw ?? {}) as { summary?: unknown; issueKey?: unknown };

  let key: string;
  try {
    if (r.issueKey !== undefined) {
      key = assertIssueKey(r.issueKey);
      const exists = await deps.jira.getIssue(key);
      if (!exists) throw notFound(`Work item ${key}`);
    } else {
      const summary = requiredText(r.summary, 'Control summary', LIMITS.title);
      if (!summary) throw invalid('Describe the control.');
      const phi = detectPhiInFields({ summary });
      if (Object.keys(phi).length) throw invalid('The control summary looks like it may contain patient-identifiable information. Remove it.');
      key = await deps.jira.createIssue(
        actor.projectKey,
        `[${hazard.reference}] ${summary}`,
        `Control for clinical safety hazard ${hazard.reference}: ${hazard.title}.\n\nTracked in the SafetyCase Hazard Log.`,
        ['Task'],
      );
      for (const story of hazard.issueKeys.slice(0, 3)) await deps.jira.linkIssues(key, story);
    }
  } catch (e) {
    if (e instanceof JiraError) throw new AppError('JIRA', e.message);
    throw e;
  }
  if (hazard.controls.includes(key)) return hazard;
  const next: Hazard = { ...hazard, controls: [...hazard.controls, key], updatedAt: deps.now() };
  await guardedWrite(deps, actor, 'contributor', 'add-control', [
    { put: { entity: ENTITY.hazard, key: hazard.id, value: next }, before: hazard, entityType: 'hazard', action: 'add-control' },
  ]);
  return next;
}

export interface HazardFilter {
  status?: HazardStatus;
  category?: Category;
  residualRating?: number;
}

export async function listHazards(deps: Deps, actor: Actor, filter: HazardFilter = {}): Promise<Hazard[]> {
  const all = (await deps.db.listHazards(actor.projectKey)).sort(byReference);
  return all.filter(
    (h) =>
      (!filter.status || h.status === filter.status) &&
      (!filter.category || h.category === filter.category) &&
      (!filter.residualRating || h.residual?.rating === filter.residualRating),
  );
}

export async function hazardsForIssue(deps: Deps, actor: Actor, issueKey: string): Promise<Hazard[]> {
  return (await listHazards(deps, actor)).filter((h) => h.issueKeys.includes(issueKey) || h.controls.includes(issueKey));
}

export async function hazardDetail(deps: Deps, actor: Actor, id: unknown): Promise<{ hazard: Hazard; audit: AuditEvent[] }> {
  const hazard = await projectHazard(deps, actor, id);
  const audit = (await deps.db.listAudit(hazard.id)).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return { hazard, audit };
}
