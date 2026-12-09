// Safety case report (Requirement 10). Pure: builds Markdown from a hazard snapshot.

import { CONSEQUENCES, LIKELIHOODS, RISK_LABELS } from './riskMatrix';
import { heatGrid, unratedCount, type Grid } from './heatGrid';
import { CATEGORY_LABELS, HAZARD_STATUSES, type Hazard } from './types';

export interface ReportInput {
  projectKey: string;
  projectName: string;
  version: number;
  generatedAt: string; // ISO
  generatedBy: string; // display name or account ID
  hazards: readonly Hazard[];
}

const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const rating = (h: Hazard, w: 'initial' | 'residual') =>
  h[w] ? `${h[w]!.rating} (${h[w]!.consequence} × ${h[w]!.likelihood})` : '—';

function gridTable(title: string, grid: Grid, unrated: number): string {
  const header = `| Likelihood ↓ / Consequence → | ${CONSEQUENCES.join(' | ')} |`;
  const sep = `| --- |${CONSEQUENCES.map(() => ' --- |').join('')}`;
  const rows = [...LIKELIHOODS].reverse().map((l) => `| ${l} | ${CONSEQUENCES.map((c) => grid[l][c]).join(' | ')} |`);
  return [`### ${title}`, '', header, sep, ...rows, '', `Not yet rated: ${unrated}`].join('\n');
}

export function openHighRisk(hazards: readonly Hazard[]): Hazard[] {
  return hazards.filter((h) => h.status !== 'Closed' && (h.residual ?? h.initial)?.rating !== undefined && ((h.residual ?? h.initial)!.rating >= 4));
}

export function buildSafetyCaseMarkdown(input: ReportInput): string {
  const { hazards } = input;
  const live = hazards.filter((h) => h.status !== 'Closed');
  const byStatus = HAZARD_STATUSES.map((s) => `| ${s} | ${hazards.filter((h) => h.status === s).length} |`);
  const high = openHighRisk(hazards);
  const sorted = [...hazards].sort((a, b) => a.reference.localeCompare(b.reference));

  return [
    `# Clinical Safety Case Report — ${esc(input.projectName)} (${input.projectKey})`,
    '',
    `Version ${input.version} · generated ${input.generatedAt.slice(0, 10)} by ${esc(input.generatedBy)}`,
    '',
    '> This report supports the Clinical Safety Officer\'s DCB0129 process. It is not a certification, and it is only as complete as the hazard log it was generated from.',
    '',
    '## Summary',
    '',
    `${live.length} active hazards; ${high.length} rated 4 or 5 after controls.`,
    '',
    '| Status | Hazards |',
    '| --- | --- |',
    ...byStatus,
    '',
    '## Risk distribution',
    '',
    gridTable('Initial risk', heatGrid(hazards, 'initial'), unratedCount(hazards, 'initial')),
    '',
    gridTable('Residual risk', heatGrid(hazards, 'residual'), unratedCount(hazards, 'residual')),
    '',
    '## Open hazards rated 4 or 5',
    '',
    high.length
      ? high.map((h) => `- **${h.reference}** ${esc(h.title)}: ${rating(h, h.residual ? 'residual' : 'initial')}, ${RISK_LABELS[(h.residual ?? h.initial)!.rating]}`).join('\n')
      : 'None.',
    '',
    '## Hazard log',
    '',
    '| Ref | Hazard | Category | Status | Initial | Residual | Controls | Linked work |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...sorted.map(
      (h) =>
        `| ${h.reference} | ${esc(h.title)} | ${CATEGORY_LABELS[h.category]} | ${h.status}${h.closedReason ? ` (${h.closedReason})` : ''} | ${rating(h, 'initial')} | ${rating(h, 'residual')} | ${h.controls.join(', ') || '—'} | ${h.issueKeys.join(', ') || '—'} |`,
    ),
    '',
    '## Hazard details',
    '',
    ...sorted.flatMap((h) => [
      `### ${h.reference} ${esc(h.title)}`,
      '',
      `- **Cause:** ${esc(h.cause)}`,
      `- **Effect:** ${esc(h.effect)}`,
      `- **Harm:** ${esc(h.harm)}`,
      `- **Status:** ${h.status}${h.approvedAt ? ` (approved ${h.approvedAt.slice(0, 10)})` : ''}`,
      '',
    ]),
    '## Sign-off',
    '',
    'This version is signed in SafetyCase by a Clinical Safety Officer for this project. The signature record follows when it is signed.',
    '',
  ].join('\n');
}

/** Appended when a signed report is viewed or exported. The stored snapshot itself never changes. */
export function signatureBlock(signedByName: string, signedAt: string, version: number): string {
  return ['', '## Signature record', '', `Version ${version} signed by ${esc(signedByName)}, Clinical Safety Officer, on ${signedAt.slice(0, 10)}.`, ''].join('\n');
}
