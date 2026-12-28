'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';

/**
 * Sends the package's calls in place of the global `fetch`, such as one that
 * adds an `Authorization` header. It receives the URL and init of each call.
 */
export type ExpertsFetch = (url: string, init: RequestInit) => Promise<Response>;

/** The handler a call goes to: where it is mounted and what sends the call. */
export type ExpertsHandlerTarget = { basePath: string; fetch: ExpertsFetch };

/**
 * The target of `basePath`, the same object until `basePath` changes: a new
 * `fetch` sends the next call and reads nothing again.
 */
export const useHandler = (args: {
  basePath: string | undefined;
  fetch: ExpertsFetch | undefined;
}): ExpertsHandlerTarget => {
  const basePath = (args.basePath ?? '/api/experts').replace(/\/+$/, '');
  const latest = useRef(args.fetch);
  // A layout effect, so that the effects reading the handler find the new one.
  useLayoutEffect(() => {
    latest.current = args.fetch;
  });
  return useMemo(
    () => ({ basePath, fetch: (url, init) => (latest.current ?? fetch)(url, init) }),
    [basePath],
  );
};
