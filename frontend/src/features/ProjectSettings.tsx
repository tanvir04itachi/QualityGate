'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { api } from '../services/api';
import { useAction, useApi } from '../services/query';
import { zones } from '../services/time';

/** Allowed next phases of a project. */
export const phases: Record<string, string[]> = { Draft: ['Active', 'Archived'], Active: ['On Hold', 'Completed'], 'On Hold': ['Active', 'Completed'], Completed: ['Active', 'Archived'] };

/** PROJ-04: identity and defaults, and the project phase. Open to the PM and organization administrators. */
export function ProjectSettings({ project, org, canEdit, updated }: { project: string; org: string; canEdit: boolean; updated: () => Promise<void> }) {
  const { data, error, refetch } = useApi(`projects/${project}/overview`);
  const save = useAction();
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  const p = data.project;
  const fixed = !canEdit || ['Completed', 'Archived'].includes(p.state);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const text = (name: string) => String(fd.get(name)).trim();
    const dataset = text('defaultDataset');
    const body = { name: text('name'), description: text('description'), platform: text('platform'), timezone: text('timezone'), settings: { ...(dataset ? { defaultDataset: dataset } : {}), requireDefectEvidence: fd.has('requireDefectEvidence') } };
    if (await save.run(() => api(`organizations/${org}/projects/${project}/settings`, body), 'Project settings saved')) await updated();
  }
  return (
    <div className="stack">
      <form key={JSON.stringify(p)} className="panel cardForm" onSubmit={submit} aria-label="Project settings">
        <fieldset className="bare" disabled={fixed}>
          <Field label="Project name">{a => <input {...a} name="name" required maxLength={160} defaultValue={p.name} />}</Field>
          <Field label="Description" optional>{a => <textarea {...a} name="description" rows={3} maxLength={2000} defaultValue={p.description} />}</Field>
          <Field label="Platform">{a => <input {...a} name="platform" required maxLength={160} defaultValue={p.platform} />}</Field>
          <Field label="Time zone">{a => <select {...a} name="timezone" defaultValue={p.timezone}>{[...new Set([p.timezone, 'UTC', ...zones()])].map((z: string) => <option key={z}>{z}</option>)}</select>}</Field>
          <Field label="Default dataset" hint="Used for a new test slot when none is given.">{a => <input {...a} name="defaultDataset" maxLength={160} defaultValue={p.settings?.defaultDataset ?? 'default'} required />}</Field>
          <label className="check"><input type="checkbox" name="requireDefectEvidence" defaultChecked={!!p.settings?.requireDefectEvidence} />New defects need a linked attempt, or steps and an actual result</label>
        </fieldset>
        {save.error && <p role="alert">{save.error}</p>}
        {fixed ? <p className="muted">{canEdit ? `This project is ${p.state.toLowerCase()}, so its settings are read-only.` : 'Only a Project Manager can change these settings.'}</p> : <div className="actionRow"><button className="primary" disabled={save.busy}>Save settings</button></div>}
      </form>
      {canEdit && <PhaseForm org={org} project={{ id: project, name: p.name, state: p.state }} updated={updated} />}
    </div>
  );
}

export function PhaseForm({ org, project, updated }: { org: string; project: { id: string; name: string; state: string }; updated: () => Promise<void> }) {
  const [next, setNext] = useState('');
  const { busy, error, run } = useAction();
  const options = phases[project.state] || [];
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get('reason')).trim();
    if (await run(() => api(`organizations/${org}/project-state`, { projectId: project.id, state: next, reason }), 'Project status changed')) {
      setNext('');
      await updated();
    }
  }
  return (
    <form className="panel cardForm" onSubmit={submit} aria-label="Change project status">
      <h2 className="flat">Project status <Badge text={project.state} /></h2>
      {!options.length ? <p className="muted">This project is archived. Its records stay readable.</p> : (
        <>
          <Field label="Next status">{a => <select {...a} required value={next} onChange={e => setNext(e.target.value)}><option value="">Choose status</option>{options.map(s => <option key={s}>{s}</option>)}</select>}</Field>
          {next && next !== 'Active' && <p>{next === 'Archived' ? 'An archived project is read-only and cannot be reopened.' : 'All records become read-only until the project is active again.'}</p>}
          <Field label="Reason">{a => <input {...a} name="reason" required maxLength={160} />}</Field>
          {error && <p role="alert">{error}</p>}
          <div className="actionRow"><button disabled={busy}>Change status</button></div>
        </>
      )}
    </form>
  );
}
