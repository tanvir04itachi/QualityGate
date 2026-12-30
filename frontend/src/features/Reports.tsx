'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { Pager } from '../components/Pager';
import { Distribution, Empty, ErrorState, Loading, Metric, percent } from '../components/States';
import { Badge } from '../components/Status';
import { Tabbed } from '../components/Tabs';
import { api } from '../services/api';
import { useAction, useAll, useApi } from '../services/query';
import { when } from '../services/time';
import { human } from './config';
import { GateTable } from './ReleaseParts';
import { Secret } from './Secret';
import { Screen } from './TestDesign';

export function Reports(p: Screen & { org: string }) {
  const reader = p.roles.some(r => r !== 'ST');
  const publisher = p.roles.some(r => ['PM', 'QL'].includes(r));
  const panels: [string, () => React.ReactNode][] = [
    ['Release summary', () => <Summary project={p.project} />],
    ['Dashboard', () => <Dashboard {...p} reader={reader} />],
    ['Trends', () => <Trends project={p.project} />],
  ];
  if (reader) panels.push(['Workload', () => <Workload project={p.project} />], ['Exports', () => <Exports {...p} />]);
  panels.push(['Portfolio', () => <Portfolio org={p.org} />]);
  if (publisher) panels.push(['Public reports', () => <PublicReports project={p.project} />]);
  return <Tabbed id="reports" label="Reports" panels={panels} />;
}

function Summary({ project }: { project: string }) {
  const [release, setRelease] = useState('');
  const { data, error, refetch } = useApi(`projects/${project}/summary${release ? '?release=' + release : ''}`);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading rows={6} />;
  const report = data.report;
  const m = report?.metrics;
  if (!data.releases.length) return <div className="panel"><Empty title="No release exists yet." /></div>;
  return (
    <div className="stack">
      <div className="tools">
        <label className="picker">Release candidate<select value={release || data.selected || ''} onChange={e => setRelease(e.target.value)}>{data.releases.map((r: any) => <option value={r.id} key={r.id}>{r.key} · {r.title}</option>)}</select></label>
        {report && <a className="button" href={`/api/v1/projects/${project}/reports/summary.csv?release=${data.selected}`}>Export summary</a>}
      </div>
      {!report ? <div className="panel"><Empty title="Freeze a release baseline to see its evidence." /></div> : (
        <>
          <div className="metrics flush">
            <Metric label="Readiness" value={report.readiness} tone={report.readiness === 'Eligible' ? undefined : 'bad'} note={!data.evaluation ? 'Not evaluated yet' : data.evaluation.stale ? 'Changed since the last evaluation' : 'Matches the last evaluation'} />
            <Metric label="Pass rate" ratio={{ value: m.passRate, numerator: m.passed, denominator: m.total - m.skipped }} />
            <Metric label="Execution completion" ratio={{ value: m.completion, numerator: m.accounted, denominator: m.total }} />
            <Metric label="Open critical" value={m.critical} tone={m.critical ? 'bad' : undefined} note={`${m.high} high priority`} />
          </div>
          <h3>Gate evidence</h3>
          <GateTable gates={report.gates} />
        </>
      )}
    </div>
  );
}

/** ANA-01: live figures, narrowed by release, candidate, cycle, environment and dates. */
function Dashboard({ project, go, reader }: Screen & { reader: boolean }) {
  const [filter, setFilter] = useState<Record<string, string>>({});
  const releases = useApi(`projects/${project}/summary`);
  const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v));
  const { data, error, refetch } = useApi(`projects/${project}/dashboard?${query}`);
  const set = (key: string, value: string) => setFilter(f => ({ ...f, [key]: value }));
  const active = [...query.keys()].length > 0;
  return (
    <div className="stack">
      <div className="tools">
        <select className="filter" aria-label="Filter by release" value={filter.release || ''} onChange={e => set('release', e.target.value)}><option value="">All releases</option>{(releases.data?.releases || []).map((r: any) => <option key={r.id} value={r.id}>{r.key} · {r.title}</option>)}</select>
        {reader && ([['build', 'builds'], ['cycle', 'cycles'], ['environment', 'environments']] as const).map(([key, kind]) => <RecordFilter key={key} project={project} name={key} kind={kind} value={filter[key] || ''} onChange={v => set(key, v)} />)}
        <label className="picker">From<input type="date" value={filter.from || ''} max={filter.to || undefined} onChange={e => set('from', e.target.value)} /></label>
        <label className="picker">To<input type="date" value={filter.to || ''} min={filter.from || undefined} onChange={e => set('to', e.target.value)} /></label>
        {active && <button onClick={() => setFilter({})}>Clear filters</button>}
      </div>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading rows={6} /> : (
        <>
          <div className="metrics flush">
            <Metric label="Execution completion" ratio={data.execution.completion} />
            <Metric label="Pass rate" ratio={data.execution.passRate} />
            <Metric label="Unresolved defects" value={data.defects.unresolved} note={`${data.defects.bySeverity.Critical} critical, ${data.defects.bySeverity.Major} major`} />
            <Metric label="Release readiness" value={data.readiness?.status ?? 'N/A'} note={data.readiness ? `${data.readiness.failing.length} blocking gates not passed` : 'Choose a release with a baseline'} />
          </div>
          <div className="split even">
            <section className="panel card"><h2>Test results</h2>{(filter.from || filter.to) && <p className="muted">Slots last changed in this period (UTC days).</p>}<Distribution counts={data.execution.counts} total={data.execution.total} /></section>
            <section className="panel card">
              <h2>Unresolved critical defects</h2>
              {!data.defects.unverifiedCritical.length ? <p className="muted">None.</p> : <ul className="rows">{data.defects.unverifiedCritical.map((d: any) => <li key={d.id}><div><small>{d.key}</small>{reader ? <button className="link" onClick={() => go('defects', d.id)}>{d.title}</button> : d.title}</div><Badge text={d.state} /></li>)}</ul>}
              {data.coverage && <p>Coverage: {data.coverage.designed} of {data.coverage.requirements} requirements have a test, {data.coverage.verified} are verified.</p>}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
function RecordFilter({ project, name, kind, value, onChange }: { project: string; name: string; kind: string; value: string; onChange: (v: string) => void }) {
  const { data } = useAll(project, kind, '');
  return <select className="filter" aria-label={'Filter by ' + name} value={value} onChange={e => onChange(e.target.value)}><option value="">All {kind}</option>{(data || []).map(r => <option key={r.id} value={r.id}>{r.key} · {r.title}</option>)}</select>;
}

/** The number is always written out; the bar only makes rows easy to compare. */
function Share({ ratio, className }: { ratio: any; className: string }) {
  return <div className="share"><span className="bar" aria-hidden="true"><i className={className} style={{ width: (ratio.value ?? 0) + '%' }} /></span><span>{percent(ratio.value)} <small className="muted">{ratio.numerator} of {ratio.denominator}</small></span></div>;
}
function Trends({ project }: { project: string }) {
  const { data, error, refetch } = useApi(`projects/${project}/trends`);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading rows={6} />;
  return (
    <div className="stack">
      <p className="muted">{data.period.from ? `All recorded work, ${when(data.period.from)} to ${when(data.period.to)}.` : 'No test cycle, slot or defect is recorded yet.'}</p>
      <div className="metrics three flush">
        <Metric label="Defect reopen rate" ratio={data.reopenRate} note={data.reopenRate.smallSample ? `${data.reopenRate.numerator} of ${data.reopenRate.denominator}, too few to judge` : undefined} />
        <Metric label="Regression pass rate" ratio={data.regression.passRate} />
        <Metric label="Defects found after release" value={data.postRelease.reduce((n: number, r: any) => n + r.defects, 0)} note={data.postRelease.map((r: any) => `${r.key}: ${r.defects}`).join(', ') || 'None recorded'} />
      </div>
      <h3>Test cycles, oldest first</h3>
      <div className="panel" role="region" aria-label="Cycle trend" tabIndex={0}>
        {!data.cycles.length ? <Empty title="No cycle has started yet." /> : (
          <table>
            <thead><tr><th>Cycle</th><th>Created</th><th>Status</th><th>Completion</th><th>Pass rate</th></tr></thead>
            <tbody>{data.cycles.map((c: any) => <tr key={c.id}><td><small>{c.key} · {c.type}</small>{c.title}</td><td>{when(c.createdAt)}</td><td><Badge text={c.state} /></td><td><Share ratio={c.completion} className="fill-in-progress" /></td><td><Share ratio={c.passRate} className="fill-passed" /></td></tr>)}</tbody>
          </table>
        )}
      </div>
      <section className="panel card"><h2>How these are calculated</h2><dl>{Object.entries(data.definitions).map(([k, v]) => <div key={k}><dt>{{ reopenRate: 'Reopen rate', postRelease: 'Found after release', completion: 'Completion', passRate: 'Pass rate' }[k] ?? human(k)}</dt><dd>{String(v)}</dd></div>)}</dl></section>
    </div>
  );
}

function Workload({ project }: { project: string }) {
  const { data, error, refetch } = useApi<any[]>(`projects/${project}/workload`);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  return (
    <div className="panel" role="region" aria-label="Workload" tabIndex={0}>
      {!data.length ? <Empty title="Nothing is assigned yet." /> : (
        <table>
          <thead><tr><th>Member</th><th>Open test slots</th><th>Finished test slots</th><th>Unresolved defects</th></tr></thead>
          <tbody>{[...data].sort((a, b) => b.openSlots + b.openDefects - a.openSlots - a.openDefects).map(r => <tr key={r.userId}><td>{r.name}{r.former && <small>No longer a member. Reassign open work.</small>}</td><td>{r.openSlots}</td><td>{r.completedSlots}</td><td>{r.openDefects}</td></tr>)}</tbody>
        </table>
      )}
    </div>
  );
}

const datasets: Record<string, string> = { executions: 'Test executions', defects: 'Defects', traceability: 'Traceability matrix', requirements: 'Requirements', cases: 'Test cases', audit: 'Audit history' };
function Exports({ project, roles }: Screen) {
  const [set, setSet] = useState('executions');
  const [release, setRelease] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [check, setCheck] = useState<any>(null);
  const summary = useApi(`projects/${project}/summary`);
  const { busy, error, setError, run } = useAction();
  const offered = Object.entries(datasets).filter(([k]) => k !== 'audit' || roles.some(r => ['PM', 'QL', 'RM', 'AU'].includes(r)));
  // Only these exports can be limited to one release.
  const scoped = ['executions', 'traceability'].includes(set);
  const href = (format: string) => `/api/v1/projects/${project}/exports/${set}?` + new URLSearchParams({ format, ...(scoped && release ? { release } : {}), ...(set === 'audit' && from ? { from } : {}), ...(set === 'audit' && to ? { to } : {}) });
  async function verify(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setCheck(null);
    setError('');
    if (!file) return;
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const sha256 = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
    const r = await run(() => api(`projects/${project}/exports/verify`, { sha256 }));
    if (r) setCheck(r.value);
  }
  return (
    <div className="split even">
      <section className="panel card">
        <h2>Export data</h2>
        <div className="fields">
          <Field label="Data">{a => <select {...a} value={set} onChange={e => setSet(e.target.value)}>{offered.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Field>
          {scoped && <Field label="Release" optional>{a => <select {...a} value={release} onChange={e => setRelease(e.target.value)}><option value="">All</option>{(summary.data?.releases || []).map((r: any) => <option key={r.id} value={r.id}>{r.key} · {r.title}</option>)}</select>}</Field>}
          {set === 'audit' && <div className="pair"><Field label="From" optional>{a => <input {...a} type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />}</Field><Field label="To" optional>{a => <input {...a} type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />}</Field></div>}
        </div>
        <div className="actionRow"><a className="button" href={href('csv')}>Download CSV</a><a className="button" href={href('xlsx')}>Download Excel</a></div>
        <p className="muted">Every download is recorded in the audit history with its checksum. A list above the row limit is cut there, and its file name then ends in “first-…-rows”.</p>
      </section>
      <section className="panel card">
        <h2>Check an exported file</h2>
        <p>Choose a file that was exported from this project. Its checksum is compared with the recorded exports. The file stays on your computer.</p>
        <Field label="Exported file">{a => <input {...a} type="file" disabled={busy} onChange={verify} />}</Field>
        {error && <p role="alert">{error}</p>}
        {check && <Verdict check={check} />}
      </section>
    </div>
  );
}
function Verdict({ check }: { check: { verified: boolean; dataset?: string; exportedAt?: string; exportedBy?: string } }) {
  return <p role="status" className="notice">{check.verified ? `This file is unchanged since ${check.exportedBy} exported it on ${when(check.exportedAt!)}.` : 'No export from this project has this checksum. The file was changed, or it came from somewhere else.'}</p>;
}

export function Portfolio({ org }: { org: string }) {
  const { data, error, refetch } = useApi(`organizations/${org}/portfolio`);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading />;
  return (
    <div className="panel" role="region" aria-label="Project portfolio" tabIndex={0}>
      {!data.projects.length ? <Empty title="No projects to show." /> : (
        <table>
          <thead><tr><th>Project</th><th>Status</th><th>Latest release</th><th>Last evaluation</th><th>Open defects</th></tr></thead>
          <tbody>
            {data.projects.map((p: any) => (
              <tr key={p.id}>
                <td><small>{p.key}</small>{p.name}</td>
                <td><Badge text={p.state} /></td>
                <td>{p.release ? <><small>{p.release.key} · {p.release.title}</small><Badge text={p.release.state} /></> : <span className="muted">None</span>}</td>
                <td>{p.release?.readiness ? <><Badge text={p.release.readiness} />{p.release.evaluatedAt && <small>{when(p.release.evaluatedAt)}</small>}</> : <span className="muted">Not evaluated</span>}</td>
                <td>{p.openDefects}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** ANA-05: aggregate figures of a released version, readable by anyone who has the link. */
function PublicReports({ project }: { project: string }) {
  const [page, setPage] = useState(1);
  const base = `projects/${project}/public-snapshots`;
  const snapshots = useApi<{ total: number; items: { publicKey: string; createdAt: string; revoked: boolean; release: { key: string; title: string } | null }[] }>(`${base}?page=${page}`);
  const releases = useAll(project, 'releases', '');
  const publish = useAction();
  const revoke = useAction();
  const [link, setLink] = useState('');
  const released = (releases.data || []).filter(r => ['Released', 'Completed', 'Post-release Review'].includes(r.state));
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const releaseId = new FormData(e.currentTarget).get('releaseId');
    const r = await publish.run(() => api<{ publicKey: string }>(base, { releaseId, reviewed: true }), 'Public report published');
    if (r) {
      setPage(1);
      setLink(`${window.location.origin}/quality/${r.value.publicKey}`);
    }
  }
  async function withdraw(key: string) {
    if (!confirm('Withdraw this public report? Cached copies may remain visible for a few minutes.')) return;
    if (await revoke.run(() => api(`${base}/${key}/revoke`, {}), 'Public report withdrawn') && link.endsWith(key)) setLink('');
  }
  return (
    <div className="split even">
      <form className="panel cardForm" onSubmit={submit} aria-label="Publish public report">
        <h2 className="flat">Publish a report</h2>
        <p>Anyone with the link can read the project name, the release name and version, test counts, completion and pass rate. No individual records are included. An organization administrator must allow public reports first.</p>
        <Field label="Released version" hint={releases.data && !released.length ? 'No release has been deployed yet.' : undefined}>{a => <select {...a} name="releaseId" required defaultValue=""><option value="">Choose release</option>{released.map(r => <option key={r.id} value={r.id}>{r.key} · {r.title}</option>)}</select>}</Field>
        <label className="check"><input type="checkbox" required />I reviewed these figures and they may be public</label>
        {publish.error && <p role="alert">{publish.error}</p>}
        <div className="actionRow"><button className="primary" disabled={publish.busy}>Publish report</button></div>
        {link && <Secret label="Public link" value={link} note="Share this link to give someone access to the report." />}
      </form>
      <section className="panel card">
        <h2 className="flat">Publication history</h2>
        {revoke.error && <p role="alert">{revoke.error}</p>}
        {snapshots.error ? <ErrorState error={snapshots.error} retry={() => snapshots.refetch()} /> : !snapshots.data ? <Loading /> : (
          <>
            {!snapshots.data.total && <Empty title="No public reports published." />}
            <ul className="rows">{snapshots.data.items.map(row => (
              <li key={row.publicKey}>
                <div>{row.release ? `${row.release.key} · ${row.release.title}` : 'Release summary'}<small>{when(row.createdAt)}</small></div>
                {row.revoked ? <Badge text="Withdrawn" /> : <div className="picks">
                  <a className="button" href={`/quality/${row.publicKey}`} target="_blank" rel="noreferrer">Open report</a>
                  <button disabled={revoke.busy} onClick={() => withdraw(row.publicKey)}>Withdraw report</button>
                </div>}
              </li>
            ))}</ul>
            {snapshots.data.total > 0 && <Pager page={page} total={snapshots.data.total} size={50} noun="public reports" onChange={setPage} />}
          </>
        )}
      </section>
    </div>
  );
}
