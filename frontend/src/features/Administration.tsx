'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { Modal } from '../components/Modal';
import { Empty, ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { Pager } from '../components/Pager';
import { Tabbed } from '../components/Tabs';
import { api } from '../services/api';
import { useAction, useApi } from '../services/query';
import { when } from '../services/time';
import { OrgAudit } from './Audit';
import { roleNames } from './config';
import { PhaseForm } from './ProjectSettings';
import { Portfolio } from './Reports';
import { Secret } from './Secret';

type Member = { userId: string; admin: boolean; active: boolean; user: { name: string; email: string } };
type Project = { id: string; name: string; key: string; state: string };
type Admin = { members: Member[]; projects: Project[] };
type Template = { name: string; roles: string[] };
type Part = { org: string; data: Admin; updated: () => Promise<void> };
export const projectRoles = ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM', 'ST', 'AU'];

/** ORG-01 to ORG-06, for organization administrators. */
export function Administration({ org, name, actor, updated }: { org: string; name: string; actor: string; updated: () => Promise<void> }) {
  const { data, error, refetch } = useApi<Admin>(`organizations/${org}/admin`);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading rows={6} />;
  const part = { org, data, updated };
  return (
    <Tabbed
      id="organization"
      label="Organization administration"
      panels={[
        ['Members', () => <Members {...part} actor={actor} />],
        ['Invitations', () => <Invitations org={org} />],
        ['Project roles', () => <Grants {...part} />],
        ['Projects', () => <Projects {...part} />],
        ['Organization', () => <Organization {...part} name={name} />],
        ['Audit', () => <OrgAudit org={org} names={new Map(data.members.map(m => [m.userId, m.user.name]))} />],
      ]}
    />
  );
}

function Members({ org, data, actor }: Part & { actor: string }) {
  const [open, setOpen] = useState<string | 'invite' | null>(null);
  const [q, setQ] = useState('');
  const rows = data.members.filter(m => (m.user.name + ' ' + m.user.email).toLowerCase().includes(q.trim().toLowerCase()));
  const chosen = data.members.find(m => m.userId === open);
  return (
    <>
      <div className="tools">
        <input className="filter" type="search" aria-label="Search members" placeholder="Search by name or email" value={q} onChange={e => setQ(e.target.value)} />
        <button className="primary" onClick={() => setOpen('invite')}>Invite member</button>
      </div>
      <div className="panel" role="region" aria-label="Members" tabIndex={0}>
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Membership</th><th><span className="srOnly">Manage</span></th></tr></thead>
          <tbody>
            {rows.map(m => (
              <tr key={m.userId}><td>{m.user.name}</td><td>{m.user.email}</td><td><Badge text={!m.active ? 'Suspended' : m.admin ? 'Administrator' : 'Member'} /></td><td><button aria-label={'Manage ' + m.user.name} onClick={() => setOpen(m.userId)}>Manage</button></td></tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty title="No matching member." />}
      </div>
      {open === 'invite' && <Invite org={org} onClose={() => setOpen(null)} />}
      {chosen && <Manage org={org} member={chosen} self={chosen.userId === actor} onClose={() => setOpen(null)} />}
    </>
  );
}

function Invite({ org, onClose }: { org: string; onClose: () => void }) {
  const { busy, error, run } = useAction();
  const [issued, setIssued] = useState<{ invitation: string; kind: 'invite' | 'join'; expiresAt: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await run(() => api(`organizations/${org}/invitations`, { name: String(fd.get('name')).trim(), email: String(fd.get('email')).trim() }), 'Invitation issued');
    if (r) setIssued(r.value);
  }
  return (
    <Modal title="Invite member" onClose={onClose}>
      {issued ? (
        <>
          <p>{issued.kind === 'join' ? 'This person already has an account. They sign in with it and enter the token under My account.' : 'Send this link to the invited person. They choose their own password.'} It works once and expires on {when(issued.expiresAt)}.</p>
          {issued.kind === 'join' ? <Secret label="Invitation token" value={issued.invitation} note="Shown once. Issue a new invitation if it is lost." /> : <Secret label="Invitation link" value={`${window.location.origin}/#invite=${issued.invitation}`} note="Shown once. Issue a new invitation if it is lost." />}
          <div className="actionRow"><button onClick={onClose}>Done</button></div>
        </>
      ) : (
        <form onSubmit={submit} aria-label="Invite member">
          <Field label="Display name">{a => <input {...a} name="name" required maxLength={160} />}</Field>
          <Field label="Email">{a => <input {...a} name="email" type="email" required />}</Field>
          {error && <p role="alert">{error}</p>}
          <div className="actionRow"><button className="primary" disabled={busy}>Create invitation</button></div>
        </form>
      )}
    </Modal>
  );
}

type Invitation = { id: string; name: string; email: string; expiresAt: string; status: 'Pending' | 'Accepted' | 'Revoked' | 'Expired' };

function Invitations({ org }: { org: string }) {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const base = `organizations/${org}/invitations`;
  const { data, error, refetch } = useApi<{ total: number; items: Invitation[] }>(`${base}?page=${page}`);
  const revoke = useAction();
  return (
    <div className="stack">
      <div className="tools"><button className="primary" onClick={() => { setPage(1); setOpen(true); }}>Invite member</button></div>
      {open && <Invite org={org} onClose={() => setOpen(false)} />}
      {revoke.error && <p role="alert">{revoke.error}</p>}
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading /> : (
        <div className="panel" role="region" aria-label="Invitations" tabIndex={0}>
          {!data.total ? <Empty title="No invitations issued." /> : (
            <>
              <table>
                <thead><tr><th>Invitee</th><th>Status</th><th>Expires</th><th><span className="srOnly">Actions</span></th></tr></thead>
                <tbody>{data.items.map(i => (
                  <tr key={i.id}>
                    <td>{i.name}<small>{i.email}</small></td><td><Badge text={i.status} /></td><td>{when(i.expiresAt)}</td>
                    <td>{i.status === 'Pending' && <button disabled={revoke.busy} aria-label={`Revoke invitation for ${i.email}`} onClick={() => {
                      if (confirm(`Revoke the invitation for ${i.email}?`)) void revoke.run(() => api(`${base}/${i.id}/revoke`, {}), 'Invitation revoked');
                    }}>Revoke</button>}</td>
                  </tr>
                ))}</tbody>
              </table>
              <Pager page={page} total={data.total} size={50} noun="invitations" onChange={setPage} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Manage({ org, member, self, onClose }: { org: string; member: Member; self: boolean; onClose: () => void }) {
  const { busy, error, run } = useAction();
  const [token, setToken] = useState('');
  const base = `organizations/${org}/`;
  const { userId } = member;
  const act = (path: string, body: object, done: string) => run(() => api(base + path, { userId, ...body }), done);
  async function suspend() {
    if (confirm(`Suspend ${member.user.name}? They are signed out everywhere, and approvals they gave stop being valid.`)) await act('members/status', { active: false }, 'Membership suspended');
  }
  return (
    <Modal title={member.user.name} note={member.user.email} onClose={onClose}>
      {!member.active ? (
        <><p>This membership is suspended, so the person cannot open the organization.</p><div className="actionRow"><button className="primary" disabled={busy} onClick={() => act('members/status', { active: true }, 'Membership restored')}>Restore membership</button></div></>
      ) : (
        <>
          <h3>Administration</h3>
          <p>Administrators manage members, roles and projects. This gives no access to project evidence.</p>
          <div className="actionRow"><button disabled={busy} onClick={() => act('members/admin', { admin: !member.admin }, member.admin ? 'Administrator removed' : 'Administrator added')}>{member.admin ? 'Remove as administrator' : 'Make administrator'}</button></div>
          <h3>Organization audit</h3>
          <p>An appointed auditor can read the audit history of the whole organization.</p>
          <div className="actionRow"><button disabled={busy} onClick={() => act('auditors', { auditor: true }, 'Auditor appointed')}>Appoint as auditor</button><button disabled={busy} onClick={() => act('auditors', { auditor: false }, 'Auditor removed')}>Remove as auditor</button></div>
          <h3>Account access</h3>
          {token ? <Secret label="Password reset link" value={`${window.location.origin}/#reset=${token}`} note="Shown once. It expires soon and works only once." /> : <div className="actionRow"><button disabled={busy} onClick={async () => { const r = await run(() => api(base + 'recovery', { userId }), 'Reset link issued'); if (r) setToken(r.value.recovery); }}>Issue password reset</button>{!self && <button disabled={busy} onClick={suspend}>Suspend membership</button>}</div>}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

function Grants({ org, data, updated }: Part) {
  const templates = useApi<Template[]>(`organizations/${org}/templates`);
  const [project, setProject] = useState(data.projects[0]?.id ?? '');
  const [page, setPage] = useState(1);
  const current = useApi<{ total: number; items: { userId: string; role: string; name: string }[] }>(project ? `organizations/${org}/projects/${project}/grants?page=${page}` : null);
  const grant = useAction();
  const revoke = useAction();
  const save = useAction();
  const base = `organizations/${org}/`;
  const members = data.members.filter(m => m.active);
  const people = (a: object) => <select {...a} name="userId" required defaultValue=""><option value="">Choose member</option>{members.map(m => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}</select>;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const [type, value] = String(fd.get('access')).split(/:(.*)/s);
    if (await grant.run(() => api(base + 'grants', { projectId: project, userId: fd.get('userId'), [type]: value }), 'Role granted')) await updated();
  }
  async function take(userId: string, role: string, name: string) {
    if (!confirm(`Remove ${roleNames[role]} from ${name}? Approvals that depend on this role stop being valid.`)) return;
    if (await revoke.run(() => api(base + 'grants/revoke', { projectId: project, userId, role }), 'Role removed')) await updated();
  }
  async function store(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const roles = fd.getAll('roles');
    if (!roles.length) return save.setError('Choose at least one role.');
    if (await save.run(() => api(base + 'templates', { name: String(fd.get('name')).trim(), roles }), 'Template saved')) form.reset();
  }
  if (!data.projects.length) return <div className="panel"><Empty title="Create a project first." /></div>;
  return (
    <div className="stack">
      <label className="picker">Project<select value={project} onChange={e => { setProject(e.target.value); setPage(1); revoke.setError(''); }}>{data.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <div className="split even">
        <form className="panel cardForm" onSubmit={submit} aria-label="Grant project role">
          <h2 className="flat">Grant a role</h2>
          <Field label="Member">{people}</Field>
          <Field label="Role or template">{a => (
            <select {...a} name="access" required defaultValue="">
              <option value="">Choose role</option>
              <optgroup label="Roles">{projectRoles.map(r => <option key={r} value={'role:' + r}>{roleNames[r]}</option>)}</optgroup>
              {!!templates.data?.length && <optgroup label="Templates">{templates.data.map(t => <option key={t.name} value={'template:' + t.name}>{t.name} ({t.roles.map(r => roleNames[r]).join(', ')})</option>)}</optgroup>}
            </select>
          )}</Field>
          {grant.error && <p role="alert">{grant.error}</p>}
          <div className="actionRow"><button className="primary" disabled={grant.busy}>Grant project role</button></div>
        </form>
        <section className="panel card">
          <h2>Current roles</h2>
          {revoke.error && <p role="alert">{revoke.error}</p>}
          {current.error ? <ErrorState error={current.error} retry={() => current.refetch()} /> : !current.data ? <Loading /> : (
            <>
              {!current.data.total && <Empty title="No project roles assigned." />}
              <ul className="rows">{current.data.items.map(g => (
                <li key={g.userId + g.role}><div>{g.name}<small>{roleNames[g.role]}</small></div><button disabled={revoke.busy} aria-label={`Remove ${roleNames[g.role]} from ${g.name}`} onClick={() => take(g.userId, g.role, g.name)}>Remove</button></li>
              ))}</ul>
              {current.data.total > 0 && <Pager page={page} total={current.data.total} size={50} noun="role grants" onChange={setPage} />}
            </>
          )}
        </section>
      </div>
      <section className="panel card">
        <h2>Role templates</h2>
        <p>A template grants several project roles at once. Changing it later does not change roles already granted.</p>
        {templates.data?.length ? <ul className="rows">{templates.data.map(t => <li key={t.name}><div>{t.name}<small>{t.roles.map(r => roleNames[r]).join(', ')}</small></div><button disabled={save.busy} aria-label={'Delete template ' + t.name} onClick={() => save.run(() => api(base + 'templates', { ...t, remove: true }), 'Template deleted')}>Delete</button></li>)}</ul> : <p className="muted">No templates yet.</p>}
        <form onSubmit={store} aria-label="Save role template">
          <Field label="Template name">{a => <input {...a} name="name" required maxLength={60} />}</Field>
          <fieldset className="outcomes"><legend>Roles in this template</legend>{projectRoles.map(r => <label key={r}><input type="checkbox" name="roles" value={r} />{roleNames[r]}</label>)}</fieldset>
          {save.error && <p role="alert">{save.error}</p>}
          <div className="actionRow"><button disabled={save.busy}>Save template</button></div>
        </form>
      </section>
    </div>
  );
}

function Projects({ org, data, updated }: Part) {
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const create = useAction();
  const chosen = data.projects.find(p => p.id === open);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const text = (k: string) => String(fd.get(k)).trim();
    const pm = text('pmUserId');
    if (await create.run(() => api(`organizations/${org}/projects`, { name: text('name'), key: text('key'), description: text('description'), platform: text('platform'), ...(pm ? { pmUserId: pm } : {}) }), 'Project created')) {
      setOpen(null);
      await updated();
    }
  }
  return (
    <>
      <div className="tools"><button className="primary" onClick={() => setOpen('new')}>Create project</button></div>
      <div className="panel" role="region" aria-label="Projects" tabIndex={0}>
        {!data.projects.length ? <Empty title="No projects yet." /> : (
          <table>
            <thead><tr><th>Project</th><th>Status</th><th><span className="srOnly">Change</span></th></tr></thead>
            <tbody>{data.projects.map(p => <tr key={p.id}><td><small>{p.key}</small>{p.name}</td><td><Badge text={p.state} /></td><td><button aria-label={'Change status of ' + p.name} onClick={() => setOpen(p.id)}>Change status</button></td></tr>)}</tbody>
          </table>
        )}
      </div>
      {open === 'new' && (
        <Modal title="Create project" note="New projects start as Draft" onClose={() => setOpen(null)}>
          <form onSubmit={submit} aria-label="Create project">
            <Field label="Project name">{a => <input {...a} name="name" required maxLength={160} />}</Field>
            <Field label="Project key" hint="2 to 12 capital letters and digits, starting with a letter. It cannot be changed later.">{a => <input {...a} name="key" pattern="[A-Z][A-Z0-9]{1,11}" required />}</Field>
            <Field label="Description" optional>{a => <textarea {...a} name="description" rows={3} maxLength={2000} />}</Field>
            <Field label="Platform">{a => <input {...a} name="platform" required maxLength={160} defaultValue="Web" />}</Field>
            <Field label="Project Manager" optional>{a => <select {...a} name="pmUserId" defaultValue=""><option value="">Assign later</option>{data.members.filter(m => m.active).map(m => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}</select>}</Field>
            {create.error && <p role="alert">{create.error}</p>}
            <div className="actionRow"><button className="primary" disabled={create.busy}>Create project</button></div>
          </form>
        </Modal>
      )}
      {chosen && <Modal title={chosen.name} note={chosen.key} onClose={() => setOpen(null)}><PhaseForm key={chosen.state} org={org} project={chosen} updated={async () => { setOpen(null); await updated(); }} /></Modal>}
    </>
  );
}

function Organization({ org, name, updated }: Part & { name: string }) {
  const rename = useAction();
  const publish = useAction();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = String(new FormData(e.currentTarget).get('name')).trim();
    if (await rename.run(() => api(`organizations/${org}/settings`, { name: next }), 'Organization renamed')) await updated();
  }
  async function toggle(enabled: boolean) {
    if (!enabled && !confirm('Turn off public reports? Every published link stops working and cannot be restored.')) return;
    await publish.run(() => api(`organizations/${org}/public-reports`, { enabled }), enabled ? 'Public reports allowed' : 'Public reports turned off');
  }
  return (
    <div className="stack">
      <div className="split even">
        <form className="panel cardForm" onSubmit={submit} aria-label="Organization name">
          <h2 className="flat">Name</h2>
          <Field label="Organization name">{a => <input {...a} name="name" key={name} required maxLength={160} defaultValue={name} />}</Field>
          {rename.error && <p role="alert">{rename.error}</p>}
          <div className="actionRow"><button className="primary" disabled={rename.busy}>Save name</button></div>
        </form>
        <section className="panel card">
          <h2>Public reports</h2>
          <p>When allowed, a Project Manager or QA Lead can publish the totals of a released version to anyone with the link.</p>
          {publish.error && <p role="alert">{publish.error}</p>}
          <div className="actionRow"><button disabled={publish.busy} onClick={() => toggle(true)}>Allow public reports</button><button disabled={publish.busy} onClick={() => toggle(false)}>Turn off public reports</button></div>
        </section>
      </div>
      <h3>Project portfolio</h3>
      <Portfolio org={org} />
    </div>
  );
}
