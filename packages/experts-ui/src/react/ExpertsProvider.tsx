'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useSessions, type SessionSummary, type UseSessions } from './sessions.js';
import { useSignIn, type SignedInActor, type UseSignIn } from './useSignIn.js';

export type ExpertsProviderProps = {
  /** Where `createExpertsHandler` is mounted. Default `/api/experts`. */
  basePath?: string;
  /**
   * The open session; `null` is a new conversation. Leave it out and the
   * provider keeps it in the page URL's `?session=`.
   */
  sessionId?: string | null;
  /** Called when a part selects a session; required with `sessionId`. */
  onSelectSession?: (sessionId: string | null) => void;
  onSignedIn?: (actor: SignedInActor) => void;
  onSignedOut?: () => void;
  children?: ReactNode;
};

/**
 * What the page shows: the chat, the person's data in the Expert's playbooks,
 * how to connect an AI client to the Expert's MCP server, or an AI client's
 * request to connect (`?consent_request=`, set by the server's sign-in).
 */
export type ExpertsPage =
  | { kind: 'chat' }
  | { kind: 'data'; playbookId: string | null; caseId: string | null }
  | { kind: 'mcp' }
  | { kind: 'consent'; requestId: string };

export type ExpertsContextValue = {
  basePath: string;
  /** Sign-in state and actions for the person. */
  auth: UseSignIn;
  /** The person's open sessions with the Expert. */
  sessions: UseSessions;
  /** The open session; `null` is a new conversation. */
  sessionId: string | null;
  /** The open session's summary, once the list or the chat has it. */
  session: SessionSummary | null;
  selectSession: (sessionId: string | null) => void;
  /** Tells the provider a part opened a session, which selects it. */
  sessionOpened: (session: SessionSummary) => void;
  /** The page, kept in the URL's `?view=data&playbook=&case=`. */
  page: ExpertsPage;
  /** Shows the person's data: one case, or every playbook without one. */
  openData: (target?: { playbookId: string; caseId: string } | null) => void;
  /** Shows how to connect an AI client to the Expert's MCP server (`?view=mcp`). */
  openMcp: () => void;
  /** Opens a new conversation whose first message is `message`, sent by the chat. */
  ask: (message: string) => void;
  /** The message `ask` left for the chat, handed over once. */
  takeAsked: () => string | null;
  /** The session search, shared by the parts that filter by it. */
  query: string;
  setQuery: (query: string) => void;
};

const ExpertsContext = createContext<ExpertsContextValue | null>(null);

const PARAM = 'session';
const NAVIGATE = 'experts:navigate';

const subscribe = (onChange: () => void) => {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE, onChange);
  };
};

const VIEW = 'view';
const PLAYBOOK = 'playbook';
const CASE = 'case';
const CONSENT_REQUEST = 'consent_request';

const readSearch = () => window.location.search;

const readPage = (search: string): ExpertsPage => {
  const params = new URLSearchParams(search);
  const requestId = params.get(CONSENT_REQUEST);
  if (requestId) return { kind: 'consent', requestId };
  if (params.get(VIEW) === 'mcp') return { kind: 'mcp' };
  if (params.get(VIEW) !== 'data') return { kind: 'chat' };
  const playbookId = params.get(PLAYBOOK);
  const caseId = params.get(CASE);
  return playbookId && caseId ? { kind: 'data', playbookId, caseId } : { kind: 'data', playbookId: null, caseId: null };
};

const writeParams = (values: Record<string, string | null>) => {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(values)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  if (url.href === window.location.href) return;
  window.history.pushState(window.history.state, '', url);
  window.dispatchEvent(new Event(NAVIGATE));
};

export const ExpertsProvider = (props: ExpertsProviderProps) => {
  const basePath = (props.basePath ?? '/api/experts').replace(/\/+$/, '');
  const auth = useSignIn({
    basePath,
    onSignedIn: props.onSignedIn,
    onSignedOut: props.onSignedOut,
  });
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const sessions = useSessions({ basePath, actorId });
  const search = useSyncExternalStore(subscribe, readSearch, () => '');
  const fromUrl = useMemo(() => new URLSearchParams(search).get(PARAM), [search]);
  const page = useMemo(() => readPage(search), [search]);
  const controlled = props.sessionId !== undefined;
  const sessionId = controlled ? (props.sessionId ?? null) : fromUrl;
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<SessionSummary | null>(null);

  const { onSelectSession } = props;
  const selectSession = useCallback(
    (id: string | null) => {
      if (controlled) {
        writeParams({ [VIEW]: null, [PLAYBOOK]: null, [CASE]: null });
        onSelectSession?.(id);
      } else {
        writeParams({ [PARAM]: id, [VIEW]: null, [PLAYBOOK]: null, [CASE]: null });
      }
    },
    [controlled, onSelectSession],
  );

  const openData = useCallback((target?: { playbookId: string; caseId: string } | null) => {
    writeParams({
      [VIEW]: 'data',
      [PLAYBOOK]: target?.playbookId ?? null,
      [CASE]: target?.caseId ?? null,
    });
  }, []);

  const openMcp = useCallback(() => {
    writeParams({ [VIEW]: 'mcp', [PLAYBOOK]: null, [CASE]: null });
  }, []);

  const asked = useRef<string | null>(null);
  const ask = useCallback(
    (message: string) => {
      asked.current = message;
      selectSession(null);
    },
    [selectSession],
  );
  const takeAsked = useCallback(() => {
    const message = asked.current;
    asked.current = null;
    return message;
  }, []);

  const { add, refresh } = sessions;
  const sessionOpened = useCallback(
    (session: SessionSummary) => {
      setOpened(session);
      add(session);
      selectSession(session.id);
      void refresh();
    },
    [add, refresh, selectSession],
  );

  const session = useMemo(
    () =>
      sessions.sessions.find((item) => item.id === sessionId) ??
      (opened?.id === sessionId ? opened : null),
    [opened, sessionId, sessions.sessions],
  );

  const value = useMemo<ExpertsContextValue>(
    () => ({
      basePath,
      auth,
      sessions,
      sessionId,
      session,
      selectSession,
      sessionOpened,
      page,
      openData,
      openMcp,
      ask,
      takeAsked,
      query,
      setQuery,
    }),
    [
      ask,
      auth,
      basePath,
      openData,
      openMcp,
      page,
      query,
      selectSession,
      session,
      sessionId,
      sessionOpened,
      sessions,
      takeAsked,
    ],
  );

  return <ExpertsContext.Provider value={value}>{props.children}</ExpertsContext.Provider>;
};

/** The state every part inside `<ExpertsProvider>` shares. */
export const useExperts = (): ExpertsContextValue => {
  const value = useContext(ExpertsContext);
  if (!value) throw new Error('useExperts: render this inside <ExpertsProvider>.');
  return value;
};

/** The shared state, or `null` outside `<ExpertsProvider>`. */
export const useOptionalExperts = (): ExpertsContextValue | null => useContext(ExpertsContext);
