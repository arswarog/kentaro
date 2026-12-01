import { useEffect, useState } from 'react';

export type Route = { kind: 'list' } | { kind: 'campaign'; id: number };

export function parseRoute(hash: string): Route {
  const match = /^#\/campaigns\/(\d+)$/.exec(hash);
  return match ? { kind: 'campaign', id: Number(match[1]) } : { kind: 'list' };
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return parseRoute(hash);
}

export function navigate(path: string): void {
  window.location.hash = path;
}
