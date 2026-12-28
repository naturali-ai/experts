'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { callExperts, type ExpertsError } from './api.js';
import type { ExpertsHandlerTarget } from './handler.js';

/** A person's session with the Expert, as the handler answers it. */
export type SessionSummary = {
  id: string;
  name: string | null;
  status: 'open' | 'closed' | 'expired';
  created_at: string | null;
  last_activity_at: string | null;
};

export type SessionsStatus = 'loading' | 'ready' | 'unavailable';

export type UseSessions = {
  status: SessionsStatus;
  sessions: SessionSummary[];
  hasMore: boolean;
  pending: boolean;
  error: ExpertsError | null;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Puts a session first before the list is read again. */
  add: (session: SessionSummary) => void;
};

type PageBody = { sessions: SessionSummary[]; next_cursor: string | null };

type List = {
  /** The actor this list is of; another actor's list is never shown. */
  owner: string | null;
  status: SessionsStatus;
  sessions: SessionSummary[];
  cursor: string | null;
  pending: boolean;
  error: ExpertsError | null;
};

const emptyList = (owner: string | null): List => ({
  owner,
  status: 'loading',
  sessions: [],
  cursor: null,
  pending: false,
  error: null,
});

const merge = (first: SessionSummary[], then: SessionSummary[]) => {
  const seen = new Set(first.map((session) => session.id));
  return [...first, ...then.filter((session) => !seen.has(session.id))];
};

/** The signed-in person's open sessions, newest first; `contextId` `null` reads nothing. */
export const useSessions = (args: { handler: ExpertsHandlerTarget; contextId: string | null }): UseSessions => {
  const { handler, contextId } = args;
  const [list, setList] = useState<List>(() => emptyList(null));
  const reading = useRef(contextId);
  useEffect(() => {
    reading.current = contextId;
  });

  const read = useCallback(
    async (owner: string, cursor: string | null) => {
      const page = await callExperts<PageBody>({
        handler,
        path: cursor ? `chat/sessions?cursor=${encodeURIComponent(cursor)}` : 'chat/sessions',
        method: 'GET',
      });
      if (reading.current !== owner) return;
      setList((previous) => {
        const current = previous.owner === owner ? previous : emptyList(owner);
        if (!page.ok) {
          return {
            ...current,
            pending: false,
            error: page.error,
            status: current.status === 'loading' ? 'unavailable' : current.status,
          };
        }
        return {
          ...current,
          status: 'ready',
          pending: false,
          error: null,
          cursor: page.data.next_cursor,
          sessions: cursor ? merge(current.sessions, page.data.sessions) : page.data.sessions,
        };
      });
    },
    [handler],
  );

  useEffect(() => {
    if (contextId) void read(contextId, null);
  }, [contextId, read]);

  const loadMore = useCallback(async () => {
    if (contextId && list.owner === contextId && list.cursor && !list.pending) {
      setList((current) => (current.owner === contextId ? { ...current, pending: true } : current));
      await read(contextId, list.cursor);
    }
  }, [contextId, list.cursor, list.owner, list.pending, read]);

  const refresh = useCallback(async () => {
    if (contextId) await read(contextId, null);
  }, [contextId, read]);

  const add = useCallback(
    (session: SessionSummary) => {
      setList((current) =>
        current.owner === contextId
          ? { ...current, sessions: merge([session], current.sessions) }
          : current,
      );
    },
    [contextId],
  );

  const current = contextId !== null && list.owner === contextId;
  return {
    status: current ? list.status : 'loading',
    sessions: current ? list.sessions : [],
    hasMore: current ? list.cursor !== null : false,
    pending: current ? list.pending : false,
    error: current ? list.error : null,
    loadMore,
    refresh,
    add,
  };
};
