// Hazard create/edit form and the hazard detail view with lifecycle actions and audit history.

import React, { useState } from 'react';
import {
  Box,
  Button,
  Heading,
  Inline,
  Label,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  Select,
  SectionMessage,
  Stack,
  Text,
  TextArea,
  Textfield,
  User,
} from '@forge/react';
import type { Consequence, Likelihood } from '../domain/riskMatrix';
import type { AuditEvent, Category, Hazard, HazardStatus } from '../domain/types';
import { call, ErrorBox, formatDate, NoPhiBanner, PhiConfirm, RiskLozenge, StatusLozenge, type Bootstrap } from './shared';

type RatingInput = { consequence?: Consequence; likelihood?: Likelihood };

export interface HazardFields {
  title: string;
  cause: string;
  effect: string;
  harm: string;
  category?: Category;
  initial: RatingInput;
  residual: RatingInput;
}

const fieldsFrom = (h?: Hazard): HazardFields => ({
  title: h?.title ?? '',
  cause: h?.cause ?? '',
  effect: h?.effect ?? '',
  harm: h?.harm ?? '',
  category: h?.category,
  initial: { consequence: h?.initial?.consequence ?? h?.suggestedInitial?.consequence, likelihood: h?.initial?.likelihood ?? h?.suggestedInitial?.likelihood },
  residual: { consequence: h?.residual?.consequence, likelihood: h?.residual?.likelihood },
});

const opt = (v: string) => ({ label: v, value: v });
const complete = (r: RatingInput) => (r.consequence && r.likelihood ? { consequence: r.consequence, likelihood: r.likelihood } : undefined);

function RatingPicker(props: { id: string; label: string; value: RatingInput; boot: Bootstrap; onChange: (v: RatingInput) => void; disabled?: boolean }) {
  const { consequences, likelihoods, matrix } = props.boot.reference;
  const r = complete(props.value);
  return (
    <Stack space="space.050">
      <Text weight="bold">{props.label}</Text>
      <Inline space="space.100" alignBlock="end">
        <Box>
          <Label labelFor={`${props.id}-c`}>Consequence</Label>
          <Select
            inputId={`${props.id}-c`}
            isDisabled={props.disabled}
            options={consequences.map(opt)}
            value={props.value.consequence ? opt(props.value.consequence) : undefined}
            onChange={(o: { value: Consequence } | null) => props.onChange({ ...props.value, consequence: o?.value })}
          />
        </Box>
        <Box>
          <Label labelFor={`${props.id}-l`}>Likelihood</Label>
          <Select
            inputId={`${props.id}-l`}
            isDisabled={props.disabled}
            options={likelihoods.map(opt)}
            value={props.value.likelihood ? opt(props.value.likelihood) : undefined}
            onChange={(o: { value: Likelihood } | null) => props.onChange({ ...props.value, likelihood: o?.value })}
          />
        </Box>
        <RiskLozenge rating={r ? matrix[r.likelihood][r.consequence] : undefined} />
      </Inline>
    </Stack>
  );
}

export function HazardFieldsEditor(props: { value: HazardFields; onChange: (v: HazardFields) => void; boot: Bootstrap; disabled?: boolean; showResidual?: boolean }) {
  const v = props.value;
  const set = (patch: Partial<HazardFields>) => props.onChange({ ...v, ...patch });
  const cats = props.boot.reference.categories;
  return (
    <Stack space="space.150">
      <Box>
        <Label labelFor="hz-title">Title</Label>
        <Textfield id="hz-title" isDisabled={props.disabled} value={v.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} />
      </Box>
      <Box>
        <Label labelFor="hz-cause">Cause — what in the software could go wrong</Label>
        <TextArea id="hz-cause" isDisabled={props.disabled} value={v.cause} onChange={(e) => set({ cause: e.target.value })} />
      </Box>
      <Box>
        <Label labelFor="hz-effect">Effect — what the user would see or do</Label>
        <TextArea id="hz-effect" isDisabled={props.disabled} value={v.effect} onChange={(e) => set({ effect: e.target.value })} />
      </Box>
      <Box>
        <Label labelFor="hz-harm">Harm — how a patient could be hurt</Label>
        <TextArea id="hz-harm" isDisabled={props.disabled} value={v.harm} onChange={(e) => set({ harm: e.target.value })} />
      </Box>
      <Box>
        <Label labelFor="hz-cat">Category</Label>
        <Select
          inputId="hz-cat"
          isDisabled={props.disabled}
          options={cats}
          value={cats.find((c) => c.value === v.category)}
          onChange={(o: { value: Category } | null) => set({ category: o?.value })}
        />
      </Box>
      <RatingPicker id="hz-initial" label="Initial risk (before controls)" value={v.initial} boot={props.boot} disabled={props.disabled} onChange={(initial) => set({ initial })} />
      {props.showResidual ? (
        <RatingPicker id="hz-residual" label="Residual risk (after controls)" value={v.residual} boot={props.boot} disabled={props.disabled} onChange={(residual) => set({ residual })} />
      ) : null}
    </Stack>
  );
}

/** "New hazard" modal. Creates a Draft. */
export function NewHazardModal(props: { boot: Bootstrap; forCurrentIssue?: boolean; onClose: () => void; onSaved: () => void }) {
  const [fields, setFields] = useState<HazardFields>(fieldsFrom());
  const [error, setError] = useState<string>();
  const [phi, setPhi] = useState<string>();
  const [busy, setBusy] = useState(false);

  const save = async (acknowledgePhi = false) => {
    setBusy(true);
    setError(undefined);
    const hazard = {
      title: fields.title,
      cause: fields.cause,
      effect: fields.effect,
      harm: fields.harm,
      category: fields.category,
      initial: complete(fields.initial),
    };
    const r = await call<Hazard>(props.forCurrentIssue ? 'createHazardForIssue' : 'createHazard', { hazard, acknowledgePhi });
    setBusy(false);
    if (r.ok) props.onSaved();
    else if (r.code === 'PHI_WARNING') setPhi(r.error);
    else setError(r.error);
  };

  return (
    <Modal onClose={props.onClose} width="large">
      <ModalHeader>
        <ModalTitle>New hazard (Draft)</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.150">
          <NoPhiBanner />
          <ErrorBox error={error} />
          <PhiConfirm message={phi} onCancel={() => setPhi(undefined)} onConfirm={() => void save(true)} />
          <HazardFieldsEditor value={fields} onChange={setFields} boot={props.boot} />
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={props.onClose}>
          Cancel
        </Button>
        <Button appearance="primary" isDisabled={busy} onClick={() => void save()}>
          Save Draft
        </Button>
      </ModalFooter>
    </Modal>
  );
}

function AuditList({ events }: { events: AuditEvent[] }) {
  if (!events.length) return <Text>No history yet.</Text>;
  return (
    <Stack space="space.100">
      {events.map((e) => (
        <Inline key={e.id} space="space.100" alignBlock="center">
          <Text size="small">{formatDate(e.timestamp)}</Text>
          <User accountId={e.actor} />
          <Lozenge appearance={e.action.startsWith('denied') ? 'removed' : 'default'}>{e.action}</Lozenge>
          <Text size="small">{Object.keys(e.diff).filter((k) => k !== 'id').slice(0, 6).join(', ')}</Text>
        </Inline>
      ))}
    </Stack>
  );
}

/** Hazard detail: edit fields, move through the lifecycle, add controls, see the audit trail (newest first). */
export function HazardDetailModal(props: { boot: Bootstrap; hazard: Hazard; audit: AuditEvent[]; onClose: () => void; onChanged: () => void }) {
  const { boot, hazard } = props;
  const [fields, setFields] = useState<HazardFields>(fieldsFrom(hazard));
  const [control, setControl] = useState('');
  const [error, setError] = useState<string>();
  const [phi, setPhi] = useState<string>();
  const [busy, setBusy] = useState(false);

  const canEdit = boot.licence.licensed && hazard.status !== 'Closed' && (hazard.status === 'Draft' || boot.isCso);
  const cso = boot.isCso && boot.licence.licensed;

  const act = async (name: string, payload: Record<string, unknown>) => {
    setBusy(true);
    setError(undefined);
    const r = await call(name, payload);
    setBusy(false);
    if (r.ok) props.onChanged();
    else if (r.code === 'PHI_WARNING') setPhi(r.error);
    else setError(r.error);
  };

  const saveFields = (acknowledgePhi = false) =>
    act('updateHazard', {
      id: hazard.id,
      acknowledgePhi,
      patch: {
        title: fields.title,
        cause: fields.cause,
        effect: fields.effect,
        harm: fields.harm,
        category: fields.category,
        initial: complete(fields.initial) ?? null,
        residual: complete(fields.residual) ?? null,
      },
    });
  const move = (to: HazardStatus, closedReason?: string) => act('transitionHazard', { id: hazard.id, to, closedReason });

  return (
    <Modal onClose={props.onClose} width="x-large">
      <ModalHeader>
        <ModalTitle>{`${hazard.reference} ${hazard.title}`}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          <NoPhiBanner />
          <Inline space="space.100" alignBlock="center">
            <StatusLozenge status={hazard.status} closedReason={hazard.closedReason} />
            {hazard.closedReason && hazard.closedReason !== 'rejected' ? <Lozenge>{hazard.closedReason}</Lozenge> : null}
            <Lozenge appearance="default">{`source: ${hazard.source}`}</Lozenge>
            <Text size="small">Owner</Text>
            <User accountId={hazard.owner} />
          </Inline>
          {hazard.source === 'agent' ? (
            <SectionMessage appearance="discovery" title="Proposed by the Clinical Safety Screener agent">
              <Stack space="space.050">
                <Text>{hazard.rationale ?? ''}</Text>
                {hazard.suggestedInitial ? (
                  <Text size="small">{`Agent's suggestion: ${hazard.suggestedInitial.consequence} × ${hazard.suggestedInitial.likelihood}. A person must set the rating.`}</Text>
                ) : null}
              </Stack>
            </SectionMessage>
          ) : null}
          <ErrorBox error={error} />
          <PhiConfirm message={phi} onCancel={() => setPhi(undefined)} onConfirm={() => void saveFields(true)} />
          <HazardFieldsEditor value={fields} onChange={setFields} boot={boot} disabled={!canEdit} showResidual />
          {canEdit ? (
            <Inline>
              <Button isDisabled={busy} onClick={() => void saveFields()}>
                Save changes
              </Button>
            </Inline>
          ) : (
            <Text size="small">{hazard.status === 'Draft' ? '' : 'After approval, only a Clinical Safety Officer can change this hazard.'}</Text>
          )}

          <Heading size="small">Controls</Heading>
          <Text>{hazard.controls.length ? hazard.controls.join(', ') : 'No controls yet.'}</Text>
          {boot.licence.licensed && ['Draft', 'Open', 'Controlled'].includes(hazard.status) ? (
            <Inline space="space.100" alignBlock="end">
              <Box>
                <Label labelFor="hz-control">New control (creates a Jira Task)</Label>
                <Textfield id="hz-control" value={control} onChange={(e) => setControl(e.target.value)} placeholder="e.g. Show the result time next to the value" />
              </Box>
              <Button isDisabled={busy || !control.trim()} onClick={() => void act('addControl', { id: hazard.id, control: { summary: control } }).then(() => setControl(''))}>
                Add control
              </Button>
            </Inline>
          ) : null}

          <Heading size="small">Linked work</Heading>
          <Text>{hazard.issueKeys.length ? hazard.issueKeys.join(', ') : 'None.'}</Text>

          <Heading size="small">History</Heading>
          <AuditList events={props.audit} />
        </Stack>
      </ModalBody>
      <ModalFooter>
        {hazard.status === 'Draft' && cso ? (
          <>
            <Button appearance="danger" isDisabled={busy} onClick={() => void move('Closed')}>
              Reject
            </Button>
            <Button appearance="primary" isDisabled={busy} onClick={() => void move('Open')}>
              Approve
            </Button>
          </>
        ) : null}
        {hazard.status === 'Open' && boot.licence.licensed ? (
          <Button isDisabled={busy} onClick={() => void move('Controlled')}>
            Mark controlled
          </Button>
        ) : null}
        {hazard.status === 'Controlled' && cso ? (
          <Button appearance="primary" isDisabled={busy} onClick={() => void move('Accepted')}>
            Accept residual risk
          </Button>
        ) : null}
        {hazard.status === 'Accepted' && cso ? (
          <Button isDisabled={busy} onClick={() => void move('Controlled')}>
            Reopen
          </Button>
        ) : null}
        {['Open', 'Controlled', 'Accepted'].includes(hazard.status) && cso ? (
          <Button appearance="subtle" isDisabled={busy} onClick={() => void move('Closed', 'resolved')}>
            Close as resolved
          </Button>
        ) : null}
        <Button appearance="subtle" onClick={props.onClose}>
          Close
        </Button>
      </ModalFooter>
    </Modal>
  );
}
