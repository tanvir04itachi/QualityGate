'use client';
import { useState } from 'react';
import { Field, membersWith } from '../components/Fields';
import { Badge } from '../components/Status';
import { api } from '../services/api';
import { useAction, useApi } from '../services/query';
import { RecordItem } from './config';

type Result = { slotId: string; status: 'accepted' | 'rejected'; state?: string; reason?: string };
export const BULK_LIMIT = 100;

/** RUN-06: one result or tester for several slots. Each slot is checked on its own, so some can be refused. */
export function Bulk({ project, roles, slots, onClear }: { project: string; roles: string[]; slots: RecordItem[]; onClear: () => void }) {
  const canRecord = roles.some(r => ['QA', 'AE'].includes(r));
  const canAssign = roles.includes('QL');
  const [action, setAction] = useState<'record' | 'reassign'>(canRecord ? 'record' : 'reassign');
  const [done, setDone] = useState<{ accepted: number; rejected: number; rows: (Result & { key: string })[] } | null>(null);
  const directory = useApi(canAssign ? `projects/${project}/directory` : null, 60000);
  const { busy, error, run } = useAction();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const shared = { action, notes: String(fd.get('notes')).trim(), ...(action === 'record' ? { outcome: fd.get('outcome') } : { assigneeId: fd.get('assigneeId') }) };
    const sent = slots;
    const r = await run(() => api(`projects/${project}/slots/bulk`, { items: sent.map(s => ({ slotId: s.id, revision: s.revision, ...shared })) }));
    if (!r) return;
    const { accepted, rejected, results } = r.value;
    setDone({ accepted, rejected, rows: results.map((x: Result) => ({ ...x, key: sent.find(s => s.id === x.slotId)?.key ?? '' })) });
    onClear();
  }
  if (done)
    return (
      <section className="panel slotBody" role="status">
        <h3>{done.accepted} saved, {done.rejected} refused</h3>
        <ul className="rows">{done.rows.map(r => <li key={r.slotId}><div>{r.key}{r.reason && <small>{r.reason}</small>}</div><Badge text={r.status === 'accepted' ? r.state ?? 'Accepted' : 'Rejected'} /></li>)}</ul>
        <div className="actionRow"><button onClick={() => setDone(null)}>Done</button></div>
      </section>
    );
  return (
    <section className="panel slotBody">
      <form onSubmit={submit} aria-label="Change several slots">
        <h3>{slots.length ? `${slots.length} ${slots.length === 1 ? 'slot' : 'slots'} selected` : 'Select slots in the list'}</h3>
        {canRecord && canAssign && <Field label="What to do">{a => <select {...a} value={action} onChange={e => setAction(e.target.value as typeof action)}><option value="record">Record one result</option><option value="reassign">Assign to a tester</option></select>}</Field>}
        {action === 'record' ? (
          <Field label="Outcome for all">{a => <select {...a} name="outcome" required defaultValue=""><option value="">Choose outcome</option>{['Passed', 'Failed', 'Blocked', 'Skipped'].map(o => <option key={o}>{o}</option>)}</select>}</Field>
        ) : (
          <Field label="New tester">{a => <select {...a} name="assigneeId" required defaultValue=""><option value="">Choose tester</option>{membersWith(directory.data, ['QA', 'AE']).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}</Field>
        )}
        <Field label={action === 'record' ? 'What was observed' : 'Reason'}>{a => <textarea {...a} name="notes" rows={3} required maxLength={4000} />}</Field>
        {error && <p role="alert">{error}</p>}
        <div className="actionRow"><button className="primary" disabled={busy || !slots.length}>{busy ? 'Saving…' : `Apply to ${slots.length}`}</button></div>
      </form>
    </section>
  );
}
