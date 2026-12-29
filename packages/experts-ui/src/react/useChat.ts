'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpenSessionBody, SendMessageBody } from '../shared/chat.js';
import type { MessageCitation } from '../shared/citations.js';
import { attemptOf, newIdempotencyKey, saidAt, type Attempt } from './attempt.js';
import { callExperts, isConnectionFailure, streamExperts, type ExpertsError } from './api.js';
import { useHandler, type ExpertsFetch } from './handler.js';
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
  /** Sends the calls in place of the global `fetch`. */
  fetch?: ExpertsFetch;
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

export type SendOptions = {
  /** The pending request the chat invites a "yes" to, which the message may approve. */
  approvalId?: string;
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
  /**
   * Answers `false`, sending nothing, while `pending`. The same text sent again
   * right after a failed send retries it: the message is not stored twice.
   */
  send: (message: string, options?: SendOptions) => Promise<boolean>;
  /**
   * Watches the open session for an answer no message asks for, such as the
   * outcome of an action the person just approved, and leaves the chat free: a
   * message sent, or two minutes without an answer, ends it. `expected` sets
   * `awaiting` meanwhile.
   */
  follow: (options?: { expected?: boolean }) => void;
  /** Whether the outcome of an approved action is on its way. */
  awaiting: boolean;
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
  awaiting: boolean;
  error: ExpertsError | null;
};

const viewOf = (key: string | null, sessionId: string | null): View => ({
  key,
  status: 'loading',
  sessionId,
  messages: [],
  reply: null,
  pending: false,
  awaiting: false,
  error: null,
});

// Reads while an approved action runs, before its answer starts: about two minutes.
const FOLLOW_READS = 14;

const KEY_REUSED = 'IDEMPOTENCY_KEY_REUSED';

const INTERRUPTED: ExpertsError = {
  status: 502,
  code: 'STREAM_INTERRUPTED',
  message: 'The answer stopped before it finished.',
};

/** Whether `messages` answer the attempt's message. */
const answers = (messages: ChatMessage[], attempt: Attempt): boolean => {
  const said = saidAt(messages, attempt);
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
  const handler = useHandler({ basePath: options.basePath, fetch: options.fetch });
  const controlled = options.sessionId !== undefined;
  const key = controlled ? (options.sessionId ?? null) : LATEST;
  const [view, setView] = useState<View>(() => viewOf(null, null));
  const shown = useRef<{ key: string | null } | null>(null);
  const mounted = useRef(true);
  // Aborted once the conversation it stands for leaves the screen.
  const onScreen = useRef<AbortController | null>(null);
  const following = useRef<AbortController | null>(null);
  const unfinished = useRef<Attempt | null>(null);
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
      following.current?.abort();
    };
  }, []);

  const leave = useCallback(() => {
    following.current?.abort();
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
        handler,
        path: `chat/sessions/${encodeURIComponent(id)}/messages`,
        method: 'GET',
      }),
    [handler],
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

  // Watches for an assistant message beyond the `shown` ones, leaving the chat free.
  const followIn = useCallback(
    async (at: string | null, id: string, shown: ChatMessage[], expected: boolean) => {
      following.current?.abort();
      const { signal } = (following.current = new AbortController());
      const answersIn = (messages: ChatMessage[]) =>
        messages.filter((item) => item.role === 'assistant').length;
      const known = answersIn(shown);
      patch(at, () => ({ awaiting: expected }));
      const found = await recoverAnswer({
        read: () => readHistory(id),
        answered: (body) => body.generating === true || answersIn(body.messages) > known,
        started: false,
        unstartedReads: FOLLOW_READS,
        signal,
      });
      if (signal.aborted) return;
      patch(at, () => ({ awaiting: false }));
      const body = found.last;
      if (found.answered && body?.generating) {
        await resume(at, id, body, signal);
        return;
      }
      if (body) patch(at, () => ({ messages: body.messages }));
      callbacks.current.onTurnEnded?.(id);
    },
    [patch, readHistory, resume],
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
        const current = await callExperts<SessionBody>({ handler, path: 'chat/session', method: 'GET' });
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
  }, [handler, key, leave, patch, readHistory, resume]);

  const begin = useCallback((asked: Parameters<typeof attemptOf>[1]): Attempt => {
    unfinished.current = attemptOf(unfinished.current, asked);
    return unfinished.current;
  }, []);

  // Ends the attempt, so doing the same again is a new one, unless `error` leaves
  // it to be retried. A key naming something else would be refused every time.
  const finish = useCallback((attempt: Attempt, error: ExpertsError | null) => {
    if (error && error.code !== KEY_REUSED) return;
    if (unfinished.current === attempt) unfinished.current = null;
  }, []);

  const open = useCallback(
    async (at: string | null, attempt: Attempt): Promise<SessionSummary | null> => {
      const opened = await callExperts<SessionBody>({
        handler,
        path: 'chat/sessions',
        method: 'POST',
        body: {
          ...(attempt.text ? { name: attempt.text } : {}),
          idempotency_key: attempt.key,
        } satisfies OpenSessionBody,
      });
      if (!opened.ok || !opened.data.session) {
        const error = opened.ok
          ? { status: 502, code: 'UNKNOWN_ERROR', message: 'No session was opened.' }
          : opened.error;
        finish(attempt, error);
        patch(at, () => ({ error, pending: false }));
        return null;
      }
      return opened.data.session;
    },
    [handler, finish, patch],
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
    const attempt = begin({ sessionId: view.sessionId, text: null, messages: [] });
    const session = await open(at, attempt);
    if (!session) return false;
    finish(attempt, null);
    leave();
    adopt(at, session, { messages: [], reply: null, pending: false, status: 'ready' });
    return true;
  }, [adopt, begin, finish, leave, open, patch, view.key, view.sessionId]);

  const send = useCallback(
    async (message: string, options?: SendOptions) => {
      const text = message.trim();
      if (!text || view.pending) return false;
      following.current?.abort();
      let at = view.key;
      const { signal } = (onScreen.current ??= new AbortController());
      patch(at, () => ({ pending: true, awaiting: false, error: null }));
      let id = view.sessionId;
      const attempt = begin({ sessionId: id, text, messages: view.messages });
      if (!id) {
        const session = await open(at, attempt);
        if (!session) return false;
        id = session.id;
        attempt.sessionId = id;
        at = adopt(at, session, {});
      }
      patch(at, (current) => {
        const said = saidAt(current.messages, attempt);
        return {
          messages:
            said === -1
              ? [...current.messages, { id: `pending-${Date.now()}`, role: 'user', content: text }]
              : current.messages.slice(0, said + 1),
          reply: '',
        };
      });
      callbacks.current.onTurnStarted?.(id);
      let streamed = '';
      let settled = false;
      let approved = false;
      let failure: ExpertsError | null = null;
      const result = await streamExperts({
        handler,
        path: `chat/sessions/${encodeURIComponent(id)}/messages`,
        body: {
          message: text,
          idempotency_key: attempt.key,
          turn_idempotency_key: attempt.turnKey,
          ...(options?.approvalId ? { approval_id: options.approvalId } : {}),
        } satisfies SendMessageBody,
        onEvent: (event, data) => {
          if (event === 'text' && typeof data === 'object' && data !== null && 'text' in data) {
            const chunk = typeof data.text === 'string' ? data.text : '';
            streamed += chunk;
            const sofar = streamed;
            patch(at, () => ({ reply: sofar }));
          }
          if (event === 'approved') approved = true;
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
        // A repeat of its key would answer the same failure.
        if (failure) attempt.turnKey = newIdempotencyKey();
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
          answered: (body) => answers(body.messages, attempt),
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
      finish(attempt, failure);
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
      if (approved) void followIn(at, id, stored ?? view.messages, true);
      return failure === null;
    },
    [adopt, handler, begin, finish, followIn, open, patch, readHistory, view.key, view.messages, view.pending, view.sessionId],
  );

  const follow = useCallback(
    (watch?: { expected?: boolean }) => {
      if (!view.sessionId || view.pending) return;
      void followIn(view.key, view.sessionId, view.messages, watch?.expected === true);
    },
    [followIn, view.key, view.messages, view.pending, view.sessionId],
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
    follow,
    awaiting: current ? view.awaiting : false,
    newConversation,
  };
};
