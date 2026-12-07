import { useEffect, useState } from 'react';

/**
 * Persist and restore JSON workspace state in browser localStorage with a safe fallback.
 */
export function usePersistedState(storageKey, createInitialState) {
  const [state, setState] = useState(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : createInitialState();
    } catch {
      return createInitialState();
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, state]);

  return [state, setState];
}
