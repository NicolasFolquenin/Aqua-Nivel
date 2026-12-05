import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

/**
 * Busca dados ao montar, quando `deps` mudam, a cada `intervalMs` (só com a aba visível)
 * e ao voltar para a aba. Respostas atrasadas de buscas anteriores são descartadas.
 */
export function usePolling<T>(fetcher: () => Promise<T>, intervalMs: number, deps: DependencyList) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);

  const fetcherRef = useRef(fetcher);
  const generation = useRef(0);

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const refresh = useCallback(async () => {
    const gen = generation.current;
    try {
      const result = await fetcherRef.current();
      if (gen !== generation.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if (gen !== generation.current) return;
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      if (gen === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    generation.current += 1;
    setLoading(true);
    void refresh();

    const id = intervalMs
      ? window.setInterval(() => {
          if (document.visibilityState === 'visible') void refresh();
        }, intervalMs)
      : undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, intervalMs, refresh]);

  return { data, error, loading, refresh };
}
