'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ACCOUNT_LINK_ERRORS,
  type AccountLinkError,
  type AccountProviderView,
} from '../shared/accounts.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts } from './ExpertsProvider.js';
import type { ReadStatus } from './data.js';

export type UseLinkedAccounts = {
  status: ReadStatus;
  /** The providers the person can link an account of; empty when the app offers none. */
  providers: AccountProviderView[];
  error: ExpertsError | null;
  /** Sends the browser to the provider to link an account; `false` when it could not start. */
  link: (providerId: string) => Promise<boolean>;
  /** The provider a link is starting with. */
  linking: string | null;
  /** Unlinks the person's accounts at the provider and reads the list again. */
  unlink: (providerId: string) => Promise<boolean>;
  /** The provider being unlinked. */
  unlinking: string | null;
  /** Which of `link` and `unlink` failed last, and why. */
  actionError: AccountActionError | null;
};

export type AccountActionError = { action: 'link' | 'unlink'; error: ExpertsError };

type Read = {
  actorId: string;
  status: ReadStatus;
  providers: AccountProviderView[];
  error: ExpertsError | null;
};

const LINKED = 'account_linked';
const ERROR = 'account_error';

// Where the provider returns the browser: this page, without a previous outcome.
const currentPage = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete(LINKED);
  url.searchParams.delete(ERROR);
  return `${url.pathname}${url.search}${url.hash}`;
};

/** The accounts the signed-in person linked at other providers, and linking more. */
export const useLinkedAccounts = (): UseLinkedAccounts => {
  const { basePath, auth } = useExperts();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const [read, setRead] = useState<Read | null>(null);
  const [version, setVersion] = useState(0);
  const [linking, setLinking] = useState<string | null>(null);
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const [actionError, setActionError] = useState<AccountActionError | null>(null);

  useEffect(() => {
    if (!actorId) return;
    let live = true;
    void callExperts<{ accounts: AccountProviderView[] }>({
      basePath,
      path: 'accounts',
      method: 'GET',
    }).then((result) => {
      if (!live) return;
      // The handler serves no `accounts` route when the app offers no provider.
      if (!result.ok && result.error.status === 404) {
        setRead({ actorId, status: 'ready', providers: [], error: null });
        return;
      }
      setRead(
        result.ok
          ? { actorId, status: 'ready', providers: result.data.accounts, error: null }
          : { actorId, status: 'unavailable', providers: [], error: result.error },
      );
    });
    return () => {
      live = false;
    };
  }, [actorId, basePath, version]);

  const link = useCallback(
    async (providerId: string) => {
      setLinking(providerId);
      setActionError(null);
      const result = await callExperts<{ authorize_url: string }>({
        basePath,
        path: `accounts/${encodeURIComponent(providerId)}/link`,
        method: 'POST',
        body: { next: currentPage() },
      });
      if (!result.ok) {
        setLinking(null);
        setActionError({ action: 'link', error: result.error });
        return false;
      }
      window.location.assign(result.data.authorize_url);
      return true;
    },
    [basePath],
  );

  const unlink = useCallback(
    async (providerId: string) => {
      setUnlinking(providerId);
      setActionError(null);
      const result = await callExperts<void>({
        basePath,
        path: `accounts/${encodeURIComponent(providerId)}/unlink`,
        method: 'POST',
      });
      setUnlinking(null);
      if (!result.ok) {
        setActionError({ action: 'unlink', error: result.error });
        return false;
      }
      setVersion((current) => current + 1);
      return true;
    },
    [basePath],
  );

  const current = read && read.actorId === actorId ? read : null;
  return {
    status: current?.status ?? 'loading',
    providers: current?.providers ?? [],
    error: current?.error ?? null,
    link,
    linking,
    unlink,
    unlinking,
    actionError,
  };
};

/** How the last link ended, as the provider's return left it in the URL. */
export type AccountLinkResult = { linked: string } | { error: AccountLinkError } | null;

const readResult = (): AccountLinkResult => {
  if (typeof window === 'undefined') return null;
  const params = new URL(window.location.href).searchParams;
  const linked = params.get(LINKED);
  if (linked) return { linked };
  const error = params.get(ERROR);
  if (!error) return null;
  const known = (ACCOUNT_LINK_ERRORS as readonly string[]).includes(error);
  return { error: known ? (error as AccountLinkError) : 'ACCOUNT_LINK_UNAVAILABLE' };
};

/**
 * Reads the outcome of a link from `?account_linked=` or `?account_error=`
 * once, and takes it off the URL so a reload does not show it again.
 */
export const useAccountLinkResult = (): AccountLinkResult => {
  const [result] = useState(readResult);
  useEffect(() => {
    if (!result) return;
    const page = currentPage();
    if (page !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, '', page);
    }
  }, [result]);
  return result;
};
