'use client';
import { useState } from 'react';
import { Field } from '../components/Fields';
import { Person } from '../components/Reference';
import { ErrorState } from '../components/States';
import { api } from '../services/api';
import { useAction, useApi } from '../services/query';
import { when } from '../services/time';
import { RecordItem } from './config';

type File = { id: string; name: string; mime: string; size: number; uploaderId: string; createdAt: string };
const size = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`);
/** The API takes files as base64 inside JSON. */
export const base64 = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('This file could not be read.'));
    reader.readAsDataURL(file);
  });

export const attachable = ['requirements', 'cases', 'slots', 'defects', 'releases'];
const contributors = ['PM', 'DEV', 'QA', 'AE', 'QL', 'RM'];

/** Evidence files on one record (FR-07-07). The server decides what may be stored. */
export function Attachments({ project, kind, item, roles, actor }: { project: string; kind: string; item: RecordItem; roles: string[]; actor: string }) {
  const base = `projects/${project}/`;
  const files = useApi<File[]>(`${base}records/${kind}/${item.id}/attachments`);
  const { busy, error, setError, run } = useAction();
  const [removing, setRemoving] = useState<string | null>(null);
  const closed = ['Archived', 'Closed', 'Released', 'Completed'].includes(item.state);
  const canAdd = !closed && contributors.some(r => roles.includes(r)) && (files.data?.length ?? 0) < 5;

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.size) return setError('This file is empty.');
    await run(async () => api(`${base}records/${kind}/${item.id}/attachments`, { name: file.name, content: await base64(file) }), 'File attached');
    input.value = '';
  }
  async function remove(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get('reason')).trim();
    if (await run(() => api(`${base}attachments/${removing}/remove`, { reason }), 'File removed')) setRemoving(null);
  }
  return (
    <section aria-label="Files">
      <h3>Files</h3>
      {files.error ? <ErrorState error={files.error} retry={() => files.refetch()} /> : !files.data?.length ? <p className="muted">{files.data ? 'No files attached.' : 'Loading…'}</p> : (
        <ul className="rows">
          {files.data.map(f => (
            <li key={f.id}>
              <div>
                <a className="link" href={`/api/v1/${base}attachments/${f.id}`} target="_blank" rel="noreferrer">{f.name}</a>
                <small>{size(f.size)} · <Person project={project} id={f.uploaderId} /> · {when(f.createdAt)}</small>
              </div>
              {(f.uploaderId === actor || roles.some(r => ['PM', 'QL'].includes(r))) && removing !== f.id && <button type="button" aria-label={'Remove file ' + f.name} onClick={() => setRemoving(f.id)}>Remove</button>}
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <form onSubmit={remove} aria-label="Remove file">
          <Field label="Reason for removal">{a => <input {...a} name="reason" required maxLength={400} />}</Field>
          <div className="actionRow"><button disabled={busy}>Remove file</button><button type="button" onClick={() => setRemoving(null)}>Keep file</button></div>
        </form>
      )}
      {canAdd && <Field label="Attach a file" hint="PNG, JPEG, PDF or plain text. Up to five files per record.">{a => <input {...a} type="file" accept=".png,.jpg,.jpeg,.pdf,.txt,.log" disabled={busy} onChange={upload} />}</Field>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
