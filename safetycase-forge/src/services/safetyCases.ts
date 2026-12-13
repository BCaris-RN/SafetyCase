// Safety case reports (Requirement 10). A generated report freezes the hazard log at that moment; a signed one never changes.

import { buildSafetyCaseMarkdown, openHighRisk, signatureBlock } from '../domain/report';
import type { Hazard, SafetyCaseRecord } from '../domain/types';
import type { Actor, Deps } from '../guards/context';
import { invalid, notFound } from '../guards/errors';
import { guardedWrite } from '../guards/guardedWrite';
import { ENTITY, MAX_TX_OPS, RAW, chunkKey, splitChunks } from '../storage/db';
import { byReference } from './hazards';

export interface SafetyCaseSnapshot {
  markdown: string;
  hazards: Hazard[];
}

/** Record and audit use 2 operations; the rest of the transaction holds snapshot chunks. */
const MAX_CHUNKS = MAX_TX_OPS - 2;

export async function listSafetyCases(deps: Deps, actor: Actor): Promise<SafetyCaseRecord[]> {
  return (await deps.db.listSafetyCases(actor.projectKey)).sort((a, b) => b.version - a.version);
}

export async function generateSafetyCase(deps: Deps, actor: Actor): Promise<SafetyCaseRecord> {
  const [hazards, existing, projectName, generatedByName] = await Promise.all([
    deps.db.listHazards(actor.projectKey),
    listSafetyCases(deps, actor),
    deps.jira.getProjectName(actor.projectKey),
    deps.jira.getUserDisplayName(actor.accountId),
  ]);
  hazards.sort(byReference);
  const version = (existing[0]?.version ?? 0) + 1;
  const generatedAt = deps.now();
  const markdown = buildSafetyCaseMarkdown({
    projectKey: actor.projectKey,
    projectName,
    version,
    generatedAt,
    generatedBy: generatedByName,
    hazards,
  });
  const snapshot: SafetyCaseSnapshot = { markdown, hazards };
  const id = deps.newId();
  const chunks = splitChunks(JSON.stringify(snapshot));
  if (chunks.length > MAX_CHUNKS) throw invalid('The hazard log is too large for one safety case snapshot in this version.');

  const record: SafetyCaseRecord = {
    id,
    projectKey: actor.projectKey,
    version,
    generatedAt,
    generatedBy: actor.accountId,
    status: 'Generated',
    chunkCount: chunks.length,
    hazardCount: hazards.length,
    openHighRiskCount: openHighRisk(hazards).length,
  };
  await guardedWrite(
    deps,
    actor,
    'contributor',
    'generate-safety-case',
    [{ put: { entity: ENTITY.safetyCase, key: id, value: record }, entityType: 'safety-case', action: 'generate' }],
    { raw: chunks.map((value, i) => ({ entity: RAW, key: chunkKey(id, i), value })) },
  );
  return record;
}

async function projectCase(deps: Deps, actor: Actor, id: unknown): Promise<SafetyCaseRecord> {
  if (typeof id !== 'string' || !id) throw invalid('A safety case ID is required.');
  const sc = await deps.db.getSafetyCase(id);
  if (!sc || sc.projectKey !== actor.projectKey) throw notFound('That safety case');
  return sc;
}

export async function readSnapshot(deps: Deps, actor: Actor, id: unknown): Promise<SafetyCaseSnapshot & { record: SafetyCaseRecord }> {
  const record = await projectCase(deps, actor, id);
  const parts = await Promise.all(Array.from({ length: record.chunkCount }, (_, i) => deps.db.getRaw(chunkKey(record.id, i))));
  if (parts.some((p) => p === undefined)) throw notFound('Part of that safety case snapshot');
  const snap = JSON.parse(parts.join('')) as SafetyCaseSnapshot;
  return { ...snap, record };
}

/** The report as people read and export it: the frozen snapshot, plus the signature record once signed. */
export async function safetyCaseMarkdown(deps: Deps, actor: Actor, id: unknown): Promise<string> {
  const { markdown, record } = await readSnapshot(deps, actor, id);
  if (record.status !== 'Signed' || !record.signedBy || !record.signedAt) return markdown;
  const name = await deps.jira.getUserDisplayName(record.signedBy);
  return markdown + signatureBlock(name, record.signedAt, record.version);
}

/** CSO-only. Signs the latest generated version; a signed report is final (Requirement 10.4). */
export async function signSafetyCase(deps: Deps, actor: Actor, id: unknown): Promise<SafetyCaseRecord> {
  const record = await projectCase(deps, actor, id);
  if (record.status === 'Signed') throw invalid('This safety case is already signed and can no longer change.');
  const latest = (await listSafetyCases(deps, actor))[0];
  if (latest && latest.id !== record.id) throw invalid(`Version ${latest.version} is newer. Sign the latest version.`);
  const next: SafetyCaseRecord = { ...record, status: 'Signed', signedBy: actor.accountId, signedAt: deps.now() };
  await guardedWrite(deps, actor, 'cso', 'sign-safety-case', [
    { put: { entity: ENTITY.safetyCase, key: record.id, value: next }, before: record, entityType: 'safety-case', action: 'sign' },
  ]);
  return next;
}
