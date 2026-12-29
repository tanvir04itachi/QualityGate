'use client';
import { useState } from 'react';
import { Reference } from '../components/Reference';
import { Distribution, Empty, ErrorState, Loading, Metric } from '../components/States';
import { Badge } from '../components/Status';
import { useApi } from '../services/query';
import { rememberItem } from '../services/location';
import { RecordItem } from './config';
import { when } from './RecordDetail';
import { observed, required } from './ReleaseParts';
import { ReleasePicker } from './Releases';

type Go = (view: string, item?: string) => void;

/** §4: what is being released, whether it can go, and what stops it. */
export function Overview({ project, can, go, item }: { project: string; can: (view: string) => boolean; go: Go; item?: string }) {
  const base = `projects/${project}/`;
  const [chosen, setChosen] = useState(item ?? '');
  const overview = useApi(base + 'overview');
  const summary = useApi(base + 'summary' + (chosen ? '?release=' + chosen : ''));
  const release = summary.data?.releases.find((row: RecordItem) => row.id === summary.data.selected);
  const dash = useApi(summary.data ? base + 'dashboard' + (release ? '?release=' + release.id : '') : null);
  // Stakeholders read summaries only, so record details are not requested for them.
  const readsRecords = can('releases');
  const record = useApi<RecordItem>(release && readsRecords ? base + 'records/releases/' + release.id : null);

  const failed = [overview, dash, summary].find(x => x.error);
  if (failed) return <ErrorState error={failed.error!} retry={() => [overview, dash, summary].forEach(x => x.error && x.refetch())} />;
  if (!overview.data || !dash.data || !summary.data) return <Loading label="Loading overview…" rows={6} />;

  const { execution, defects, coverage } = dash.data;
  const report = summary.data?.report;
  const evaluation = summary.data?.evaluation;
  const blocking = (report?.gates || []).filter((g: any) => !g.advisory);
  const failing = blocking.filter((g: any) => g.result !== 'PASS');
  const d = record.data?.data;
  const counts = overview.data.counts as Record<string, Record<string, number>>;
  const setup = [['requirements', 'Write the first requirement'], ['cases', 'Design a test case'], ['builds', 'Register a build'], ['releases', 'Create a release']].filter(([k]) => !counts[k] && can(k));
  const critical = defects.unverifiedCritical as any[];

  return (
    <>
      {release && <div className="tools"><ReleasePicker releases={summary.data.releases} value={release.id} onChange={id => { setChosen(id); rememberItem(id); }} /></div>}
      <div className="metrics">
        <Metric label="Execution completion" ratio={execution.completion} />
        <Metric label="Pass rate" ratio={execution.passRate} />
        <Metric label="Unresolved critical defects" value={critical.length} tone={critical.length ? 'bad' : undefined} note={`${defects.unresolved} unresolved in total`} />
        <Metric
          label="Requirement design coverage"
          ratio={{ value: coverage?.requirements ? (100 * coverage.designed) / coverage.requirements : null, numerator: coverage?.designed ?? 0, denominator: coverage?.requirements ?? 0 }}
        />
      </div>

      <div className="split">
        <section className="panel card">
          <h2>Release candidate</h2>
          {!release ? (
            <Empty title="No release is in progress.">{can('releases') && <button onClick={() => go('releases')}>Go to releases</button>}</Empty>
          ) : (
            <>
              <div className="slotTitle">
                <div><small>{release.key}{d?.version && ` · ${d.version}`}</small><strong>{release.title}</strong></div>
                <Badge text={release.state} />
              </div>
              {d?.baseline && (
                <dl className="context">
                  <div><dt>Candidate build</dt><dd><Reference project={project} kind="builds" id={d.buildId} /></dd></div>
                  <div><dt>Environment</dt><dd><Reference project={project} kind="environments" id={d.environmentId} /></dd></div>
                  <div><dt>Gate policy</dt><dd><Reference project={project} kind="policies" id={d.policyId} /> · v{d.policyRevision}</dd></div>
                  <div><dt>Baseline / readiness</dt><dd>{d.baseline} / {d.readiness}</dd></div>
                </dl>
              )}
              {!report ? (
                <p>No baseline is frozen yet, so readiness cannot be assessed.</p>
              ) : (
                <>
                  <p className="readiness"><Badge text={report.readiness} /> {blocking.length - failing.length} of {blocking.length} blocking gates satisfied</p>
                  <p className="muted">{!evaluation ? 'No evaluation recorded for this evidence.' : evaluation.stale ? 'The last evaluation is stale: evidence changed after it.' : 'The recorded evaluation is current.'}</p>
                </>
              )}
              <div className="actionRow">
                {can('releases') && <button className="primary" onClick={() => go('releases', release.id)}>Open release</button>}
                {can('slots') && <button onClick={() => go('slots')}>Execution runner</button>}
                {report && <a className="button" href={`/api/v1/${base}reports/summary.csv?release=${release.id}`}>Export summary</a>}
              </div>
            </>
          )}
        </section>
        <section className="panel card">
          <h2>Test results</h2>
          <p className="muted">{release ? 'Slots in this release baseline' : 'All slots in the project'}</p>
          <Distribution counts={execution.counts} total={execution.total} />
        </section>
      </div>

      <div className="split">
        <section className="panel card">
          <h2>Blockers</h2>
          {!failing.length && !critical.length ? (
            <p className="muted">{report ? 'Nothing blocks this release.' : 'Blockers appear once a baseline is frozen.'}</p>
          ) : (
            <ul className="rows">
              {critical.map(b => (
                <li key={b.id}>
                  <div><small>{b.key} · {b.state}</small>{can('defects') ? <button className="link" onClick={() => go('defects', b.id)}>{b.title}</button> : b.title}</div>
                  <Badge text="Critical" />
                </li>
              ))}
              {failing.map((g: any) => (
                <li key={g.key}>
                  <div>
                    <small>{g.key}</small>
                    {can('gates') ? <button className="link" onClick={() => go('gates', release?.id)}>{g.label}</button> : g.label}
                    <small>Observed: {observed(g)}. Required: {required(g).toLowerCase()}.</small>
                  </div>
                  <Badge text={g.result === 'FAIL' ? 'Failed' : 'Unknown'} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel card">
          {can('audit') ? (
            <>
              <h2>Recent activity</h2>
              <ul className="rows">
                {overview.data.activity.map((a: any, i: number) => (
                  <li key={i}><div>{a.action} · {a.target}<small>{a.actor?.name ?? 'System'} · {when(a.createdAt)}</small></div></li>
                ))}
              </ul>
              {!overview.data.activity.length && <p className="muted">No activity yet.</p>}
            </>
          ) : (
            <>
              <h2>Project team</h2>
              <ul className="rows">{overview.data.members.map((m: any) => <li key={m.id}><div>{m.name}<small>{m.roles.join(', ')}</small></div></li>)}</ul>
            </>
          )}
        </section>
      </div>

      {setup.length > 0 && (
        <section className="panel card">
          <h2>Set up this project</h2>
          <div className="actionRow">{setup.map(([k, label]) => <button key={k} onClick={() => go(k)}>{label}</button>)}</div>
        </section>
      )}
    </>
  );
}
