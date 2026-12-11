'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { callExperts, type ExpertsError } from './api.js';

export type SignInStatus = 'loading' | 'signed-out' | 'code-sent' | 'signed-in';

export type SignedInActor = {
  id: string;
  /** The address the person signed in with; `null` when the session does not carry it. */
  email: string | null;
};

export type UseSignInOptions = {
  /** Where `createExpertsHandler` is mounted. Default `/api/experts`. */
  basePath?: string;
  onSignedIn?: (actor: SignedInActor) => void;
  onSignedOut?: () => void;
};

export type UseSignIn = {
  status: SignInStatus;
  email: string;
  actor: SignedInActor | null;
  pending: boolean;
  error: ExpertsError | null;
  sendCode: (email: string) => Promise<boolean>;
  resendCode: () => Promise<boolean>;
  verifyCode: (code: string) => Promise<boolean>;
  changeEmail: () => void;
  signOut: () => Promise<void>;
};

type ActorBody = { actor: SignedInActor | null };

export const useSignIn = (options: UseSignInOptions = {}): UseSignIn => {
  const basePath = (options.basePath ?? '/api/experts').replace(/\/+$/, '');
  const [status, setStatus] = useState<SignInStatus>('loading');
  const [email, setEmail] = useState('');
  const [actor, setActor] = useState<SignedInActor | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ExpertsError | null>(null);
  const callbacks = useRef(options);
  useEffect(() => {
    callbacks.current = options;
  });

  useEffect(() => {
    let active = true;
    void callExperts<ActorBody>({ basePath, path: 'session', method: 'GET' }).then((result) => {
      if (!active) return;
      const current = result.ok ? result.data.actor : null;
      setActor(current);
      setStatus((previous) =>
        previous !== 'loading' ? previous : current ? 'signed-in' : 'signed-out',
      );
    });
    return () => {
      active = false;
    };
  }, [basePath]);

  const sendTo = useCallback(
    async (address: string) => {
      const trimmed = address.trim();
      setEmail(trimmed);
      setPending(true);
      setError(null);
      const result = await callExperts<void>({
        basePath,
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
    [basePath],
  );

  const verifyCode = useCallback(
    async (code: string) => {
      setPending(true);
      setError(null);
      const result = await callExperts<ActorBody>({
        basePath,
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
    [basePath, email],
  );

  const resendCode = useCallback(() => sendTo(email), [sendTo, email]);

  const changeEmail = useCallback(() => {
    setError(null);
    setStatus('signed-out');
  }, []);

  const signOut = useCallback(async () => {
    setPending(true);
    setError(null);
    await callExperts<void>({ basePath, path: 'sign-out', method: 'POST' });
    setPending(false);
    setActor(null);
    setStatus('signed-out');
    callbacks.current.onSignedOut?.();
  }, [basePath]);

  return {
    status,
    email,
    actor,
    pending,
    error,
    sendCode: sendTo,
    resendCode,
    verifyCode,
    changeEmail,
    signOut,
  };
};
