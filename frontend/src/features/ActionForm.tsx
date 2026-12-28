'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { Fields, values } from '../components/Fields';
import { api, ApiError } from '../services/api';
import { refreshAll } from '../services/query';
import { actionName, human, notesRequired, reasonRequired, RecordItem } from './config';

type Props = {
  project: string;
  kind: string;
  /** 'create' or a command name. */
  action: string;
  fields: string[];
  item?: RecordItem;
  initial?: Record<string, any>;
  /** Sent along but not typed by the user, such as the slot a defect came from or the evaluation reviewed. */
  fixed?: Record<string, unknown>;
  submitLabel?: string;
  /** The server refuses this command without a reason. */
  needsNotes?: boolean;
  onDone: (saved: RecordItem) => void;
  onCancel?: () => void;
};

/** One form for creating a record or running a command on it. Typed values survive a failed attempt. */
export function ActionForm({ project, kind, action, fields, item, initial, fixed, submitLabel, needsNotes, onDone, onCancel }: Props) {
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `projects/${project}/records/${kind}`;
  const reason = needsNotes ?? (action === 'create' ? notesRequired.includes(kind) : kind !== 'releases' && reasonRequired(kind, action));
  const label = submitLabel ?? (action === 'create' ? 'Create record' : actionName(kind, action));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const input = values(e.currentTarget, fields, kind);
      // The server keeps the stored value of a field that is left out, so say so instead of seeming to clear it.
      const cleared = action === 'revise' && !['policies', 'steps'].includes(kind) ? fields.filter(f => f !== 'custom' && input[f] === undefined && initial?.[f] !== undefined && initial[f] !== null && initial[f] !== '') : [];
      if (cleared.length) throw new Error(`These fields already have a value and cannot be emptied: ${cleared.map(human).join(', ')}. Enter a new value or restore the old one.`);
      let saved: RecordItem;
      if (action === 'create') {
        const { title, ...data } = input;
        saved = await api(base, { title, data: { ...data, ...fixed } });
      } else {
        const { title, ...data } = input;
        const body = action === 'revise' || action === 'depend' ? { ...(title ? { title } : {}), data } : input;
        saved = await api(`${base}/${item!.id}/commands`, { action, revision: item!.revision, ...body, ...fixed });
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
      {action !== 'create' && !submitLabel && <h3>{actionName(kind, action)}</h3>}
      <Fields names={fields} project={project} kind={kind} initial={initial} needsNotes={reason} item={item} action={action} />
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
