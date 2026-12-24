'use client';

import { useCallback, useEffect, useState } from 'react';
import type { McpConsentView } from '../shared/mcp.js';
import { callExperts, type ExpertsError } from './api.js';
import { useExperts } from './ExpertsProvider.js';

export type ConsentStatus = 'loading' | 'ready' | 'gone' | 'unavailable';

export type UseMcpConsent = {
  /** `gone`: the request expired, was answered, or is not the Expert's. */
  status: ConsentStatus;
  consent: McpConsentView | null;
  error: ExpertsError | null;
  /**
   * Connects the client as the person, to each of `profileIds`, or with
   * `'all'` (when `consent.all_profiles`) to every profile they own, later
   * ones included; then sends the browser back to it.
   */
  approve: (profileIds?: string[] | 'all') => Promise<void>;
  /** Refuses the client, then sends the browser back to it. */
  deny: () => Promise<void>;
  answering: 'approve' | 'deny' | null;
  answerError: ExpertsError | null;
};

type Read = { key: string; status: ConsentStatus; consent: McpConsentView | null; error: ExpertsError | null };

const NOT_FOUND = 404;

/**
 * The MCP client asking to connect as the signed-in person, from the page
 * URL's `?consent_request=`. `navigate` receives the URL the handler answers.
 */
export const useMcpConsent = (
  options: { navigate?: (url: string) => void } = {},
): UseMcpConsent => {
  const { basePath, auth, page } = useExperts();
  const requestId = page.kind === 'consent' ? page.requestId : null;
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const key = requestId && actorId ? `${actorId}:${requestId}` : null;
  const [read, setRead] = useState<Read | null>(null);
  const [answering, setAnswering] = useState<'approve' | 'deny' | null>(null);
  const [answerError, setAnswerError] = useState<ExpertsError | null>(null);
  const { navigate } = options;

  useEffect(() => {
    if (!key || !requestId) return;
    let live = true;
    void callExperts<{ consent: McpConsentView }>({
      basePath,
      path: `mcp/consent/${encodeURIComponent(requestId)}`,
      method: 'GET',
    }).then((result) => {
      if (!live) return;
      setRead(
        result.ok
          ? { key, status: 'ready', consent: result.data.consent, error: null }
          : {
              key,
              status: result.error.status === NOT_FOUND ? 'gone' : 'unavailable',
              consent: null,
              error: result.error,
            },
      );
    });
    return () => {
      live = false;
    };
  }, [basePath, key, requestId]);

  const answer = useCallback(
    async (kind: 'approve' | 'deny', body?: Record<string, unknown>) => {
      if (!requestId) return;
      setAnswering(kind);
      setAnswerError(null);
      const result = await callExperts<{ redirect_url: string }>({
        basePath,
        path: `mcp/consent/${encodeURIComponent(requestId)}/${kind}`,
        method: 'POST',
        body,
      });
      if (!result.ok) {
        setAnswering(null);
        setAnswerError(result.error);
        if (result.error.status === NOT_FOUND && key) {
          setRead({ key, status: 'gone', consent: null, error: result.error });
        }
        return;
      }
      (navigate ?? ((url: string) => window.location.assign(url)))(result.data.redirect_url);
    },
    [basePath, key, navigate, requestId],
  );

  const approve = useCallback(
    (profileIds?: string[] | 'all') =>
      answer(
        'approve',
        profileIds === 'all'
          ? { all_profiles: true }
          : profileIds
            ? { profile_ids: profileIds }
            : undefined,
      ),
    [answer],
  );
  const deny = useCallback(() => answer('deny'), [answer]);

  const current = read && read.key === key ? read : null;
  return {
    status: current?.status ?? 'loading',
    consent: current?.consent ?? null,
    error: current?.error ?? null,
    approve,
    deny,
    answering,
    answerError,
  };
};
