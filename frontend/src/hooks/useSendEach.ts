import { useEffect, useRef } from 'react';
import type { UseMutationResult } from '@tanstack/react-query';
import { notifyError } from '../lib/notify';

/**
 * Sends changes that may overlap, or wait together for the connection. The
 * callbacks given to `mutate` run only for its latest call; here each failure
 * is told and each `onSaved` runs, unless its page has gone by then.
 */
export function useSendEach<Saved, Change>(mutation: UseMutationResult<Saved, Error, Change, unknown>) {
  const onPage = useRef(false);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);
  return (change: Change, onSaved: (saved: Saved) => void) =>
    void mutation.mutateAsync(change).then((saved) => {
      if (onPage.current) onSaved(saved);
    }, notifyError);
}
