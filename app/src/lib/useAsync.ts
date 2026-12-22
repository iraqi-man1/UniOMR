import { useCallback, useEffect, useRef, useState } from "react";

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<Error | undefined>();
  const [loading, setLoading] = useState(true);
  // Only the newest request may change the page: a slow answer to an earlier
  // search (or another exam) must not replace the current one.
  const latest = useRef(0);
  const run = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    setError(undefined);
    try {
      const value = await fn();
      if (mine === latest.current) setData(value);
    } catch (e) {
      if (mine === latest.current) setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    void run();
  }, [run]);
  return { data, error, loading, reload: run, setData };
}
