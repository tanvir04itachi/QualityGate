'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { Person, Reference } from '../components/Reference';
import { Empty, ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { Tabbed } from '../components/Tabs';
import { api } from '../services/api';
import { useAction, useApi } from '../services/query';
import { when } from '../services/time';
import { DataList, Disclosure } from './RecordDetail';
import { Records } from './Records';
import { Secret } from './Secret';
import { Screen } from './TestDesign';

const readers = ['PM', 'QL', 'AE', 'DEV', 'RM'];
export function Automation(p: Screen) {
  const allowed = (roles: string[]) => p.roles.some(r => roles.includes(r));
  const panels: [string, () => React.ReactNode][] = [['Runs', () => <Records {...p} view="automation" />], ['Flaky tests', () => <Flaky project={p.project} />]];
  if (allowed(readers)) panels.push(['Access tokens', () => <Tokens {...p} />]);
  if (allowed([...readers, 'AU'])) panels.push(['Import history', () => <Imports project={p.project} />]);
  return <Tabbed id="automation" label="Automation" panels={panels} />;
}

function Flaky({ project }: { project: string }) {
  const { data, error, refetch } = useApi(`projects/${project}/automation/flaky`);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  const rank = (r: any) => (r.flaky ? 0 : r.insufficient ? 2 : 1);
  return (
    <div className="stack">
      <p className="muted">{data.definition}</p>
      <div className="panel" role="region" aria-label="Flaky tests" tabIndex={0}>
        {!data.rows.length ? <Empty title="No automated result has been accepted yet." /> : (
          <table>
            <thead><tr><th>Test case</th><th>Environment</th><th>Latest results, newest first</th><th>Assessment</th></tr></thead>
            <tbody>
              {[...data.rows].sort((a: any, b: any) => rank(a) - rank(b)).map((r: any) => (
                <tr key={[r.caseId, r.caseRevision, r.environmentId, r.dataset].join()}>
                  <td><small>{r.case?.key} v{r.caseRevision}{r.dataset !== 'default' && ` · ${r.dataset}`}</small>{r.case?.title ?? 'Unavailable case'}</td>
                  <td><Reference project={project} kind="environments" id={r.environmentId} /></td>
                  <td><small>{r.samples} accepted {r.samples === 1 ? 'result' : 'results'}</small>{r.outcomes.map((o: string, i: number) => <Badge key={i} text={o} />)}</td>
                  <td><span className={'badge ' + (r.flaky ? 'warn' : r.insufficient ? 'neutral' : 'good')}>{r.flaky ? 'Flaky' : r.insufficient ? 'Not enough results' : 'Stable'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const scopes: Record<string, { label: string; roles: string[] }> = {
  runs: { label: 'Send test results', roles: ['AE', 'QL'] },
  builds: { label: 'Register builds', roles: ['DEV'] },
  deployments: { label: 'Report deployments', roles: ['RM'] },
};
/** AUTO-05: machine access. The token is shown once and only its hash is stored. */
function Tokens({ project, roles, actor }: Screen) {
  const base = `projects/${project}/integrations/tokens`;
  const { data, error, refetch } = useApi<any[]>(base);
  const create = useAction();
  const revoke = useAction();
  const [issued, setIssued] = useState('');
  const [revoking, setRevoking] = useState('');
  const offered = Object.entries(scopes).filter(([, s]) => s.roles.some(r => roles.includes(r)));
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const chosen = fd.getAll('scopes');
    if (!chosen.length) return create.setError('Choose at least one permission.');
    const r = await create.run(() => api(base, { name: String(fd.get('name')).trim(), scopes: chosen, expiresInDays: Number(fd.get('days')) }), 'Token created');
    if (r) {
      setIssued(r.value.token);
      form.reset();
    }
  }
  async function end(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get('reason')).trim();
    if (await revoke.run(() => api(`${base}/${revoking}/revoke`, { reason }), 'Token revoked')) setRevoking('');
  }
  return (
    <div className="stack">
      {offered.length > 0 && (
        <form className="panel cardForm" onSubmit={submit} aria-label="Create access token">
          <h2 className="flat">Create an access token</h2>
          <p>A build server uses the token to send data to this project. It never has more rights than your own role.</p>
          <Field label="Token name">{a => <input {...a} name="name" required maxLength={160} />}</Field>
          <fieldset className="outcomes"><legend>Permissions</legend>{offered.map(([k, s]) => <label key={k}><input type="checkbox" name="scopes" value={k} defaultChecked={offered.length === 1} />{s.label}</label>)}</fieldset>
          <Field label="Valid for (days)">{a => <input {...a} name="days" type="number" min={1} max={90} defaultValue={30} required />}</Field>
          {create.error && <p role="alert">{create.error}</p>}
          <div className="actionRow"><button className="primary" disabled={create.busy}>Create token</button></div>
          {issued && <Secret label="New access token" value={issued} note="Copy it now. It is not shown again." />}
        </form>
      )}
      <div className="panel" role="region" aria-label="Access tokens" tabIndex={0}>
        {!data.length ? <Empty title="No access tokens yet." /> : (
          <table>
            <thead><tr><th>Token</th><th>Permissions</th><th>Status</th><th>Expires</th><th>Last used</th><th><span className="srOnly">Revoke</span></th></tr></thead>
            <tbody>
              {data.map(t => (
                <tr key={t.id}>
                  <td><small><code>{t.prefix}…</code> · <Person project={project} id={t.createdBy} /></small>{t.name}</td>
                  <td>{t.scopes.map((s: string) => scopes[s]?.label ?? s).join(', ')}</td>
                  <td><Badge text={t.status} /></td>
                  <td>{when(t.expiresAt)}</td>
                  <td>{t.lastUsedAt ? when(t.lastUsedAt) : 'Never'}</td>
                  <td>{t.status === 'Active' && (t.createdBy === actor || roles.some(r => ['PM', 'QL'].includes(r))) && <button aria-label={'Revoke ' + t.name} onClick={() => setRevoking(t.id)}>Revoke</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {revoking && (
        <form className="panel cardForm" onSubmit={end} aria-label="Revoke access token">
          <h2 className="flat">Revoke {data.find(t => t.id === revoking)?.name}</h2>
          <p>Anything that uses this token stops working at once. This cannot be undone.</p>
          <Field label="Reason">{a => <input {...a} name="reason" required maxLength={400} autoFocus />}</Field>
          {revoke.error && <p role="alert">{revoke.error}</p>}
          <div className="actionRow"><button className="primary" disabled={revoke.busy}>Revoke token</button><button type="button" onClick={() => setRevoking('')}>Cancel</button></div>
        </form>
      )}
    </div>
  );
}

function Imports({ project }: { project: string }) {
  const { data, error, refetch } = useApi<any[]>(`projects/${project}/integrations/history`);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  return (
    <section className="panel card">
      <p className="muted">The latest 100 requests that build servers sent with an access token.</p>
      {!data.length ? <Empty title="Nothing has been received yet." /> : (
        <ul className="rows">
          {data.map(e => <li key={e.id}><div>{e.action.replace(/^integration-?/, '').replace(/-/g, ' ').replace(/^./, (c: string) => c.toUpperCase())} · {e.target}<small>{when(e.createdAt)}{e.reason && ` · ${e.reason}`}</small>{e.detail && <Disclosure label="Details"><DataList project={project} data={e.detail} /></Disclosure>}</div></li>)}
        </ul>
      )}
    </section>
  );
}
