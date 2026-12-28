'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight, Plus, Search, X } from 'lucide-react';
import { Empty, ErrorState, Loading } from '../components/States';
import { Badge } from '../components/Status';
import { rememberItem } from '../services/location';
import { useApi } from '../services/query';
import { ActionForm } from './ActionForm';
import { availableActions, columns, createFields, human, labels, RecordItem, states, writers } from './config';
import { DataList, History, Value } from './RecordDetail';
import { RunResults } from './RunResults';

const PAGE = 25;
const badged = ['priority', 'severity'];

export function Records({ project, view, roles, actor, item }: { project: string; view: string; roles: string[]; actor: string; item?: string }) {
  const kind = view === 'approvals' ? 'releases' : view;
  const base = `projects/${project}/records/${kind}`;
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [state, setState] = useState('');
  const [mine, setMine] = useState(!item && kind === 'defects' && roles.includes('DEV'));
  const [openId, setOpenId] = useState<string | null>(item ?? null);
  const [action, setAction] = useState('');
  const [preset, setPreset] = useState<Record<string, string>>();
  const dialog = useRef<HTMLDialogElement>(null);

  const query = new URLSearchParams({ page: String(page), limit: String(PAGE), q, mine: String(mine), ...(state ? { state } : {}) });
  const list = useApi<{ total: number; items: RecordItem[] }>(`${base}?${query}`);
  const detail = useApi<RecordItem>(openId ? `${base}/${openId}` : null);
  const selected = openId ? detail.data : undefined;
  const available = selected ? availableActions(kind, selected, roles, actor) : [];
  const canCreate = view !== 'approvals' && writers[kind]?.some(r => roles.includes(r));
  const filtered = !!(q || state || mine);
  const cols = columns[kind] || [];

  useEffect(() => {
    if (item) dialog.current?.showModal();
  }, [item]);

  function open(record?: RecordItem) {
    setPreset(undefined);
    setAction(record ? '' : 'create');
    setOpenId(record?.id ?? null);
    rememberItem(record?.id ?? null);
    dialog.current?.showModal();
  }
  /** Runs for the button, Escape and a finished form alike. */
  function closed() {
    setAction('');
    setOpenId(null);
    rememberItem(null);
  }
  function filter(change: () => void) {
    change();
    setPage(1);
  }
  const clear = () => filter(() => { setQ(''); setState(''); setMine(false); });

  return (
    <>
      <div className="tools">
        <label className="search">
          <Search size={16} />
          <input aria-label="Search records" placeholder="Search by key or title" value={q} onChange={e => filter(() => setQ(e.target.value))} />
        </label>
        {states[kind] && (
          <select className="filter" aria-label="Filter by status" value={state} onChange={e => filter(() => setState(e.target.value))}>
            <option value="">All statuses</option>
            {states[kind].map(s => <option key={s}>{s}</option>)}
          </select>
        )}
        {kind === 'defects' && (
          <label className="check">
            <input type="checkbox" checked={mine} onChange={e => filter(() => setMine(e.target.checked))} />
            Assigned to me
          </label>
        )}
        {canCreate && <button className="primary" onClick={() => open()}><Plus size={16} />Create record</button>}
      </div>

      {list.error ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : !list.data ? (
        <Loading label="Loading records…" rows={6} />
      ) : (
        <div className="panel" role="region" aria-label={labels[view]} tabIndex={0}>
          {list.data.items.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>Record</th>
                  <th>Status</th>
                  {cols.map(c => <th key={c}>{human(c)}</th>)}
                  <th>Revision</th>
                  <th><span className="srOnly">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map(r => (
                  <tr key={r.id}>
                    <td><small>{r.key}</small><button className="link" onClick={() => open(r)}>{r.title}</button></td>
                    <td><Badge text={r.state} />{r.data.needsReview && <> <Badge text={kind === 'mappings' ? 'Outdated' : 'Needs Review'} /></>}</td>
                    {cols.map(c => (
                      <td key={c}>{badged.includes(c) && r.data[c] ? <Badge text={r.data[c]} /> : <Value project={project} field={c} value={c === 'authorId' ? r.authorId : r.data[c]} />}</td>
                    ))}
                    <td>v{r.revision}</td>
                    <td><button aria-label={'Open ' + r.key} onClick={() => open(r)}><ChevronRight size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : filtered ? (
            <Empty title="No matching records."><button onClick={clear}>Clear filters</button></Empty>
          ) : (
            <Empty title={`${labels[view]}: nothing here yet.`}>{canCreate && <button onClick={() => open()}>Create the first record</button>}</Empty>
          )}
          <footer>
            {list.data.total} records <span />
            <button disabled={page === 1} onClick={() => setPage(p => p - 1)} aria-label="Previous page"><ArrowLeft size={14} /></button>
            Page {page} of {Math.max(1, Math.ceil(list.data.total / PAGE))}
            <button disabled={page * PAGE >= list.data.total} onClick={() => setPage(p => p + 1)} aria-label="Next page"><ArrowRight size={14} /></button>
          </footer>
        </div>
      )}

      <dialog aria-labelledby="record-heading" ref={dialog} onClose={closed}>
        <div className="dialogHead">
          <small>{selected?.key || labels[view]}</small>
          <button aria-label="Close dialog" onClick={() => dialog.current?.close()}><X size={16} /></button>
        </div>
        <h2 id="record-heading">{action === 'create' ? 'Create record' : selected?.title || 'Record'}</h2>
        {openId && detail.error && <ErrorState error={detail.error} retry={() => detail.refetch()} />}
        {openId && !selected && !detail.error && <Loading />}
        {selected && <><Badge text={selected.state} /><p>Revision {selected.revision}</p></>}
        {action && (action === 'create' || selected) ? (
          <ActionForm
            key={action}
            project={project}
            kind={kind}
            action={action}
            item={selected}
            fields={action === 'create' ? ['title', ...createFields[kind]] : available.find(a => a[0] === action)?.[3] || []}
            initial={action === 'revise' ? selected?.data : preset}
            onDone={() => dialog.current?.close()}
            onCancel={selected && (() => setAction(''))}
          />
        ) : (
          selected && (
            <>
              <div className="actionRow">
                {available.map(([a]) => <button key={a} onClick={() => { setPreset(undefined); setAction(a); }}>{human(a)}</button>)}
              </div>
              {kind === 'automation' && (
                <RunResults
                  key={selected.id}
                  project={project}
                  run={selected}
                  canEdit={writers.mappings.some(r => roles.includes(r))}
                  onAccept={externalName => { setPreset({ externalName }); setAction('accept'); }}
                />
              )}
              <DataList project={project} data={selected.data} />
              {!!selected.outgoing?.length && (
                <>
                  <h3>Trace links</h3>
                  {selected.outgoing.map((l: any) => <p key={l.targetId + l.targetRevision}>{l.target.key} · {l.target.title} · v{l.targetRevision}</p>)}
                </>
              )}
              <History project={project} versions={selected.versions || []} />
            </>
          )
        )}
      </dialog>
    </>
  );
}
