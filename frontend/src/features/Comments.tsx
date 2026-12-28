'use client';
import { useState } from 'react';
import { Field, membersWith } from '../components/Fields';
import { Checklist } from '../components/Checklist';
import { Person } from '../components/Reference';
import { ErrorState } from '../components/States';
import { api } from '../services/api';
import { useAction, useAll, useApi } from '../services/query';
import { when } from '../services/time';
import { RecordItem, writers } from './config';
import { Disclosure } from './RecordDetail';

export const commentable = ['requirements', 'cases', 'defects', 'releases', 'plans', 'cycles', 'slots'];

/** Discussion on one record, oldest first. A comment can be corrected by its author but never deleted. */
export function Thread({ project, target, roles, actor }: { project: string; target: { id: string; key: string }; roles: string[]; actor: string }) {
  const list = useAll(project, 'comments', 'targetId=' + target.id);
  const directory = useApi(`projects/${project}/directory`, 60000);
  const { busy, error, run } = useAction();
  const [mentions, setMentions] = useState<string[]>([]);
  const [editing, setEditing] = useState<RecordItem | null>(null);
  const canWrite = writers.comments.some(r => roles.includes(r));
  const base = `projects/${project}/records/comments`;
  const text = (form: HTMLFormElement) => String(new FormData(form).get('comment')).trim();

  async function post(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const notes = text(form);
    if (notes && (await run(() => api(base, { title: ('Comment on ' + target.key).slice(0, 160), data: { targetId: target.id, notes, ...(mentions.length ? { mentions } : {}) } }), 'Comment posted'))) {
      form.reset();
      setMentions([]);
    }
  }
  async function correct(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const notes = text(e.currentTarget);
    if (notes && (await run(() => api(`${base}/${editing!.id}/commands`, { action: 'correct', revision: editing!.revision, notes }), 'Comment corrected'))) setEditing(null);
  }
  const members = membersWith(directory.data, ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM', 'ST', 'AU']).filter(m => m.id !== actor);
  return (
    <section aria-label="Discussion">
      <h3>Discussion</h3>
      {list.error ? <ErrorState error={list.error} retry={() => list.refetch()} /> : !list.data?.length ? <p className="muted">{list.data ? 'No comments yet.' : 'Loading…'}</p> : (
        <ul className="rows">
          {list.data.map(c => (
            <li key={c.id}>
              {editing?.id === c.id ? (
                <form onSubmit={correct} aria-label="Correct comment">
                  <Field label="Corrected comment">{a => <textarea {...a} name="comment" rows={3} required maxLength={4000} defaultValue={c.data.notes} />}</Field>
                  <div className="actionRow"><button className="primary" disabled={busy}>Save correction</button><button type="button" onClick={() => setEditing(null)}>Cancel</button></div>
                </form>
              ) : (
                <>
                  <div>
                    <small><Person project={project} id={c.authorId} />{c.createdAt && ` · ${when(c.createdAt)}`}{c.state === 'Edited' && ' · corrected'}</small>
                    <span className="prose">{c.data.notes}</span>
                    {!!c.data.mentions?.length && <small>Mentioned: {c.data.mentions.map((id: string, i: number) => <span key={id}>{i > 0 && ', '}<Person project={project} id={id} /></span>)}</small>}
                  </div>
                  {c.authorId === actor && canWrite && <button type="button" aria-label={'Correct comment ' + c.key} onClick={() => setEditing(c)}>Correct</button>}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && !editing && (
        <form onSubmit={post} aria-label="Add comment">
          <Field label="Comment">{a => <textarea {...a} name="comment" rows={2} required maxLength={4000} />}</Field>
          <Disclosure label={mentions.length ? `Mention people · ${mentions.length} chosen` : 'Mention people'}>
            <Checklist legend="People to notify" items={members.map(m => ({ id: m.id, label: m.name, detail: m.roles.join(', ') }))} value={mentions} onChange={setMentions} empty="No other members." />
          </Disclosure>
          <div className="actionRow"><button disabled={busy}>Post comment</button></div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
