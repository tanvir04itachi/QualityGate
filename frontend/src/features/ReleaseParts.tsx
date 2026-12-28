'use client';
import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Person } from '../components/Reference';
import { Empty, ErrorState, Loading, percent } from '../components/States';
import { Badge } from '../components/Status';
import { api } from '../services/api';
import { useApi } from '../services/query';
import { RecordItem } from './config';
import { when } from './RecordDetail';

export type Go = (view: string, item?: string) => void;
export type Gate = { key: string; label: string; actual: number | null; threshold: number; numerator?: number; denominator?: number; result: string; advisory?: boolean };
export type Report = { readiness: string; fingerprint: string; gates: Gate[]; rows: any[]; metrics: any; defects?: any[] };
export type Approval = {
  release: { id: string; key: string; title: string; state: string; revision: number; baseline: number | null; readiness: number | null };
  pendingApprover: string | null;
  evaluation: { id: string; readiness: string; current: boolean } | null;
  currentReadiness: string | null;
  blocking: { key: string; label: string; result: string }[];
  signoff: any;
  authorization: any;
  deployment: any;
  decisions: any[];
  acknowledgements: any[];
};

const outcome: Record<string, string> = { PASS: 'Passed', FAIL: 'Failed' };
/** Checks where a lower number is better. All others need at least the threshold. */
const atMost = ['PG-04', 'QG-03'];
/** Checks that are true or false rather than a count or a rate. */
const yesNo = ['PG-01', 'PG-02', 'PG-03', 'blockingGroup', 'advisoryGroup'];
const isRate = (g: Gate) => !yesNo.includes(g.key) && !atMost.includes(g.key);
export const observed = (g: Gate) => {
  if (g.actual === null) return 'No evidence';
  if (yesNo.includes(g.key)) return g.actual ? 'Yes' : 'No';
  return isRate(g) ? percent(g.actual) : String(g.actual);
};
export const required = (g: Gate) => (yesNo.includes(g.key) ? 'Yes' : `${atMost.includes(g.key) ? 'At most' : 'At least'} ${g.threshold}${isRate(g) ? '%' : ''}`);

export function GateTable({ gates, label = 'Gate evidence' }: { gates: Gate[]; label?: string }) {
  if (!gates.length) return <Empty title="No gate results are stored." />;
  // What blocks the release comes first, then the rest in rule order.
  const rank = (g: Gate) => (g.result === 'PASS' ? 2 : g.advisory ? 1 : 0);
  const rows = [...gates].sort((a, b) => rank(a) - rank(b));
  return (
    <div className="panel" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead><tr><th>Check</th><th>Observed</th><th>Required</th><th>Type</th><th>Result</th></tr></thead>
        <tbody>
          {rows.map(g => (
            <tr key={g.key}>
              <td>{/^[A-Z]/.test(g.key) && <small>{g.key}</small>}{g.label.replace(/ \(%\)$/, '')}</td>
              <td>{observed(g)}{isRate(g) && g.denominator !== undefined && <small>{g.numerator} of {g.denominator}</small>}</td>
              <td>{required(g)}</td>
              <td>{g.advisory ? 'Advisory' : g.key.startsWith('PG') ? 'Protected' : 'Blocking'}</td>
              <td><Badge text={outcome[g.result] || 'Unknown'} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const phases = ['Draft', 'In Development', 'Ready for QA', 'Testing', 'QA Review', 'Release Review', 'Authorized', 'Released'];
export function Stepper({ state }: { state: string }) {
  if (state === 'Cancelled') return <p className="muted">This release was cancelled. Its records stay readable.</p>;
  const after = ['Post-release Review', 'Completed', 'Rolled Back'].includes(state);
  const at = after ? phases.length : phases.indexOf(state);
  return (
    <ol className="stepper" aria-label="Release phase">
      {phases.map((p, i) => (
        <li key={p} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>{p}</li>
      ))}
      {after && <li className="now" aria-current="step">{state}</li>}
    </ol>
  );
}

const kindByPrefix: Record<string, string> = { REQ: 'requirements', TC: 'cases', SLOT: 'slots', BUG: 'defects', POL: 'policies', BLD: 'builds', ENV: 'environments', CYC: 'cycles' };
/** The reason names the record whose change withdrew the decision; open it from there. */
function InvalidReason({ project, reason, go }: { project: string; reason: string; go: Go }) {
  const [error, setError] = useState('');
  const key = /^Evidence changed · ([A-Z]+)-\w+$/.exec(reason);
  const kind = key && kindByPrefix[key[1]];
  if (!kind) return <>{reason}</>;
  const name = reason.split(' · ')[1];
  async function open() {
    try {
      const found = (await api(`projects/${project}/records/${kind}?limit=100&q=${encodeURIComponent(name)}`)).items.find((x: RecordItem) => x.key === name);
      if (found) go(kind!, found.id);
      else setError('This record is unavailable.');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return <>Evidence changed · <button className="link inline" onClick={open}>{name}</button>{error && <small>{error}</small>}</>;
}

const decisionNames: Record<string, string> = { signoff: 'QA sign-off', authorization: 'Release authorization', deployment: 'Deployment recorded', rejection: 'Rejected' };

/** Both decisions side by side: who decided, on which evidence, or what is still missing. */
export function DecisionCards({ project, approval }: { project: string; approval: Approval }) {
  const { signoff, authorization, decisions } = approval;
  const card = (title: string, type: string, current: any) => {
    const last = [...decisions].reverse().find(x => x.type === type);
    const shown = current ?? last;
    const status = last?.status ?? 'Pending';
    return (
      <section className="panel card" aria-label={title}>
        <div className="slotTitle"><h2>{title}</h2><Badge text={status} /></div>
        {shown ? (
          <p>
            <Person project={project} id={shown.actor} />
            {shown.delegatedFrom && <> for <Person project={project} id={shown.delegatedFrom} /></>}
            <small className="block muted">{when(shown.time)} · baseline {shown.baseline}, readiness revision {shown.readiness}</small>
            {last?.remarks && <span className="block prose">{last.remarks}</span>}
          </p>
        ) : (
          <p className="muted">No decision yet.</p>
        )}
        {!current && last?.status === 'Invalidated' && <p>No longer valid. A new decision is needed.</p>}
      </section>
    );
  };
  return <div className="split even">{card('QA sign-off', 'signoff', signoff)}{card('Release authorization', 'authorization', authorization)}</div>;
}

export function DecisionHistory({ project, approval, go }: { project: string; approval: Approval; go: Go }) {
  const { decisions, acknowledgements } = approval;
  return (
    <>
      {!decisions.length ? <div className="panel"><Empty title="No decisions recorded yet." /></div> : (
        <div className="panel" role="region" aria-label="Decision history" tabIndex={0}>
          <table>
            <thead><tr><th>Decision</th><th>Status</th><th>By</th><th>Evidence</th><th>Remarks</th></tr></thead>
            <tbody>
              {[...decisions].reverse().map(x => (
                <tr key={x.id}>
                  <td>{decisionNames[x.type] || x.type}<small>{when(x.time)}</small></td>
                  <td><Badge text={x.status} />{x.invalidatedReason && <small><InvalidReason project={project} reason={x.invalidatedReason} go={go} /></small>}</td>
                  <td><Person project={project} id={x.actor} />{x.delegatedFrom && <small>for <Person project={project} id={x.delegatedFrom} /></small>}</td>
                  <td>Baseline {x.baseline}<small>Readiness revision {x.readiness}, policy v{x.policyRevision}</small></td>
                  <td className="prose">{x.remarks || <span className="muted">None</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {acknowledgements.length > 0 && (
        <section className="panel card">
          <h2>Advisory risks acknowledged</h2>
          <ul className="rows">
            {acknowledgements.map((a, i) => (
              <li key={i}><div className="prose">{a.reason}<small><Person project={project} id={a.actor} /> · {when(a.time)} · baseline {a.baseline}</small></div></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const triggers: Record<string, string> = { manual: 'Evaluated', review: 'QA review request', signoff: 'QA sign-off', authorize: 'Authorization', deploy: 'Deployment' };
/** GATE-06: stored snapshots, shown exactly as recorded. */
export function Evaluations({ project, releaseId }: { project: string; releaseId: string }) {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useApi<any[]>(`projects/${project}/releases/${releaseId}/evaluations?page=${page}`);
  const one = useApi(open ? `projects/${project}/evaluations/${open}` : null, 60000);
  if (list.error) return <ErrorState error={list.error} retry={() => list.refetch()} />;
  if (!list.data) return <Loading label="Loading evaluations…" />;
  return (
    <>
      <div className="panel" role="region" aria-label="Evaluation history" tabIndex={0}>
        {!list.data.length ? <Empty title={page === 1 ? 'No evaluations recorded yet.' : 'No older evaluations.'} /> : (
          <table>
            <thead><tr><th>Time</th><th>Outcome</th><th>Recorded for</th><th>By</th><th>Evidence</th><th><span className="srOnly">View</span></th></tr></thead>
            <tbody>
              {list.data.map(e => (
                <tr key={e.id}>
                  <td>{when(e.createdAt)}</td>
                  <td><Badge text={e.outcome} /></td>
                  <td>{triggers[e.trigger] || e.trigger}</td>
                  <td>{e.actorId ? <Person project={project} id={e.actorId} /> : 'System'}</td>
                  <td>Baseline {e.baseline}<small>Readiness revision {e.readiness}, policy v{e.policyRevision}</small></td>
                  <td><button aria-label={`View evaluation of ${when(e.createdAt)}`} onClick={() => { setOpen(e.id); dialog.current?.showModal(); }}>View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(page > 1 || list.data.length === 25) && (
          <footer>
            <span />
            <button disabled={page === 1} onClick={() => setPage(p => p - 1)}>Newer</button>Page {page}
            <button disabled={list.data.length < 25} onClick={() => setPage(p => p + 1)}>Older</button>
          </footer>
        )}
      </div>
      <dialog className="wide" aria-labelledby="evaluation-heading" ref={dialog} onClose={() => setOpen(null)}>
        <div className="dialogHead"><small>Stored evaluation</small><button aria-label="Close dialog" onClick={() => dialog.current?.close()}><X size={16} /></button></div>
        <h2 id="evaluation-heading">{one.data ? when(one.data.createdAt) : 'Evaluation'}</h2>
        {one.error && <ErrorState error={one.error} retry={() => one.refetch()} />}
        {open && !one.data && !one.error && <Loading />}
        {one.data && (
          <>
            <p><Badge text={one.data.outcome} /> <span className="muted">Baseline {one.data.baseline}, readiness revision {one.data.readiness}. A stored result never changes.</span></p>
            <GateTable gates={one.data.result.gates} label="Stored gate results" />
            <p className="muted">Evidence fingerprint <code>{one.data.fingerprint}</code></p>
          </>
        )}
      </dialog>
    </>
  );
}
