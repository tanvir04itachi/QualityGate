'use client';
import { useState } from 'react';
import { Empty, ErrorState, Loading, Metric } from '../components/States';
import { Badge } from '../components/Status';
import { Modal } from '../components/Modal';
import { Tabbed } from '../components/Tabs';
import { useAll, useApi } from '../services/query';
import { Records } from './Records';
import { Screen } from './TestDesign';
import { ActionForm } from './ActionForm';
import { actionName, availableActions } from './config';

export function Defects(p: Screen) {
  return (
    <>
      <Summary project={p.project} />
      <Tabbed id="defects" label="Defect views" panels={[['List', () => <Records {...p} view="defects" />], ['Board', () => <Board {...p} />], ['Aging', () => <Aging {...p} />]]} />
    </>
  );
}

function Summary({ project }: { project: string }) {
  const board = useApi(`projects/${project}/dashboard`);
  const overview = useApi(`projects/${project}/overview`);
  const d = board.data?.defects;
  if (!d || !overview.data) return null;
  const ready = overview.data.counts.defects?.['Ready for Retest'] ?? 0;
  return (
    <div className="metrics three">
      <Metric label="Unresolved" value={d.unresolved} note="Not verified or closed" />
      <Metric label="Unresolved critical" value={d.bySeverity.Critical} tone={d.bySeverity.Critical ? 'bad' : undefined} note="Blocks every release" />
      <Metric label="Waiting for retest" value={ready} note="Fixed, not yet verified" />
    </div>
  );
}

const lanes: [string, string[]][] = [
  ['Reported', ['New', 'Triaged', 'Reopened']],
  ['Being fixed', ['Assigned', 'In Progress']],
  ['Fix and retest', ['Fixed', 'Ready for Retest']],
  ['Resolved', ['Verified', 'Closed', 'Deferred', 'Rejected', 'Duplicate']],
];
const SHOWN = 30;
const destination: Record<string, string> = {
  triage: 'Triaged', assign: 'Assigned', start: 'In Progress', fix: 'Fixed',
  'request-retest': 'Ready for Retest', verify: 'Verified', close: 'Closed',
  reopen: 'Reopened', defer: 'Deferred', reject: 'Rejected', duplicate: 'Duplicate',
};

function Board({ project, go, roles, actor }: Screen) {
  const { data, error, refetch } = useAll(project, 'defects', 'archived=false');
  const [dragging, setDragging] = useState<string | null>(null);
  const [move, setMove] = useState<{ id: string; targets?: string[] } | null>(null);
  const [command, setCommand] = useState('');
  const [feedback, setFeedback] = useState('');
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading label="Loading board…" rows={6} />;
  const rank = (s: string) => ['Critical', 'Major', 'Minor', 'Trivial'].indexOf(s);
  const record = data.find(d => d.id === move?.id);
  const choices = record ? availableActions('defects', record, roles, actor).filter(([action]) =>
    destination[action] && (!move?.targets || move.targets.includes(destination[action]))) : [];
  const selected = choices.find(([action]) => action === command) ?? choices[0];
  const close = () => setMove(null);
  function begin(id: string, targets?: string[]) {
    setFeedback('');
    setCommand('');
    const row = data?.find(d => d.id === id);
    if (!row) return;
    if (!availableActions('defects', row, roles, actor).some(([a]) => destination[a] && (!targets || targets.includes(destination[a])))) {
      setFeedback('This defect cannot move to that column from its current status with your permissions.');
      return;
    }
    setMove({ id, targets });
  }
  return (
    <>
    {feedback && <p role="status">{feedback}</p>}
    <div className="board" role="region" aria-label="Defect board" tabIndex={0}>
      {lanes.map(([name, inLane]) => {
        const rows = data.filter(d => inLane.includes(d.state)).sort((a, b) => rank(a.data.severity) - rank(b.data.severity));
        return (
          <section key={name} aria-label={name} onDragOver={e => { if (dragging) e.preventDefault(); }} onDrop={e => {
            if (!dragging) return;
            e.preventDefault();
            setDragging(null);
            begin(dragging, inLane);
          }}>
            <h3>{name} <span className="muted">{rows.length}</span></h3>
            {!rows.length && <p className="muted">None</p>}
            <ul>
              {rows.slice(0, SHOWN).map(d => {
                const movable = availableActions('defects', d, roles, actor).some(([a]) => destination[a]);
                return <li key={d.id} className="panel" draggable={movable} onDragStart={e => {
                  e.dataTransfer.setData('text/plain', d.key);
                  e.dataTransfer.effectAllowed = 'move';
                  setDragging(d.id);
                }} onDragEnd={() => setDragging(null)}>
                  <small className="muted">{d.key} · {d.data.priority}</small>
                  <button className="link" onClick={() => go('defects', d.id)}>{d.title}</button>
                  <Badge text={d.data.severity} /> <Badge text={d.state} />
                  {movable && <button onClick={() => begin(d.id)} aria-label={`Change status of ${d.key}`}>Change status</button>}
                </li>;
              })}
            </ul>
            {rows.length > SHOWN && <p className="muted">{rows.length - SHOWN} more in the list</p>}
          </section>
        );
      })}
    </div>
    {record && move && <Modal title={`Change status of ${record.key}`} onClose={close}>
      {choices.length > 1 && <label className="picker">Action<select value={selected?.[0]} onChange={e => setCommand(e.target.value)}>
        {choices.map(([action]) => <option key={action} value={action}>{actionName('defects', action)} → {destination[action]}</option>)}
      </select></label>}
      {selected ? <ActionForm key={selected[0]} project={project} kind="defects" action={selected[0]} fields={selected[3]} item={record} onCancel={close} onDone={close} />
        : <p role="status">This status change is no longer available. Open the defect to see its current status.</p>}
    </Modal>}
    </>
  );
}

function Aging({ project, go }: Screen) {
  const { data, error, refetch } = useApi(`projects/${project}/defects/aging`);
  const [sort, setSort] = useState<'ageDays' | 'daysInState'>('ageDays');
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  return (
    <div className="stack">
      <div className="metrics flush">{Object.entries(data.buckets).map(([k, n]) => <Metric key={k} label={`${k.replace('-', ' to ').replace('+', ' or more')} days old`} value={n as number} note="Unresolved defects" />)}</div>
      <p className="muted">{data.definition}</p>
      <label className="picker">Order by<select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="ageDays">Age</option><option value="daysInState">Time in current status</option></select></label>
      <div className="panel" role="region" aria-label="Defect aging" tabIndex={0}>
        {!data.rows.length ? <Empty title="No unresolved defects." /> : (
          <table>
            <thead><tr><th>Defect</th><th>Status</th><th>Severity</th><th>Age</th><th>In this status</th></tr></thead>
            <tbody>
              {[...data.rows].sort((a: any, b: any) => b[sort] - a[sort]).map((r: any) => (
                <tr key={r.id}><td><small>{r.key} · {r.priority}</small><button className="link" onClick={() => go('defects', r.id)}>{r.title}</button></td><td><Badge text={r.state} /></td><td><Badge text={r.severity} /></td><td>{days(r.ageDays)}</td><td>{days(r.daysInState)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
