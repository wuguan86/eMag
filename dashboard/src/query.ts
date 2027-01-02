import { useEffect, useState } from 'react';
import { requestError, type Api } from './api';

export interface Page<T> {
  items: T[];
  has_more: boolean;
}

interface Snapshot<T> {
  path: string;
  data?: T;
  error?: string;
  loadedAt?: string;
}

export function useResource<T>(api: Api, path: string | null) {
  const [snapshot, setSnapshot] = useState<Snapshot<T>>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setSnapshot({ path, data, loadedAt: new Date().toISOString() });
      },
      (error: unknown) => { if (!controller.signal.aborted) setSnapshot({ path, error: requestError(error) }); },
    );
    return () => controller.abort();
  }, [api, path, version]);
  const current = snapshot?.path === path ? snapshot : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loadedAt: current?.loadedAt,
    loading: Boolean(path && !current),
    reload: () => {
      setSnapshot(undefined);
      setVersion((previous) => previous + 1);
    },
  };
}

export function usePage<T>(api: Api, path: string | null) {
  const [page, setPage] = useState(1);
  const resource = useResource<Page<T>>(api, path ? `${path}${path.includes('?') ? '&' : '?'}page=${page}` : null);
  return { ...resource, page, setPage, rows: resource.data?.items ?? [], hasMore: resource.data?.has_more ?? false };
}
