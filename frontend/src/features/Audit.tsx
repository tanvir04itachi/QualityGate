'use client';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { Pager } from '../components/Pager';
import { Empty, ErrorState, Loading } from '../components/States';
import { Tabbed } from '../components/Tabs';
import { useApi, usePage } from '../services/query';
import { when } from '../services/time';
import { homeOf, human, kindOfKey, labels } from './config';
import { DataList, Disclosure } from './RecordDetail';
import { PersonOption, Go } from './RecordView';

type Entry = { id: string; action: string; target: string; targetId?: string | null; reason?: string | null; detail?: Record<string, any> | null; createdAt: string; actor?: { name: string } | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
const verb = (action: string) => (/[\s·]/.test(action) ? action : human(action));

export function Audit({ project, org, roles, go }: { project: string; org: string; roles: string[]; go: Go }) {
  const panels: [string, () => React.ReactNode][] = [['Project', () => <ProjectAudit project={project} go={go} />]];
  if (roles.includes('AU')) panels.push(['Organization', () => <><p className="muted">Open to auditors whom an organization administrator has appointed. Each visit is recorded.</p><OrgAudit org={org} /></>]);
  return <Tabbed id="audit" label="Audit history" panels={panels} />;
}

function Events({ items, project, go, names }: { items: Entry[]; project: string; go?: Go; names?: Map<string, string> }) {
  return (
    <table>
      <thead><tr><th>When</th><th>Who</th><th>What</th><th>Record</th><th>Reason and details</th></tr></thead>
      <tbody>
        {items.map(e => {
          const kind = kindOfKey(e.target);
          const view = kind && homeOf(kind);
          const name = uuid.test(e.target) ? names?.get(e.target) ?? 'Member' : e.target;
          return (
            <tr key={e.id}>
              <td>{when(e.createdAt)}</td>
              <td>{e.actor?.name ?? 'System'}</td>
              <td>{verb(e.action)}</td>
              <td>{go && view && view === kind && labels[view] && e.targetId ? <button className="link inline" onClick={() => go(view, e.targetId!)}>{name}</button> : name}</td>
              <td>{e.reason}{e.detail && <Disclosure label="Details"><DataList project={project} data={e.detail} /></Disclosure>}{!e.reason && !e.detail && <span className="muted">None</span>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** AUD-01 and AUD-02: every recorded change, newest first. Nothing here can be edited. */
function ProjectAudit({ project, go }: { project: string; go: Go }) {
  const [page, setPage] = useState(1);
  const [f, setF] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => { setF(x => ({ ...x, [k]: v })); setPage(1); };
  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
  const { data, error, refetch } = usePage<Entry>(`projects/${project}/audit?page=${page}&${query}`);
  const directory = useApi<{ userId: string; user: { name: string } }[]>(`projects/${project}/directory`, 60000);
  const people = new Map((directory.data || []).map(m => [m.userId, m.user.name]));
  const range = new URLSearchParams({ ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}) });
  return (
    <>
      <div className="tools">
        <label className="search"><Search size={16} /><input aria-label="Search by record key" placeholder="Record key, such as REQ-0001" maxLength={100} value={f.target || ''} onChange={e => set('target', e.target.value)} /></label>
        <input className="filter" aria-label="Filter by action" placeholder="Action, such as approve" maxLength={100} value={f.action || ''} onChange={e => set('action', e.target.value)} />
        <select className="filter" aria-label="Filter by person" value={f.actorId || ''} onChange={e => set('actorId', e.target.value)}><option value="">Everyone</option>{[...people.keys()].map(id => <PersonOption key={id} project={project} id={id} />)}</select>
        <label className="picker">From<input type="date" value={f.from || ''} max={f.to || undefined} onChange={e => set('from', e.target.value)} /></label>
        <label className="picker">To<input type="date" value={f.to || ''} min={f.from || undefined} onChange={e => set('to', e.target.value)} /></label>
        <a className="button nudge" href={`/api/v1/projects/${project}/exports/audit?format=csv&${range}`}>Export dates shown (CSV)</a>
      </div>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading rows={6} /> : (
        <div className="panel" role="region" aria-label="Audit history" tabIndex={0}>
          {data.items.length ? <Events items={data.items} project={project} go={go} names={people} /> : <Empty title={query.size ? 'No matching events.' : 'No events recorded.'}>{query.size > 0 && <button onClick={() => { setF({}); setPage(1); }}>Clear filters</button>}</Empty>}
          <Pager page={page} total={data.total} size={50} noun="events" onChange={setPage} />
        </div>
      )}
    </>
  );
}

export function OrgAudit({ org, names }: { org: string; names?: Map<string, string> }) {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const { data, error, refetch } = useApi<{ total: number; items: Entry[] }>(`organizations/${org}/audit?page=${page}${action ? '&action=' + encodeURIComponent(action) : ''}`);
  return (
    <>
      <div className="tools"><input className="filter" aria-label="Filter organization events by action" placeholder="Action" maxLength={100} value={action} onChange={e => { setAction(e.target.value); setPage(1); }} /></div>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading rows={6} /> : (
        <div className="panel" role="region" aria-label="Organization audit" tabIndex={0}>
          {data.items.length ? <Events items={data.items} project="" names={names} /> : <Empty title="No matching events." />}
          <Pager page={page} total={data.total} size={50} noun="events" onChange={setPage} />
        </div>
      )}
    </>
  );
}
