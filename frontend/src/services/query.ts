import { useState } from 'react';
import { QueryClient, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { RecordItem } from '../features/config';
import { api, ApiError, apiPage } from './api';

/** Scoped server data. Call `clear()` whenever the signed-in identity changes. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 1,
    },
  },
});

/** Reads one API path. A null path waits; the path is the cache key. */
export function useApi<T = any>(path: string | null, staleTime = 0) {
  return useQuery<T, Error>({
    queryKey: [path],
    queryFn: () => api<T>(path!),
    enabled: path !== null,
    staleTime,
  });
}

/** Like useApi, for lists that report their total in a header. */
export function usePage<T = any>(path: string | null) {
  return useQuery<{ items: T[]; total: number }, Error>({ queryKey: ['page', path], queryFn: () => apiPage<T>(path!), enabled: path !== null });
}

async function everyRecord(project: string, kind: string, filter: string) {
  const rows: RecordItem[] = [];
  for (let page = 1; ; page++) {
    const r = await api(`projects/${project}/records/${kind}?limit=100&sort=key&order=asc&page=${page}&${filter}`);
    rows.push(...r.items);
    if (!r.items.length || rows.length >= r.total) return rows;
  }
}
/** Every record of one kind that matches the filter, for pickers and boards. A null filter waits. */
export const useAll = (project: string, kind: string, filter: string | null) =>
  useQuery<RecordItem[], Error>({ queryKey: ['all', project, kind, filter], queryFn: () => everyRecord(project, kind, filter!), enabled: filter !== null });

/** After a change, every visible figure may differ: refetch what is on screen. */
export const refreshAll = () => queryClient.invalidateQueries();

/** Runs one change at a time and keeps its error. Resolves to null when the change was refused. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run<T>(work: () => Promise<T>, done?: string): Promise<{ value: T } | null> {
    if (busy) return null;
    setBusy(true);
    setError('');
    try {
      const value = await work();
      if (done) toast.success(done);
      void refreshAll();
      return { value };
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}
