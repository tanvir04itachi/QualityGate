'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Activity, Bell, Boxes, ChevronRight, ClipboardList, GitPullRequest, LayoutDashboard, LogOut, Menu, PanelLeft, ShieldCheck } from 'lucide-react';
import { Toaster } from 'sonner';
import { Account } from '../features/Account';
import { Administration } from '../features/Administration';
import { Approvals } from '../features/Approvals';
import { Audit } from '../features/Audit';
import { Automation } from '../features/Automation';
import { groups, home, labels, roleNames } from '../features/config';
import { Defects } from '../features/Defects';
import { Entry } from '../features/Entry';
import { Gates } from '../features/Gates';
import { Impact } from '../features/Impact';
import { Inbox } from '../features/Inbox';
import { Overview } from '../features/Overview';
import { Platform } from '../features/Platform';
import { Policies } from '../features/Policies';
import { Records } from '../features/Records';
import { DemoWorkspace } from '../features/ReleaseActions';
import { Me } from '../components/Reference';
import { Releases } from '../features/Releases';
import { Reports } from '../features/Reports';
import { Runner } from '../features/Runner';
import { Cases, Cycles, Modules, Suites } from '../features/TestDesign';
import { Trace } from '../features/Trace';
import { api, ApiError, EXPIRED } from '../services/api';
import { queryClient, refreshAll, useApi } from '../services/query';
import { setZone } from '../services/time';

const icons = [LayoutDashboard, ClipboardList, Boxes, GitPullRequest, Activity];
const uuid = /^[0-9a-f-]{36}$/i;
const logoutEvent = 'qualitygate:logout';
/** FR-03-06: archived projects never open by default; the selector lists them apart. */
const current = (org: any): any[] => (org?.projects || []).filter((p: any) => p.state !== 'Archived');

function Workspace() {
  const [me, setMe] = useState<any>();
  const [projectId, chooseProject] = useState('');
  const [orgId, chooseOrg] = useState('');
  const [place, setPlace] = useState<{ view: string; item?: string }>({ view: '' });
  const [error, fail] = useState('');
  const [mobile, menu] = useState(false);
  const [notice, setNotice] = useState('');
  const loadVersion = useRef(0);

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    try {
      const user = await api('me?archived=true');
      if (version !== loadVersion.current) return;
      const url = new URLSearchParams(window.location.search);
      const org = user.organizations.find((o: any) => o.id === url.get('org')) || user.organizations[0];
      const p = org?.projects.find((x: any) => x.id === url.get('project')) || current(org)[0] || org?.projects[0];
      const first = home[p?.grants[0]?.role || (org?.memberships[0]?.admin ? 'OA' : 'PA')] || 'reports';
      const wanted = url.get('view') || '';
      const item = url.get('item') || '';
      setMe(user);
      chooseOrg(org?.id || '');
      chooseProject(p?.id || '');
      setPlace(Object.hasOwn(labels, wanted) ? { view: wanted, item: uuid.test(item) ? item : undefined } : { view: first });
      fail('');
    } catch (e) {
      if (version !== loadVersion.current) return;
      if (e instanceof ApiError && [401, 403].includes(e.status)) {
        queryClient.clear();
        setMe(null);
        fail('');
      } else fail((e as Error).message);
    }
  }, []);
  /** The signed-in person or role changed: nothing cached or addressed for the previous one may remain. */
  const restart = useCallback(async () => {
    queryClient.clear();
    window.history.replaceState(null, '', '/');
    await load();
  }, [load]);

  useEffect(() => {
    load();
    const restore = (e: PageTransitionEvent) => { if (e.persisted) load(); };
    window.addEventListener('pageshow', restore);
    window.addEventListener('popstate', load);
    const expired = () => {
      loadVersion.current++;
      queryClient.clear();
      setNotice('Your session ended. Sign in again to continue.');
      setMe(null);
    };
    const signedOut = (e: StorageEvent) => {
      if (e.key !== logoutEvent || !e.newValue) return;
      loadVersion.current++;
      queryClient.clear();
      setMe(null);
      fail('');
    };
    window.addEventListener(EXPIRED, expired);
    window.addEventListener('storage', signedOut);
    return () => {
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('popstate', load);
      window.removeEventListener(EXPIRED, expired);
      window.removeEventListener('storage', signedOut);
    };
  }, [load]);
  const signedIn = !!me;
  useEffect(() => {
    if (!signedIn) return;
    const check = () => {
      if (document.cookie.split('; ').some(cookie => cookie.startsWith('qg_csrf='))) return;
      loadVersion.current++;
      queryClient.clear();
      setMe(null);
      fail('');
    };
    const activated = () => {
      if (document.visibilityState === 'visible') check();
    };
    // Some browsers defer storage events in background tabs. The shared cookie
    // also changes when another tab logs out, with no extra requests needed.
    const timer = window.setInterval(check, 1000);
    document.addEventListener('visibilitychange', activated);
    window.addEventListener('focus', activated);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', activated);
      window.removeEventListener('focus', activated);
    };
  }, [signedIn]);
  const unread = useApi<{ unread: number }>(me && projectId ? `projects/${projectId}/notifications/count` : null);

  if (!me && error)
    return <main className="center"><h1>Workspace unavailable</h1><p role="alert">{error}</p><button onClick={load}>Retry connection</button></main>;
  if (me === undefined) return <main className="center"><ShieldCheck /><p>Opening QualityGate…</p></main>;
  if (me === null) return <Entry notice={notice} onLogin={async () => { queryClient.clear(); setNotice(''); await load(); }} />;

  const org = me.organizations.find((o: any) => o.id === orgId);
  const p = org?.projects.find((x: any) => x.id === projectId);
  setZone(me.preferences?.timezone || p?.timezone);
  const roles: string[] = p?.grants.map((g: any) => g.role) || [];
  const admin = org?.memberships[0]?.admin;
  const role = roles[0] || (admin ? 'OA' : me.platformAdmin ? 'PA' : '');
  const can = (v: string): boolean => {
    if (v === 'account') return true;
    if (v === 'organization') return !!admin;
    if (v === 'platform') return !!me.platformAdmin;
    if (v === 'audit') return roles.some(r => ['PM', 'QL', 'RM', 'AU'].includes(r));
    if (['overview', 'reports', 'notifications'].includes(v)) return !!p;
    return !!p && roles.some(r => r !== 'ST');
  };
  const active = can(place.view) ? place.view : home[role];
  const item = active === place.view ? place.item : undefined;
  const inbox = unread.data?.unread ?? 0;

  function address(view: string, project = projectId, organization = orgId, record?: string) {
    window.history.pushState(null, '', '/?' + new URLSearchParams({ org: organization, project, view, ...(record ? { item: record } : {}) }));
    setPlace({ view, item: record });
    menu(false);
  }
  function go(view: string, record?: string) {
    address(view, projectId, orgId, record);
    // Colleagues change the same evidence: opening a screen, even the current one, reads it again.
    void refreshAll();
  }
  function switchTo(organization: any, project: any) {
    queryClient.clear();
    chooseOrg(organization.id);
    chooseProject(project?.id || '');
    address(home[project?.grants[0]?.role || 'OA'], project?.id || '', organization.id);
  }
  async function attempt(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const signout = () => attempt(async () => {
    await api('auth/logout', {});
    loadVersion.current++;
    queryClient.clear();
    window.history.replaceState(null, '', '/');
    setMe(null);
    fail('');
    try {
      window.localStorage.setItem(logoutEvent, crypto.randomUUID());
    } catch {
      // The API has already revoked the session if browser storage is unavailable.
    }
  });

  const screen = () => {
    if (active === 'account') return <Account me={me} updated={load} signedOut={() => { queryClient.clear(); setNotice('Your password was changed. Sign in with the new one.'); setMe(null); }} />;
    if (active === 'platform') return <Platform actor={me.id} updated={load} />;
    if (active === 'organization') return <Administration key={orgId} org={orgId} name={org.name} actor={me.id} updated={load} />;
    if (!p || !can(active)) return <p>No project roles assigned. Your organization administrator can grant project access.</p>;
    const key = [me.id, p.id, active, item].join();
    if (active === 'overview') return <Overview key={key} project={p.id} can={can} go={go} item={item} />;
    if (active === 'slots') return <Runner key={key} project={p.id} roles={roles} actor={me.id} go={go} item={item} />;
    const release = { project: p.id, roles, actor: me.id, go, item };
    if (active === 'releases') return <Releases key={key} {...release} />;
    if (active === 'approvals') return <Approvals key={key} {...release} />;
    if (active === 'gates') return <Gates key={key} {...release} />;
    if (active === 'modules') return <Modules key={key} {...release} org={orgId} updated={load} />;
    if (active === 'cases') return <Cases key={key} {...release} />;
    if (active === 'suites') return <Suites key={key} {...release} />;
    if (active === 'cycles') return <Cycles key={key} {...release} />;
    if (active === 'defects') return <Defects key={key} {...release} />;
    if (active === 'policies') return <Policies key={key} {...release} />;
    if (active === 'automation') return <Automation key={key} {...release} />;
    if (active === 'impact') return <Impact key={key} {...release} />;
    if (active === 'trace') return <Trace key={key} {...release} />;
    if (active === 'reports') return <Reports key={key} {...release} org={orgId} />;
    if (active === 'audit') return <Audit key={key} project={p.id} org={orgId} roles={roles} go={go} />;
    if (active === 'notifications') return <Inbox key={key} project={p.id} can={can} go={go} />;
    return <Records key={key} view={active} {...release} />;
  };

  return (
    <main className="app">
      <Toaster position="bottom-right" />
      <aside className={mobile ? 'shown' : ''}>
        <div className="brand"><ShieldCheck />QualityGate</div>
        <div className="orgName">{org?.name || 'Platform administration'}</div>
        {groups.map(([name, items], i) => {
          const Icon = icons[i];
          const visible = items.filter(can);
          return visible.length > 0 && (
            <section key={name}>
              <h3><Icon size={13} />{name}</h3>
              {visible.map(v => (
                <button key={v} className={active === v ? 'active' : ''} aria-current={active === v ? 'page' : undefined} onClick={() => go(v)}>{labels[v]}</button>
              ))}
            </section>
          );
        })}
      </aside>
      <section className="main">
        <header>
          <button aria-label="Toggle navigation" aria-expanded={mobile} onClick={() => menu(!mobile)} className="hamb"><Menu size={18} /></button>
          <PanelLeft size={17} />
          <span>{org?.name || 'Platform'}</span>
          <ChevronRight size={13} />
          <strong>{p?.name || 'Administration'}</strong>
          <i />
          {p && (
            <button aria-label={`Inbox, ${inbox} unread`} onClick={() => go('notifications')}>
              <Bell size={15} />{inbox > 0 && <b className="count">{inbox > 99 ? '99+' : inbox}</b>}
            </button>
          )}
          <button onClick={signout} aria-label="Sign out"><LogOut size={15} /><span className="wideOnly">Sign out</span></button>
        </header>
        <div className="content">
          {org?.demoExpiresAt && (
            <div className="demo">
              <ShieldCheck size={16} /><strong>Fictional demo</strong><span>Isolated workspace</span>
              <button
                onClick={() => confirm('Reset this fictional workspace and discard its demo changes?') && attempt(async () => { await api('demo/sessions/reset', { confirm: true }); await restart(); })}
              >
                Reset demo
              </button>
              <label>
                Act as{' '}
                <select aria-label="Demo role" value={role} onChange={e => { const next = e.target.value; attempt(async () => { await api('demo/role', { role: next }); await restart(); }); }}>
                  {['QA', 'DEV', 'QL', 'RM', 'PM'].map(r => <option key={r} value={r}>{roleNames[r]}</option>)}
                </select>
              </label>
            </div>
          )}
          <div className="pageHead">
            <div><small>{p?.key || 'WORKSPACE'} / {roleNames[role] || 'Account'}</small><h1>{labels[active] || 'Workspace'}</h1></div>
            <div className="identity"><b>{me.name.slice(0, 1)}</b><div>{me.name}<small>{roleNames[role] || 'Member'}</small></div></div>
          </div>
          {me.organizations.length > 1 && (
            <label className="switcher">
              Organization
              <select value={orgId} onChange={e => { const o = me.organizations.find((a: any) => a.id === e.target.value); switchTo(o, current(o)[0] || o.projects[0]); }}>
                {me.organizations.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          )}
          {org?.projects.length > 1 && (
            <label className="switcher">
              Project
              <select value={projectId} onChange={e => switchTo(org, org.projects.find((a: any) => a.id === e.target.value))}>
                {current(org).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}
                {current(org).length < org.projects.length && (
                  <optgroup label="Archived · read-only">
                    {org.projects.filter((x: any) => x.state === 'Archived').map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </optgroup>
                )}
              </select>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <Me.Provider value={me.id}><DemoWorkspace.Provider value={!!org?.demoExpiresAt}>{screen()}</DemoWorkspace.Provider></Me.Provider>
        </div>
      </section>
    </main>
  );
}

export default function Page() {
  return (
    <QueryClientProvider client={queryClient}>
      <Workspace />
    </QueryClientProvider>
  );
}
