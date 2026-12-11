'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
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

const readParam = () => new URLSearchParams(window.location.search).get(PARAM);

const writeParam = (sessionId: string | null) => {
  const url = new URL(window.location.href);
  if (sessionId) url.searchParams.set(PARAM, sessionId);
  else url.searchParams.delete(PARAM);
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
  const fromUrl = useSyncExternalStore(subscribe, readParam, () => null);
  const controlled = props.sessionId !== undefined;
  const sessionId = controlled ? (props.sessionId ?? null) : fromUrl;
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<SessionSummary | null>(null);

  const { onSelectSession } = props;
  const selectSession = useCallback(
    (id: string | null) => {
      if (controlled) onSelectSession?.(id);
      else writeParam(id);
    },
    [controlled, onSelectSession],
  );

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
      query,
      setQuery,
    }),
    [auth, basePath, query, selectSession, session, sessionId, sessionOpened, sessions],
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
