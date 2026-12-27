'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MessageCitation } from '../shared/citations.js';
import { callExperts, isConnectionFailure, streamExperts, type ExpertsError } from './api.js';
import { recoverAnswer } from './recoverAnswer.js';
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
  /** Called when the chat opens on a session whose turn is still running. */
  onTurnResumed?: (sessionId: string) => void;
  /**
   * Called when a turn started or resumed ends, answered, failed or refused, or
   * when the chat stops waiting for its answer.
   */
  onTurnEnded?: (sessionId: string) => void;
};

export type UseChat = {
  status: ChatStatus;
  sessionId: string | null;
  messages: ChatMessage[];
  /**
   * The answer streaming in, or `null` when no turn is running. When its stream
   * is cut, what came of it stays until the stored answer is read.
   */
  reply: string | null;
  pending: boolean;
  error: ExpertsError | null;
  /** Answers `false`, sending nothing, while `pending`. */
  send: (message: string) => Promise<boolean>;
  newConversation: () => Promise<boolean>;
};

type SessionBody = { session: SessionSummary | null };
type MessagesBody = { messages: ChatMessage[]; generating?: boolean };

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

const INTERRUPTED: ExpertsError = {
  status: 502,
  code: 'STREAM_INTERRUPTED',
  message: 'The answer stopped before it finished.',
};

/** Whether `messages` answer `text`, said after the messages in `known`. */
const answers = (messages: ChatMessage[], text: string, known: ReadonlySet<string>): boolean => {
  const said = messages.findIndex(
    (item) => item.role === 'user' && item.content === text && !known.has(item.id),
  );
  return said !== -1 && messages.slice(said + 1).some((item) => item.role === 'assistant');
};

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
  // Aborted once the conversation it stands for leaves the screen.
  const onScreen = useRef<AbortController | null>(null);
  const callbacks = useRef(options);
  useEffect(() => {
    callbacks.current = options;
  });
  useEffect(() => {
    mounted.current = true;
    onScreen.current = new AbortController();
    return () => {
      mounted.current = false;
      onScreen.current?.abort();
    };
  }, []);

  const leave = useCallback(() => {
    onScreen.current?.abort();
    onScreen.current = new AbortController();
    return onScreen.current;
  }, []);

  const patch = useCallback((at: string | null, next: (view: View) => Partial<View>) => {
    if (!mounted.current) return;
    setView((current) => (current.key === at ? { ...current, ...next(current) } : current));
  }, []);

  const readHistory = useCallback(
    (id: string) =>
      callExperts<MessagesBody>({
        basePath,
        path: `chat/sessions/${encodeURIComponent(id)}/messages`,
        method: 'GET',
      }),
    [basePath],
  );

  // Shows what is stored as it comes, and waits while naturali says a turn runs.
  const resume = useCallback(
    async (at: string | null, id: string, first: MessagesBody, signal: AbortSignal) => {
      patch(at, () => ({ status: 'ready', messages: first.messages, pending: true, reply: '' }));
      callbacks.current.onTurnResumed?.(id);
      const resumed = await recoverAnswer({
        read: async () => {
          const read = await readHistory(id);
          if (read.ok && !signal.aborted) patch(at, () => ({ messages: read.data.messages }));
          return read;
        },
        answered: (body) => !body.generating,
        started: true,
        first,
        signal,
      });
      if (!signal.aborted) {
        const silent = resumed.last?.messages.at(-1)?.role !== 'assistant';
        const error = resumed.error ?? (silent ? INTERRUPTED : null);
        patch(at, () => ({ pending: false, reply: null, error }));
      }
      callbacks.current.onTurnEnded?.(id);
    },
    [patch, readHistory],
  );

  useEffect(() => {
    // The session this hook opened itself is already on screen.
    if (shown.current && shown.current.key === key) return;
    shown.current = { key };
    const { signal } = leave();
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
      if (!id) {
        patch(key, () => ({ status: 'ready' }));
        return;
      }
      const history = await readHistory(id);
      if (!active) return;
      if (!history.ok) {
        patch(key, () => ({ error: history.error, status: 'unavailable' }));
        return;
      }
      if (history.data.generating) {
        await resume(key, id, history.data, signal);
        return;
      }
      patch(key, () => ({ messages: history.data.messages, status: 'ready' }));
    })();
    return () => {
      active = false;
      // A remount (StrictMode) loads again; a move to a session this hook opened does not.
      if (shown.current?.key === key) shown.current = null;
    };
  }, [basePath, key, leave, patch, readHistory, resume]);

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
    leave();
    adopt(at, session, { messages: [], reply: null, pending: false, status: 'ready' });
    return true;
  }, [adopt, leave, open, patch, view.key]);

  const send = useCallback(
    async (message: string) => {
      const text = message.trim();
      if (!text || view.pending) return false;
      let at = view.key;
      const { signal } = (onScreen.current ??= new AbortController());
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
      const known = new Set(view.messages.map((item) => item.id));
      let streamed = '';
      let settled = false;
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
          if (event === 'error') {
            const error = turnError(data);
            if (error.code === INTERRUPTED.code) return;
            failure = error;
            settled = true;
          }
          if (event === 'done') {
            const status =
              typeof data === 'object' && data !== null && 'status' in data ? data.status : null;
            if (status === 'running') return;
            if (status === 'failed') failure = turnError(null);
            settled = true;
          }
        },
      });
      let stored: ChatMessage[] | null = null;
      let unread: ExpertsError | null = null;
      let abandoned = false;
      if (settled || (result.error && !isConnectionFailure(result.error))) {
        failure ??= settled ? null : result.error;
        // The stored conversation is the record: it replaces the streamed text
        // once it holds the answer, which may be stored after the stream ends.
        const read = await readHistory(id);
        if (read.ok) stored = read.data.messages;
        else unread = read.error;
      } else {
        const sent = id;
        const recovered = await recoverAnswer({
          read: () => readHistory(sent),
          answered: (body) => answers(body.messages, text, known),
          started: result.opened,
          signal,
        });
        abandoned = !recovered.answered;
        stored = recovered.last?.messages ?? null;
        // Left waiting, the message was sent all the same.
        if (!recovered.answered && !signal.aborted) {
          const cut = result.error && !result.opened ? result.error : INTERRUPTED;
          failure = recovered.error ?? cut;
        }
      }
      const answer = streamed;
      const ended = failure ?? unread;
      patch(at, (current) => {
        // Cut after its conversation left the screen: whoever shows it again waits.
        if (current.sessionId !== id || (abandoned && signal.aborted)) return {};
        const messages = stored ?? current.messages;
        return {
          messages:
            answer && messages.at(-1)?.role !== 'assistant'
              ? [...messages, { id: `reply-${Date.now()}`, role: 'assistant', content: answer }]
              : messages,
          reply: null,
          pending: false,
          error: ended,
        };
      });
      callbacks.current.onTurnEnded?.(id);
      return failure === null;
    },
    [adopt, basePath, open, patch, readHistory, view.key, view.messages, view.pending, view.sessionId],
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
