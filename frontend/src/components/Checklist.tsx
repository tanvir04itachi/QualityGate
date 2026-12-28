'use client';
import { ReactNode, useState } from 'react';

export type Choice = { id: string; label: string; detail?: ReactNode };
type Props = { legend: string; items: Choice[]; value: string[]; onChange: (ids: string[]) => void; empty: string; /** Puts the selection in the surrounding form. */ name?: string; hint?: string };

/** Pick several records. Long lists can be searched; a hidden match stays selected. */
export function Checklist({ legend, items, value, onChange, empty, name, hint }: Props) {
  const [q, setQ] = useState('');
  const shown = items.filter(i => i.label.toLowerCase().includes(q.trim().toLowerCase()));
  const everything = shown.length > 0 && shown.every(i => value.includes(i.id));
  const toggleAll = () => onChange(everything ? value.filter(id => !shown.some(i => i.id === id)) : [...new Set([...value, ...shown.map(i => i.id)])]);
  return (
    <fieldset className="checklist">
      <legend>{legend} · {value.length} of {items.length} selected</legend>
      {hint && <p className="muted">{hint}</p>}
      {name && value.map(id => <input key={id} type="hidden" name={name} value={id} />)}
      {!items.length ? <p className="muted">{empty}</p> : (
        <>
          <div className="picks">
            <button type="button" onClick={toggleAll}>{everything ? 'Clear all' : 'Select all'}</button>
            {items.length > 8 && <input type="search" aria-label={'Search ' + legend.toLowerCase()} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />}
          </div>
          <ul>
            {shown.map(i => (
              <li key={i.id}>
                <label className="check">
                  <input type="checkbox" checked={value.includes(i.id)} onChange={e => onChange(e.target.checked ? [...value, i.id] : value.filter(x => x !== i.id))} />
                  <span>{i.label}{i.detail && <small>{i.detail}</small>}</span>
                </label>
              </li>
            ))}
            {!shown.length && <li className="muted">Nothing matches this search.</li>}
          </ul>
        </>
      )}
    </fieldset>
  );
}
