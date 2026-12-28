'use client';
import { useState } from 'react';
import { Reference } from '../components/Reference';
import { Empty, ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { Tabbed } from '../components/Tabs';
import { rememberItem } from '../services/location';
import { useApi } from '../services/query';
import { RecordItem } from './config';
import { Records } from './Records';
import { ReleaseActions } from './ReleaseActions';
import { DecisionCards, DecisionHistory, GateTable } from './ReleaseParts';
import { EvidenceState, Scope, useRelease } from './Releases';

/** Phases that wait for an approval step, the nearest to release first. */
const phases = ['Authorized', 'Release Review', 'QA Review', 'Testing'];
const owner: Record<string, string> = { Testing: 'QL', 'QA Review': 'QL', 'Release Review': 'RM', Authorized: 'RM' };
const needed: Record<string, string> = { Testing: 'QA review request', 'QA Review': 'QA sign-off', 'Release Review': 'Release authorization', Authorized: 'Deployment record' };

export function Approvals(p: Scope & { item?: string }) {
  return <Tabbed id="approvals" label="Approvals" panels={[['Decisions', () => <Queue {...p} />], ['Delegations', () => <><p className="muted">A QA Lead or Release Manager can lend one authority to another member for up to 30 days. Decisions stay recorded under both names.</p><Records {...p} item={undefined} view="delegations" embedded /></>]]} />;
}

/** APR-01 to APR-05. The auditor and other readers see the same evidence without the controls. */
function Queue({ item, ...scope }: Scope & { item?: string }) {
  const { project, roles } = scope;
  const [chosen, setChosen] = useState<string | null>(item ?? null);
  const base = `projects/${project}/records/releases?limit=100&state=`;
  const lists = [useApi<{ items: RecordItem[] }>(base + phases[0]), useApi<{ items: RecordItem[] }>(base + phases[1]), useApi<{ items: RecordItem[] }>(base + phases[2]), useApi<{ items: RecordItem[] }>(base + phases[3])];
  const failed = lists.find(x => x.error);
  if (failed) return <ErrorState error={failed.error!} retry={() => lists.forEach(x => x.error && x.refetch())} />;
  if (lists.some(x => !x.data)) return <Loading label="Loading approvals…" rows={5} />;
  const queue = lists.flatMap(x => x.data!.items);
  const current = chosen ?? (queue.find(r => roles.includes(owner[r.state])) ?? queue[0])?.id ?? null;
  return (
    <div className="stack">
      <div className="panel" role="region" aria-label="Waiting for a decision" tabIndex={0}>
        {!queue.length ? <Empty title="No release is waiting for a decision." /> : (
          <table>
            <thead><tr><th>Release</th><th>Phase</th><th>Candidate</th><th>Waiting for</th><th><span className="srOnly">Review</span></th></tr></thead>
            <tbody>
              {queue.map(r => (
                <tr key={r.id} className={r.id === current ? 'chosen' : ''}>
                  <td><small>{r.key}{r.data.version && ` · ${r.data.version}`}</small>{r.title}</td>
                  <td><Badge text={r.state} /></td>
                  <td>{r.data.buildId ? <Reference project={project} kind="builds" id={r.data.buildId} /> : 'Not set'}</td>
                  <td>{needed[r.state]}<small>{owner[r.state] === 'QL' ? 'QA Lead' : 'Release Manager'}</small></td>
                  <td><button aria-label={'Review ' + r.key} aria-pressed={r.id === current} onClick={() => { setChosen(r.id); rememberItem(r.id); }}>Review</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {current && <Review key={current} id={current} {...scope} />}
    </div>
  );
}

function Review({ id, project, roles, actor, go }: Scope & { id: string }) {
  const { record, approval, report, ready, error, retry } = useRelease(project, id);
  if (error) return <ErrorState error={error} retry={retry} />;
  if (!ready || !record || !approval) return <Loading label="Loading evidence…" rows={6} />;
  const failing = (report?.gates || []).filter(g => !g.advisory && g.result !== 'PASS');
  return (
    <>
      <section className="panel card">
        <div className="slotTitle"><div><small>{record.key}</small><h2 className="title">{record.title}</h2></div><Badge text={record.state} /></div>
        <EvidenceState approval={approval} />
        {approval.release.baseline && (
          <dl className="context">
            <div><dt>Candidate build</dt><dd><Reference project={project} kind="builds" id={record.data.buildId} /></dd></div>
            <div><dt>Gate policy</dt><dd><Reference project={project} kind="policies" id={record.data.policyId} /> · v{record.data.policyRevision}</dd></div>
            <div><dt>Baseline / readiness</dt><dd>{approval.release.baseline} / {approval.release.readiness}</dd></div>
          </dl>
        )}
        <div className="actionRow"><button onClick={() => go('releases', id)}>Open release</button></div>
      </section>
      <DecisionCards project={project} approval={approval} />
      <ReleaseActions project={project} release={record} approval={approval} report={report} roles={roles} actor={actor} only={['evaluate', 'review', 'signoff', 'authorize', 'deploy', 'reject', 'acknowledge']} />
      {failing.length > 0 && <><h3>Gates that block approval</h3><GateTable gates={failing} label="Blocking gates" /></>}
      <h3>Decision history</h3>
      <DecisionHistory project={project} approval={approval} go={go} />
    </>
  );
}
