'use client';
import { useState } from 'react';
import { Checklist } from '../components/Checklist';
import { Fields, values, Field } from '../components/Fields';
import { Modal } from '../components/Modal';
import { Reference } from '../components/Reference';
import { Empty, ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { api } from '../services/api';
import { useAction, useApi } from '../services/query';
import { when } from '../services/time';
import { Screen } from './TestDesign';

type Suggestion = { caseId: string; key: string; title: string; revision: number; priority: string; mandatory: boolean; score: number; reasons: { type: string; text: string }[]; decision: { decision: 'include' | 'exclude'; current: boolean } | null };
type Open = { mode: 'decide' | 'history'; row: Suggestion } | { mode: 'cycle' } | null;

/** REG-01 to REG-04: which cases to run again after a change, why, and what the team decided. */
export function Impact({ project, roles, go }: Screen) {
  const [since, setSince] = useState('');
  const [open, setOpen] = useState<Open>(null);
  const { data, error, refetch } = useApi<{ method: string; changedRequirements: { id: string; key: string; revision: number }[]; suggestions: Suggestion[] }>(`projects/${project}/regression/suggestions${since ? '?since=' + since : ''}`);
  const canDecide = roles.some(r => ['QA', 'QL'].includes(r));
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading label="Finding affected cases…" rows={6} />;
  const rows = data.suggestions;
  const close = () => setOpen(null);
  return (
    <div className="stack">
      <div className="tools">
        <label className="picker">Changes since<input type="date" value={since} onChange={e => setSince(e.target.value)} /></label>
        {since && <button onClick={() => setSince('')}>All changes</button>}
        {roles.includes('QL') && rows.length > 0 && <button className="primary" onClick={() => setOpen({ mode: 'cycle' })}>Create regression cycle</button>}
      </div>
      {data.changedRequirements.length > 0 && <p>Changed requirements: {data.changedRequirements.map(r => <button key={r.id} className="link inline" onClick={() => go('requirements', r.id)}>{r.key} v{r.revision}</button>)}</p>}
      <div className="panel" role="region" aria-label="Suggested regression cases" tabIndex={0}>
        {!rows.length ? <Empty title="No linked case needs to run again." /> : (
          <table>
            <thead><tr><th>Test case</th><th>Why</th><th>Score</th><th>Decision</th><th><span className="srOnly">Actions</span></th></tr></thead>
            <tbody>
              {rows.map(s => (
                <tr key={s.caseId}>
                  <td><small>{s.key} v{s.revision} · {s.priority}{s.mandatory && ' · mandatory'}</small><button className="link" onClick={() => go('cases', s.caseId)}>{s.title}</button></td>
                  <td><ul className="plain">{s.reasons.map((r, i) => <li key={i}>{r.text}</li>)}</ul></td>
                  <td>{s.score}</td>
                  <td>{s.decision ? <><Badge text={s.decision.decision === 'include' ? 'Included' : 'Excluded'} />{!s.decision.current && <small>For an earlier version</small>}</> : <span className="muted">None</span>}</td>
                  <td><div className="picks">{canDecide && <button aria-label={'Decide ' + s.key} onClick={() => setOpen({ mode: 'decide', row: s })}>Decide</button>}<button aria-label={'Results of ' + s.key} onClick={() => setOpen({ mode: 'history', row: s })}>Results</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted">{data.method}</p>
      {open?.mode === 'decide' && <Decide project={project} row={open.row} onClose={close} />}
      {open?.mode === 'history' && <PastResults project={project} row={open.row} onClose={close} />}
      {open?.mode === 'cycle' && <NewCycle project={project} rows={rows} onClose={close} go={go} />}
    </div>
  );
}

function Decide({ project, row, onClose }: { project: string; row: Suggestion; onClose: () => void }) {
  const { busy, error, run } = useAction();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const decision = fd.get('decision');
    const data = { caseId: row.caseId, decision, notes: String(fd.get('notes')).trim(), reasons: row.reasons.slice(0, 20).map(r => r.text) };
    if (await run(() => api(`projects/${project}/records/regressions`, { title: `${row.key} regression decision`, data }), 'Decision recorded')) onClose();
  }
  return (
    <Modal title="Regression decision" note={row.key} onClose={onClose}>
      <p>{row.title}</p>
      <form onSubmit={submit} aria-label="Regression decision">
        <fieldset className="outcomes">
          <legend>Run this case again?</legend>
          <label><input type="radio" name="decision" value="include" required defaultChecked={row.mandatory} />Include</label>
          {!row.mandatory && <label><input type="radio" name="decision" value="exclude" required />Exclude</label>}
        </fieldset>
        {row.mandatory && <p className="muted">A mandatory case cannot be excluded.</p>}
        <Field label="Reason">{a => <textarea {...a} name="notes" rows={3} required maxLength={4000} />}</Field>
        {error && <p role="alert">{error}</p>}
        <div className="actionRow"><button className="primary" disabled={busy}>Save decision</button></div>
      </form>
    </Modal>
  );
}

function PastResults({ project, row, onClose }: { project: string; row: Suggestion; onClose: () => void }) {
  const [release, setRelease] = useState('');
  const summary = useApi(`projects/${project}/summary`);
  const { data, error, refetch } = useApi(`projects/${project}/regression/cases/${row.caseId}/history${release ? '?release=' + release : ''}`);
  return (
    <Modal title="Earlier results" note={`${row.key} · ${row.title}`} wide onClose={onClose}>
      <Field label="Show which results count for" optional>{a => <select {...a} value={release} onChange={e => setRelease(e.target.value)}><option value="">No release</option>{(summary.data?.releases || []).map((r: any) => <option key={r.id} value={r.id}>{r.key} · {r.title}</option>)}</select>}</Field>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading /> : !data.runs.length ? <Empty title="This case has never been scheduled." /> : (
        <div className="panel" role="region" aria-label="Earlier results" tabIndex={0}>
          <table>
            <thead><tr><th>Slot</th><th>Result</th><th>Build and environment</th><th>Case version</th>{release && <th>Counts for release</th>}</tr></thead>
            <tbody>{data.runs.map((r: any) => <tr key={r.slotId}><td>{r.key}<small>{when(r.updatedAt)}</small></td><td><Badge text={r.state} /></td><td>{r.build ? `${r.build.key} · ${r.build.title}` : 'Unknown build'}<small><Reference project={project} kind="environments" id={r.environmentId} /></small></td><td>v{r.caseRevision}{!r.sameCaseVersion && <small>Not the current version</small>}</td>{release && <td>{r.countsForRelease ? 'Yes' : 'No'}</td>}</tr>)}</tbody>
          </table>
        </div>
      )}
      {data && <p className="muted">{data.note}</p>}
    </Modal>
  );
}

const cycleFields = ['title', 'planId', 'buildId', 'environmentId', 'assigneeId'];
function NewCycle({ project, rows, onClose, go }: { project: string; rows: Suggestion[]; onClose: () => void; go: Screen['go'] }) {
  const excluded = (s: Suggestion) => s.decision?.decision === 'exclude' && s.decision.current;
  // A case flagged by a requirement change cannot be scheduled until a QA Lead confirms or revises it.
  const flagged = (s: Suggestion) => s.reasons.some(r => r.type === 'needs-review');
  const waiting = rows.filter(s => !excluded(s) && flagged(s));
  const held = waiting.some(s => s.mandatory);
  const offered = rows.filter(s => !excluded(s) && !flagged(s));
  const must = offered.filter(s => s.mandatory).map(s => s.caseId);
  const [ids, setIds] = useState(offered.map(s => s.caseId));
  const { busy, error, setError, run } = useAction();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ids.length) return setError('Select at least one case.');
    const body = { ...values(e.currentTarget, cycleFields, 'cycles'), caseIds: ids };
    const r = await run(() => api(`projects/${project}/regression/cycles`, body), 'Regression cycle created');
    if (r) go('cycles', r.value.cycle.id);
  }
  return (
    <Modal title="Create regression cycle" note="Regression impact" wide onClose={onClose}>
      <p>The cycle starts as a draft with one slot per case, or one per dataset. Mandatory cases stay selected.</p>
      {waiting.length > 0 && (
        <div className="notice">
          {held ? 'A mandatory case is waiting for review, so the cycle cannot be created yet.' : 'These cases are left out until they are reviewed.'} Open each one and choose Confirm after review:
          <ul className="plain">{waiting.map(s => <li key={s.caseId}><button type="button" className="link inline" onClick={() => go('cases', s.caseId)}>{s.key} · {s.title}</button>{s.mandatory && ' (mandatory)'}</li>)}</ul>
        </div>
      )}
      <form onSubmit={submit} aria-label="Create regression cycle">
        <Fields names={cycleFields} project={project} kind="cycles" />
        <Checklist legend="Cases to run" items={offered.map(s => ({ id: s.caseId, label: `${s.key} · ${s.title}`, detail: `Score ${s.score}${s.mandatory ? ' · mandatory' : ''}` }))} value={ids} onChange={next => setIds([...new Set([...next, ...must])])} empty="Every suggested case was excluded." />
        {error && <p role="alert">{error}</p>}
        <div className="actionRow"><button className="primary" disabled={busy || held || !offered.length}>{busy ? 'Creating…' : 'Create cycle'}</button></div>
      </form>
    </Modal>
  );
}
