'use client';
import { useState } from 'react';
import { OpenRecord, OwnerKind, Person, RecordLink } from '../components/Reference';
import { Distribution, ErrorState, Loading, percent } from '../components/States';
import { Badge } from '../components/Status';
import { useApi } from '../services/query';
import { when } from '../services/time';
import { ActionForm } from './ActionForm';
import { Thread, commentable } from './Comments';
import { actionName, availableActions, human, labels, RecordItem, writers } from './config';
import { Attachments, attachable } from './Evidence';
import { DataList, Disclosure, History, Value } from './RecordDetail';
import { RunResults } from './RunResults';

export type Go = (view: string, item?: string) => void;
type Props = { project: string; kind: string; item: RecordItem; roles: string[]; actor: string; go: Go; onDone: () => void };

/** Commands that take a record out of use, on the kinds whose effect the server can report beforehand. */
const ending = ['archive', 'retire', 'deactivate', 'unavailable', 'remove', 'cancel'];
const assessed = ['cases', 'cycles', 'builds', 'environments', 'modules', 'suites', 'plans', 'requirements'];
/** Shown by a section of their own, or only useful to the server. */
const hidden: Record<string, string[]> = { builds: ['deployments', 'environmentId'], automation: ['matches', 'digest'], defects: ['pendingDisposition'] };

/** Everything about one record: what can be done now, its content, its links and how it got here. */
export function RecordView({ project, kind, item, roles, actor, go, onDone }: Props) {
  const [action, setAction] = useState('');
  const [preset, setPreset] = useState<Record<string, unknown>>();
  const available = availableActions(kind, item, roles, actor);
  const start = (name: string) => {
    setPreset(name === 'clone' ? { title: ('Copy of ' + item.title).slice(0, 160) } : name === 'classify' || name === 'depend' || name === 'move' ? item.data : undefined);
    setAction(name);
  };
  const open = (to: string, id: string) => (labels[to] ? go(to, id) : undefined);

  if (action)
    return (
      <>
        {ending.includes(action) && assessed.includes(kind) && <Effect project={project} kind={kind} id={item.id} />}
        <ActionForm
          key={action}
          project={project}
          kind={kind}
          action={action}
          item={item}
          fields={available.find(a => a[0] === action)?.[3] || []}
          initial={action === 'revise' ? { title: item.title, ...item.data } : preset}
          onDone={onDone}
          onCancel={() => setAction('')}
        />
      </>
    );
  const pending = item.data.pendingDisposition;
  return (
    <OpenRecord.Provider value={open}><OwnerKind.Provider value={kind}>
      {available.length > 0 && <div className="actionRow">{available.map(([a]) => <button key={a} onClick={() => start(a)}>{actionName(kind, a)}</button>)}</div>}
      {pending && (
        <p className="notice">
          Waiting for an independent QA Lead: {pending.action === 'downgrade' ? `lower the severity to ${pending.severity}` : pending.action === 'duplicate' ? 'close as a duplicate' : 'reject'}. Proposed by <Person project={project} id={pending.actor} />: {pending.reason}
        </p>
      )}
      {!!item.data.reviewReasons?.length && <p className="notice">A linked requirement changed, so this case needs review before it counts again.</p>}
      {kind === 'automation' && (
        <RunResults project={project} run={item} canEdit={writers.mappings.some(r => roles.includes(r))} onAccept={externalName => { setPreset({ externalName }); setAction('accept'); }} />
      )}
      {kind === 'plans' && <PlanProgress project={project} id={item.id} go={go} />}
      {kind === 'cycles' && <CycleProgress project={project} id={item.id} go={go} />}
      {kind === 'builds' && <Deployments project={project} build={item} />}
      <DataList project={project} data={item.data} skip={hidden[kind]} />
      <Links project={project} kind={kind} item={item} roles={roles} />
      {attachable.includes(kind) && <Attachments project={project} kind={kind} item={item} roles={roles} actor={actor} />}
      {commentable.includes(kind) && <Thread project={project} target={item} roles={roles} actor={actor} />}
      <History project={project} versions={item.versions || []} />
      {(item.versions?.length || 0) > 1 && <Disclosure label="Compare two versions"><Compare project={project} kind={kind} item={item} /></Disclosure>}
    </OwnerKind.Provider></OpenRecord.Provider>
  );
}

/** BR-05: what depends on a record, before it is taken out of use. */
function Effect({ project, kind, id }: { project: string; kind: string; id: string }) {
  const { data, error, refetch } = useApi(`projects/${project}/records/${kind}/${id}/impact`);
  if (error) return <ErrorState error={error} retry={() => refetch()} />;
  if (!data) return <Loading label="Checking what depends on this record…" rows={2} />;
  const uses = data.references.map((r: any) => `${r.count} ${human(r.kind).toLowerCase()} (${r.state})`);
  if (!uses.length && !data.linked.length && !data.pendingReleases.length) return <p className="notice">Nothing else refers to this record.</p>;
  return (
    <div className="notice">
      <strong>What this affects</strong>
      <ul className="plain">
        {data.pendingReleases.map((r: any) => <li key={r.id}>Release {r.key} · {r.title} is in {r.state}</li>)}
        {data.linked.map((r: any) => <li key={r.id}>Linked: {r.key} · {r.title} ({r.state})</li>)}
        {uses.length > 0 && <li>Used by {uses.join(', ')}</li>}
      </ul>
      {data.warning && <p>{data.warning}</p>}
    </div>
  );
}

/** Trace links in both directions. A link holds exact revisions, so a later revision makes it outdated. */
function Links({ project, kind, item, roles }: { project: string; kind: string; item: RecordItem; roles: string[] }) {
  const [unlink, setUnlink] = useState('');
  const out = (item.outgoing || []).filter(l => !l.removedAt).map(l => ({ id: l.targetId, kind: 'requirements', ...l.target, linked: l.targetRevision, own: l.sourceRevision }));
  const into = (item.incoming || []).filter(l => !l.removedAt).map(l => ({ id: l.sourceId, kind: 'cases', ...l.source, linked: l.sourceRevision, own: l.targetRevision }));
  const rows = [...out, ...into];
  if (!['cases', 'requirements'].includes(kind)) return null;
  const canUnlink = kind === 'cases' && ['Approved', 'Needs Review'].includes(item.state) && writers.cases.some(r => roles.includes(r));
  return (
    <section aria-label="Trace links">
      <h3>{kind === 'cases' ? 'Requirements covered' : 'Test cases that cover this'}</h3>
      {!rows.length && <p className="muted">{kind === 'cases' ? 'Not linked to a requirement yet.' : 'No test case is linked yet.'}</p>}
      <ul className="rows">
        {rows.map(l => (
          <li key={l.id + l.linked + l.own}>
            <div>
              <RecordLink project={project} kind={l.kind} id={l.id} />
              <small>Linked at v{l.linked} to this record’s v{l.own}{(l.linked !== l.revision || l.own !== item.revision) && ' · outdated: a newer version exists'}</small>
            </div>
            {canUnlink && unlink !== l.id && <button aria-label={'Unlink ' + l.key} onClick={() => setUnlink(l.id)}>Unlink</button>}
          </li>
        ))}
      </ul>
      {unlink && <ActionForm key={unlink} project={project} kind="cases" action="unlink" item={item} fields={['notes']} fixed={{ requirementId: unlink }} onDone={() => setUnlink('')} onCancel={() => setUnlink('')} />}
    </section>
  );
}

function Compare({ project, kind, item }: { project: string; kind: string; item: RecordItem }) {
  const all = (item.versions || []).map(v => v.revision as number).sort((a, b) => b - a);
  const [from, setFrom] = useState(all[1]);
  const [to, setTo] = useState(all[0]);
  const { data, error, refetch } = useApi(from !== to ? `projects/${project}/records/${kind}/${item.id}/compare?from=${from}&to=${to}` : null);
  const pick = (label: string, value: number, set: (n: number) => void) => <label>{label}<select value={value} onChange={e => set(Number(e.target.value))}>{all.map(r => <option key={r} value={r}>v{r}</option>)}</select></label>;
  return (
    <>
      <div className="pair">{pick('Earlier version', from, setFrom)}{pick('Later version', to, setTo)}</div>
      {error && <ErrorState error={error} retry={() => refetch()} />}
      {from === to ? <p className="muted">Choose two different versions.</p> : data && (
        !data.changes.length ? <p className="muted">These versions have the same content.</p> : (
          <div className="panel" role="region" aria-label="Changes between versions" tabIndex={0}>
            <table>
              <thead><tr><th>Field</th><th>v{from}</th><th>v{to}</th></tr></thead>
              <tbody>{data.changes.map((c: any) => <tr key={c.field}><td>{human(c.field)}</td><td><Value project={project} field={c.field} value={c.from} /></td><td><Value project={project} field={c.field} value={c.to} /></td></tr>)}</tbody>
            </table>
          </div>
        )
      )}
    </>
  );
}

const share = (r: any) => `${percent(r.value)} (${r.numerator} of ${r.denominator})`;

function PlanProgress({ project, id, go }: { project: string; id: string; go: Go }) {
  const { data } = useApi(`projects/${project}/plans/${id}/progress`);
  if (!data) return null;
  return (
    <section aria-label="Plan progress">
      <h3>Progress</h3>
      <p>{data.total ? `Completion ${share(data.completion)}, pass rate ${share(data.passRate)}, ${data.remaining} remaining.` : 'No test slot belongs to this plan yet.'}</p>
      <ul className="rows">
        {data.cycles.map((c: any) => <li key={c.id}><div><button className="link" onClick={() => go('cycles', c.id)}>{c.key} · {c.title}</button><small>Completion {share(c.completion)}</small></div><Badge text={c.state} /></li>)}
      </ul>
    </section>
  );
}

function CycleProgress({ project, id, go }: { project: string; id: string; go: Go }) {
  const [tester, setTester] = useState('');
  const { data } = useApi(`projects/${project}/cycles/${id}/progress${tester ? '?assignee=' + tester : ''}`);
  if (!data) return null;
  return (
    <section aria-label="Cycle progress">
      <h3>Progress</h3>
      {data.testers.length > 1 && (
        <label className="picker">Tester
          <select value={tester} onChange={e => setTester(e.target.value)}>
            <option value="">Everyone</option>
            {data.testers.map((t: any) => <PersonOption key={t.userId} project={project} id={t.userId} />)}
          </select>
        </label>
      )}
      <Distribution counts={data.counts} total={data.total} />
      {data.total > 0 && <p>Completion {share(data.completion)}, pass rate {share(data.passRate)}, {data.remaining} remaining.</p>}
      <button onClick={() => go('slots')}>Open execution runner</button>
    </section>
  );
}
/** Options hold plain text, so the name is resolved here instead of through a component. */
export function PersonOption({ project, id }: { project: string; id: string }) {
  const { data } = useApi<{ userId: string; user: { name: string } }[]>(`projects/${project}/directory`, 60000);
  return <option value={id}>{data?.find(m => m.userId === id)?.user.name ?? 'Former member'}</option>;
}

function Deployments({ project, build }: { project: string; build: RecordItem }) {
  const d = build.data;
  const rows: any[] = d.deployments ?? (d.environmentId ? [{ environmentId: d.environmentId, status: build.state }] : []);
  return (
    <section aria-label="Deployments">
      <h3>Deployments</h3>
      {!rows.length ? <p className="muted">Not deployed to any environment yet, so nothing can be tested on this build.</p> : (
        <ul className="rows">
          {rows.map(x => (
            <li key={x.environmentId}>
              <div><RecordLink project={project} kind="environments" id={x.environmentId} />{x.at && <small><Person project={project} id={x.actor} /> · {when(x.at)}{x.notes && ` · ${x.notes}`}</small>}</div>
              <Badge text={x.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
