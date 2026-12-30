'use client';
import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Person, Reference } from '../components/Reference';
import { Empty, ErrorState, Loading, percent } from '../components/States';
import { Badge } from '../components/Status';
import { api } from '../services/api';
import { rememberItem } from '../services/location';
import { refreshAll, useApi } from '../services/query';
import { ActionForm } from './ActionForm';
import { Bulk, BULK_LIMIT } from './Bulk';
import { Thread } from './Comments';
import { availableActions, createFields, human, RecordItem, states, writers } from './config';
import { Attachments } from './Evidence';
import { when } from './RecordDetail';
import { Go, PersonOption } from './RecordView';

type Scope = { project: string; roles: string[]; actor: string; go: Go };
type Step = { action: string; expected?: string };
const PAGE = 50;
const outcomes = ['Passed', 'Failed', 'Blocked', 'Skipped'];
const finished = (state: string) => outcomes.includes(state);
const listSteps = (steps: string | Step[] | undefined): Step[] =>
  Array.isArray(steps) ? steps : (steps || '').split('\n').filter(s => s.trim()).map(action => ({ action }));

function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="steps">
      {steps.map((x, i) => <li key={i}>{x.action}{x.expected && <small>Expected: {x.expected}</small>}</li>)}
    </ol>
  );
}

/** RUN-03: assigned cases on the left; the exact frozen case version and its attempt form on the right. */
export function Runner({ project, roles, actor, go, item }: Scope & { item?: string }) {
  const base = `projects/${project}/records/`;
  const [q, setQ] = useState('');
  const [state, setState] = useState('');
  const [cycleId, setCycle] = useState('');
  const [mine, setMine] = useState(!item && roles.some(r => ['QA', 'AE'].includes(r)));
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<string | null>(item ?? null);
  const [creating, setCreating] = useState(false);
  const [tester, setTester] = useState('');
  const [several, setSeveral] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const dirty = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const runner = useRef<HTMLDivElement>(null);

  const query = new URLSearchParams({
    page: String(page), limit: String(PAGE), order: 'asc', q, mine: String(mine),
    ...(state ? { state } : {}), ...(cycleId ? { cycleId } : {}), ...(tester ? { assigneeId: tester } : {}),
  });
  const directory = useApi<{ userId: string; role: string }[]>(`projects/${project}/directory`, 60000);
  const testers = [...new Set((directory.data || []).filter(m => ['QA', 'AE'].includes(m.role)).map(m => m.userId))];
  const canBulk = roles.some(r => ['QA', 'AE', 'QL'].includes(r));
  const cycles = useApi<{ items: RecordItem[] }>(base + 'cycles?limit=100');
  const list = useApi<{ total: number; items: RecordItem[] }>(base + 'slots?' + query);
  const current = chosen ?? list.data?.items[0]?.id ?? null;
  const filtered = !!(q || state || cycleId || mine || tester);

  function filter(change: () => void) {
    change();
    setPage(1);
    // Only slots on screen can be changed together.
    setPicked([]);
  }
  function choose(id: string) {
    if (id === current) return;
    if (dirty.current && !confirm('Leave this case? The attempt you typed has not been saved.')) return;
    dirty.current = false;
    setChosen(id);
    rememberItem(id);
    // On a narrow screen the runner sits below the list.
    if (window.matchMedia('(max-width: 1100px)').matches) runner.current?.scrollIntoView();
  }

  return (
    <>
      <div className="tools">
        <label className="search">
          <Search size={16} />
          <input aria-label="Search records" placeholder="Search by key or title" value={q} onChange={e => filter(() => setQ(e.target.value))} />
        </label>
        <select className="filter" aria-label="Filter by test cycle" value={cycleId} onChange={e => filter(() => setCycle(e.target.value))}>
          <option value="">All cycles</option>
          {cycles.data?.items.map(c => <option key={c.id} value={c.id}>{c.key} · {c.title}</option>)}
        </select>
        <select className="filter" aria-label="Filter by status" value={state} onChange={e => filter(() => setState(e.target.value))}>
          <option value="">All statuses</option>
          {states.slots.map(s => <option key={s}>{s}</option>)}
        </select>
        <select className="filter" aria-label="Filter by tester" value={tester} onChange={e => filter(() => { setTester(e.target.value); if (e.target.value) setMine(false); })}>
          <option value="">All testers</option>
          {testers.map(id => <PersonOption key={id} project={project} id={id} />)}
        </select>
        <label className="check">
          <input type="checkbox" checked={mine} onChange={e => filter(() => { setMine(e.target.checked); setTester(''); })} />
          Assigned to me
        </label>
        {canBulk && <button aria-pressed={several} onClick={() => { setSeveral(v => !v); setPicked([]); }}>{several ? 'Stop selecting' : 'Select several'}</button>}
        {writers.slots.some(r => roles.includes(r)) && (
          <button className="primary" onClick={() => { setCreating(true); dialog.current?.showModal(); }}><Plus size={16} />Create record</button>
        )}
      </div>

      <div className="runner">
        <div className="panel caseList" role="region" aria-label="Test slots" tabIndex={0}>
          {list.error ? (
            <ErrorState error={list.error} retry={() => list.refetch()} />
          ) : !list.data ? (
            <Loading label="Loading test slots…" rows={6} />
          ) : !list.data.items.length ? (
            <Empty title={filtered ? 'No matching records.' : 'No test slots yet. A QA Lead adds them to a draft cycle.'}>
              {filtered && <button onClick={() => filter(() => { setQ(''); setState(''); setCycle(''); setMine(false); setTester(''); })}>Clear filters</button>}
            </Empty>
          ) : (
            <ul>
              {list.data.items.map(s => (
                <li key={s.id} className={several ? 'selectable' : undefined}>
                  {several && <input type="checkbox" aria-label={'Select ' + s.key} checked={picked.includes(s.id)} disabled={!picked.includes(s.id) && picked.length >= BULK_LIMIT} onChange={e => setPicked(p => (e.target.checked ? [...p, s.id] : p.filter(id => id !== s.id)))} />}
                  <button aria-current={s.id === current ? 'true' : undefined} onClick={() => choose(s.id)}>
                    <span><small>{s.key}{s.data.dataset !== 'default' && ` · ${s.data.dataset}`}</small>{s.title}</span>
                    <Badge text={s.state} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!!list.data && list.data.total > PAGE && (
            <footer>
              {list.data.total} slots <span />
              <button disabled={page === 1} onClick={() => { setPage(p => p - 1); setPicked([]); }} aria-label="Previous page"><ArrowLeft size={14} /></button>
              Page {page}
              <button disabled={page * PAGE >= list.data.total} onClick={() => { setPage(p => p + 1); setPicked([]); }} aria-label="Next page"><ArrowRight size={14} /></button>
            </footer>
          )}
        </div>
        <div ref={runner} className="runnerMain">
          {several ? <Bulk project={project} roles={roles} slots={(list.data?.items || []).filter(s => picked.includes(s.id))} onClear={() => setPicked([])} /> : current && <Slot key={current} id={current} project={project} roles={roles} actor={actor} go={go} onDirty={d => { dirty.current = d; }} />}
        </div>
      </div>

      <dialog aria-labelledby="slot-heading" ref={dialog} onClose={() => setCreating(false)}>
        <div className="dialogHead">
          <small>Execution runner</small>
          <button aria-label="Close dialog" onClick={() => dialog.current?.close()}><X size={16} /></button>
        </div>
        <h2 id="slot-heading">Create record</h2>
        <p>A slot joins one approved case version to a draft cycle and a tester.</p>
        {creating && <ActionForm project={project} kind="slots" action="create" fields={['title', ...createFields.slots]} onDone={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

function Slot({ id, project, roles, actor, go, onDirty }: Scope & { id: string; onDirty: (dirty: boolean) => void }) {
  const base = `projects/${project}/records/`;
  const slot = useApi<RecordItem>(base + 'slots/' + id);
  const d = slot.data?.data;
  const test = useApi<RecordItem>(d ? base + 'cases/' + d.caseId : null, 60000);
  const cycle = useApi(d ? `projects/${project}/cycles/${d.cycleId}/progress` : null);
  const defects = useApi<{ items: RecordItem[] }>(base + 'defects?limit=100&slotId=' + id);
  const [action, setAction] = useState('');

  if (slot.error) return <ErrorState error={slot.error} retry={() => slot.refetch()} />;
  if (!slot.data || !d) return <Loading label="Loading test case…" rows={8} />;
  const s = slot.data;
  // The slot froze one case version. Never show a newer one in its place.
  const frozen = test.data?.versions?.find(v => v.revision === d.caseRevision);
  const content = frozen?.data as Record<string, any> | undefined;
  const steps = listSteps(content?.steps);
  const running = cycle.data?.cycle.state === 'Active';
  const actions = running ? availableActions('slots', s, roles, actor) : [];
  const canRecord = actions.some(a => a[0] === 'record');
  const others = actions.filter(a => a[0] !== 'record');
  const canReport = finished(s.state) && writers.defects.some(r => roles.includes(r));
  const requirements = [...new Set((test.data?.outgoing || []).filter((l: any) => !l.removedAt).map((l: any) => l.targetId))];
  const done = () => { setAction(''); onDirty(false); };

  return (
    <>
      <section className="panel slotHead">
        <div className="slotTitle">
          <div>
            <small>{s.key} · {test.data?.key ?? 'Case'} v{d.caseRevision} · {d.mandatory ? 'Mandatory' : 'Optional'} · {d.category}</small>
            <h2>{s.title}</h2>
          </div>
          <Badge text={s.state} />
        </div>
        <dl className="context">
          <div><dt>Candidate build</dt><dd><Reference project={project} kind="builds" id={d.buildId} /></dd></div>
          <div><dt>Environment</dt><dd><Reference project={project} kind="environments" id={d.environmentId} /></dd></div>
          <div><dt>Dataset</dt><dd>{d.dataset}</dd></div>
          <div><dt>Assigned to</dt><dd><Person project={project} id={d.assigneeId} /></dd></div>
          {cycle.data && (
            <div>
              <dt>{cycle.data.cycle.key} progress</dt>
              <dd>{percent(cycle.data.completion.value)} · {cycle.data.completion.numerator} of {cycle.data.completion.denominator}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="panel slotBody">
        {test.error ? (
          <ErrorState error={test.error} retry={() => test.refetch()} />
        ) : !test.data ? (
          <Loading label="Loading steps…" />
        ) : !content ? (
          <p role="alert">Case version {d.caseRevision} is unavailable, so this slot cannot be executed.</p>
        ) : (
          <>
            {test.data.state === 'Archived' && <p className="notice">This case is archived. The slot keeps version {d.caseRevision} and its results, but the case cannot be added to new cycles.</p>}
            {content.preconditions && <><h3>Preconditions</h3><p className="prose">{content.preconditions}</p></>}
            {(content.sharedSnapshot || []).map((x: any) => (
              <div key={x.id}>
                <h3>Shared steps · {x.key} v{x.revision}</h3>
                <StepList steps={listSteps(x.steps)} />
              </div>
            ))}
            <h3>Steps</h3>
            <StepList steps={steps} />
            {content.testData && <><h3>Test data</h3><p className="prose">{content.testData}</p></>}
            <h3>Expected result</h3>
            <p className="prose">{content.expected}</p>
          </>
        )}
      </section>

      <section className="panel slotBody">
        {cycle.data && !running && <p>This cycle is {cycle.data.cycle.state.toLowerCase()}, so results cannot be changed.</p>}
        {canRecord && content && <Attempt project={project} slot={s} onDirty={onDirty} onSaved={done} />}
        {running && !canRecord && ['Not Run', 'In Progress'].includes(s.state) && (
          <p>{d.assigneeId === actor ? 'Your role cannot record results.' : <>Only the assigned tester, <Person project={project} id={d.assigneeId} />, can record this result.</>}</p>
        )}
        {finished(s.state) && (
          <>
            <h3>Actual result</h3>
            <p className="prose">{d.observation || 'No observation recorded.'}</p>
            {s.state === 'Skipped' && <p>{d.mandatory ? 'A mandatory case that is skipped never passes the gate.' : d.skipApproved ? 'Skip approved by a QA Lead.' : 'This skip waits for a QA Lead’s approval.'}</p>}
          </>
        )}
        {action === 'defect' ? (
          <ActionForm
            project={project}
            kind="defects"
            action="create"
            submitLabel="Report defect"
            fields={['title', 'actual', 'notes', 'severity', 'priority']}
            initial={{ actual: d.observation, severity: 'Major', priority: 'P1' }}
            fixed={{
              slotId: s.id,
              buildId: d.buildId,
              ...(content ? { expected: content.expected, steps: steps.map((x, i) => `${i + 1}. ${x.action}`).join('\n').slice(0, 4000) || undefined } : {}),
              ...(requirements.length === 1 ? { requirementId: requirements[0] } : {}),
            }}
            onDone={done}
            onCancel={() => setAction('')}
          />
        ) : action ? (
          <ActionForm key={action} project={project} kind="slots" action={action} item={s} fields={actions.find(a => a[0] === action)?.[3] || []} onDone={done} onCancel={() => setAction('')} />
        ) : (
          (others.length > 0 || canReport) && (
            <div className="actionRow">
              {others.map(([a]) => <button key={a} onClick={() => setAction(a)}>{human(a)}</button>)}
              {canReport && <button onClick={() => setAction('defect')}>Report defect</button>}
            </div>
          )
        )}
      </section>

      <section className="panel slotBody">
        <h3>Linked defects</h3>
        {defects.error ? <ErrorState error={defects.error} retry={() => defects.refetch()} /> : !defects.data?.items.length ? (
          <p className="muted">{defects.data ? 'None reported from this slot.' : 'Loading…'}</p>
        ) : (
          <ul className="plain">{defects.data.items.map(b => <li key={b.id}><button className="link inline" onClick={() => go('defects', b.id)}>{b.key} · {b.title}</button> <Badge text={b.data.severity} /> <Badge text={b.state} /></li>)}</ul>
        )}
        <Attempts project={project} slot={s} />
      </section>

      <section className="panel slotBody">
        <Attachments project={project} kind="slots" item={s} roles={roles} actor={actor} />
        <Thread project={project} target={s} roles={roles} actor={actor} />
      </section>
    </>
  );
}

/** The outcome is a finding, so nothing is preselected. */
function Attempt({ project, slot, onDirty, onSaved }: { project: string; slot: RecordItem; onDirty: (dirty: boolean) => void; onSaved: () => void }) {
  const [outcome, setOutcome] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const notes = String(new FormData(e.currentTarget).get('notes')).trim();
    if (!notes) return setError('Describe what you observed.');
    setBusy(true);
    setError('');
    try {
      await api(`projects/${project}/records/slots/${slot.id}/commands`, { action: 'record', revision: slot.revision, outcome, notes });
      toast.success(`${slot.key} recorded as ${outcome}`);
      onSaved();
      await refreshAll();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} onInput={() => onDirty(true)} aria-label="Record attempt">
      <h3>Record attempt {(slot.data.attempt || 0) + 1}</h3>
      <label>Actual result<textarea name="notes" rows={4} maxLength={4000} required /></label>
      <fieldset className="outcomes">
        <legend>Outcome</legend>
        {outcomes.map(o => (
          <label key={o}><input type="radio" name="outcome" value={o} required checked={outcome === o} onChange={() => setOutcome(o)} />{o}</label>
        ))}
      </fieldset>
      {outcome === 'Skipped' && <p>{slot.data.mandatory ? 'This case is mandatory. Skipping it keeps the release blocked.' : 'A QA Lead must approve the skip before it counts.'}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="actionRow"><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save attempt'}</button></div>
    </form>
  );
}

function Attempts({ project, slot }: { project: string; slot: RecordItem }) {
  const versions = [...(slot.versions || [])].sort((a, b) => a.revision - b.revision);
  // A version is an attempt when it brought a new outcome; reassignment and skip approval are not.
  const attempts = versions
    .filter((v, i) => finished(v.state) && (!i || v.state !== versions[i - 1].state || v.data.attempt !== versions[i - 1].data.attempt))
    .reverse();
  return (
    <>
      <h3>Attempt history</h3>
      {!attempts.length ? <p className="muted">No attempts recorded.</p> : (
        <ol className="attempts">
          {attempts.map(v => (
            <li key={v.revision}>
              <Badge text={v.state} />
              <div>
                <p className="prose">{v.data.observation || 'No observation recorded.'}</p>
                <small><Person project={project} id={v.actorId} /> · {when(v.createdAt)} · case v{v.data.caseRevision}{v.action === 'correct' && ' · correction'}</small>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
