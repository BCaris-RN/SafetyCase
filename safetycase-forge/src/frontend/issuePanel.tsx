// Jira issue panel "Clinical safety screen" (Requirement 4). Works fully without Rovo.

import React, { useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, Label, Lozenge, RadioGroup, SectionMessage, Spinner, Stack, Text, TextArea } from '@forge/react';
import type { Match } from '../domain/libraryMatcher';
import { CATEGORIES, type Category, type Hazard, type Screening } from '../domain/types';
import { NewHazardModal } from './hazardForms';
import { call, ErrorBox, formatDate, LicenceBanner, NoPhiBanner, PhiConfirm, RiskLozenge, StatusLozenge, useResolver, type Bootstrap } from './shared';

interface Panel {
  latest?: Screening;
  suggestions: Match[];
  hazards: Hazard[];
}

const YES_NO = [
  { label: 'Yes', value: 'yes' },
  { label: 'No', value: 'no' },
];

function ScreenForm({ boot, onDone, onCancel }: { boot: Bootstrap; onDone: (r: { screening: Screening; suggestions: Match[] }) => void; onCancel?: () => void }) {
  const [answers, setAnswers] = useState<Partial<Record<Category, boolean>>>({});
  const [rationale, setRationale] = useState('');
  const [error, setError] = useState<string>();
  const [phi, setPhi] = useState<string>();
  const [busy, setBusy] = useState(false);
  const answered = CATEGORIES.every((c) => answers[c] !== undefined);

  const submit = async (acknowledgePhi = false) => {
    setBusy(true);
    setError(undefined);
    const r = await call<{ screening: Screening; suggestions: Match[] }>('submitScreening', { answers, rationale, acknowledgePhi });
    setBusy(false);
    if (r.ok) onDone(r.data);
    else if (r.code === 'PHI_WARNING') setPhi(r.error);
    else setError(r.error);
  };

  return (
    <Stack space="space.150">
      <Text>Answer each question for this work item. Any Yes means clinical impact is possible and the hazard library will suggest starting points.</Text>
      {CATEGORIES.map((c, i) => (
        <Stack key={c} space="space.050">
          <Label labelFor={`q-${c}`}>{`${i + 1}. ${boot.reference.questions[c]}`}</Label>
          <RadioGroup
            name={`q-${c}`}
            options={YES_NO}
            value={answers[c] === undefined ? undefined : answers[c] ? 'yes' : 'no'}
            onChange={(e) => setAnswers({ ...answers, [c]: e.target.value === 'yes' })}
          />
        </Stack>
      ))}
      <Label labelFor="rationale">Rationale (optional)</Label>
      <TextArea id="rationale" value={rationale} onChange={(e) => setRationale(e.target.value)} placeholder="Why you answered this way" />
      <ErrorBox error={error} />
      <PhiConfirm message={phi} onCancel={() => setPhi(undefined)} onConfirm={() => void submit(true)} />
      <Inline space="space.100">
        <Button appearance="primary" isDisabled={!answered || busy || !boot.licence.licensed} onClick={() => void submit()}>
          Save screening
        </Button>
        {onCancel ? (
          <Button appearance="subtle" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </Inline>
    </Stack>
  );
}

function Suggestions({
  boot,
  items,
  linked,
  screeningId,
  onCreated,
}: {
  boot: Bootstrap;
  items: Match[];
  /** Hazards already linked to this work item, so a suggestion that is already logged isn't offered twice. */
  linked: Hazard[];
  screeningId?: string;
  onCreated: () => Promise<void> | void;
}) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  if (!items.length) return null;
  const create = async (libraryId: string) => {
    setBusy(libraryId);
    setError(undefined);
    const r = await call<Hazard>('createHazardFromLibrary', { libraryId, screeningId });
    // Stay busy until the panel has reloaded, so the new hazard shows as "Already logged" before any second click.
    if (r.ok) await onCreated();
    else setError(r.error);
    setBusy(undefined);
  };
  return (
    <Stack space="space.100">
      <Heading size="xsmall">Possible hazards from the library</Heading>
      <Text size="small">Starting points only. A Clinical Safety Officer reviews every Draft.</Text>
      <ErrorBox error={error} />
      {items.map((m) => (
        <Inline key={m.entry.id} space="space.100" alignBlock="center" spread="space-between">
          <Stack space="space.0">
            <Text weight="bold">{m.entry.title}</Text>
            <Text size="small">{m.entry.potentialHarm}</Text>
          </Stack>
          {(() => {
            const existing = linked.find((h) => h.libraryId === m.entry.id && h.status !== 'Closed');
            return existing ? (
              <Lozenge>{`Already logged as ${existing.reference}`}</Lozenge>
            ) : (
              <Button isDisabled={!!busy || !boot.licence.licensed} onClick={() => void create(m.entry.id)}>
                Create Draft
              </Button>
            );
          })()}
        </Inline>
      ))}
    </Stack>
  );
}

function App() {
  const boot = useResolver<Bootstrap>('bootstrap');
  const panel = useResolver<Panel>('screeningPanel');
  const [rescreen, setRescreen] = useState(false);
  const [fresh, setFresh] = useState<{ screening: Screening; suggestions: Match[] }>();
  const [creating, setCreating] = useState(false);

  if ((boot.loading && !boot.data) || (panel.loading && !panel.data)) return <Spinner label="Loading clinical safety screen" />;
  if (!boot.data) return <ErrorBox error={boot.error ?? 'Could not load SafetyCase.'} />;
  const b = boot.data;
  const p = panel.data;
  const latest = fresh?.screening ?? p?.latest;
  const suggestions = fresh?.suggestions ?? p?.suggestions ?? [];
  const reload = async () => {
    setFresh(undefined);
    await panel.reload();
  };

  return (
    <Stack space="space.200">
      <NoPhiBanner />
      <LicenceBanner licensed={b.licence.licensed} />
      <ErrorBox error={panel.error} />
      {!latest || rescreen ? (
        <ScreenForm
          boot={b}
          onCancel={latest ? () => setRescreen(false) : undefined}
          onDone={(r) => {
            setRescreen(false);
            setFresh(r);
          }}
        />
      ) : (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={latest.outcome === 'Clinical impact possible' ? 'moved' : 'success'} isBold>
              {latest.outcome}
            </Lozenge>
            <Text size="small">{`Screened ${formatDate(latest.createdAt)}`}</Text>
          </Inline>
          {latest.rationale ? <Text>{latest.rationale}</Text> : null}
          <Inline space="space.100">
            <Button isDisabled={!b.licence.licensed} onClick={() => setRescreen(true)}>
              Re-screen
            </Button>
            <Button appearance="subtle" isDisabled={!b.licence.licensed} onClick={() => setCreating(true)}>
              Add hazard manually
            </Button>
          </Inline>
        </Stack>
      )}
      {!rescreen ? <Suggestions boot={b} items={suggestions} linked={p?.hazards ?? []} screeningId={latest?.id} onCreated={reload} /> : null}
      {p?.hazards.length ? (
        <Stack space="space.100">
          <Heading size="xsmall">Hazards linked to this work item</Heading>
          {p.hazards.map((h) => (
            <Inline key={h.id} space="space.100" alignBlock="center">
              <Text weight="bold">{h.reference}</Text>
              <Text>{h.title}</Text>
              <StatusLozenge status={h.status} closedReason={h.closedReason} />
              <RiskLozenge rating={(h.residual ?? h.initial)?.rating} />
            </Inline>
          ))}
          <Text size="small">Open the Hazard Log project page to review or approve.</Text>
        </Stack>
      ) : null}
      {b.reference.libraryStatus.startsWith('DRAFT') ? (
        <SectionMessage appearance="information">
          <Text size="small">The hazard library is a draft awaiting clinical review.</Text>
        </SectionMessage>
      ) : null}
      {creating ? (
        <NewHazardModal
          boot={b}
          forCurrentIssue
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            void reload();
          }}
        />
      ) : null}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
