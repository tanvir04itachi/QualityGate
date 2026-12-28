'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { Modal } from '../components/Modal';
import { Pager } from '../components/Pager';
import { Empty, ErrorState, Loading, Metric } from '../components/States';
import { Badge } from '../components/Status';
import { Tabbed } from '../components/Tabs';
import { api } from '../services/api';
import { useAction, useApi } from '../services/query';
import { when } from '../services/time';

/** Platform administration: status of the service, organizations and accounts. It never shows project evidence. */
export function Platform({ actor, updated }: { actor: string; updated: () => Promise<void> }) {
  return <Tabbed id="platform" label="Platform operations" panels={[['Health', () => <Health />], ['Organizations', () => <Organizations updated={updated} />], ['Accounts', () => <Accounts actor={actor} />]]} />;
}

function Health() {
  const { data, error, refetch, dataUpdatedAt } = useApi<Record<string, string>>('platform/health');
  const clean = useAction();
  const [removed, setRemoved] = useState<number | null>(null);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  return (
    <div className="stack">
      <div className="metrics flush">{Object.entries(data).map(([k, v]) => <Metric key={k} label={k === 'api' ? 'API' : k.replace(/^./, c => c.toUpperCase())} value={v} note={'Checked ' + when(new Date(dataUpdatedAt))} />)}</div>
      <section className="panel card">
        <h2>Demo workspaces</h2>
        <p>Deletes expired demo workspaces, up to 20 at a time. Active demos and real organizations are not touched.</p>
        {removed !== null && <p role="status" className="notice">{removed} expired {removed === 1 ? 'workspace' : 'workspaces'} removed.{removed >= 20 && ' There may be more. Run it again.'}</p>}
        {clean.error && <p role="alert">{clean.error}</p>}
        <div className="actionRow"><button disabled={clean.busy} onClick={async () => { const r = await clean.run(() => api('platform/demo/cleanup', {})); if (r) setRemoved(r.value.removed); }}>Remove expired demos</button><button onClick={() => refetch()}>Check health again</button></div>
      </section>
    </div>
  );
}

type Target = { path: string; name: string; active: boolean; effect: string };
/** Suspending or restoring always needs a reason, which goes to the audit history. */
function StatusForm({ target, onClose }: { target: Target; onClose: () => void }) {
  const { busy, error, run } = useAction();
  const verb = target.active ? 'Suspend' : 'Restore';
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get('reason')).trim();
    if (await run(() => api(target.path, { active: !target.active, reason }), target.active ? 'Suspended' : 'Restored')) onClose();
  }
  return (
    <Modal title={`${verb} ${target.name}`} onClose={onClose}>
      <form onSubmit={submit} aria-label={`${verb} ${target.name}`}>
        <p>{target.active ? target.effect : 'Access returns at once. Nothing was deleted while it was suspended.'}</p>
        <Field label="Reason">{a => <input {...a} name="reason" required maxLength={160} />}</Field>
        {error && <p role="alert">{error}</p>}
        <div className="actionRow"><button className="primary" disabled={busy}>{verb}</button><button type="button" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function Organizations({ updated }: { updated: () => Promise<void> }) {
  const [page, setPage] = useState(1);
  const [demo, setDemo] = useState('false');
  const [target, setTarget] = useState<Target | null>(null);
  const [creating, setCreating] = useState(false);
  const create = useAction();
  const { data, error, refetch } = useApi(`platform/organizations?page=${page}${demo ? '&demo=' + demo : ''}`);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (await create.run(() => api('organizations', { name: String(fd.get('name')).trim(), slug: fd.get('slug') }), 'Organization created')) {
      setCreating(false);
      await updated();
    }
  }
  return (
    <>
      <div className="tools">
        <select className="filter" aria-label="Kind of organization" value={demo} onChange={e => { setDemo(e.target.value); setPage(1); }}><option value="false">Real organizations</option><option value="true">Demo workspaces</option><option value="">All</option></select>
        <button className="primary" onClick={() => setCreating(true)}>Create organization</button>
      </div>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading /> : (
        <div className="panel" role="region" aria-label="Organizations" tabIndex={0}>
          {!data.items.length ? <Empty title="None found." /> : (
            <table>
              <thead><tr><th>Organization</th><th>Status</th><th>Members</th><th>Projects</th><th><span className="srOnly">Change</span></th></tr></thead>
              <tbody>
                {data.items.map((o: any) => (
                  <tr key={o.id}><td><small>{o.slug}</small>{o.name}{o.demoExpiresAt && <small>Demo until {when(o.demoExpiresAt)}</small>}</td><td><Badge text={o.active ? 'Active' : 'Suspended'} /></td><td>{o._count.memberships}</td><td>{o._count.projects}</td>
                    <td><button aria-label={(o.active ? 'Suspend ' : 'Restore ') + o.name} onClick={() => setTarget({ path: `platform/organizations/${o.id}/status`, name: o.name, active: o.active, effect: 'Nobody can open this organization until it is restored. Its records are kept.' })}>{o.active ? 'Suspend' : 'Restore'}</button></td></tr>
                ))}
              </tbody>
            </table>
          )}
          <Pager page={page} total={data.total} size={50} noun="organizations" onChange={setPage} />
        </div>
      )}
      {target && <StatusForm target={target} onClose={() => setTarget(null)} />}
      {creating && (
        <Modal title="Create organization" onClose={() => setCreating(false)}>
          <form onSubmit={submit} aria-label="Create organization">
            <p>You become its first administrator.</p>
            <Field label="Organization name">{a => <input {...a} name="name" required maxLength={160} />}</Field>
            <Field label="Short name" hint="Lowercase letters, digits and dashes, starting with a letter.">{a => <input {...a} name="slug" required pattern="[a-z][a-z0-9\-]{1,62}" />}</Field>
            {create.error && <p role="alert">{create.error}</p>}
            <div className="actionRow"><button className="primary" disabled={create.busy}>Create organization</button></div>
          </form>
        </Modal>
      )}
    </>
  );
}

function Accounts({ actor }: { actor: string }) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<Target | null>(null);
  const { data, error, refetch } = useApi(`platform/users?page=${page}&q=${encodeURIComponent(q)}`);
  return (
    <>
      <div className="tools"><input className="filter" type="search" aria-label="Search accounts" placeholder="Search by name or email" maxLength={200} value={q} onChange={e => { setQ(e.target.value); setPage(1); }} /></div>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading /> : (
        <div className="panel" role="region" aria-label="Accounts" tabIndex={0}>
          {!data.items.length ? <Empty title="No matching account." /> : (
            <table>
              <thead><tr><th>Account</th><th>Status</th><th>Two-step sign-in</th><th><span className="srOnly">Change</span></th></tr></thead>
              <tbody>
                {data.items.map((u: any) => (
                  <tr key={u.id}><td>{u.name}<small>{u.email}{u.platformAdmin && ' · platform administrator'}</small></td><td><Badge text={u.active ? 'Active' : 'Suspended'} /></td><td>{u.mfaEnabled ? 'On' : 'Off'}</td>
                    <td>{u.id !== actor && <button aria-label={(u.active ? 'Suspend ' : 'Restore ') + u.name} onClick={() => setTarget({ path: `platform/users/${u.id}/status`, name: u.name, active: u.active, effect: 'This person is signed out everywhere and cannot sign in. Approvals they gave stop being valid.' })}>{u.active ? 'Suspend' : 'Restore'}</button>}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <Pager page={page} total={data.total} size={50} noun="accounts" onChange={setPage} />
        </div>
      )}
      {target && <StatusForm target={target} onClose={() => setTarget(null)} />}
    </>
  );
}
