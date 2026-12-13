// Jira project page "Hazard Log" (Requirements 3, 10, 11).

import React, { useMemo, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  CodeBlock,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Select,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  User,
  xcss,
} from '@forge/react';
import type { Grid } from '../domain/heatGrid';
import type { AuditEvent, Category, Hazard, HazardStatus, SafetyCaseRecord } from '../domain/types';
import { HazardDetailModal, NewHazardModal } from './hazardForms';
import {
  call,
  ErrorBox,
  formatDate,
  HeatGrid,
  LicenceBanner,
  NoPhiBanner,
  RiskLozenge,
  StatusLozenge,
  useResolver,
  type Bootstrap,
  type CellRef,
} from './shared';

interface LogData {
  hazards: Hazard[];
  grids: { initial: Grid; residual: Grid };
  unrated: { initial: number; residual: number };
}

const filterBox = xcss({ width: '180px' });
const wideFilterBox = xcss({ width: '280px' });

const STATUSES: HazardStatus[] = ['Draft', 'Open', 'Controlled', 'Accepted', 'Closed'];
const opt = (v: string) => ({ label: v, value: v });

function Onboarding({ boot, onDone }: { boot: Bootstrap; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (name: string) => {
    setBusy(true);
    setError(undefined);
    const r = await call(name);
    setBusy(false);
    if (r.ok) onDone();
    else setError(r.error);
  };
  return (
    <Stack space="space.200">
      <ErrorBox error={error} />
      <EmptyState
        header="Start this project's hazard log"
        description={
          boot.isAdmin
            ? 'Load a fictional "Ward Results" sample to see SafetyCase working in a minute, or make yourself the Clinical Safety Officer and start from scratch.'
            : 'Ask a Jira admin for this project to load the sample project or set a Clinical Safety Officer in SafetyCase settings.'
        }
        primaryAction={
          <Button appearance="primary" isDisabled={!boot.isAdmin || busy || !boot.licence.licensed} onClick={() => void run('loadSampleProject')}>
            Load sample project
          </Button>
        }
        secondaryAction={
          <Button isDisabled={!boot.isAdmin || busy || !boot.licence.licensed} onClick={() => void run('makeMeCso')}>
            Make me the CSO for this project
          </Button>
        }
      />
      {busy ? <Spinner label="Working" /> : null}
    </Stack>
  );
}

function HazardsTab({ boot, data, reload }: { boot: Bootstrap; data: LogData; reload: () => void }) {
  const [status, setStatus] = useState<HazardStatus>();
  const [category, setCategory] = useState<Category>();
  const [residual, setResidual] = useState<number>();
  const [cell, setCell] = useState<CellRef>();
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<{ hazard: Hazard; audit: AuditEvent[] }>();
  const [error, setError] = useState<string>();

  const open = async (id: string) => {
    const r = await call<{ hazard: Hazard; audit: AuditEvent[] }>('hazardDetail', { id });
    if (r.ok) setDetail(r.data);
    else setError(r.error);
  };

  const rows = useMemo(
    () =>
      data.hazards.filter((h) => {
        if (status && h.status !== status) return false;
        if (category && h.category !== category) return false;
        if (residual && h.residual?.rating !== residual) return false;
        if (cell) {
          const r = h[cell.grid];
          if (h.status === 'Closed') return false;
          if (cell.unrated) {
            if (r) return false;
          } else if (!r || r.likelihood !== cell.likelihood || r.consequence !== cell.consequence) return false;
        }
        return true;
      }),
    [data.hazards, status, category, residual, cell],
  );

  const { consequences, likelihoods, matrix, categories } = boot.reference;
  const catLabel = (c: Category) => categories.find((x) => x.value === c)?.label ?? c;

  return (
    <Stack space="space.200">
      <ErrorBox error={error} />
      <Inline space="space.400" shouldWrap>
        <HeatGrid title="Initial risk" which="initial" grid={data.grids.initial} unrated={data.unrated.initial} matrix={matrix} consequences={consequences} likelihoods={likelihoods} selected={cell} onSelect={setCell} />
        <HeatGrid title="Residual risk" which="residual" grid={data.grids.residual} unrated={data.unrated.residual} matrix={matrix} consequences={consequences} likelihoods={likelihoods} selected={cell} onSelect={setCell} />
      </Inline>
      {cell ? (
        <Inline space="space.100" alignBlock="center">
          <Text>{cell.unrated ? `Showing active hazards with no ${cell.grid} rating yet` : `Showing ${cell.grid} risk: ${cell.likelihood} likelihood × ${cell.consequence} consequence`}</Text>
          <Button appearance="subtle" onClick={() => setCell(undefined)}>
            Clear
          </Button>
        </Inline>
      ) : null}

      <Inline space="space.150" alignBlock="end" shouldWrap>
        <Box xcss={filterBox}>
          <Label labelFor="f-status">Status</Label>
          <Select inputId="f-status" isClearable placeholder="All statuses" options={STATUSES.map(opt)} onChange={(o: { value: HazardStatus } | null) => setStatus(o?.value)} />
        </Box>
        <Box xcss={wideFilterBox}>
          <Label labelFor="f-cat">Category</Label>
          <Select inputId="f-cat" isClearable placeholder="All categories" options={categories} onChange={(o: { value: Category } | null) => setCategory(o?.value)} />
        </Box>
        <Box xcss={filterBox}>
          <Label labelFor="f-res">Residual risk</Label>
          <Select
            inputId="f-res"
            isClearable
            placeholder="Any"
            options={[1, 2, 3, 4, 5].map((n) => ({ label: String(n), value: n }))}
            onChange={(o: { value: number } | null) => setResidual(o?.value)}
          />
        </Box>
        <Button appearance="primary" isDisabled={!boot.licence.licensed} onClick={() => setCreating(true)}>
          New hazard
        </Button>
      </Inline>

      <DynamicTable
        caption={`${rows.length} of ${data.hazards.length} hazards`}
        head={{
          cells: [
            { key: 'ref', content: 'Ref', isSortable: true },
            { key: 'title', content: 'Hazard' },
            { key: 'cat', content: 'Category' },
            { key: 'status', content: 'Status' },
            { key: 'initial', content: 'Initial' },
            { key: 'residual', content: 'Residual' },
            { key: 'owner', content: 'Owner' },
            { key: 'work', content: 'Linked work' },
          ],
        }}
        rows={rows.map((h) => ({
          key: h.id,
          cells: [
            { key: h.reference, content: h.reference },
            {
              key: 'title',
              content: (
                <Button appearance="subtle" onClick={() => void open(h.id)}>
                  {h.title}
                </Button>
              ),
            },
            { key: 'cat', content: catLabel(h.category) },
            { key: 'status', content: <StatusLozenge status={h.status} closedReason={h.closedReason} /> },
            { key: 'initial', content: <RiskLozenge rating={h.initial?.rating} /> },
            { key: 'residual', content: <RiskLozenge rating={h.residual?.rating} /> },
            { key: 'owner', content: <User accountId={h.owner} /> },
            { key: 'work', content: [...h.issueKeys, ...h.controls].join(', ') || '—' },
          ],
        }))}
        rowsPerPage={25}
        emptyView={<Text>No hazards match these filters.</Text>}
      />

      {creating ? (
        <NewHazardModal
          boot={boot}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            reload();
          }}
        />
      ) : null}
      {detail ? (
        <HazardDetailModal
          key={`${detail.hazard.id}-${detail.hazard.updatedAt}`}
          boot={boot}
          hazard={detail.hazard}
          audit={detail.audit}
          onClose={() => setDetail(undefined)}
          onChanged={() => {
            reload();
            void open(detail.hazard.id);
          }}
        />
      ) : null}
    </Stack>
  );
}

function SafetyCaseTab({ boot }: { boot: Bootstrap }) {
  const list = useResolver<SafetyCaseRecord[]>('listSafetyCases');
  const [markdown, setMarkdown] = useState<{ version: number; text: string }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const act = async (name: string, payload: Record<string, unknown> = {}) => {
    setBusy(true);
    setError(undefined);
    const r = await call(name, payload);
    setBusy(false);
    if (!r.ok) setError(r.error);
    await list.reload();
  };
  const view = async (sc: SafetyCaseRecord) => {
    const r = await call<string>('safetyCaseMarkdown', { id: sc.id });
    if (r.ok) setMarkdown({ version: sc.version, text: r.data });
    else setError(r.error);
  };
  const latest = list.data?.[0];

  return (
    <Stack space="space.200">
      <SectionMessage appearance="information">
        <Text>The safety case report supports your Clinical Safety Officer's DCB0129 process. It is not a certification.</Text>
      </SectionMessage>
      <ErrorBox error={error ?? list.error} />
      <Inline>
        <Button appearance="primary" isDisabled={busy || !boot.licence.licensed} onClick={() => void act('generateSafetyCase')}>
          Generate safety case
        </Button>
      </Inline>
      {list.loading && !list.data ? <Spinner label="Loading" /> : null}
      <DynamicTable
        head={{
          cells: [
            { key: 'v', content: 'Version' },
            { key: 'g', content: 'Generated' },
            { key: 'n', content: 'Hazards' },
            { key: 'h', content: 'Open at 4–5' },
            { key: 's', content: 'Status' },
            { key: 'a', content: '' },
          ],
        }}
        rows={(list.data ?? []).map((sc) => ({
          key: sc.id,
          cells: [
            { key: 'v', content: `v${sc.version}` },
            { key: 'g', content: formatDate(sc.generatedAt) },
            { key: 'n', content: String(sc.hazardCount) },
            { key: 'h', content: String(sc.openHighRiskCount) },
            {
              key: 's',
              content: sc.status === 'Signed' ? (
                <Inline space="space.050" alignBlock="center">
                  <Text>{`Signed ${formatDate(sc.signedAt)}`}</Text>
                  {sc.signedBy ? <User accountId={sc.signedBy} /> : null}
                </Inline>
              ) : (
                'Generated'
              ),
            },
            {
              key: 'a',
              content: (
                <Inline space="space.050">
                  <Button appearance="subtle" onClick={() => void view(sc)}>
                    View Markdown
                  </Button>
                  {boot.isCso && sc.status === 'Generated' && latest?.id === sc.id && boot.licence.licensed ? (
                    <Button appearance="primary" isDisabled={busy} onClick={() => void act('signSafetyCase', { id: sc.id })}>
                      Sign
                    </Button>
                  ) : null}
                </Inline>
              ),
            },
          ],
        }))}
        emptyView={<Text>No safety case generated yet.</Text>}
      />
      {markdown ? (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center">
            <Heading size="small">{`Safety case v${markdown.version} (Markdown — copy to download)`}</Heading>
            <Button appearance="subtle" onClick={() => setMarkdown(undefined)}>
              Hide
            </Button>
          </Inline>
          <CodeBlock language="markdown" text={markdown.text} shouldWrapLongLines />
        </Stack>
      ) : null}
    </Stack>
  );
}

function App() {
  const boot = useResolver<Bootstrap>('bootstrap');
  const log = useResolver<LogData>('hazardLog');

  if (boot.loading && !boot.data) return <Spinner label="Loading the hazard log" />;
  if (!boot.data) return <ErrorBox error={boot.error ?? 'Could not load SafetyCase.'} />;
  const b = boot.data;
  const reloadAll = () => {
    void boot.reload();
    void log.reload();
  };
  const needsOnboarding = log.data && log.data.hazards.length === 0 && b.settings.csoAccountIds.length === 0;

  return (
    <Stack space="space.200">
      <NoPhiBanner />
      <LicenceBanner licensed={b.licence.licensed} />
      <ErrorBox error={log.error} />
      <Inline space="space.100" alignBlock="center">
        <Text>{b.isCso ? 'You are a Clinical Safety Officer for this project.' : 'You are a contributor. A Clinical Safety Officer approves hazards and signs safety cases.'}</Text>
      </Inline>
      {!log.data ? <Spinner label="Loading hazards" /> : null}
      {needsOnboarding ? <Onboarding boot={b} onDone={reloadAll} /> : null}
      {log.data && !needsOnboarding ? (
        <Tabs id="hazard-log-tabs">
          <TabList>
            <Tab>Hazards</Tab>
            <Tab>Safety case</Tab>
          </TabList>
          <TabPanel>
            <Box paddingBlock="space.200">
              <HazardsTab boot={b} data={log.data} reload={() => void log.reload()} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlock="space.200">
              <SafetyCaseTab boot={b} />
            </Box>
          </TabPanel>
        </Tabs>
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
