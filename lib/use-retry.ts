'use client';

import { useCallback, useState } from 'react';

/** Failed/retry state for a loader: add `attempt` to the effect's deps and call `fail()` on a real error. */
export function useRetry() {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((value) => value + 1);
  }, []);
  return { attempt, failed, fail, retry };
}
