'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { Empty, ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { Tabbed } from '../components/Tabs';
import { api } from '../services/api';
import { useAction, useAll } from '../services/query';
import { Records } from './Records';
import { Screen } from './TestDesign';

export function Policies(p: Screen) {
  const canSimulate = ['QL', 'RM', 'PM'].some(r => p.roles.includes(r));
  return <Tabbed id="policies" label="Gate policies" panels={[['Policies', () => <Records {...p} view="policies" />], ...(canSimulate ? [['Simulator', () => <Simulator project={p.project} />] as [string, () => React.ReactNode]] : [])]} />;
}

/** The simulator returns keys only; these are the names of the standard gates. */
const gateNames: Record<string, string> = {
  'PG-01': 'Candidate and evidence are current', 'PG-02': 'Scope has requirements and test slots', 'PG-03': 'Every mandatory test passed', 'PG-04': 'No unresolved critical defect',
  'QG-01': 'Execution completion', 'QG-02': 'Pass rate', 'QG-03': 'Open high-priority defects', 'QG-04': 'Design coverage', 'QG-05': 'Smoke pass rate', 'QG-06': 'Regression pass rate', 'QG-07': 'Automation pass rate', 'QG-08': 'Verification coverage',
  blockingGroup: 'Blocking condition', advisoryGroup: 'Advisory condition',
};
const inputs: [string, string, number][] = [
  ['slots.total', 'Test slots', 20], ['slots.passed', 'Passed', 19], ['slots.failed', 'Failed', 1], ['slots.blocked', 'Blocked', 0], ['slots.approvedSkips', 'Approved skips', 0], ['slots.mandatoryFailing', 'Mandatory tests not passed', 0],
  ['requirements.total', 'Requirements in scope', 10], ['requirements.designed', 'Requirements with a test case', 10], ['requirements.verified', 'Requirements verified', 9],
  ['defects.critical', 'Unresolved critical defects', 0], ['defects.high', 'Open high-priority defects', 1],
];
const groups: [string, string][] = [['smoke', 'Smoke'], ['regression', 'Regression'], ['automation', 'Automation']];

/** GATE-05: what a policy would decide for made-up numbers. Nothing is stored. */
function Simulator({ project }: { project: string }) {
  const policies = useAll(project, 'policies', '');
  const { busy, error, run } = useAction();
  const [result, setResult] = useState<any>(null);
  if (policies.error) return <ErrorState error={policies.error} retry={() => policies.refetch()} />;
  if (!policies.data) return <Loading />;
  if (!policies.data.length) return <div className="panel"><Empty title="Create a gate policy to try it here." /></div>;
  const start = policies.data.find(p => p.state === 'Published') ?? policies.data[0];

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const n = (k: string) => Number(fd.get(k) || 0);
    const body: Record<string, any> = { policyId: fd.get('policyId'), candidateCurrent: fd.has('candidateCurrent'), slots: {}, requirements: {}, defects: {}, categories: {} };
    for (const [key] of inputs) { const [a, b] = key.split('.'); body[a][b] = n(key); }
    // The API wants every group or none; an empty one counts as not applicable.
    for (const [key] of groups) body.categories[key] = { total: n(key + '.total'), passed: n(key + '.passed'), approvedSkips: 0 };
    const r = await run(() => api(`projects/${project}/simulate`, body));
    setResult(r?.value ?? null);
  }
  const number = (name: string, label: string, first: number) => <Field key={name} label={label}>{a => <input {...a} name={name} type="number" min={0} max={1000000} required defaultValue={first} />}</Field>;
  return (
    <div className="split even">
      <form className="panel cardForm" onSubmit={submit} onChange={() => setResult(null)} aria-label="Simulate policy">
        <p>Try a policy against numbers you make up. The result is never stored and cannot support a sign-off.</p>
        <Field label="Policy to try">{a => <select {...a} name="policyId" defaultValue={start.id}>{policies.data.map(p => <option key={p.id} value={p.id}>{p.key} · {p.title} ({p.state})</option>)}</select>}</Field>
        <div className="pair">{inputs.map(i => number(...i))}</div>
        <div className="pair">{groups.flatMap(([k, label]) => [number(k + '.total', label + ' slots', 0), number(k + '.passed', label + ' passed', 0)])}</div>
        <label className="check"><input type="checkbox" name="candidateCurrent" defaultChecked />The candidate and its evidence are current</label>
        {error && <p role="alert">{error}</p>}
        <div className="actionRow"><button className="primary" disabled={busy}>{busy ? 'Calculating…' : 'Run simulation'}</button></div>
      </form>
      <section className="panel card" aria-live="polite">
        <h2>Simulated result</h2>
        {!result ? <p className="muted">Run the simulation to see each gate.</p> : (
          <>
            <p className="readiness"><Badge text={result.readiness} /> under {result.policy.key} v{result.policy.revision}</p>
            <p className="notice">{result.notice}</p>
            <ul className="rows">
              {result.gates.map((g: any) => (
                <li key={g.key}><div>{gateNames[g.key] ?? g.key}<small>{/^[PQ]G/.test(g.key) && g.key}{g.advisory && ' Advisory: warns only'}</small></div><Badge text={{ PASS: 'Passed', FAIL: 'Failed' }[g.result as string] ?? 'Unknown'} /></li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
