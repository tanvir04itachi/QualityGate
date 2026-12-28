'use client';
import { useState } from 'react';
import { Empty, ErrorState, Loading, Metric } from '../components/States';
import { Badge } from '../components/Status';
import { useApi } from '../services/query';
import { Screen } from './TestDesign';

const outcomes = ['Uncovered', 'Stale', 'Failed', 'Blocked', 'Untested', 'Incomplete', 'Passed'];
const meaning: Record<string, string> = {
  Uncovered: 'No reviewed test case covers the current requirement version.', Stale: 'The requirement or its cases changed after they were linked.', Failed: 'At least one current test failed.',
  Blocked: 'At least one current test is blocked.', Untested: 'Cases exist but none has a result.', Incomplete: 'Some current tests still need a result.', Passed: 'Every current test passed.',
};

/** RTM-01 to RTM-04: requirement, exact case versions, their latest results and defects in one row. */
export function Trace({ project, go }: Screen) {
  const [release, setRelease] = useState('');
  const [status, setStatus] = useState('');
  const summary = useApi(`projects/${project}/summary`);
  const { data, error, refetch } = useApi(`projects/${project}/rtm${release ? '?release=' + release : ''}`);
  const rows: any[] = (data?.rows || []).filter((r: any) => !status || r.status === status);
  const link = (view: string, id: string, text: string) => <button key={id} className="link inline" onClick={() => go(view, id)}>{text}</button>;
  const scope = release ? `&release=${release}` : '';
  return (
    <>
      <div className="tools">
        <label className="picker">Scope
          <select value={release} onChange={e => setRelease(e.target.value)}>
            <option value="">Whole project, current versions</option>
            {(summary.data?.releases || []).map((r: any) => <option key={r.id} value={r.id}>{r.key} · {r.title} baseline</option>)}
          </select>
        </label>
        <select className="filter" aria-label="Filter by trace result" value={status} onChange={e => setStatus(e.target.value)}><option value="">All results</option>{outcomes.map(s => <option key={s}>{s}</option>)}</select>
        <a className="button" href={`/api/v1/projects/${project}/exports/traceability?format=csv${scope}`}>Export matrix (CSV)</a>
        <a className="button nudge" href={`/api/v1/projects/${project}/exports/traceability?format=xlsx${scope}`}>Export matrix (Excel)</a>
      </div>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading label="Loading traceability…" rows={6} /> : (
        <>
          {data.coverage && (
            <div className="metrics three">
              <Metric label="Design coverage" ratio={data.coverage.design} />
              <Metric label="Execution coverage" ratio={data.coverage.execution} />
              <Metric label="Verification coverage" ratio={data.coverage.verification} />
            </div>
          )}
          {status && <p className="muted">{meaning[status]}</p>}
          <div className="panel" role="region" aria-label="Traceability matrix" tabIndex={0}>
            {!rows.length ? <Empty title={status ? 'No requirement has this result.' : release ? 'This release has no frozen baseline.' : 'No requirements yet.'} /> : (
              <table>
                <thead><tr><th>Requirement</th><th>Test cases</th><th>Latest results</th><th>Defects</th><th>Trace result</th></tr></thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id}>
                      <td><small>{r.key} · v{r.revision}{r.state && r.state !== 'Approved' && ` · ${r.state}`}</small>{link('requirements', r.id, r.title || 'Requirement')}</td>
                      <td>{r.cases?.length ? r.cases.map((c: any) => link('cases', c.id, `${c.key} v${c.revision}`)) : <span className="muted">None</span>}</td>
                      <td>{r.slots?.length ? r.slots.map((s: any) => <span className="block" key={s.id}>{link('slots', s.id, s.key)} <Badge text={s.state} /></span>) : <span className="muted">None</span>}</td>
                      <td>{r.defects?.length ? r.defects.map((d: any) => <span className="block" key={d.id}>{link('defects', d.id, d.key)} <Badge text={d.state} /></span>) : <span className="muted">None</span>}</td>
                      <td><Badge text={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </>
  );
}
