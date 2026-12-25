'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MessageCitation } from '../shared/citations.js';
import { callExperts, streamExperts, type ExpertsError } from './api.js';
import type { SessionSummary } from './sessions.js';

export type ChatStatus = 'loading' | 'ready' | 'unavailable';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** What an answer quotes from its sources. */
  citations?: MessageCitation[];
};

export type UseChatOptions = {
  /** Where `createExpertsHandler` is mounted. Default `/api/experts`. */
  basePath?: string;
  /**
   * The session to show; `null` opens a new one on the first message. Leave it
   * out to resume the person's latest open session.
   */
  sessionId?: string | null;
  /** Called with each session the chat opens, before its first answer streams. */
  onSessionOpened?: (session: SessionSummary) => void;
  /** Called when a message is sent to a session, which starts a turn. */
  onTurnStarted?: (sessionId: string) => void;
  /** Called when a message's turn ends, answered, failed or refused. */
  onTurnEnded?: (sessionId: string) => void;
};

export type UseChat = {
  status: ChatStatus;
  sessionId: string | null;
  messages: ChatMessage[];
  /** The answer streaming in, or `null` when no turn is running. */
  reply: string | null;
  pending: boolean;
  error: ExpertsError | null;
  send: (message: string) => Promise<boolean>;
  newConversation: () => Promise<boolean>;
};

type SessionBody = { session: SessionSummary | null };
type MessagesBody = { messages: ChatMessage[] };

// What is on screen belongs to one key: the session shown, or LATEST while
// the hook resumes the latest session itself. A reply that lands after the
// key moved on is dropped.
const LATEST = '#latest';

type View = {
  key: string | null;
  status: ChatStatus;
  sessionId: string | null;
  messages: ChatMessage[];
  reply: string | null;
  pending: boolean;
  error: ExpertsError | null;
};

const viewOf = (key: string | null, sessionId: string | null): View => ({
  key,
  status: 'loading',
  sessionId,
  messages: [],
  reply: null,
  pending: false,
  error: null,
});

const turnError = (data: unknown): ExpertsError => {
  if (
    typeof data === 'object' &&
    data !== null &&
    'error' in data &&
    typeof data.error === 'object' &&
    data.error !== null &&
    'code' in data.error &&
    typeof data.error.code === 'string'
  ) {
    const message =
      'message' in data.error && typeof data.error.message === 'string'
        ? data.error.message
        : data.error.code;
    return { status: 502, code: data.error.code, message };
  }
  return { status: 502, code: 'GENERATION_FAILED', message: 'The answer failed.' };
};

export const useChat = (options: UseChatOptions = {}): UseChat => {
  const basePath = (options.basePath ?? '/api/experts').replace(/\/+$/, '');
  const controlled = options.sessionId !== undefined;
  const key = controlled ? (options.sessionId ?? null) : LATEST;
  const [view, setView] = useState<View>(() => viewOf(null, null));
  const shown = useRef<{ key: string | null } | null>(null);
  const mounted = useRef(true);
  const callbacks = useRef(options);
  useEffect(() => {
    callbacks.current = options;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const patch = useCallback((at: string | null, next: (view: View) => Partial<View>) => {
    if (!mounted.current) return;
    setView((current) => (current.key === at ? { ...current, ...next(current) } : current));
  }, []);

  const loadHistory = useCallback(
    async (at: string | null, id: string) => {
      const result = await callExperts<MessagesBody>({
        basePath,
        path: `chat/sessions/${encodeURIComponent(id)}/messages`,
        method: 'GET',
      });
      if (!result.ok) {
        patch(at, () => ({ error: result.error }));
        return false;
      }
      patch(at, () => ({ messages: result.data.messages }));
      return true;
    },
    [basePath, patch],
  );

  useEffect(() => {
    // The session this hook opened itself is already on screen.
    if (shown.current && shown.current.key === key) return;
    shown.current = { key };
    let active = true;
    void (async () => {
      let id: string | null = key === LATEST ? null : key;
      setView(viewOf(key, id));
      if (key === LATEST) {
        const current = await callExperts<SessionBody>({ basePath, path: 'chat/session', method: 'GET' });
        if (!active) return;
        if (!current.ok) {
          patch(key, () => ({ error: current.error, status: 'unavailable' }));
          return;
        }
        id = current.data.session?.id ?? null;
        patch(key, () => ({ sessionId: id }));
      }
      if (id && !(await loadHistory(key, id))) {
        if (active) patch(key, () => ({ status: 'unavailable' }));
        return;
      }
      if (active) patch(key, () => ({ status: 'ready' }));
    })();
    return () => {
      active = false;
      // A remount (StrictMode) loads again; a move to a session this hook opened does not.
      if (shown.current?.key === key) shown.current = null;
    };
  }, [basePath, key, loadHistory, patch]);

  const open = useCallback(
    async (at: string | null, name: string | null): Promise<SessionSummary | null> => {
      const opened = await callExperts<SessionBody>({
        basePath,
        path: 'chat/sessions',
        method: 'POST',
        body: name ? { name } : {},
      });
      if (!opened.ok || !opened.data.session) {
        const error = opened.ok
          ? { status: 502, code: 'UNKNOWN_ERROR', message: 'No session was opened.' }
          : opened.error;
        patch(at, () => ({ error, pending: false }));
        return null;
      }
      return opened.data.session;
    },
    [basePath, patch],
  );

  // A controlled chat moves its view to the session it opened, so the parent
  // selecting that session does not reload it.
  const adopt = useCallback(
    (at: string | null, session: SessionSummary, next: Partial<View>): string | null => {
      const moved = controlled ? session.id : at;
      if (controlled) shown.current = { key: moved };
      patch(at, () => ({ ...next, key: moved, sessionId: session.id }));
      callbacks.current.onSessionOpened?.(session);
      return moved;
    },
    [controlled, patch],
  );

  const newConversation = useCallback(async () => {
    const at = view.key;
    patch(at, () => ({ pending: true, error: null }));
    const session = await open(at, null);
    if (!session) return false;
    adopt(at, session, { messages: [], reply: null, pending: false, status: 'ready' });
    return true;
  }, [adopt, open, patch, view.key]);

  const send = useCallback(
    async (message: string) => {
      const text = message.trim();
      if (!text) return false;
      let at = view.key;
      patch(at, () => ({ pending: true, error: null }));
      let id = view.sessionId;
      if (!id) {
        const session = await open(at, text);
        if (!session) return false;
        id = session.id;
        at = adopt(at, session, {});
      }
      patch(at, (current) => ({
        messages: [
          ...current.messages,
          { id: `pending-${Date.now()}`, role: 'user', content: text },
        ],
        reply: '',
      }));
      callbacks.current.onTurnStarted?.(id);
      let streamed = '';
      let failure: ExpertsError | null = null;
      const result = await streamExperts({
        basePath,
        path: `chat/sessions/${encodeURIComponent(id)}/messages`,
        body: { message: text },
        onEvent: (event, data) => {
          if (event === 'text' && typeof data === 'object' && data !== null && 'text' in data) {
            const chunk = typeof data.text === 'string' ? data.text : '';
            streamed += chunk;
            const sofar = streamed;
            patch(at, () => ({ reply: sofar }));
          }
          if (event === 'error') failure = turnError(data);
          if (
            event === 'done' &&
            typeof data === 'object' &&
            data !== null &&
            'status' in data &&
            data.status === 'failed'
          ) {
            failure = { status: 502, code: 'GENERATION_FAILED', message: 'The answer failed.' };
          }
        },
      });
      if (!result.ok) failure = result.error;
      // The stored conversation is the record: it replaces the streamed text
      // once it holds the answer, which may be stored after the stream ends.
      await loadHistory(at, id);
      const answer = streamed;
      const ended = failure;
      patch(at, (current) => ({
        messages:
          answer && current.messages.at(-1)?.role !== 'assistant'
            ? [...current.messages, { id: `reply-${Date.now()}`, role: 'assistant', content: answer }]
            : current.messages,
        reply: null,
        pending: false,
        error: ended ?? current.error,
      }));
      callbacks.current.onTurnEnded?.(id);
      return failure === null;
    },
    [adopt, basePath, loadHistory, open, patch, view.key, view.sessionId],
  );

  const current = view.key === key;
  return {
    status: current ? view.status : 'loading',
    sessionId: current ? view.sessionId : key === LATEST ? null : key,
    messages: current ? view.messages : [],
    reply: current ? view.reply : null,
    pending: current ? view.pending : false,
    error: current ? view.error : null,
    send,
    newConversation,
  };
};
