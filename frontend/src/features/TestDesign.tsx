'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { Reference } from '../components/Reference';
import { Empty, ErrorState, Loading, percent } from '../components/States';
import { Badge } from '../components/Status';
import { Tabbed } from '../components/Tabs';
import { api } from '../services/api';
import { useAction, useAll, useApi } from '../services/query';
import { RecordItem, writers } from './config';
import { base64 } from './Evidence';
import { ProjectSettings } from './ProjectSettings';
import { Records } from './Records';
import { Go } from './RecordView';

export type Screen = { project: string; roles: string[]; actor: string; go: Go; item?: string };
const has = (roles: string[], ...wanted: string[]) => wanted.some(r => roles.includes(r));

export function Modules(p: Screen & { org: string; updated: () => Promise<void> }) {
  return (
    <Tabbed
      id="modules"
      label="Project structure"
      panels={[
        ['Modules', () => <Records {...p} view="modules" />],
        ['Milestones', () => <Records {...p} item={undefined} view="milestones" embedded />],
        ['Project settings', () => <ProjectSettings project={p.project} org={p.org} canEdit={has(p.roles, 'PM')} updated={p.updated} />],
      ]}
    />
  );
}

export function Cases(p: Screen) {
  return (
    <Tabbed
      id="cases"
      label="Test case repository"
      panels={[
        ['Cases', () => <Records {...p} view="cases" />],
        ['Reusable steps', () => <Records {...p} item={undefined} view="steps" embedded />],
        ['Custom fields', () => <Records {...p} item={undefined} view="fields" embedded />],
        ['Import and export', () => <Transfer project={p.project} canImport={writers.cases.some(r => p.roles.includes(r))} />],
      ]}
    />
  );
}

export function Suites(p: Screen) {
  return <Tabbed id="suites" label="Case folders" panels={[['Folders', () => <Records {...p} view="suites" />], ['Tree', () => <Tree {...p} />]]} />;
}

/** CASE-01: the folder hierarchy with the number of cases filed directly in each folder. */
function Tree({ project, go }: Screen) {
  const folders = useAll(project, 'suites', 'state=Active');
  const cases = useAll(project, 'cases', 'archived=false');
  const failed = folders.error ?? cases.error;
  if (failed) return <ErrorState error={failed} retry={() => { void folders.refetch(); void cases.refetch(); }} />;
  if (!folders.data || !cases.data) return <Loading label="Loading folders…" />;
  if (!folders.data.length) return <div className="panel"><Empty title="No folders yet." /></div>;
  const known = new Set(folders.data.map(f => f.id));
  const children = (parent: string | null) => folders.data.filter(f => (known.has(f.data.parentId) ? f.data.parentId : null) === parent);
  const branch = (parent: string | null) => (
    <ul className="tree">
      {children(parent).map(f => {
        const own = cases.data.filter(c => c.data.suiteId === f.id);
        return (
          <li key={f.id}>
            <details open>
              <summary>{f.title} <small className="muted">{f.key} · {own.length} {own.length === 1 ? 'case' : 'cases'}</small></summary>
              {own.length > 0 && <ul className="plain">{own.map(c => <li key={c.id}><button className="link inline" onClick={() => go('cases', c.id)}>{c.key} · {c.title}</button> <Badge text={c.state} /></li>)}</ul>}
              {children(f.id).length > 0 && branch(f.id)}
            </details>
          </li>
        );
      })}
    </ul>
  );
  const loose = cases.data.filter(c => !known.has(c.data.suiteId)).length;
  return <div className="panel card">{branch(null)}{loose > 0 && <p className="muted">{loose} {loose === 1 ? 'case is' : 'cases are'} not filed in a folder.</p>}</div>;
}

type Row = { line: number; title: string; status: string; errors: string[]; duplicateOf?: string | null };
type Preview = { total: number; valid: number; invalid: number; duplicates: number; willCreate: number; rows: Row[]; created?: unknown[] };

/** CASE-06: nothing is stored until the preview has been seen. */
function Transfer({ project, canImport }: { project: string; canImport: boolean }) {
  const [source, setSource] = useState<{ name: string; format: 'csv' | 'xlsx'; content: string } | null>(null);
  const [duplicates, setDuplicates] = useState('skip');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [done, setDone] = useState('');
  const { busy, error, setError, run } = useAction();
  const send = (step: 'preview' | 'commit', from = source, rule = duplicates) => run(() => api<Preview>(`projects/${project}/imports/cases/${step}`, { format: from!.format, content: from!.content, duplicates: rule }));

  async function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setPreview(null);
    setDone('');
    setError('');
    if (!file) return setSource(null);
    const format = /\.xlsx$/i.test(file.name) ? 'xlsx' : 'csv';
    const next = { name: file.name, format, content: format === 'xlsx' ? await base64(file) : await file.text() } as const;
    setSource(next);
    const r = await send('preview', next);
    if (r) setPreview(r.value);
  }
  async function rule(value: string) {
    setDuplicates(value);
    if (!source) return;
    const r = await send('preview', source, value);
    if (r) setPreview(r.value);
  }
  async function commit() {
    const r = await send('commit');
    if (!r) return;
    const n = r.value.created?.length ?? 0;
    setDone(`${n} ${n === 1 ? 'case was' : 'cases were'} created as drafts.`);
    setPreview(null);
    setSource(null);
  }
  return (
    <div className="stack">
      <section className="panel card">
        <h2>Export test cases</h2>
        <p>The file lists every case with its status, version, priority and module. Exports are recorded in the audit history.</p>
        <div className="actionRow">
          <a className="button" href={`/api/v1/projects/${project}/exports/cases?format=csv`}>Export cases (CSV)</a>
          <a className="button" href={`/api/v1/projects/${project}/exports/cases?format=xlsx`}>Export cases (Excel)</a>
        </div>
      </section>
      {canImport && (
        <section className="panel card">
          <h2>Import test cases</h2>
          <p>Use the columns title, steps and expected, and optionally priority, type, scenario, preconditions, test data, tags, mandatory, module, suite and notes. Imported cases start as drafts.</p>
          <Field label="CSV or Excel file">{a => <input {...a} key={done} type="file" accept=".csv,.xlsx" disabled={busy} onChange={choose} />}</Field>
          <Field label="Cases whose title already exists">{a => <select {...a} value={duplicates} disabled={busy} onChange={e => rule(e.target.value)}><option value="skip">Skip them</option><option value="create">Create them again</option></select>}</Field>
          {busy && <p role="status">Checking the file…</p>}
          {error && <p role="alert">{error}</p>}
          {done && <p role="status" className="notice">{done}</p>}
          {preview && (
            <>
              <p>{preview.total} rows: {preview.valid} valid, {preview.invalid} with errors, {preview.duplicates} already in the project.</p>
              <div className="panel" role="region" aria-label="Import preview" tabIndex={0}>
                <table>
                  <thead><tr><th>Line</th><th>Title</th><th>Result</th><th>Details</th></tr></thead>
                  <tbody>{preview.rows.slice(0, 200).map(r => <tr key={r.line}><td>{r.line}</td><td>{r.title || <span className="muted">Missing</span>}</td><td>{r.status.replace(/^./, c => c.toUpperCase())}</td><td>{r.errors.join(' ') || (r.duplicateOf ? `Same title as ${r.duplicateOf}` : '')}</td></tr>)}</tbody>
                </table>
                {preview.rows.length > 200 && <p className="empty">Showing 200 of {preview.rows.length} rows.</p>}
              </div>
              <div className="actionRow"><button className="primary" disabled={busy || !preview.willCreate || preview.invalid > 0} onClick={commit}>{preview.invalid ? 'Fix the rows with errors first' : preview.willCreate ? `Create ${preview.willCreate} draft ${preview.willCreate === 1 ? 'case' : 'cases'}` : 'Nothing to create'}</button></div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

export function Cycles(p: Screen) {
  return <Tabbed id="cycles" label="Test cycles" panels={[['Cycles', () => <Records {...p} view="cycles" />], ['Compare cycles', () => <CompareCycles {...p} />]]} />;
}

/** Two pickers that never offer the same record twice. */
export function PickTwo({ items, a, b, onA, onB, noun }: { items: RecordItem[]; a: string; b: string; onA: (id: string) => void; onB: (id: string) => void; noun: string }) {
  const one = (label: string, value: string, other: string, set: (id: string) => void) => (
    <Field label={label}>{ids => <select {...ids} value={value} onChange={e => set(e.target.value)}><option value="">Choose {noun}</option>{items.filter(i => i.id !== other).map(i => <option key={i.id} value={i.id}>{i.key} · {i.title}</option>)}</select>}</Field>
  );
  return <div className="pair">{one('First ' + noun, a, b, onA)}{one('Second ' + noun, b, a, onB)}</div>;
}

const tones: Record<string, string> = { regressed: 'bad', fixed: 'good' };
function CompareCycles({ project, go }: Screen) {
  const cycles = useAll(project, 'cycles', '');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const result = useApi(a && b ? `projects/${project}/cycles/compare?a=${a}&b=${b}` : null);
  if (cycles.error) return <ErrorState error={cycles.error} retry={() => cycles.refetch()} />;
  if (!cycles.data) return <Loading />;
  const side = (x: any) => (x ? <><button className="link inline" onClick={() => go('slots', x.slotId)}>{x.state}</button><small>Case v{x.caseRevision}</small></> : <span className="muted">Not in this cycle</span>);
  const r = result.data;
  return (
    <div className="stack">
      <section className="panel card"><PickTwo items={cycles.data} a={a} b={b} onA={setA} onB={setB} noun="cycle" /></section>
      {result.error && <ErrorState error={result.error} retry={() => result.refetch()} />}
      {r && (
        <>
          <div className="split even">
            {[r.a, r.b].map((c: any) => (
              <section className="panel card" key={c.id}>
                <h2>{c.key} · {c.title}</h2>
                <dl className="context">
                  <div><dt>Build</dt><dd><Reference project={project} kind="builds" id={c.buildId} /></dd></div>
                  <div><dt>Environment</dt><dd><Reference project={project} kind="environments" id={c.environmentId} /></dd></div>
                  <div><dt>Completion</dt><dd>{percent(c.completion)}</dd></div>
                  <div><dt>Pass rate</dt><dd>{percent(c.passRate)}</dd></div>
                </dl>
              </section>
            ))}
          </div>
          <p className="muted">{r.note}</p>
          <div className="panel" role="region" aria-label="Case by case comparison" tabIndex={0}>
            <table>
              <thead><tr><th>Test case</th><th>{r.a.key}</th><th>{r.b.key}</th><th>Change</th></tr></thead>
              <tbody>{r.rows.map((x: any) => <tr key={x.case.id + x.dataset + x.category}><td><small>{x.case.key} · {x.category}{x.dataset !== 'default' && ` · ${x.dataset}`}</small>{x.case.title}</td><td>{side(x.a)}</td><td>{side(x.b)}</td><td><span className={'badge ' + (tones[x.change] || 'neutral')}>{x.change.replace(/^./, (c: string) => c.toUpperCase())}</span></td></tr>)}</tbody>
            </table>
            {!r.rows.length && <Empty title="Neither cycle has test slots." />}
          </div>
        </>
      )}
    </div>
  );
}
