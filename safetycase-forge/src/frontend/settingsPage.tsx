// Jira project settings page (Requirement 13). Admins manage CSOs and options; a CSO manages the custom matrix.

import React, { useState } from 'react';
import ForgeReconciler, { Box, Button, Heading, Inline, Label, SectionMessage, Spinner, Stack, Text, TextArea, Textfield, Toggle, UserPicker } from '@forge/react';
import type { Settings } from '../domain/types';
import { call, ErrorBox, LicenceBanner, NoPhiBanner, useResolver, type Bootstrap } from './shared';

function General({ boot, onSaved }: { boot: Bootstrap; onSaved: () => void }) {
  const s = boot.settings;
  const [csos, setCsos] = useState<string[]>(s.csoAccountIds);
  const [types, setTypes] = useState(s.inScopeWorkTypes.join(', '));
  const [phi, setPhi] = useState(s.phiWarningsEnabled);
  const [gate, setGate] = useState(s.validatorEnabled);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const editable = boot.isAdmin && boot.licence.licensed;

  const save = async () => {
    setError(undefined);
    setSaved(false);
    const r = await call<Settings>('updateSettings', {
      settings: {
        csoAccountIds: csos,
        inScopeWorkTypes: types.split(',').map((t) => t.trim()).filter(Boolean),
        phiWarningsEnabled: phi,
        validatorEnabled: gate,
      },
    });
    if (r.ok) {
      setSaved(true);
      onSaved();
    } else setError(r.error);
  };

  return (
    <Stack space="space.200">
      <Heading size="small">Roles and options</Heading>
      {!boot.isAdmin ? <Text>Only a Jira admin for this project can change these settings.</Text> : null}
      <UserPicker
        label="Clinical Safety Officers"
        name="csos"
        isMulti
        defaultValue={s.csoAccountIds}
        description="CSOs approve hazards, accept residual risk and sign safety cases."
        onChange={(u: unknown) => {
          const list = (Array.isArray(u) ? u : u ? [u] : []) as { id: string }[];
          setCsos(list.map((x) => x.id));
        }}
      />
      <Box>
        <Label labelFor="types">In-scope work types (comma separated; leave empty for all)</Label>
        <Textfield id="types" isDisabled={!editable} value={types} onChange={(e) => setTypes(e.target.value)} placeholder="Story, Bug" />
      </Box>
      <Inline space="space.100" alignBlock="center">
        <Toggle id="phi" isChecked={phi} isDisabled={!editable} onChange={() => setPhi(!phi)} />
        <Label labelFor="phi">Warn when text looks like patient-identifiable information</Label>
      </Inline>
      <Inline space="space.100" alignBlock="center">
        <Toggle id="gate" isChecked={gate} isDisabled={!editable} onChange={() => setGate(!gate)} />
        <Label labelFor="gate">Block Done until in-scope work has a clinical safety screen</Label>
      </Inline>
      <Text size="small">
        To turn the gate on, also add the "SafetyCase: screened before Done" validator to your workflow's Done transition in Jira's workflow editor. It only blocks moves into a Done-category status.
      </Text>
      <ErrorBox error={error} />
      {saved ? (
        <SectionMessage appearance="success">
          <Text>Saved.</Text>
        </SectionMessage>
      ) : null}
      <Inline>
        <Button appearance="primary" isDisabled={!editable} onClick={() => void save()}>
          Save settings
        </Button>
      </Inline>
    </Stack>
  );
}

function Matrix({ boot, onSaved }: { boot: Bootstrap; onSaved: () => void }) {
  const { matrix, likelihoods, consequences } = boot.reference;
  const [text, setText] = useState(JSON.stringify(matrix, null, 2));
  const [error, setError] = useState<string>();
  const editable = boot.isCso && boot.licence.licensed;

  const save = async (value: unknown) => {
    setError(undefined);
    const r = await call<Settings>('setCustomMatrix', { matrix: value });
    if (r.ok) onSaved();
    else setError(r.error);
  };
  const parseAndSave = () => {
    try {
      void save(JSON.parse(text));
    } catch {
      setError('That is not valid JSON.');
    }
  };

  return (
    <Stack space="space.150">
      <Heading size="small">Risk matrix</Heading>
      <Text>{boot.settings.customMatrix ? 'This project uses a custom matrix.' : 'This project uses the default NHS clinical risk matrix.'}</Text>
      {[...likelihoods].reverse().map((l) => (
        <Text key={l}>{`${l}: ${consequences.map((c) => `${c} ${matrix[l][c]}`).join(' · ')}`}</Text>
      ))}
      {editable ? (
        <Stack space="space.100">
          <Text size="small">A Clinical Safety Officer can set a custom matrix only while every hazard is still a Draft, so approved ratings never change underneath you.</Text>
          <Label labelFor="matrix">Custom matrix (JSON, likelihood → consequence → 1–5)</Label>
          <TextArea id="matrix" value={text} onChange={(e) => setText(e.target.value)} />
          <ErrorBox error={error} />
          <Inline space="space.100">
            <Button onClick={parseAndSave}>Save custom matrix</Button>
            <Button appearance="subtle" onClick={() => void save(null)}>
              Use default matrix
            </Button>
          </Inline>
        </Stack>
      ) : null}
    </Stack>
  );
}

function App() {
  const boot = useResolver<Bootstrap>('bootstrap');
  if (boot.loading && !boot.data) return <Spinner label="Loading settings" />;
  if (!boot.data) return <ErrorBox error={boot.error ?? 'Could not load SafetyCase.'} />;
  const reload = () => void boot.reload();
  return (
    <Stack space="space.300">
      <NoPhiBanner />
      <LicenceBanner licensed={boot.data.licence.licensed} />
      <General key={JSON.stringify(boot.data.settings)} boot={boot.data} onSaved={reload} />
      <Matrix key={`m-${JSON.stringify(boot.data.reference.matrix)}`} boot={boot.data} onSaved={reload} />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
