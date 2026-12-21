import { createContext, useCallback, useState } from 'react';

/**
 * Number fields keep invalid text on screen but report only valid values, so the inputs still hold the last valid one.
 * Each field reports here whether it shows an error, and Find gear waits until none does.
 */
export const FieldErrorReport = createContext<(fieldId: string, bad: boolean) => void>(() => {});

/** The ids of the fields that show an error, and the function fields report to. */
export function useFieldErrors(): [ReadonlySet<string>, (fieldId: string, bad: boolean) => void] {
  const [bad, setBad] = useState<ReadonlySet<string>>(() => new Set());
  const report = useCallback((fieldId: string, isBad: boolean) => {
    setBad((prev) => {
      if (prev.has(fieldId) === isBad) return prev;
      const next = new Set(prev);
      if (isBad) next.add(fieldId); else next.delete(fieldId);
      return next;
    });
  }, []);
  return [bad, report];
}
