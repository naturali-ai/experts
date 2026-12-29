'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CreditPackageView } from '../shared/credits.js';
import { callExperts, type ExpertsError } from './api.js';
import type { ReadStatus } from './data.js';
import { useExperts, useOptionalExperts } from './ExpertsProvider.js';
import { contextIdOf } from './context.js';

export type UseCreditPackages = {
  status: ReadStatus;
  /** Whether the handler serves credits; `false` until read and when it does not. */
  enabled: boolean;
  /** What the project sells, cheapest first. */
  packages: CreditPackageView[];
  /** Whether the person may buy for the active actor; `false` for some of a group's members. */
  mayBuy: boolean;
  error: ExpertsError | null;
  /** Reads the packages again. */
  refresh: () => void;
};

type Read = Omit<UseCreditPackages, 'refresh'> & { contextId: string };

const NONE: CreditPackageView[] = [];

/** The packages on sale, read only while `wanted`; none outside `<ExpertsProvider>`. */
export const usePackagesWhen = (wanted: boolean): UseCreditPackages => {
  const experts = useOptionalExperts();
  const handler = experts?.handler;
  const auth = experts?.auth;
  const contextId = auth ? contextIdOf(auth) : null;
  const [version, setVersion] = useState(0);
  const [read, setRead] = useState<Read | null>(null);

  useEffect(() => {
    if (!wanted || handler === undefined || !contextId) return;
    let live = true;
    void callExperts<{ packages: CreditPackageView[]; may_buy: boolean }>({
      handler,
      path: 'credit-packages',
      method: 'GET',
    }).then((result) => {
      if (!live) return;
      setRead((previous) => {
        if (result.ok) {
          const { packages, may_buy: mayBuy } = result.data;
          return { contextId, status: 'ready', enabled: true, packages, mayBuy, error: null };
        }
        // The handler serves no credits route without a ledger.
        if (result.error.status === 404) {
          return { contextId, status: 'ready', enabled: false, packages: NONE, mayBuy: false, error: null };
        }
        // A failed re-read keeps what is on screen.
        const kept = previous?.contextId === contextId ? previous : null;
        return {
          contextId,
          status: 'unavailable',
          enabled: kept?.enabled ?? false,
          packages: kept?.packages ?? NONE,
          mayBuy: kept?.mayBuy ?? false,
          error: result.error,
        };
      });
    });
    return () => {
      live = false;
    };
  }, [contextId, handler, version, wanted]);

  const refresh = useCallback(() => setVersion((count) => count + 1), []);
  const shown = read !== null && read.contextId === contextId ? read : null;
  return {
    status: shown?.status ?? 'loading',
    enabled: shown?.enabled ?? false,
    packages: shown?.packages ?? NONE,
    mayBuy: shown?.mayBuy ?? false,
    error: shown?.error ?? null,
    refresh,
  };
};

/** The packages of credits the project sells. */
export const useCreditPackages = (): UseCreditPackages => {
  // Throws outside the provider, as every hook of the app's screens does.
  useExperts();
  return usePackagesWhen(true);
};

export type UseCreditCheckout = {
  /**
   * Sends the browser to the payment page of a package, for the active actor;
   * `false` when it could not be opened.
   */
  open: (creditPackageId: string) => Promise<boolean>;
  /** The package whose payment page is opening. */
  opening: string | null;
  /** Why the last one did not open; cleared by the next. */
  error: ExpertsError | null;
};

/** Buying a package of credits. */
export const useCreditCheckout = (): UseCreditCheckout => {
  const { handler } = useExperts();
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<ExpertsError | null>(null);

  // "Back" from the payment page may show this one as it was left.
  useEffect(() => {
    const back = () => setOpening(null);
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  const open = useCallback(
    async (creditPackageId: string) => {
      setOpening(creditPackageId);
      setError(null);
      const result = await callExperts<{ checkout_url: string }>({
        handler,
        path: `credit-packages/${encodeURIComponent(creditPackageId)}/checkouts`,
        method: 'POST',
      });
      if (!result.ok) {
        setOpening(null);
        setError(result.error);
        return false;
      }
      window.location.assign(result.data.checkout_url);
      return true;
    },
    [handler],
  );

  return { open, opening, error };
};
