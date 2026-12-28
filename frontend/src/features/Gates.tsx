'use client';
import { useState } from 'react';
import { Reference } from '../components/Reference';
import { Empty, ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { rememberItem } from '../services/location';
import { useApi } from '../services/query';
import { ReleaseActions } from './ReleaseActions';
import { Evaluations, GateTable, observed, required } from './ReleaseParts';
import { EvidenceState, ReleasePicker, Scope, useRelease } from './Releases';

/** GATE-01 and GATE-06: failing checks first, then all rules, then the stored evaluations. */
export function Gates({ item, ...scope }: Scope & { item?: string }) {
  const [chosen, setChosen] = useState<string | null>(item ?? null);
  const summary = useApi(`projects/${scope.project}/summary`);
  if (summary.error) return <ErrorState error={summary.error} retry={() => summary.refetch()} />;
  if (!summary.data) return <Loading label="Loading gates…" rows={6} />;
  const current = chosen ?? summary.data.selected;
  if (!current) return <div className="panel"><Empty title="No release exists yet, so there is nothing to evaluate." /></div>;
  return (
    <>
      <div className="tools">
        <ReleasePicker releases={summary.data.releases} value={current} onChange={id => { setChosen(id); rememberItem(id); }} />
        <button onClick={() => scope.go('releases', current)}>Open release</button>
      </div>
      <GateEvidence key={current} id={current} {...scope} />
    </>
  );
}

function GateEvidence({ id, project, roles, actor }: Scope & { id: string }) {
  const { record, approval, report, ready, error, retry } = useRelease(project, id);
  if (error) return <ErrorState error={error} retry={retry} />;
  if (!ready || !record || !approval) return <Loading label="Loading gate evidence…" rows={8} />;
  if (!report) return <div className="panel"><Empty title="Freeze a release baseline to see its evidence." /></div>;
  const blocking = report.gates.filter(g => !g.advisory);
  const failing = blocking.filter(g => g.result !== 'PASS');
  const d = record.data;
  return (
    <div className="stack">
      <section className="panel card">
        <EvidenceState approval={approval} />
        <p>{blocking.length - failing.length} of {blocking.length} blocking gates passed</p>
        <dl className="context">
          {d.buildId && <div><dt>Candidate build</dt><dd><Reference project={project} kind="builds" id={d.buildId} /></dd></div>}
          {d.environmentId && <div><dt>Environment</dt><dd><Reference project={project} kind="environments" id={d.environmentId} /></dd></div>}
          {d.policyId && <div><dt>Gate policy</dt><dd><Reference project={project} kind="policies" id={d.policyId} /> · v{d.policyRevision}</dd></div>}
          {d.baseline && <div><dt>Baseline / readiness</dt><dd>{d.baseline} / {d.readiness}</dd></div>}
        </dl>
      </section>
      {failing.length > 0 && (
        <section className="panel card">
          <h2>What blocks this release</h2>
          <ul className="rows">
            {failing.map(g => (
              <li key={g.key}>
                <div>{g.label.replace(/ \(%\)$/, '')}<small>Observed: {observed(g)}. Required: {required(g).toLowerCase()}.</small></div>
                <Badge text={g.result === 'FAIL' ? 'Failed' : 'Unknown'} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <ReleaseActions project={project} release={record} approval={approval} report={report} roles={roles} actor={actor} only={['evaluate', 'review', 'acknowledge']} />
      <h3>All gates</h3>
      <GateTable gates={report.gates} />
      <h3>Evaluation history</h3>
      <Evaluations project={project} releaseId={id} />
    </div>
  );
}
