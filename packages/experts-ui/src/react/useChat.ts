'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { callExperts, streamExperts, type ExpertsError } from './api.js';

export type ChatStatus = 'loading' | 'ready' | 'unavailable';

export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string };

export type UseChatOptions = {
  /** Where `createExpertsHandler` is mounted. Default `/api/experts`. */
  basePath?: string;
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

type SessionBody = { session: { id: string } | null };
type MessagesBody = { messages: ChatMessage[] };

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
  const [status, setStatus] = useState<ChatStatus>('loading');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reply, setReply] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ExpertsError | null>(null);
  const active = useRef(true);

  const loadHistory = useCallback(
    async (id: string) => {
      const result = await callExperts<MessagesBody>({
        basePath,
        path: `chat/sessions/${encodeURIComponent(id)}/messages`,
        method: 'GET',
      });
      if (!active.current) return false;
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      setMessages(result.data.messages);
      return true;
    },
    [basePath],
  );

  useEffect(() => {
    active.current = true;
    void (async () => {
      const current = await callExperts<SessionBody>({ basePath, path: 'chat/session', method: 'GET' });
      if (!active.current) return;
      if (!current.ok) {
        setError(current.error);
        setStatus('unavailable');
        return;
      }
      const id = current.data.session?.id ?? null;
      setSessionId(id);
      if (id && !(await loadHistory(id))) {
        if (active.current) setStatus('unavailable');
        return;
      }
      if (active.current) setStatus('ready');
    })();
    return () => {
      active.current = false;
    };
  }, [basePath, loadHistory]);

  const open = useCallback(async () => {
    const opened = await callExperts<SessionBody>({ basePath, path: 'chat/sessions', method: 'POST' });
    if (!opened.ok || !opened.data.session) {
      setError(
        opened.ok
          ? { status: 502, code: 'UNKNOWN_ERROR', message: 'No session was opened.' }
          : opened.error,
      );
      return null;
    }
    return opened.data.session.id;
  }, [basePath]);

  const newConversation = useCallback(async () => {
    setPending(true);
    setError(null);
    const id = await open();
    setPending(false);
    if (!id) return false;
    setSessionId(id);
    setMessages([]);
    setReply(null);
    return true;
  }, [open]);

  const send = useCallback(
    async (message: string) => {
      const text = message.trim();
      if (!text) return false;
      setPending(true);
      setError(null);
      const id = sessionId ?? (await open());
      if (!id) {
        setPending(false);
        return false;
      }
      setSessionId(id);
      setMessages((previous) => [
        ...previous,
        { id: `pending-${Date.now()}`, role: 'user', content: text },
      ]);
      setReply('');
      let streamed = '';
      let failure: ExpertsError | null = null;
      const result = await streamExperts({
        basePath,
        path: `chat/sessions/${encodeURIComponent(id)}/messages`,
        body: { message: text },
        onEvent: (event, data) => {
          if (event === 'text' && typeof data === 'object' && data !== null && 'text' in data) {
            const chunk = typeof data.text === 'string' ? data.text : '';
            streamed = streamed ? `${streamed}\n\n${chunk}` : chunk;
            setReply(streamed);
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
      // The stored conversation is the record: it replaces the streamed text.
      const reloaded = await loadHistory(id);
      if (!active.current) return false;
      if (!reloaded && streamed) {
        const answer = streamed;
        setMessages((previous) => [
          ...previous,
          { id: `reply-${Date.now()}`, role: 'assistant', content: answer },
        ]);
      }
      setReply(null);
      setPending(false);
      if (failure) setError(failure);
      return failure === null;
    },
    [basePath, loadHistory, open, sessionId],
  );

  return { status, sessionId, messages, reply, pending, error, send, newConversation };
};
