import { ReactNode } from 'react';

export function Loading({ label = 'Loading…', rows = 4 }: { label?: string; rows?: number }) {
  return (
    <div className="panel loading" role="status">
      <span>{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <i key={i} aria-hidden="true" />
      ))}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div role="alert">
      {error.message} <button onClick={retry}>Retry</button>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p>{title}</p>
      {children}
    </div>
  );
}

type Ratio = { value: number | null; numerator: number; denominator: number };
/** An empty denominator is N/A, never 0% or 100%. Rounds down, so 94.9975% never reads as 95% (FR-12-08). */
export const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? 'N/A' : Math.floor(value * 100 + 1e-9) / 100 + '%';

export function Metric({ label, value, ratio, note, tone }: { label: string; value?: string | number; ratio?: Ratio; note?: string; tone?: 'bad' }) {
  return (
    <div className={tone}>
      <small>{label}</small>
      <strong>{ratio ? percent(ratio.value) : value}</strong>
      <small>{note ?? (ratio && (ratio.denominator ? `${ratio.numerator} of ${ratio.denominator}` : 'No evidence yet'))}</small>
    </div>
  );
}

const outcomes = ['Passed', 'Failed', 'Blocked', 'Skipped', 'In Progress', 'Not Run'];
export function Distribution({ counts, total }: { counts: Record<string, number>; total: number }) {
  if (!total) return <Empty title="No test slots in this scope yet." />;
  return (
    <ul className="distribution">
      {outcomes.map(o => (
        <li key={o}>
          <span>{o}<span className="srOnly"> slots</span></span>
          <span className="bar" aria-hidden="true">
            <i className={'fill-' + o.toLowerCase().replace(' ', '-')} style={{ width: (100 * (counts[o] || 0)) / total + '%' }} />
          </span>
          <b>
            {counts[o] || 0} <small>of {total}</small>
          </b>
        </li>
      ))}
    </ul>
  );
}
