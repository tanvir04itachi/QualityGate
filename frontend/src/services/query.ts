import { QueryClient, useQuery } from '@tanstack/react-query';
import { api, ApiError } from './api';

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

/** After a change, every visible figure may differ: refetch what is on screen. */
export const refreshAll = () => queryClient.invalidateQueries();
