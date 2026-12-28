'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { Fields, values } from '../components/Fields';
import { api, ApiError } from '../services/api';
import { refreshAll } from '../services/query';
import { human, RecordItem } from './config';

type Props = {
  project: string;
  kind: string;
  /** 'create' or a command name. */
  action: string;
  fields: string[];
  item?: RecordItem;
  initial?: Record<string, any>;
  /** Sent with a new record but not typed by the user, such as the slot a defect came from. */
  fixed?: Record<string, unknown>;
  submitLabel?: string;
  onDone: (saved: RecordItem) => void;
  onCancel?: () => void;
};

/** One form for creating a record or running a command on it. Typed values survive a failed attempt. */
export function ActionForm({ project, kind, action, fields, item, initial, fixed, submitLabel, onDone, onCancel }: Props) {
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `projects/${project}/records/${kind}`;
  const label = submitLabel ?? (action === 'create' ? 'Create record' : human(action));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const input = values(e.currentTarget, fields);
      let saved: RecordItem;
      if (action === 'create') {
        const { title, ...data } = input;
        saved = await api(base, { title, data: { ...data, ...fixed } });
      } else {
        const body = action === 'revise' ? { data: input } : input;
        saved = await api(`${base}/${item!.id}/commands`, { action, revision: item!.revision, ...body });
      }
      toast.success(action === 'create' ? `${saved.key} created` : 'Change recorded');
      void refreshAll();
      onDone(saved);
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label={label}>
      {action !== 'create' && <h3>{human(action)}</h3>}
      <Fields names={fields} project={project} kind={kind} initial={initial} />
      {error && (
        <p role="alert">
          {error.message}
          {item && error instanceof ApiError && error.status === 409 && /refresh/i.test(error.message) && (
            <> Your entries are kept. <button type="button" onClick={() => { setError(null); void refreshAll(); }}>Refresh record</button></>
          )}
        </p>
      )}
      <div className="actionRow">
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : label}</button>
        {onCancel && <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
