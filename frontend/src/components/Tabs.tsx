'use client';
import { ReactNode, useState } from 'react';

type Bar<T extends string> = { id: string; label: string; names: readonly T[]; value: T; onChange: (name: T) => void };

const slug = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '-');

/** Arrow keys move between tabs; only the chosen tab is in the Tab order. */
export function Tabs<T extends string>({ id, label, names, value, onChange }: Bar<T>) {
  function move(e: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = names[(names.indexOf(value) + step + names.length) % names.length];
    onChange(next);
    document.getElementById(`${id}-tab-${slug(next)}`)?.focus();
  }
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={move}>
      {names.map(n => (
        <button key={n} type="button" id={`${id}-tab-${slug(n)}`} role="tab" aria-selected={n === value} aria-controls={id + '-panel'} tabIndex={n === value ? 0 : -1} onClick={() => onChange(n)}>{n}</button>
      ))}
    </div>
  );
}

export function TabPanel({ id, value, children }: { id: string; value: string; children: ReactNode }) {
  return <div role="tabpanel" id={id + '-panel'} aria-labelledby={`${id}-tab-${slug(value)}`} className="stack">{children}</div>;
}

/** A screen made of tabs. A panel is built only when it is opened. */
export function Tabbed({ id, label, panels, initial }: { id: string; label: string; panels: [string, () => ReactNode][]; initial?: string }) {
  const [tab, setTab] = useState(initial && panels.some(p => p[0] === initial) ? initial : panels[0][0]);
  const open = panels.find(p => p[0] === tab) ?? panels[0];
  if (panels.length === 1) return <>{open[1]()}</>;
  return (
    <div className="stack">
      <Tabs id={id} label={label} names={panels.map(p => p[0])} value={open[0]} onChange={setTab} />
      <TabPanel id={id} value={open[0]}><div key={open[0]}>{open[1]()}</div></TabPanel>
    </div>
  );
}
