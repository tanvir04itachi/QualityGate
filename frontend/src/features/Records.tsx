'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight, Plus, Search, X } from 'lucide-react';
import { Empty, ErrorState, Loading } from '../components/States';
import { membersWith } from '../components/Fields';
import { OwnerKind } from '../components/Reference';
import { Badge } from '../components/Status';
import { rememberItem } from '../services/location';
import { useAll, useApi } from '../services/query';
import { ActionForm } from './ActionForm';
import { columns, createFields, filters, human, RecordItem, sorts, states, titleOf, writers } from './config';
import { Value } from './RecordDetail';
import { Go, RecordView } from './RecordView';

const PAGE = 25;
const badged = ['priority', 'severity'];

type Props = {
  project: string;
  view: string;
  roles: string[];
  actor: string;
  item?: string;
  go: Go;
  /** Opens a full screen for the record instead of the dialog. */
  onOpen?: (id: string) => void;
  /** One of several lists on a screen, so its open record stays out of the address. */
  embedded?: boolean;
};

export function Records({ project, view, roles, actor, item, go, onOpen, embedded }: Props) {
  const kind = view;
  const name = titleOf(kind);
  const base = `projects/${project}/records/${kind}`;
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [state, setState] = useState('');
  const [mine, setMine] = useState(!item && kind === 'defects' && roles.includes('DEV'));
  const [openId, setOpenId] = useState<string | null>(item ?? null);
  const [creating, setCreating] = useState(false);
  const [narrow, setNarrow] = useState<Record<string, string>>({});
  const [sort, setSort] = useState('created.desc');
  const dialog = useRef<HTMLDialogElement>(null);

  const query = new URLSearchParams({ page: String(page), limit: String(PAGE), q, mine: String(mine), ...(state ? { state } : {}), ...narrow, sort: sort.split('.')[0], order: sort.split('.')[1] });
  const list = useApi<{ total: number; items: RecordItem[] }>(`${base}?${query}`);
  const detail = useApi<RecordItem>(openId ? `${base}/${openId}` : null);
  const selected = openId ? detail.data : undefined;
  const canCreate = writers[kind]?.some(r => roles.includes(r));
  const filtered = !!(q || state || mine || Object.keys(narrow).length);
  const cols = columns[kind] || [];

  useEffect(() => {
    if (item) dialog.current?.showModal();
  }, [item]);

  function open(record?: RecordItem) {
    if (record && onOpen) return onOpen(record.id);
    setCreating(!record);
    setOpenId(record?.id ?? null);
    if (!embedded) rememberItem(record?.id ?? null);
    dialog.current?.showModal();
  }
  /** Runs for the button, Escape and a finished form alike. */
  function closed() {
    setCreating(false);
    setOpenId(null);
    if (!embedded) rememberItem(null);
  }
  function filter(change: () => void) {
    change();
    setPage(1);
  }
  const clear = () => filter(() => { setQ(''); setState(''); setMine(false); setNarrow({}); });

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
        {Object.entries(filters[kind] || {}).map(([field, from]) => (
          <NarrowBy key={field} project={project} field={field} from={from} value={narrow[field] || ''} onChange={v => filter(() => setNarrow(n => { const next = { ...n }; if (v) next[field] = v; else delete next[field]; return next; }))} />
        ))}
        <select className="filter" aria-label="Sort by" value={sort} onChange={e => filter(() => setSort(e.target.value))}>
          {Object.entries(sorts).filter(([k]) => k !== 'priority.asc' || filters[kind]?.priority).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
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
        <div className="panel" role="region" aria-label={name} tabIndex={0}>
          {list.data.items.length > 0 ? (
            <OwnerKind.Provider value={kind}><table>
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
                    <td><button aria-label={(onOpen ? 'View ' : 'Open ') + r.key} onClick={() => open(r)}><ChevronRight size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table></OwnerKind.Provider>
          ) : filtered ? (
            <Empty title="No matching records."><button onClick={clear}>Clear filters</button></Empty>
          ) : (
            <Empty title={`${name}: nothing here yet.`}>{canCreate && <button onClick={() => open()}>Create the first record</button>}</Empty>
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
          <small>{selected?.key || name}</small>
          <button aria-label="Close dialog" onClick={() => dialog.current?.close()}><X size={16} /></button>
        </div>
        <h2 id="record-heading">{creating ? 'Create record' : selected?.title || 'Record'}</h2>
        {openId && detail.error && <ErrorState error={detail.error} retry={() => detail.refetch()} />}
        {openId && !selected && !detail.error && <Loading />}
        {selected && <><Badge text={selected.state} /><p>Revision {selected.revision}</p></>}
        {creating ? (
          <ActionForm project={project} kind={kind} action="create" fields={['title', ...createFields[kind]]} onDone={() => dialog.current?.close()} />
        ) : (
          selected && <RecordView key={selected.id} project={project} kind={kind} item={selected} roles={roles} actor={actor} go={go} onDone={() => dialog.current?.close()} />
        )}
      </dialog>
    </>
  );
}

function NarrowBy({ project, field, from, value, onChange }: { project: string; field: string; from: string | string[]; value: string; onChange: (v: string) => void }) {
  const fixed = Array.isArray(from);
  const people = from === 'members'; // Work is assigned to developers here.
  const records = useAll(project, fixed || people ? '' : from, fixed || people ? null : 'archived=false');
  const directory = useApi(people ? `projects/${project}/directory` : null, 60000);
  const options = fixed ? from.map(v => [v, v])
    : people ? membersWith(directory.data, ['DEV']).map(m => [m.id, m.name])
    : (records.data || []).map(r => [r.id, `${r.key} · ${r.title}`]);
  return (
    <select className="filter" aria-label={'Filter by ' + human(field).toLowerCase()} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{human(field)}: any</option>
      {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );
}
