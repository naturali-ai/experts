'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GroupView } from '../shared/groups.js';
import { callExperts, onUnauthenticated, type ExpertsError } from './api.js';
import { useHandler, type ExpertsFetch } from './handler.js';

export type SignInStatus = 'loading' | 'signed-out' | 'code-sent' | 'signed-in';

export type SignedInActor = {
  id: string;
  /** The address the person signed in with; `null` when the session does not carry it. */
  email: string | null;
  /** How the provider they signed in with names them, such as `@ana`; else `null`. */
  name: string | null;
  /** The group they act in; absent when they act on their own. */
  group?: GroupView;
};

export type SignInProviderOption = { id: string; name: string };

/** How the handler lets people sign in. */
export type SignInMethods = { email: boolean; providers: SignInProviderOption[] };

export type UseSignInOptions = {
  /** Where `createExpertsHandler` is mounted. Default `/api/experts`. */
  basePath?: string;
  /** Sends the calls in place of the global `fetch`. */
  fetch?: ExpertsFetch;
  onSignedIn?: (actor: SignedInActor) => void;
  onSignedOut?: () => void;
};

export type UseSignIn = {
  status: SignInStatus;
  email: string;
  actor: SignedInActor | null;
  pending: boolean;
  error: ExpertsError | null;
  methods: SignInMethods;
  /** Sends the browser to the provider; it comes back to the current page. */
  continueWith: (providerId: string) => void;
  sendCode: (email: string) => Promise<boolean>;
  resendCode: () => Promise<boolean>;
  verifyCode: (code: string) => Promise<boolean>;
  changeEmail: () => void;
  signOut: () => Promise<void>;
  /** Deletes the person's account and everything that belongs to it, then signs them out. */
  deleteAccount: () => Promise<boolean>;
  /** Reads the session again, such as after another profile or group was selected. */
  reload: () => Promise<void>;
};

type ActorBody = { actor: SignedInActor | null };
type SessionBody = ActorBody & { sign_in?: SignInMethods };

const DEFAULT_METHODS: SignInMethods = { email: true, providers: [] };
const ERROR_PARAM = 'sign_in_error';
const DEFAULT_RETRY_AFTER_SECONDS = 5;

/** The refusal a provider sign-in returned with, taken off the URL. */
const takeReturnedError = (): ExpertsError | null => {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const code = url.searchParams.get(ERROR_PARAM);
  if (!code) return null;
  url.searchParams.delete(ERROR_PARAM);
  window.history.replaceState(window.history.state, '', url);
  return { status: 400, code, message: code };
};

export const useSignIn = (options: UseSignInOptions = {}): UseSignIn => {
  const handler = useHandler({ basePath: options.basePath, fetch: options.fetch });
  const [status, setStatus] = useState<SignInStatus>('loading');
  const [email, setEmail] = useState('');
  const [actor, setActor] = useState<SignedInActor | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ExpertsError | null>(null);
  const [methods, setMethods] = useState<SignInMethods>(DEFAULT_METHODS);
  const callbacks = useRef(options);
  useEffect(() => {
    callbacks.current = options;
  });

  const reload = useCallback(async () => {
    const result = await callExperts<SessionBody>({ handler, path: 'session', method: 'GET' });
    if (!result.ok) return;
    setActor(result.data.actor);
    setStatus(result.data.actor ? 'signed-in' : 'signed-out');
  }, [handler]);

  // A 401 may mean naturali refused the person's token: the session says whether it ended.
  const signedIn = useRef(false);
  useEffect(() => {
    signedIn.current = status === 'signed-in';
  }, [status]);
  useEffect(
    () =>
      onUnauthenticated(async (from) => {
        if (from !== handler.basePath || !signedIn.current) return;
        signedIn.current = false;
        const result = await callExperts<SessionBody>({ handler, path: 'session', method: 'GET' });
        if (!result.ok || result.data.actor) {
          signedIn.current = true;
          return;
        }
        setActor(null);
        setStatus('signed-out');
        callbacks.current.onSignedOut?.();
      }),
    [handler],
  );

  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const returned = takeReturnedError();
    const read = async () => {
      const result = await callExperts<SessionBody>({ handler, path: 'session', method: 'GET' });
      if (!active) return;
      // The cookie is kept while naturali cannot check it: the person is not known yet.
      if (!result.ok && result.error.code === 'SESSION_UNAVAILABLE') {
        const seconds = result.error.retryAfter ?? DEFAULT_RETRY_AFTER_SECONDS;
        retry = setTimeout(() => void read(), seconds * 1000);
        return;
      }
      if (returned) setError(returned);
      const current = result.ok ? result.data.actor : null;
      if (result.ok && result.data.sign_in) setMethods(result.data.sign_in);
      setActor(current);
      setStatus((previous) =>
        previous !== 'loading' ? previous : current ? 'signed-in' : 'signed-out',
      );
    };
    void read();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [handler]);

  const sendTo = useCallback(
    async (address: string) => {
      const trimmed = address.trim();
      setEmail(trimmed);
      setPending(true);
      setError(null);
      const result = await callExperts<void>({
        handler,
        path: 'sign-in/code',
        method: 'POST',
        body: { email: trimmed },
      });
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      setStatus('code-sent');
      return true;
    },
    [handler],
  );

  const verifyCode = useCallback(
    async (code: string) => {
      setPending(true);
      setError(null);
      const result = await callExperts<ActorBody>({
        handler,
        path: 'sign-in/verify',
        method: 'POST',
        body: { email, code },
      });
      setPending(false);
      if (!result.ok || !result.data.actor) {
        setError(
          result.ok
            ? { status: 502, code: 'UNKNOWN_ERROR', message: 'Sign-in failed.' }
            : result.error,
        );
        return false;
      }
      setActor(result.data.actor);
      setStatus('signed-in');
      callbacks.current.onSignedIn?.(result.data.actor);
      return true;
    },
    [handler, email],
  );

  const resendCode = useCallback(() => sendTo(email), [sendTo, email]);

  // Back from the provider's page, a page restored from the back-forward cache
  // would still be waiting on it.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(false);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  const continueWith = useCallback(
    (providerId: string) => {
      setPending(true);
      setError(null);
      const next = `${window.location.pathname}${window.location.search}`;
      window.location.assign(
        `${handler.basePath}/sign-in/oauth/${encodeURIComponent(providerId)}?next=${encodeURIComponent(next)}`,
      );
    },
    [handler],
  );

  const changeEmail = useCallback(() => {
    setError(null);
    setStatus('signed-out');
  }, []);

  const signOut = useCallback(async () => {
    setPending(true);
    setError(null);
    await callExperts<void>({ handler, path: 'sign-out', method: 'POST' });
    setPending(false);
    setActor(null);
    setStatus('signed-out');
    callbacks.current.onSignedOut?.();
  }, [handler]);

  const deleteAccount = useCallback(async () => {
    setPending(true);
    setError(null);
    const result = await callExperts<void>({ handler, path: 'account/delete', method: 'POST' });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setActor(null);
    setStatus('signed-out');
    callbacks.current.onSignedOut?.();
    return true;
  }, [handler]);

  return {
    status,
    email,
    actor,
    pending,
    error,
    methods,
    continueWith,
    sendCode: sendTo,
    resendCode,
    verifyCode,
    changeEmail,
    signOut,
    deleteAccount,
    reload,
  };
};
