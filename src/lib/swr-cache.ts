import { useEffect, useLayoutEffect, useState } from 'preact/hooks';

const memCache = new Map<string, unknown>();
const PREFIX = 'nexus_swr:';

export function getCached<T>(key: string): T | null {
  if (memCache.has(key)) return memCache.get(key) as T;
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    memCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function setCached<T>(key: string, data: T): void {
  memCache.set(key, data);
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export function invalidateCachePrefix(prefix: string): void {
  for (const k of memCache.keys()) {
    if (k.startsWith(prefix)) memCache.delete(k);
  }
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PREFIX + prefix)) sessionStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

export function useCachedFetch<T>(key: string, fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useLayoutEffect(() => {
    const cached = getCached<T>(key);
    if (cached !== null) {
      setData(cached);
      setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    let active = true;
    fetcher()
      .then((fresh) => {
        if (!active) return;
        setCached(key, fresh);
        setData(fresh);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [key]);

  return { data, loading, setData };
}
