'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CheckoutView } from '../shared/credits.js';
import { callExperts } from './api.js';
import { CHECKOUT_PARAM } from './checkoutParam.js';
import { useExperts } from './ExpertsProvider.js';

export type UseCheckoutReturn = {
  /**
   * `none`: the person is not back from a checkout. `confirming`: the first
   * seconds. `paid`: the credits are in the account. `pending`: they are not
   * yet, as with a payment that settles later. `late`: still not, and the hook
   * stopped asking.
   */
  status: 'none' | 'confirming' | 'paid' | 'pending' | 'late';
  /** What the purchase added, once `paid`. */
  credits: string | null;
  /** Asks again, once `late`. */
  checkAgain: () => void;
};

// A card lands within the quick reads; a Pix may be confirmed minutes later.
const QUICK_MS = 3000;
const SLOW_MS = 15_000;
const CONFIRMING_READS = 5;
const QUICK_READS = 20;
const READS_MAX = 60;

const CHECKOUT_ID = /^cs_[A-Za-z0-9_]{1,125}$/;

const readCheckoutId = (): string | null => {
  if (typeof window === 'undefined') return null;
  const id = new URL(window.location.href).searchParams.get(CHECKOUT_PARAM);
  return id && CHECKOUT_ID.test(id) ? id : null;
};

const forget = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete(CHECKOUT_PARAM);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
};

/**
 * How the checkout the person is back from went. The URL's `?checkout=` only
 * names it: `paid` is the ledger's answer, read again until the credits land
 * or a bound, when every part showing credits reads them again.
 */
export const useCheckoutReturn = (): UseCheckoutReturn => {
  const { basePath, auth, refreshCredits } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const [checkoutId] = useState(readCheckoutId);
  const [credits, setCredits] = useState<string | null>(null);
  const [reads, setReads] = useState(0);
  const waiting = checkoutId !== null && credits === null && reads < READS_MAX;

  useEffect(() => {
    if (!waiting || !actorId) return;
    let live = true;
    const read = async () => {
      const result = await callExperts<{ checkout: CheckoutView }>({
        basePath,
        path: `credits/checkouts/${encodeURIComponent(checkoutId)}`,
        method: 'GET',
      });
      if (!live) return;
      if (result.ok && result.data.checkout.status === 'paid') {
        setCredits(result.data.checkout.credits);
        forget();
        refreshCredits();
      } else {
        // A failed read proves nothing either way.
        setReads((count) => count + 1);
      }
    };
    const timer = setTimeout(
      () => void read(),
      reads === 0 ? 0 : reads < QUICK_READS ? QUICK_MS : SLOW_MS,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [actorId, basePath, checkoutId, reads, refreshCredits, waiting]);

  const checkAgain = useCallback(() => setReads(0), []);
  const status =
    checkoutId === null
      ? 'none'
      : credits !== null
        ? 'paid'
        : reads >= READS_MAX
          ? 'late'
          : reads >= CONFIRMING_READS
            ? 'pending'
            : 'confirming';
  return { status, credits, checkAgain };
};
