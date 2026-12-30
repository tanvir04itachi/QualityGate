'use client';
import { useState } from 'react';
import { Pager } from '../components/Pager';
import { Empty, ErrorState, Loading } from '../components/States';
import { api } from '../services/api';
import { useAction, usePage } from '../services/query';
import { when } from '../services/time';
import { homeOf, human, kindOfKey, labels } from './config';
import { Go } from './RecordView';

type Notice = { id: string; text: string; category: string; read: boolean; targetId: string | null; createdAt: string; emailStatus?: string | null };
const topics: Record<string, string> = { assignment: 'Assignment', review: 'Review', retest: 'Retest', 'requirement-change': 'Requirement change', mention: 'Mention', general: 'General', approval: 'Approval', invalidation: 'Approval withdrawn', gate: 'Quality gate' };
/** "BUG-0001 · request-retest · Ready for Retest" in words. */
function sentence(text: string) {
  const [key, action, ...rest] = text.split(' · ');
  return { key, line: [action && (/\s/.test(action) ? action.replace(/^./, c => c.toUpperCase()) : human(action)), ...rest].filter(Boolean).join(' · ') };
}

export function Inbox({ project, can, go }: { project: string; can: (view: string) => boolean; go: Go }) {
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const { data, error, refetch } = usePage<Notice>(`projects/${project}/notifications?page=${page}${unread ? '&unread=true' : ''}`);
  const mark = useAction();
  const read = (id?: string) => mark.run(() => api(`projects/${project}/notifications/read`, id ? { id } : {}));
  function open(n: Notice) {
    const kind = kindOfKey(n.text) ?? '';
    if (!n.read) void read(n.id);
    const view = homeOf(kind);
    go(view, view === kind && labels[kind] ? n.targetId ?? undefined : undefined);
  }
  const reachable = (n: Notice) => { const kind = kindOfKey(n.text); return !!n.targetId && !!kind && can(homeOf(kind)); };
  return (
    <>
      <div className="tools">
        <label className="check"><input type="checkbox" checked={unread} onChange={e => { setUnread(e.target.checked); setPage(1); }} />Unread only</label>
        {data?.items.some(n => !n.read) && <button disabled={mark.busy} onClick={() => read()}>Mark all read</button>}
        <button onClick={() => go('account')}>Notification settings</button>
      </div>
      {mark.error && <p role="alert">{mark.error}</p>}
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Loading rows={5} /> : (
        <div className="panel">
          {!data.items.length ? <Empty title={unread ? 'Nothing unread.' : 'Your inbox is empty.'} /> : (
            <ul className="rows padded">
              {data.items.map(n => {
                const { key, line } = sentence(n.text);
                return (
                  <li key={n.id} className={n.read ? undefined : 'unread'}>
                    <div>
                      <small>{topics[n.category] ?? n.category} · {when(n.createdAt)}{!n.read && ' · unread'}{n.emailStatus === 'failed' && ' · email not delivered'}</small>
                      {reachable(n) ? <button className="link" onClick={() => open(n)}>{key} · {line}</button> : <span>{key} · {line}</span>}
                    </div>
                    {!n.read && <button disabled={mark.busy} aria-label={'Mark read: ' + n.text} onClick={() => read(n.id)}>Mark read</button>}
                  </li>
                );
              })}
            </ul>
          )}
          <Pager page={page} total={data.total} size={50} noun="notifications" onChange={setPage} />
        </div>
      )}
    </>
  );
}
