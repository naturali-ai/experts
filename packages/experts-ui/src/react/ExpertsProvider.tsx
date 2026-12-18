'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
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
  /**
   * Where each page lives; by default `/`, `/data`, `/mcp`, `/accounts`,
   * `/services` and `/delete-account`.
   */
  paths?: Partial<ExpertsPaths>;
  /** What the chat page's side panel can show. */
  panels?: ExpertsPanel[];
  children?: ReactNode;
};

/** The path of each page, from the site's root. */
export type ExpertsPaths = {
  /** The chat, with the open session in `?session=`. */
  chat: string;
  /** The person's data, with a case in `?playbook=&case=`. */
  data: string;
  /** How to connect an AI client. */
  mcp: string;
  /** The accounts at other providers the person linked. */
  accounts: string;
  /** The services the person connected their account at. */
  services: string;
  /** Confirms deleting the person's account. */
  deleteAccount: string;
};

/** Content the side panel shows beside the conversation. */
export type ExpertsPanel = {
  /** Names the panel for `openPanel(id)`. */
  id: string;
  /** In the side panel's bar and the list of panels. */
  title: string;
  /** In the list of panels. */
  icon?: ReactNode;
  /** Renders the panel with what `openPanel` passed, `undefined` from the list. */
  component: ComponentType<{ data: unknown }>;
};

/** The open side panel: a panel and its data, or the list of panels (`panelId: null`). */
export type ExpertsSidePanel = { panelId: string | null; data: unknown };

/**
 * What the page shows, by the URL's path (`paths`): the chat, the person's
 * data in the Expert's playbooks, how to connect an AI client to the Expert's
 * MCP server, the accounts the person linked at other providers, the services
 * they connected; or, on any
 * path, an AI client's request to connect (`?consent_request=`, set by the
 * server's sign-in).
 */
export type ExpertsPage =
  | { kind: 'chat' }
  | { kind: 'data'; playbookId: string | null; caseId: string | null }
  | { kind: 'mcp' }
  | { kind: 'accounts' }
  | { kind: 'services' }
  | { kind: 'delete-account' }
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
  /** The page, read from the URL's path. */
  page: ExpertsPage;
  /** Where each page lives. */
  paths: ExpertsPaths;
  /** Shows the person's data: one case, or every playbook without one. */
  openData: (target?: { playbookId: string; caseId: string } | null) => void;
  /** Shows how to connect an AI client to the Expert's MCP server (`paths.mcp`). */
  openMcp: () => void;
  /** Shows the accounts the person linked at other providers (`paths.accounts`). */
  openAccounts: () => void;
  /** Shows the services the person connected (`paths.services`). */
  openServices: () => void;
  /** Shows the page confirming the account's deletion (`paths.deleteAccount`). */
  openDeleteAccount: () => void;
  /** Opens a new conversation whose first message is `message`, sent by the chat. */
  ask: (message: string) => void;
  /** The message `ask` left for the chat, handed over once. */
  takeAsked: () => string | null;
  /** The session search, shared by the parts that filter by it. */
  query: string;
  setQuery: (query: string) => void;
  /** Whether the chat page shows the open session's details. */
  detailsOpen: boolean;
  setDetailsOpen: (open: boolean) => void;
  /** The panels the side panel can show. */
  panels: ExpertsPanel[];
  /** What the side panel shows; `null` when it is closed. */
  sidePanel: ExpertsSidePanel | null;
  /** Opens the side panel on panel `id` with `data`, or on the list of panels without `id`. */
  openPanel: (id?: string | null, data?: unknown) => void;
  closePanel: () => void;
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

const PLAYBOOK = 'playbook';
const CASE = 'case';
const CONSENT_REQUEST = 'consent_request';

const DEFAULT_PATHS: ExpertsPaths = {
  chat: '/',
  data: '/data',
  mcp: '/mcp',
  accounts: '/accounts',
  services: '/services',
  deleteAccount: '/delete-account',
};

/** A path without its trailing slashes; the root stays `/`. */
const trimPath = (path: string) => path.replace(/\/+$/, '') || '/';

const readLocation = () => `${window.location.pathname}${window.location.search}`;

// The width from which the details sit beside the chat instead of over it.
const WIDE = '(min-width: 1100px)';

const subscribeWide = (onChange: () => void) => {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

const readWide = () =>
  typeof window.matchMedia === 'function' ? window.matchMedia(WIDE).matches : true;

const NO_PANELS: ExpertsPanel[] = [];

// A path no page has is the chat's: a route of the app's own may render it.
const readPage = (location: string, paths: ExpertsPaths): ExpertsPage => {
  const url = new URL(location, 'http://localhost');
  const requestId = url.searchParams.get(CONSENT_REQUEST);
  if (requestId) return { kind: 'consent', requestId };
  const path = trimPath(url.pathname);
  if (path === paths.mcp) return { kind: 'mcp' };
  if (path === paths.accounts) return { kind: 'accounts' };
  if (path === paths.services) return { kind: 'services' };
  if (path === paths.deleteAccount) return { kind: 'delete-account' };
  if (path !== paths.data) return { kind: 'chat' };
  const playbookId = url.searchParams.get(PLAYBOOK);
  const caseId = url.searchParams.get(CASE);
  return playbookId && caseId ? { kind: 'data', playbookId, caseId } : { kind: 'data', playbookId: null, caseId: null };
};

// Goes to `path` with `values` as the page's parameters; the app's own
// parameters stay.
const navigate = (path: string, values: Record<string, string | null>) => {
  const url = new URL(window.location.href);
  url.pathname = path;
  for (const name of [PARAM, PLAYBOOK, CASE]) url.searchParams.delete(name);
  for (const [name, value] of Object.entries(values)) {
    if (value) url.searchParams.set(name, value);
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
  const own = props.paths;
  const paths = useMemo<ExpertsPaths>(
    () => ({
      chat: trimPath(own?.chat ?? DEFAULT_PATHS.chat),
      data: trimPath(own?.data ?? DEFAULT_PATHS.data),
      mcp: trimPath(own?.mcp ?? DEFAULT_PATHS.mcp),
      accounts: trimPath(own?.accounts ?? DEFAULT_PATHS.accounts),
      services: trimPath(own?.services ?? DEFAULT_PATHS.services),
      deleteAccount: trimPath(own?.deleteAccount ?? DEFAULT_PATHS.deleteAccount),
    }),
    [own?.chat, own?.data, own?.mcp, own?.accounts, own?.services, own?.deleteAccount],
  );
  const location = useSyncExternalStore(subscribe, readLocation, () => paths.chat);
  const fromUrl = useMemo(
    () => new URL(location, 'http://localhost').searchParams.get(PARAM),
    [location],
  );
  const page = useMemo(() => readPage(location, paths), [location, paths]);
  const controlled = props.sessionId !== undefined;
  const sessionId = controlled ? (props.sessionId ?? null) : fromUrl;
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<SessionSummary | null>(null);
  // Until the person chooses, the details show where they fit beside the chat.
  const wide = useSyncExternalStore(subscribeWide, readWide, () => true);
  const [detailsChoice, setDetailsOpen] = useState<boolean | null>(null);
  const detailsOpen = detailsChoice ?? wide;
  const panels = props.panels ?? NO_PANELS;
  const [sidePanel, setSidePanel] = useState<ExpertsSidePanel | null>(null);
  const openPanel = useCallback((id?: string | null, data?: unknown) => {
    setSidePanel({ panelId: id ?? null, data: id ? data : undefined });
  }, []);
  const closePanel = useCallback(() => setSidePanel(null), []);

  const { onSelectSession } = props;
  const selectSession = useCallback(
    (id: string | null) => {
      if (controlled) {
        // The app routes sessions; leave another page first.
        if (readPage(readLocation(), paths).kind !== 'chat') navigate(paths.chat, {});
        onSelectSession?.(id);
      } else {
        navigate(paths.chat, { [PARAM]: id });
      }
    },
    [controlled, onSelectSession, paths],
  );

  const openData = useCallback(
    (target?: { playbookId: string; caseId: string } | null) => {
      navigate(paths.data, {
        [PLAYBOOK]: target?.playbookId ?? null,
        [CASE]: target?.caseId ?? null,
      });
    },
    [paths],
  );

  const openMcp = useCallback(() => navigate(paths.mcp, {}), [paths]);
  const openAccounts = useCallback(() => navigate(paths.accounts, {}), [paths]);
  const openServices = useCallback(() => navigate(paths.services, {}), [paths]);
  const openDeleteAccount = useCallback(() => navigate(paths.deleteAccount, {}), [paths]);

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
      paths,
      openData,
      openMcp,
      openAccounts,
      openServices,
      openDeleteAccount,
      ask,
      takeAsked,
      query,
      setQuery,
      detailsOpen,
      setDetailsOpen,
      panels,
      sidePanel,
      openPanel,
      closePanel,
    }),
    [
      ask,
      auth,
      basePath,
      closePanel,
      detailsOpen,
      openData,
      openMcp,
      openAccounts,
      openServices,
      openDeleteAccount,
      openPanel,
      page,
      panels,
      paths,
      query,
      selectSession,
      session,
      sessionId,
      sessionOpened,
      sessions,
      sidePanel,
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
