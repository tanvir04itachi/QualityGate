'use client';
import { useState } from 'react';
import { Reference } from '../components/Reference';
import { ErrorState, Loading, percent } from '../components/States';
import { Badge } from '../components/Status';
import { useAll, useApi } from '../services/query';
import { PickTwo } from './TestDesign';

const word: Record<string, string> = { PASS: 'Passed', FAIL: 'Failed' };
/** REL-07: two releases side by side. Their evidence is never combined. */
export function CompareReleases({ project, onClose }: { project: string; onClose: () => void }) {
  const releases = useAll(project, 'releases', '');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const { data, error, refetch } = useApi(a && b ? `projects/${project}/releases/compare?a=${a}&b=${b}` : null);
  if (releases.error) return <ErrorState error={releases.error} retry={() => releases.refetch()} />;
  if (!releases.data) return <Loading />;
  const label = (key: string) => [...(data?.a.gates || []), ...(data?.b.gates || [])].find((g: any) => g.key === key)?.label?.replace(/ \(%\)$/, '') ?? key;
  const rows: [string, (r: any) => React.ReactNode][] = [
    ['Status', r => <Badge text={r.state} />],
    ['Readiness', r => (r.readiness ? <><Badge text={r.readiness} /><small>{r.historical ? 'Final result at deployment' : 'Live result'}</small></> : 'No baseline')],
    ['Candidate build', r => (r.buildId ? <Reference project={project} kind="builds" id={r.buildId} /> : 'Not set')],
    ['Completion', r => percent(r.metrics?.completion)],
    ['Pass rate', r => percent(r.metrics?.passRate)],
    ['Unresolved critical defects', r => r.metrics?.critical ?? 'N/A'],
  ];
  return (
    <div className="stack">
      <div className="tools"><button onClick={onClose}>Back to release</button></div>
      <section className="panel card">
        <h2>Compare two releases</h2>
        <PickTwo items={releases.data} a={a} b={b} onA={setA} onB={setB} noun="release" />
      </section>
      {error && <ErrorState error={error} retry={() => refetch()} />}
      {data && (
        <div className="panel" role="region" aria-label="Release comparison" tabIndex={0}>
          <table>
            <thead><tr><th>Measure</th>{[data.a, data.b].map((r: any) => <th key={r.id}>{r.key} · {r.version ?? r.title}</th>)}</tr></thead>
            <tbody>
              {rows.map(([name, show]) => <tr key={name}><td>{name}</td><td>{show(data.a)}</td><td>{show(data.b)}</td></tr>)}
              {data.gates.map((g: any) => <tr key={g.key}><td>{/^[A-Z]/.test(g.key) && <small>{g.key}</small>}{label(g.key)}</td>{[g.a, g.b].map((r, i) => <td key={i}>{r ? <Badge text={word[r] ?? 'Unknown'} /> : <span className="muted">Not evaluated</span>}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
