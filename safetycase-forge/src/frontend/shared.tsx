// Shared UI Kit pieces for every SafetyCase screen.

import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import { Box, Button, Inline, Lozenge, Pressable, SectionMessage, Stack, Text, xcss } from '@forge/react';
import type { ClinicalRisk, Consequence, Likelihood, RiskMatrix } from '../domain/riskMatrix';
import type { Grid } from '../domain/heatGrid';
import type { Category, ClosedReason, HazardStatus, Settings } from '../domain/types';

export type Result<T> = { ok: true; data: T } | { ok: false; code: string; error: string; details?: unknown };

export async function call<T>(name: string, payload: Record<string, unknown> = {}): Promise<Result<T>> {
  try {
    return (await invoke(name, payload)) as Result<T>;
  } catch {
    return { ok: false, code: 'NETWORK', error: 'Could not reach SafetyCase. Check your connection and try again.' };
  }
}

export interface Bootstrap {
  projectKey: string;
  accountId: string;
  isCso: boolean;
  isAdmin: boolean;
  licence: { licensed: boolean; environment: string };
  settings: Settings;
  reference: {
    categories: { value: Category; label: string }[];
    consequences: Consequence[];
    likelihoods: Likelihood[];
    riskLabels: Record<ClinicalRisk, string>;
    matrix: RiskMatrix;
    questions: Record<Category, string>;
    libraryStatus: string;
  };
}

/** Loads data from a resolver and exposes a reload function. */
export function useResolver<T>(name: string, payload: Record<string, unknown> = {}, deps: unknown[] = []) {
  const [state, setState] = useState<{ loading: boolean; data?: T; error?: string }>({ loading: true });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const r = await call<T>(name, payload);
    setState(r.ok ? { loading: false, data: r.data } : { loading: false, error: r.error });
  }, [name, ...deps]);
  useEffect(() => {
    void load();
  }, [load]);
  return { ...state, reload: load };
}

export const NoPhiBanner = () => (
  <SectionMessage appearance="warning">
    <Text>Do not enter patient-identifiable information.</Text>
  </SectionMessage>
);

export const LicenceBanner = ({ licensed }: { licensed: boolean }) =>
  licensed ? null : (
    <SectionMessage appearance="error" title="Read-only">
      <Text>SafetyCase is read-only because this site has no active licence. Your data is kept and nothing is deleted.</Text>
    </SectionMessage>
  );

export const ErrorBox = ({ error }: { error?: string }) =>
  error ? (
    <SectionMessage appearance="error">
      <Text>{error}</Text>
    </SectionMessage>
  ) : null;

const STATUS_APPEARANCE: Record<HazardStatus, 'default' | 'inprogress' | 'moved' | 'success' | 'removed' | 'new'> = {
  Draft: 'new',
  Open: 'moved',
  Controlled: 'inprogress',
  Accepted: 'success',
  Closed: 'default',
};

/** A rejected Draft is stored as Closed with closedReason "rejected"; people should see "Rejected", not just "Closed". */
export const StatusLozenge = ({ status, closedReason }: { status: HazardStatus; closedReason?: ClosedReason }) =>
  status === 'Closed' && closedReason === 'rejected' ? (
    <Lozenge appearance="removed">Rejected</Lozenge>
  ) : (
    <Lozenge appearance={STATUS_APPEARANCE[status]}>{status}</Lozenge>
  );

const RISK_APPEARANCE: Record<ClinicalRisk, 'success' | 'new' | 'moved' | 'removed'> = {
  1: 'success',
  2: 'success',
  3: 'moved',
  4: 'removed',
  5: 'removed',
};

export const RiskLozenge = ({ rating }: { rating?: ClinicalRisk }) =>
  rating ? (
    <Lozenge appearance={RISK_APPEARANCE[rating]} isBold={rating >= 4}>
      {`Risk ${rating}`}
    </Lozenge>
  ) : (
    <Text>—</Text>
  );

const CELL_BG: Record<ClinicalRisk, string> = {
  1: 'color.background.accent.green.subtler',
  2: 'color.background.accent.lime.subtler',
  3: 'color.background.accent.yellow.subtler',
  4: 'color.background.accent.orange.subtler',
  5: 'color.background.accent.red.subtler',
};

const cellStyle = (rating: ClinicalRisk, selected: boolean) =>
  xcss({
    // xcss accepts design tokens as strings; the cast keeps the token table above in one place.
    backgroundColor: CELL_BG[rating] as 'color.background.accent.red.subtler',
    width: '88px',
    height: '40px',
    borderRadius: 'border.radius',
    borderWidth: selected ? 'border.width.outline' : 'border.width',
    borderStyle: 'solid',
    borderColor: selected ? 'color.border.focused' : 'color.border',
    paddingBlock: 'space.100',
    paddingInline: 'space.100',
  });

const labelCell = xcss({ width: '84px', paddingBlock: 'space.100' });
// Wide enough for "Considerable" and "Catastrophic" so the column labels don't run into each other.
const headCell = xcss({ width: '88px' });

/** A selected heat-grid cell, or the "Not yet rated" count under a grid. */
export type CellRef =
  | { grid: 'initial' | 'residual'; likelihood: Likelihood; consequence: Consequence; unrated?: undefined }
  | { grid: 'initial' | 'residual'; unrated: true; likelihood?: undefined; consequence?: undefined };

/** 5×5 heat grid (Requirement 3.4–3.5). Each cell shows a count; selecting a cell filters the list. */
export function HeatGrid(props: {
  title: string;
  which: 'initial' | 'residual';
  grid: Grid;
  matrix: RiskMatrix;
  consequences: Consequence[];
  likelihoods: Likelihood[];
  /** Active hazards with no rating for this grid; shown under it so new Drafts are never invisible. */
  unrated: number;
  selected?: CellRef;
  onSelect: (cell?: CellRef) => void;
}) {
  const rows = [...props.likelihoods].reverse();
  const unratedSelected = props.selected?.grid === props.which && props.selected.unrated === true;
  return (
    <Stack space="space.050">
      <Text weight="bold">{props.title}</Text>
      <Inline space="space.050">
        <Box xcss={labelCell}>
          <Text size="small">Likelihood ↓</Text>
        </Box>
        {props.consequences.map((c) => (
          <Box key={c} xcss={headCell}>
            <Text size="small">{c}</Text>
          </Box>
        ))}
      </Inline>
      {rows.map((l) => (
        <Inline key={l} space="space.050">
          <Box xcss={labelCell}>
            <Text size="small">{l}</Text>
          </Box>
          {props.consequences.map((c) => {
            const isSel = props.selected?.grid === props.which && !props.selected.unrated && props.selected.likelihood === l && props.selected.consequence === c;
            const count = props.grid[l][c];
            return (
              <Pressable
                key={c}
                xcss={cellStyle(props.matrix[l][c], isSel)}
                onClick={() => props.onSelect(isSel ? undefined : { grid: props.which, likelihood: l, consequence: c })}
              >
                <Text weight={count ? 'bold' : 'regular'}>{count ? String(count) : '·'}</Text>
              </Pressable>
            );
          })}
        </Inline>
      ))}
      <Inline>
        <Button
          appearance={unratedSelected ? 'primary' : 'subtle'}
          isDisabled={!props.unrated && !unratedSelected}
          onClick={() => props.onSelect(unratedSelected ? undefined : { grid: props.which, unrated: true })}
        >
          {`Not yet rated: ${props.unrated}`}
        </Button>
      </Inline>
    </Stack>
  );
}

/** Shows a PHI warning with a confirm button (Requirement 12.3). */
export function PhiConfirm(props: { message?: string; onConfirm: () => void; onCancel: () => void }) {
  if (!props.message) return null;
  return (
    <SectionMessage appearance="warning" title="Possible patient information">
      <Stack space="space.100">
        <Text>{props.message}</Text>
        <Inline space="space.100">
          <Button onClick={props.onCancel}>Edit text</Button>
          <Button appearance="warning" onClick={props.onConfirm}>
            Save with matches removed
          </Button>
        </Inline>
      </Stack>
    </SectionMessage>
  );
}

export const formatDate = (iso?: string) => (iso ? iso.slice(0, 16).replace('T', ' ') : '');
