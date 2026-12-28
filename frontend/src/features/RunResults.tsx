'use client';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Fields, values } from '../components/Fields';
import { api } from '../services/api';
import { createFields, RecordItem } from './config';
import { Badge } from '../components/Status';

type Result = { name: string; outcome: string };
const mapFields = ['title', ...createFields.mappings];
const LIMIT = 100;

/** Results of one automation run, with the current mapping of each external test (AUTO-03 / AUTO-04). */
export function RunResults({ project, run, canEdit, onAccept }: { project: string; run: RecordItem; canEdit: boolean; onAccept: (externalName: string) => void }) {
  const base = 'projects/' + project + '/records/mappings';
  const provider = run.data.provider as string;
  const [mapped, setMapped] = useState<Record<string, RecordItem> | null>(null);
  const [mapping, setMapping] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const found: Record<string, RecordItem> = {};
    let page = 1;
    let seen = 0;
    let total = 1;
    while (seen < total) {
      const r = await api(base + '?limit=100&state=Active&provider=' + encodeURIComponent(provider) + '&page=' + page++);
      if (!r.items.length) break;
      for (const m of r.items as RecordItem[]) found[m.data.externalName] = m;
      seen += r.items.length;
      total = r.total;
    }
    return found;
  }, [base, provider]);

  useEffect(() => {
    let live = true;
    load().then(found => live && setMapped(found), e => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [load]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { title, ...data } = values(e.currentTarget, mapFields);
      await api(base, { title, data });
      toast.success('Mapping created');
      setMapping('');
      setMapped(await load());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const status = (name: string) => {
    if (run.data.accepted?.[name]) return 'Accepted';
    // The server decides these when the report is imported, and they stay final for this run.
    if (['quarantined', 'ambiguous', 'stale'].includes(run.data.matches?.[name]?.status)) return 'Quarantined';
    const m = mapped?.[name];
    return !m ? 'Unmapped' : m.data.needsReview ? 'Outdated mapping' : 'Mapped';
  };
  const order = ['Unmapped', 'Outdated mapping', 'Quarantined', 'Mapped', 'Accepted'];
  const rows = ((run.data.results as Result[]) || []).map(r => ({ ...r, status: status(r.name) })).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const open = ['Imported', 'Partially accepted'].includes(run.state);

  if (mapping)
    return (
      <form onSubmit={save} aria-label="Map external test">
        <h3>Map external test</h3>
        <p>Only an approved case can be mapped. The result still needs to be accepted.</p>
        <Fields names={mapFields} project={project} kind="mappings" initial={{ title: mapping, externalName: mapping, provider }} />
        {error && <p role="alert">{error}</p>}
        <div className="actionRow">
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Create mapping'}</button>
          <button type="button" disabled={busy} onClick={() => { setMapping(''); setError(''); }}>Back to results</button>
        </div>
      </form>
    );
  return (
    <>
      <h3>Test results</h3>
      <p>Unmapped results never count as evidence. Map the test to an approved case before accepting its result.</p>
      {error && <p role="alert">{error}</p>}
      {!mapped && !error ? (
        <p role="status">Loading mappings…</p>
      ) : (
        mapped && (
          <div className="panel" role="region" aria-label="Test results" tabIndex={0}>
            <table>
              <thead><tr><th>External test</th><th>Outcome</th><th>Mapping</th></tr></thead>
              <tbody>
                {rows.slice(0, LIMIT).map(r => (
                  <tr key={r.name}>
                    <td>{r.name}</td>
                    <td><Badge text={r.outcome} /></td>
                    <td>
                      <Badge text={r.status} />{' '}
                      {r.status === 'Quarantined' && run.data.matches[r.name].reason && <small>{run.data.matches[r.name].reason}</small>}
                      {canEdit && open && r.status === 'Unmapped' && <button aria-label={'Map ' + r.name} onClick={() => setMapping(r.name)}>Map</button>}
                      {canEdit && open && r.status === 'Mapped' && <button aria-label={'Accept ' + r.name} onClick={() => onAccept(r.name)}>Accept</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > LIMIT && <p className="empty">Showing {LIMIT} of {rows.length} results. Unmapped results are listed first.</p>}
          </div>
        )
      )}
    </>
  );
}
