'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CreditsView } from '../shared/credits.js';
import { callExperts, type ExpertsError } from './api.js';
import type { ReadStatus } from './data.js';
import { useExperts } from './ExpertsProvider.js';

export type UseCredits = {
  status: ReadStatus;
  /** Whether the handler serves credits; `false` until read and when it does not. */
  enabled: boolean;
  /** The active actor's account; `null` when it reaches none. */
  credits: CreditsView | null;
  error: ExpertsError | null;
  /** Reads the balance again; it also does after each chat turn and workspace switch. */
  refresh: () => void;
};

type Read = {
  actorId: string;
  status: ReadStatus;
  enabled: boolean;
  credits: CreditsView | null;
  error: ExpertsError | null;
};

/** The active actor's balance in the handler's credits ledger. */
export const useCredits = (): UseCredits => {
  const { basePath, auth, turns } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const [version, setVersion] = useState(0);
  const [read, setRead] = useState<Read | null>(null);

  useEffect(() => {
    if (!actorId) return;
    let live = true;
    void callExperts<{ credits: CreditsView | null }>({
      basePath,
      path: 'credits',
      method: 'GET',
    }).then((result) => {
      if (!live) return;
      setRead((previous) => {
        // The handler serves no `credits` route without a ledger.
        if (!result.ok && result.error.status === 404) {
          return { actorId, status: 'ready', enabled: false, credits: null, error: null };
        }
        if (result.ok) {
          return { actorId, status: 'ready', enabled: true, credits: result.data.credits, error: null };
        }
        // A failed re-read keeps the actor's last balance on screen.
        const kept = previous?.actorId === actorId ? previous : null;
        return {
          actorId,
          status: 'unavailable',
          enabled: kept?.enabled ?? false,
          credits: kept?.credits ?? null,
          error: result.error,
        };
      });
    });
    return () => {
      live = false;
    };
  }, [actorId, basePath, turns, version]);

  const refresh = useCallback(() => setVersion((count) => count + 1), []);
  // Between reads the actor's last balance stays shown; another actor's never is.
  const shown = read !== null && read.actorId === actorId ? read : null;
  return {
    status: shown?.status ?? 'loading',
    enabled: shown?.enabled ?? false,
    credits: shown?.credits ?? null,
    error: shown?.error ?? null,
    refresh,
  };
};
