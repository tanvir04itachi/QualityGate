'use client';
import { useState } from 'react';
import { Person, Reference } from '../components/Reference';
import { Empty, ErrorState, Loading, Metric } from '../components/States';
import { Badge } from '../components/Status';
import { TabPanel, Tabs } from '../components/Tabs';
import { rememberItem } from '../services/location';
import { useApi } from '../services/query';
import { Thread } from './Comments';
import { CompareReleases } from './CompareReleases';
import { RecordItem } from './config';
import { Attachments } from './Evidence';
import { History, when } from './RecordDetail';
import { Records } from './Records';
import { ReleaseActions } from './ReleaseActions';
import { Approval, DecisionCards, DecisionHistory, Evaluations, GateTable, Go, Report, Stepper } from './ReleaseParts';

export type Scope = { project: string; roles: string[]; actor: string; go: Go };
type Summary = { releases: { id: string; key: string; title: string; state: string }[]; selected?: string; report: Report | null; evaluation: { stale: boolean } | null };

/** Everything a release screen needs, read together so the parts agree. */
export function useRelease(project: string, id: string | null) {
  const base = `projects/${project}/`;
  const record = useApi<RecordItem>(id && base + 'records/releases/' + id);
  const approval = useApi<Approval>(id && base + `releases/${id}/approvals`);
  const summary = useApi<Summary>(id && base + 'summary?release=' + id);
  const all = [record, approval, summary];
  return { record: record.data, approval: approval.data, report: summary.data?.report ?? null, ready: all.every(x => x.data), error: all.find(x => x.error)?.error, retry: () => all.forEach(x => x.error && x.refetch()) };
}

export function ReleasePicker({ releases, value, onChange }: { releases: Summary['releases']; value: string; onChange: (id: string) => void }) {
  return (
    <label className="picker">
      Release
      <select aria-label="Release" value={value} onChange={e => onChange(e.target.value)}>
        {releases.map(r => <option key={r.id} value={r.id}>{r.key} · {r.title} ({r.state})</option>)}
      </select>
    </label>
  );
}

export function EvidenceState({ approval }: { approval: Approval }) {
  const { evaluation, currentReadiness } = approval;
  if (!currentReadiness) return <p className="readiness"><Badge text="Unknown" /> No baseline is frozen, so readiness cannot be assessed.</p>;
  return (
    <p className="readiness">
      <Badge text={currentReadiness} />
      {approval.deployment ? 'Final result, recorded at deployment.' : !evaluation ? 'Live result. No current evaluation is recorded.' : evaluation.current ? 'The recorded evaluation matches the current evidence.' : 'The recorded evaluation is out of date.'}
    </p>
  );
}

/** RM starts here: the current release opens directly, and the full list is one click away. */
export function Releases({ item, ...scope }: Scope & { item?: string }) {
  const [listing, setListing] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [chosen, setChosen] = useState<string | null>(item ?? null);
  const summary = useApi<Summary>(`projects/${scope.project}/summary`);
  if (summary.error) return <ErrorState error={summary.error} retry={() => summary.refetch()} />;
  if (!summary.data) return <Loading label="Loading releases…" rows={6} />;
  const current = chosen ?? summary.data.selected ?? null;
  function choose(id: string) {
    setChosen(id);
    setListing(false);
    rememberItem(id);
  }
  if (comparing) return <CompareReleases project={scope.project} onClose={() => setComparing(false)} />;
  if (listing || !current)
    return (
      <>
        {current && <div className="tools"><button onClick={() => setListing(false)}>Back to release</button></div>}
        <Records project={scope.project} view="releases" roles={scope.roles} actor={scope.actor} go={scope.go} onOpen={choose} />
      </>
    );
  return (
    <>
      <div className="tools">
        <ReleasePicker releases={summary.data.releases} value={current} onChange={choose} />
        <button onClick={() => { setListing(true); rememberItem(null); }}>All releases</button>
        {summary.data.releases.length > 1 && <button onClick={() => setComparing(true)}>Compare releases</button>}
      </div>
      <ReleaseWorkspace key={current} id={current} {...scope} />
    </>
  );
}

const tabs = ['Gates', 'Decisions', 'Baseline and scope', 'Evaluations', 'Files and discussion', 'History'] as const;

/** REL-03: phase, blockers, gates and decisions for one release. */
function ReleaseWorkspace({ id, project, roles, actor, go }: Scope & { id: string }) {
  const { record, approval, report, ready, error, retry } = useRelease(project, id);
  const [tab, setTab] = useState<(typeof tabs)[number]>('Gates');
  if (error) return <ErrorState error={error} retry={retry} />;
  if (!ready || !record || !approval) return <Loading label="Loading release…" rows={8} />;
  const d = record.data;
  const m = report?.metrics;
  return (
    <div className="stack">
      <section className="panel card">
        <div className="slotTitle">
          <div><small>{record.key}{d.version && ` · version ${d.version}`}</small><h2 className="title">{record.title}</h2></div>
          <Badge text={record.state} />
        </div>
        <EvidenceState approval={approval} />
        <dl className="context">
          {d.buildId && <div><dt>Candidate build</dt><dd><Reference project={project} kind="builds" id={d.buildId} /></dd></div>}
          {d.environmentId && <div><dt>Environment</dt><dd><Reference project={project} kind="environments" id={d.environmentId} /></dd></div>}
          {d.policyId && <div><dt>Gate policy</dt><dd><Reference project={project} kind="policies" id={d.policyId} /> · v{d.policyRevision}</dd></div>}
          {d.baseline && <div><dt>Baseline / readiness</dt><dd>{d.baseline} / {d.readiness}</dd></div>}
          <div><dt>Target date</dt><dd>{d.targetDate || 'Not set'}</dd></div>
          {d.notes && <div><dt>Notes</dt><dd>{d.notes}</dd></div>}
          {d.ownerId && <div><dt>Owner</dt><dd><Person project={project} id={d.ownerId} /></dd></div>}
          {approval.deployment && <div><dt>Deployment recorded</dt><dd>{when(approval.deployment.time)} · <Person project={project} id={approval.deployment.actor} /></dd></div>}
        </dl>
        <Stepper state={record.state} />
      </section>
      <ReleaseActions project={project} release={record} approval={approval} report={report} roles={roles} actor={actor} />
      {m && (
        <div className="metrics flush">
          <Metric label="Execution completion" ratio={{ value: m.completion, numerator: m.accounted, denominator: m.total }} />
          <Metric label="Pass rate" ratio={{ value: m.passRate, numerator: m.passed, denominator: m.total - m.skipped }} />
          <Metric label="Unresolved critical defects" value={m.critical} tone={m.critical ? 'bad' : undefined} note={`${m.high} high priority`} />
          <Metric label="Blocking gates not passed" value={approval.blocking.length} tone={approval.blocking.length ? 'bad' : undefined} note={approval.blocking.length ? approval.blocking.map(b => b.key).join(', ') : 'Nothing blocks this release'} />
        </div>
      )}
      <Tabs id="release" label="Release evidence" names={tabs} value={tab} onChange={setTab} />
      <TabPanel id="release" value={tab}>
        {tab === 'Gates' && (report ? <GateTable gates={report.gates} /> : <div className="panel"><Empty title="Freeze a baseline to see its gates." /></div>)}
        {tab === 'Decisions' && <><DecisionCards project={project} approval={approval} /><DecisionHistory project={project} approval={approval} go={go} /></>}
        {tab === 'Baseline and scope' && <ScopeTable project={project} release={record} report={report} go={go} />}
        {tab === 'Evaluations' && <Evaluations project={project} releaseId={id} />}
        {tab === 'Files and discussion' && <section className="panel card"><Attachments project={project} kind="releases" item={record} roles={roles} actor={actor} /><Thread project={project} target={record} roles={roles} actor={actor} /></section>}
        {tab === 'History' && <section className="panel card"><History project={project} versions={record.versions || []} /></section>}
      </TabPanel>
      {report && (
        <div className="actionRow">
          <a className="button" href={`/api/v1/projects/${project}/releases/${id}/evidence?format=pdf`}>Evidence package (PDF)</a>
          <a className="button" href={`/api/v1/projects/${project}/releases/${id}/evidence?format=xlsx`}>Evidence package (Excel)</a>
          <a className="button" href={`/api/v1/projects/${project}/reports/summary.csv?release=${id}`}>Export summary</a>
        </div>
      )}
    </div>
  );
}

/** REL-04: the exact frozen revisions, what they show now, and every earlier baseline. */
function ScopeTable({ project, release, report, go }: { project: string; release: RecordItem; report: Report | null; go: Go }) {
  const versions = [...(release.versions || [])].sort((a, b) => a.revision - b.revision);
  const baselines = versions.filter((v, i) => v.data.baseline && v.data.baseline !== versions[i - 1]?.data.baseline).reverse();
  if (!release.data.baseline) {
    const planned: { id: string; revision: number }[] = release.data.requirements || [];
    return (
      <>
        <div className="panel"><Empty title="No baseline is frozen yet." /></div>
        {planned.length > 0 && (
          <section className="panel card" aria-label="Planned scope">
            <h2>Planned scope</h2>
            <ul className="rows">
              {planned.map(r => (
                <li key={r.id}><div><button className="link" onClick={() => go('requirements', r.id)}><Reference project={project} kind="requirements" id={r.id} /></button><small>Approved revision {r.revision}</small></div></li>
              ))}
            </ul>
          </section>
        )}
      </>
    );
  }
  const link = (view: string, x: any, text: string) => <button key={x.id} className="link inline" onClick={() => go(view, x.id)}>{text}</button>;
  return (
    <>
      <div className="panel" role="region" aria-label="Baseline scope" tabIndex={0}>
        <table>
          <thead><tr><th>Requirement</th><th>Test cases</th><th>Test slots</th><th>Defects</th><th>Result</th></tr></thead>
          <tbody>
            {(report?.rows || []).map(r => (
              <tr key={r.id}>
                <td><small>{r.key} · v{r.revision}{!r.current && ' · superseded'}</small>{link('requirements', r, r.title || 'Requirement')}</td>
                <td>{r.cases?.length ? r.cases.map((c: any) => link('cases', c, `${c.key} v${c.revision}`)) : <span className="muted">None</span>}</td>
                <td>{r.slots?.length ? r.slots.map((s: any) => <span className="block" key={s.id}>{link('slots', s, s.key)} <Badge text={s.state} /></span>) : <span className="muted">None</span>}</td>
                <td>{r.defects?.length ? r.defects.map((b: any) => <span className="block" key={b.id}>{link('defects', b, b.key)} <Badge text={b.state} /></span>) : <span className="muted">None</span>}</td>
                <td><Badge text={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!report?.rows.length && <Empty title="This stored result has no requirement rows." />}
      </div>
      <section className="panel card">
        <h2>Baselines</h2>
        <ul className="rows">
          {baselines.map(v => (
            <li key={v.revision}>
              <div>
                Baseline {v.data.baseline} · <Reference project={project} kind="builds" id={v.data.buildId} />
                <small>{v.data.requirements?.length ?? 0} requirements, {v.data.slots?.length ?? 0} test slots, policy v{v.data.policyRevision} · <Person project={project} id={v.actorId} /> · {when(v.createdAt)}</small>
              </div>
              <Badge text={v.data.baseline === release.data.baseline ? 'Current' : 'Historical'} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
