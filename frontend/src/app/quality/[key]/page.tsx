'use client';
import { use, useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { ErrorState, Loading, Metric, percent } from '../../../components/States';
import { Badge } from '../../../components/Status';
import { ApiError } from '../../../services/api';
import { queryClient, useApi } from '../../../services/query';
import { when } from '../../../services/time';

/** PUB-01: aggregate release figures for anyone who has the link. No sign-in and no individual records. */
export default function Page({ params }: { params: Promise<{ key: string }> }) {
  return <QueryClientProvider client={queryClient}><PublicReport id={use(params).key} /></QueryClientProvider>;
}

const COPY = 'qg.public.';
function stored(id: string) {
  try {
    return JSON.parse(localStorage.getItem(COPY + id) || 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

function PublicReport({ id }: { id: string }) {
  const live = useApi(`public/projects/${id}/summary`);
  const { error } = live;
  const gone = error instanceof ApiError && error.status === 404;
  // FR-16-08: while the service sleeps, a returning reader keeps the last copy, with its date. A withdrawn report leaves none.
  const data = gone ? undefined : live.data ?? (error ? stored(id) : undefined);
  const history = useApi(live.data ? `public/projects/${id}/releases` : null);
  useEffect(() => {
    try {
      if (gone) localStorage.removeItem(COPY + id);
      else if (live.data) localStorage.setItem(COPY + id, JSON.stringify(live.data));
    } catch {
      // Without browser storage the page only works live.
    }
  }, [gone, id, live.data]);
  const m = data?.metrics;
  return (
    <main className="public">
      <header className="brand"><ShieldCheck />QualityGate</header>
      {error && !gone && (
        <section className="panel card">
          {data ? <h2>Service temporarily unavailable</h2> : <h1 className="title">Service temporarily unavailable</h1>}
          <p>{data ? `This is a saved copy, published ${when(data.generatedAt)}. It is not a live result.` : 'The report cannot be shown right now.'}</p>
          <ErrorState error={error} retry={() => live.refetch()} />
        </section>
      )}
      {gone ? <section className="panel card"><h1 className="title">Report unavailable</h1><p>This public report does not exist or was withdrawn by the project.</p></section> : !data ? !error && <Loading label="Loading report…" /> : (
        <>
          <section className="panel card">
            <small className="muted">Public quality report</small>
            <h1 className="title">{data.project?.name ?? 'Project'}</h1>
            {data.release && <p className="readiness">{data.release.title}{data.release.version && ` · version ${data.release.version}`} <Badge text={data.release.state} /></p>}
            <p className="muted">{data.evidenceAt ? `Results as recorded at deployment on ${when(data.evidenceAt)}. ` : ''}Published {when(data.generatedAt)}.</p>
          </section>
          <div className="metrics flush">
            <Metric label="Quality gates" value={data.readiness === 'Eligible' ? 'Passed' : data.readiness ?? 'N/A'} note="At deployment" />
            <Metric label="Tests passed" value={m.passed} note={`of ${m.slots} planned`} />
            <Metric label="Execution completion" value={percent(m.completion)} note="Planned tests with a result" />
            <Metric label="Pass rate" value={percent(m.passRate)} note="Of tests that counted" />
          </div>
          {(history.data?.releases.length || 0) > 1 && (
            <div className="panel" role="region" aria-label="Published releases" tabIndex={0}>
              <h2>Published releases</h2>
              <table>
                <thead><tr><th>Release</th><th>Deployed</th><th>Completion</th><th>Pass rate</th></tr></thead>
                <tbody>{history.data.releases.map((r: any, i: number) => <tr key={i}><td>{r.release?.title ?? 'Release'}{r.release?.version && <small>{r.release.version}</small>}</td><td>{r.evidenceAt ? when(r.evidenceAt) : 'Not recorded'}</td><td>{percent(r.metrics.completion)}</td><td>{percent(r.metrics.passRate)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <p className="muted">{data.notice}</p>
        </>
      )}
    </main>
  );
}
