import type { ClientFor } from './client.js';
import type { MessageCitation } from '../shared/citations.js';
import { readCitations, type StoredCitation } from './citations.js';
import { call, type Outcome } from './sdk.js';

export type ChatSession = {
  id: string;
  agentId: string;
  name: string | null;
  status: 'open' | 'closed' | 'expired';
  createdAt: string | null;
  lastActivityAt: string | null;
  /** The actor group its turns act in. */
  groupId: string | null;
  /** The case it works on, as naturali answers it. */
  caseId: string | null;
  /** Whether a turn runs in it, which naturali clears once the answer is stored. */
  generating: boolean;
};

type MessageText = { id: string; role: 'user' | 'assistant'; content: string };

export type ChatMessage = MessageText & { citations?: MessageCitation[] };

/** A message as naturali stores it, its citations' sources by id. */
export type StoredMessage = MessageText & { citations: StoredCitation[] };

type ChatActor = { actorId: string; accessToken: string; groupId: string | null };

/** What the browser named the request, or `undefined` when it sent no key. */
export type IdempotencyKey = string | undefined;

const keyed = (key: IdempotencyKey) => (key === undefined ? {} : { idempotency_key: key });

const HISTORY_PAGE_SIZE = 100;
const SESSIONS_PAGE_SIZE = 50;
// How many pages of other contexts' sessions one read passes over.
const EMPTY_PAGES_MAX = 5;
const isStatus = (value: unknown): value is ChatSession['status'] =>
  value === 'open' || value === 'closed' || value === 'expired';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readTime = (value: unknown): string | null => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
};

const readSession = (data: unknown): ChatSession | null => {
  if (
    !isRecord(data) ||
    typeof data.id !== 'string' ||
    typeof data.agent_id !== 'string'
  ) {
    return null;
  }
  return {
    id: data.id,
    agentId: data.agent_id,
    name: typeof data.name === 'string' && data.name ? data.name : null,
    status: isStatus(data.status) ? data.status : 'open',
    createdAt: readTime(data.created_at),
    lastActivityAt: readTime(data.last_activity_at),
    groupId: typeof data.actor_group_id === 'string' ? data.actor_group_id : null,
    caseId: typeof data.playbook_case_id === 'string' ? data.playbook_case_id : null,
    generating: readTime(data.generating_at) !== null,
  };
};

const readPage = <T>(args: {
  data: unknown;
  read: (item: unknown) => T | null;
}): { items: T[]; nextCursor: string | null } | null => {
  if (!isRecord(args.data) || !Array.isArray(args.data.data)) return null;
  const items: T[] = [];
  for (const item of args.data.data) {
    const value = args.read(item);
    if (value === null) return null;
    items.push(value);
  }
  const next = args.data.next_cursor;
  return { items, nextCursor: typeof next === 'string' && next ? next : null };
};

// System rows and rows without text are not the person's conversation.
const readMessage = (item: unknown): StoredMessage | false | null => {
  if (!isRecord(item) || typeof item.document_id !== 'string') return null;
  if ((item.role !== 'user' && item.role !== 'assistant') || typeof item.content !== 'string') {
    return false;
  }
  return {
    id: item.document_id,
    role: item.role,
    content: item.content,
    citations: readCitations(item.citations),
  };
};

/**
 * naturali as the signed-in person: every call carries the actor's access
 * token, so naturali confines it to that actor's sessions.
 */
export const createChat = (args: {
  projectId: string;
  agentId: string;
  clientFor: ClientFor;
  /** Whether a person may act in a group, whose sessions stay apart from their own. */
  groups: boolean;
}) => {
  const path = { project_id: args.projectId };
  const client = args.clientFor;

  const sessionsPage = (actor: ChatActor, cursor: string | null, limit: number) =>
    call({
      run: () =>
        client(actor.accessToken).sessions.listSessions({
          path,
          query: {
            agent_id: args.agentId,
            actor_id: actor.actorId,
            ...(actor.groupId ? { actor_group_id: actor.groupId } : {}),
            status: ['open'],
            limit,
            ...(cursor ? { cursor } : {}),
          },
        }),
      read: (data) => readPage({ data, read: readSession }),
    });

  /**
   * The open sessions of the context the actor is in, newest first. naturali
   * has no filter for those of no group, so they are told apart here, and a
   * page of other contexts' alone is passed over.
   */
  const listSessions = async (
    actor: ChatActor,
    cursor: string | null,
    limit = SESSIONS_PAGE_SIZE,
  ): Promise<Outcome<{ items: ChatSession[]; nextCursor: string | null }>> => {
    if (!args.groups) return sessionsPage(actor, cursor, limit);
    let at = cursor;
    for (let count = 1; ; count += 1) {
      const page: Awaited<ReturnType<typeof sessionsPage>> = await sessionsPage(actor, at, SESSIONS_PAGE_SIZE);
      if (!page.ok) return page;
      const items = page.value.items.filter((session) => session.groupId === actor.groupId);
      at = page.value.nextCursor;
      if (items.length || !at || count === EMPTY_PAGES_MAX) {
        return { ok: true, value: { items, nextCursor: at } };
      }
    }
  };

  const currentSession = async (
    actor: ChatActor,
  ): Promise<Outcome<{ session: ChatSession | null }>> => {
    const listed = await listSessions(actor, null, 1);
    return listed.ok ? { ok: true, value: { session: listed.value.items[0] ?? null } } : listed;
  };

  const openSession = (
    actor: { actorId: string; accessToken: string },
    session: { name: string | null; key: IdempotencyKey },
  ) =>
    call({
      run: () =>
        client(actor.accessToken).sessions.createSession({
          path,
          body: {
            agent_id: args.agentId,
            actor_id: actor.actorId,
            ...(session.name ? { name: session.name } : {}),
            ...keyed(session.key),
          },
        }),
      read: readSession,
    });

  const getSession = (actor: { accessToken: string }, sessionId: string) =>
    call({
      run: () =>
        client(actor.accessToken).sessions.getSession({
          path: { ...path, session_id: sessionId },
        }),
      read: readSession,
    });

  const history = async (
    actor: { accessToken: string },
    session: ChatSession,
  ): Promise<Outcome<StoredMessage[]>> => {
    const messages: StoredMessage[] = [];
    let cursor: string | null = null;
    do {
      const page: Outcome<{ items: (StoredMessage | false)[]; nextCursor: string | null }> =
        await call({
          run: () =>
            client(actor.accessToken).sessions.listSessionMessages({
              path: { ...path, session_id: session.id },
              query: { limit: HISTORY_PAGE_SIZE, ...(cursor ? { cursor } : {}) },
            }),
          read: (data) => readPage({ data, read: readMessage }),
        });
      if (!page.ok) return page;
      for (const item of page.value.items) if (item) messages.push(item);
      cursor = page.value.nextCursor;
    } while (cursor);
    return { ok: true, value: messages };
  };

  const addMessage = (
    actor: { accessToken: string },
    sessionId: string,
    message: { text: string; key: IdempotencyKey },
  ) =>
    call({
      run: () =>
        client(actor.accessToken).sessions.addSessionMessage({
          path: { ...path, session_id: sessionId },
          body: { message: message.text, ...keyed(message.key) },
        }),
      read: () => true as const,
    });

  const generate = (actor: { accessToken: string }, sessionId: string, key: IdempotencyKey) =>
    call({
      run: () =>
        client(actor.accessToken).sessions.generateSessionResponse({
          path: { ...path, session_id: sessionId },
          body: { stream: true, ...keyed(key) },
          parseAs: 'stream',
        }),
      read: (data) => (data instanceof ReadableStream ? (data as ReadableStream<Uint8Array>) : null),
    });

  return {
    agentId: args.agentId,
    currentSession,
    listSessions,
    openSession,
    getSession,
    history,
    addMessage,
    generate,
  };
};

export type Chat = ReturnType<typeof createChat>;
