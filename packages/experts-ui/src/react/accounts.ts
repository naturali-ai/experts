'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ACCOUNT_LINK_ERRORS,
  type AccountCodeView,
  type AccountLinkError,
  type AccountProviderView,
} from '../shared/accounts.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts } from './ExpertsProvider.js';
import { useLocale } from './locale.js';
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
  /**
   * Asks for a code that links the chat it is sent from, for a provider whose
   * `method` is `chat`. Until `code` closes, the list is read again to see the
   * chat linked. The chat's cases move to the person's account, or are deleted
   * with `bringCases: false`.
   */
  requestCode: (providerId: string, options?: { bringCases?: boolean }) => Promise<boolean>;
  /** The provider a code is being asked for. */
  requestingCode: string | null;
  /** The last code; `null` once its chat is linked or `closeCode` is called. */
  code: AccountCode | null;
  closeCode: () => void;
  /** The provider whose chat was linked by the last code. */
  chatLinked: string | null;
  /** Which of `link`, `requestCode` and `unlink` failed last, and why. */
  actionError: AccountActionError | null;
};

export type AccountCode = {
  providerId: string;
  code: string;
  /** Opens the chat with the code written, to send; `null` where the channel has no such link. */
  url: string | null;
  /** Whether it is too late to send the code. One already sent may still link its chat. */
  expired: boolean;
};

export type AccountActionError = { action: 'link' | 'code' | 'unlink'; error: ExpertsError };

type Read = {
  actorId: string;
  status: ReadStatus;
  providers: AccountProviderView[];
  error: ExpertsError | null;
};

type HeldCode = AccountCode & {
  actorId: string;
  /** When the code stops working, by this browser's clock. */
  deadline: number;
  /** The accounts linked when it was asked for: another one is the code's. */
  before: string[];
};

const POLL_MS = 5_000;
// A code sent just in time leaves the chat's question open as long again.
const ANSWER_MS = 10 * 60_000;

const linkedIds = (providers: AccountProviderView[], providerId: string): string[] =>
  providers
    .filter((provider) => provider.id === providerId)
    .flatMap((provider) => provider.accounts.map((account) => account.account_id));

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
  const { locale } = useLocale();
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const [read, setRead] = useState<Read | null>(null);
  const [version, setVersion] = useState(0);
  const [linking, setLinking] = useState<string | null>(null);
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const [requestingCode, setRequestingCode] = useState<string | null>(null);
  const [held, setHeld] = useState<HeldCode | null>(null);
  const [chatLinked, setChatLinked] = useState<string | null>(null);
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

  const code = held && held.actorId === actorId ? held : null;
  useEffect(() => {
    if (!code) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      if (!code.expired && Date.now() >= code.deadline) {
        setHeld({ ...code, expired: true });
        return;
      }
      if (Date.now() >= code.deadline + ANSWER_MS) return;
      if (!document.hidden) {
        const result = await callExperts<{ accounts: AccountProviderView[] }>({
          basePath,
          path: 'accounts',
          method: 'GET',
        });
        if (!live) return;
        // A failed read says nothing: the next one may answer.
        if (result.ok) {
          const providers = result.data.accounts;
          setRead({ actorId: code.actorId, status: 'ready', providers, error: null });
          if (linkedIds(providers, code.providerId).some((id) => !code.before.includes(id))) {
            setHeld(null);
            setChatLinked(code.providerId);
            return;
          }
        }
      }
      wait();
    };
    const wait = () => {
      const left = code.expired ? POLL_MS : Math.min(POLL_MS, code.deadline - Date.now());
      timer = setTimeout(() => void check(), Math.max(0, left));
    };
    wait();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [basePath, code]);

  const requestCode = useCallback(
    async (providerId: string, options?: { bringCases?: boolean }) => {
      if (!actorId) return false;
      setRequestingCode(providerId);
      setActionError(null);
      setChatLinked(null);
      const result = await callExperts<AccountCodeView>({
        basePath,
        path: `accounts/${encodeURIComponent(providerId)}/code`,
        method: 'POST',
        body: { language: locale, bring_cases: options?.bringCases ?? true },
      });
      setRequestingCode(null);
      if (!result.ok) {
        setActionError({ action: 'code', error: result.error });
        return false;
      }
      setHeld({
        actorId,
        providerId,
        code: result.data.code,
        url: result.data.url,
        expired: false,
        deadline: Date.now() + result.data.expires_in * 1000,
        before: linkedIds(read?.providers ?? [], providerId),
      });
      return true;
    },
    [actorId, basePath, locale, read],
  );

  const closeCode = useCallback(() => setHeld(null), []);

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
      setChatLinked(null);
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
    requestCode,
    requestingCode,
    code: code && {
      providerId: code.providerId,
      code: code.code,
      url: code.url,
      expired: code.expired,
    },
    closeCode,
    chatLinked,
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
