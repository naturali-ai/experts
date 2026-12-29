'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { contextIdOf } from './context.js';
import { CHECKOUT_PARAM } from './checkoutParam.js';
import { useHandler, type ExpertsFetch, type ExpertsHandlerTarget } from './handler.js';
import { readAnswered, storeAnswered, type Answered } from './answered.js';
import { useSessions, type SessionSummary, type UseSessions } from './sessions.js';
import {
  compileSidebars,
  MAIN_SIDEBAR,
  type CompiledSidebar,
  type ExpertsSidebar,
} from './sidebars.js';
import { useSignIn, type SignedInActor, type UseSignIn } from './useSignIn.js';
import {
  CASE_PARAM as CASE,
  compiledViewHref,
  compileViews,
  CONSENT_REQUEST_PARAM as CONSENT_REQUEST,
  matchView,
  parseViewParams,
  PLAYBOOK_PARAM as PLAYBOOK,
  SESSION_PARAM as PARAM,
  trimPath,
  type CompiledView,
  type ExpertsView,
  type ViewParams,
} from './views.js';

export type { ExpertsSidebar, ExpertsSidebarSection } from './sidebars.js';
export type { ExpertsView, ViewParams, ViewPlace } from './views.js';

export type ExpertsProviderProps = {
  /** Where `createExpertsHandler` is mounted. Default `/api/experts`. */
  basePath?: string;
  /**
   * Sends every call in place of the global `fetch`, such as one that adds an
   * `Authorization` header for a handler on another origin.
   */
  fetch?: ExpertsFetch;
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
   * `/services`, `/credits`, `/group-members`, `/approvals` and
   * `/delete-account`.
   */
  paths?: Partial<ExpertsPaths>;
  /**
   * The app's views: what the chat page's side panel can show, and pages of
   * the app's own. Checked when the list changes; a problem throws.
   */
  views?: ExpertsView[];
  /**
   * The app's sidebars, which its views take their places in (`nav`,
   * `sidebar`). Checked with the views; a problem throws.
   */
  sidebars?: ExpertsSidebar[];
  /**
   * Where the person buys credits, such as the app's billing page: the
   * credits and the out-of-credits refusal link to it. Default: in
   * `<ExpertsApp/>`, the Credits page when the project sells packages.
   */
  buyCreditsUrl?: string;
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
  /** The person's credits and the packages on sale. */
  credits: string;
  /** The members of the group the person acts in. */
  groupMembers: string;
  /** The requests waiting for the person and how the assistant asks; one request at `{approvals}/{id}`. */
  approvals: string;
  /** Confirms deleting the person's account. */
  deleteAccount: string;
};

/** The open side panel: a view and its parameters. */
export type ExpertsSidePanel = { viewId: string; params: ViewParams };

/**
 * What the page shows, by the URL's path (`paths`): the chat, the person's
 * data in the Expert's playbooks, how to connect an AI client to the Expert's
 * MCP server, the accounts the person linked at other providers, the services
 * they connected, their credits, the requests waiting for them, a view's page with its params, or that no page has the
 * path; or, on any path, an AI client's request to connect
 * (`?consent_request=`, set by the server's sign-in).
 */
export type ExpertsPage =
  | { kind: 'chat' }
  | { kind: 'data'; playbookId: string | null; caseId: string | null }
  | { kind: 'mcp' }
  | { kind: 'accounts' }
  | { kind: 'services' }
  | { kind: 'credits' }
  | { kind: 'group-members' }
  | { kind: 'approvals'; approvalId: string | null }
  | { kind: 'delete-account' }
  | { kind: 'view'; viewId: string; params: ViewParams }
  | { kind: 'not-found' }
  | { kind: 'consent'; requestId: string };

export type ExpertsContextValue = {
  basePath: string;
  /** What the hooks call the handler through. */
  handler: ExpertsHandlerTarget;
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
  /** The page, read from the URL's path (a view's page also from its query). */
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
  /** Shows the person's credits and the packages on sale (`paths.credits`). */
  openCredits: () => void;
  /** Shows the members of the active group (`paths.groupMembers`). */
  openGroupMembers: () => void;
  /** Shows the requests waiting for the person, or one of them (`paths.approvals`). */
  openApprovals: (approvalId?: string | null) => void;
  /** Shows the page confirming the account's deletion (`paths.deleteAccount`). */
  openDeleteAccount: () => void;
  /** Opens a new conversation whose first message is `message`, sent by the chat. */
  ask: (message: string) => void;
  /** The message `ask` left for the chat, handed over once. */
  takeAsked: () => string | null;
  /**
   * Sends `message` in the open session, once no turn is running; without an
   * open session it is `ask`. Details drawn over the chat close.
   */
  say: (message: string) => void;
  /** The message `say` left for the chat of `sessionId`, handed over once. */
  takeSaid: (sessionId: string) => string | null;
  /**
   * What the person answered beside the open session's chat since its last
   * turn started: each answer's label by its key. A reload of the tab keeps them.
   */
  answered: Readonly<Record<string, string>>;
  keepAnswered: (key: string, label: string) => void;
  /** The session search, shared by the parts that filter by it. */
  query: string;
  setQuery: (query: string) => void;
  /** Whether the chat page shows the open session's details. */
  detailsOpen: boolean;
  setDetailsOpen: (open: boolean) => void;
  /** The app's views, checked. */
  views: ExpertsView[];
  /** The current page's sidebar, with its links in order; `main` on the library's pages. */
  sidebar: CompiledSidebar;
  /** Goes to the last page with the main sidebar the person was on, or to the chat. */
  backToMain: () => void;
  /** What the side panel shows; `null` when it is closed. */
  sidePanel: ExpertsSidePanel | null;
  /**
   * Opens the side panel on view `id` with `params`; nothing when the view has
   * no panel or its `parse` rejects them.
   */
  openPanel: (id: string, params?: ViewParams) => void;
  closePanel: () => void;
  /**
   * The URL of view `id`'s page with `params`; `null` when it has no page,
   * a required parameter is missing or its `parse` rejects them.
   */
  viewHref: (id: string, params?: ViewParams) => string | null;
  /** Goes to view `id`'s page with `params`, inside the app; nothing when `viewHref` is `null`. */
  openView: (id: string, params?: ViewParams) => void;
  /** How many times `refreshCredits` was called; a part showing credits reads again when it moves. */
  creditReads: number;
  /** Has every part showing credits read them again, such as after a purchase. */
  refreshCredits: () => void;
  /** The app's own `buyCreditsUrl`; `null` without one. */
  buyCreditsUrl: string | null;
  /** How many chat turns ended; a part showing what a turn spends reads again when it moves. */
  turns: number;
  /** Whether the Expert is answering in the open session. */
  turnRunning: boolean;
  /** Tells the provider a chat turn started in a session. */
  turnStarted: (sessionId: string) => void;
  /** Tells the provider the chat opened on a session whose turn is running. */
  turnResumed: (sessionId: string) => void;
  /** Tells the provider a session's chat turn ended, refused or not. */
  turnEnded: (sessionId?: string) => void;
};

const ExpertsContext = createContext<ExpertsContextValue | null>(null);

const NAVIGATE = 'experts:navigate';

const subscribe = (onChange: () => void) => {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE, onChange);
  };
};

const DEFAULT_PATHS: ExpertsPaths = {
  chat: '/',
  data: '/data',
  mcp: '/mcp',
  accounts: '/accounts',
  services: '/services',
  credits: '/credits',
  groupMembers: '/group-members',
  approvals: '/approvals',
  deleteAccount: '/delete-account',
};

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

const NO_VIEWS: ExpertsView[] = [];
const NO_ANSWERS: Readonly<Record<string, string>> = {};
const NO_SIDEBARS: ExpertsSidebar[] = [];

// The one segment `path` has under `parent`, or `null`.
const childOf = (parent: string, path: string): string | null => {
  const base = parent === '/' ? '/' : `${parent}/`;
  if (!path.startsWith(base)) return null;
  const child = path.slice(base.length);
  if (!child || child.includes('/')) return null;
  try {
    return decodeURIComponent(child);
  } catch {
    return null;
  }
};

/**
 * The page `location` (a path and its query) shows: an AI client's request to
 * connect on any path, then the library's pages, then a view's page. Any other
 * path is `unknown`: not found, or the chat where the app's own routes render
 * it (a provider given `sessionId`).
 */
export const readPage = (
  location: string,
  paths: ExpertsPaths,
  views: readonly CompiledView[],
  unknown: 'not-found' | 'chat' = 'not-found',
): ExpertsPage => {
  // Prefixed, so a path starting with `//` stays a path, not a host.
  const url = new URL(`http://localhost${location}`);
  const requestId = url.searchParams.get(CONSENT_REQUEST);
  if (requestId) return { kind: 'consent', requestId };
  const path = trimPath(url.pathname);
  if (path === paths.chat) return { kind: 'chat' };
  if (path === paths.mcp) return { kind: 'mcp' };
  if (path === paths.accounts) return { kind: 'accounts' };
  if (path === paths.services) return { kind: 'services' };
  if (path === paths.credits) return { kind: 'credits' };
  if (path === paths.groupMembers) return { kind: 'group-members' };
  if (path === paths.approvals) return { kind: 'approvals', approvalId: null };
  const approvalId = childOf(paths.approvals, path);
  if (approvalId) return { kind: 'approvals', approvalId };
  if (path === paths.deleteAccount) return { kind: 'delete-account' };
  if (path === paths.data) {
    const playbookId = url.searchParams.get(PLAYBOOK);
    const caseId = url.searchParams.get(CASE);
    return playbookId && caseId
      ? { kind: 'data', playbookId, caseId }
      : { kind: 'data', playbookId: null, caseId: null };
  }
  const match = matchView(views, url.pathname, url.searchParams);
  if (match) return { kind: 'view', viewId: match.view.id, params: match.params };
  return { kind: unknown };
};

// Goes to `url` inside the app.
const go = (url: URL) => {
  if (url.href === window.location.href) return;
  window.history.pushState(window.history.state, '', url);
  window.dispatchEvent(new Event(NAVIGATE));
};

// Goes to `path` with `values` as the page's parameters. Between the
// library's pages the app's own parameters (such as `utm`) stay; the query of
// a view's page is all the view's params, and that of a path no page has is
// unknown, so leaving either starts from an empty query.
const navigate = (
  path: string,
  values: Record<string, string | null>,
  from: ExpertsPage['kind'],
) => {
  const url = new URL(window.location.href);
  url.pathname = path;
  if (from === 'view' || from === 'not-found') url.search = '';
  if (from === 'credits') url.searchParams.delete(CHECKOUT_PARAM);
  for (const name of [PARAM, PLAYBOOK, CASE]) url.searchParams.delete(name);
  for (const [name, value] of Object.entries(values)) {
    if (value) url.searchParams.set(name, value);
  }
  go(url);
};

export const ExpertsProvider = (props: ExpertsProviderProps) => {
  const handler = useHandler({ basePath: props.basePath, fetch: props.fetch });
  const { basePath } = handler;
  const auth = useSignIn({
    basePath,
    fetch: handler.fetch,
    onSignedIn: props.onSignedIn,
    onSignedOut: props.onSignedOut,
  });
  const actorId = auth.status === 'signed-in' ? (auth.actor?.id ?? null) : null;
  const sessions = useSessions({ handler, contextId: contextIdOf(auth) });
  const own = props.paths;
  const paths = useMemo<ExpertsPaths>(
    () => ({
      chat: trimPath(own?.chat ?? DEFAULT_PATHS.chat),
      data: trimPath(own?.data ?? DEFAULT_PATHS.data),
      mcp: trimPath(own?.mcp ?? DEFAULT_PATHS.mcp),
      accounts: trimPath(own?.accounts ?? DEFAULT_PATHS.accounts),
      services: trimPath(own?.services ?? DEFAULT_PATHS.services),
      credits: trimPath(own?.credits ?? DEFAULT_PATHS.credits),
      groupMembers: trimPath(own?.groupMembers ?? DEFAULT_PATHS.groupMembers),
      approvals: trimPath(own?.approvals ?? DEFAULT_PATHS.approvals),
      deleteAccount: trimPath(own?.deleteAccount ?? DEFAULT_PATHS.deleteAccount),
    }),
    [
      own?.chat,
      own?.data,
      own?.mcp,
      own?.accounts,
      own?.services,
      own?.credits,
      own?.groupMembers,
      own?.approvals,
      own?.deleteAccount,
    ],
  );
  const location = useSyncExternalStore(subscribe, readLocation, () => paths.chat);
  const fromUrl = useMemo(
    () => new URL(location, 'http://localhost').searchParams.get(PARAM),
    [location],
  );
  const views = props.views ?? NO_VIEWS;
  const compiled = useMemo<CompiledView[]>(() => compileViews(views, paths), [views, paths]);
  const ownSidebars = props.sidebars ?? NO_SIDEBARS;
  const { sidebars, byView } = useMemo(
    () => compileSidebars(ownSidebars, compiled),
    [ownSidebars, compiled],
  );
  const controlled = props.sessionId !== undefined;
  // With `sessionId`, the app's own routes render the chat.
  const unknown = controlled ? 'chat' : 'not-found';
  const page = useMemo(
    () => readPage(location, paths, compiled, unknown),
    [location, paths, compiled, unknown],
  );
  const sidebarId = page.kind === 'view' ? (byView.get(page.viewId) ?? MAIN_SIDEBAR) : MAIN_SIDEBAR;
  // Compiling always adds `main` and checks the views' sidebars.
  const sidebar = sidebars.find((item) => item.id === sidebarId)!;
  const sessionId = controlled ? (props.sessionId ?? null) : fromUrl;
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<SessionSummary | null>(null);
  // Until the person chooses, the details show where they fit beside the chat.
  const wide = useSyncExternalStore(subscribeWide, readWide, () => true);
  const [detailsChoice, setDetailsOpen] = useState<boolean | null>(null);
  const detailsOpen = detailsChoice ?? wide;
  const [panel, setPanel] = useState<ExpertsSidePanel | null>(null);
  // Closed once the app's views no longer have the one it shows.
  const sidePanel =
    panel && compiled.some((view) => view.id === panel.viewId && view.panel) ? panel : null;
  const openPanel = useCallback(
    (id: string, params?: ViewParams) => {
      const view = compiled.find((item) => item.id === id && item.panel);
      const parsed = view ? parseViewParams(view, params ?? {}) : null;
      if (view && parsed) setPanel({ viewId: view.id, params: parsed });
    },
    [compiled],
  );
  const closePanel = useCallback(() => setPanel(null), []);
  const viewHref = useCallback(
    (id: string, params?: ViewParams) => {
      const view = compiled.find((item) => item.id === id);
      return view ? compiledViewHref(view, params ?? {}) : null;
    },
    [compiled],
  );
  // A view's URL is its whole query: nothing of the page before leaks in.
  const openView = useCallback(
    (id: string, params?: ViewParams) => {
      const href = viewHref(id, params);
      if (href) go(new URL(href, window.location.href));
    },
    [viewHref],
  );
  // Goes to a library page from wherever the person is.
  const goTo = useCallback(
    (path: string, values: Record<string, string | null>) =>
      navigate(path, values, readPage(readLocation(), paths, compiled, unknown).kind),
    [paths, compiled, unknown],
  );

  const { onSelectSession } = props;
  const selectSession = useCallback(
    (id: string | null) => {
      if (controlled) {
        // The app routes sessions; leave another page first.
        if (readPage(readLocation(), paths, compiled, unknown).kind !== 'chat') goTo(paths.chat, {});
        onSelectSession?.(id);
      } else {
        goTo(paths.chat, { [PARAM]: id });
      }
    },
    [compiled, controlled, goTo, onSelectSession, paths, unknown],
  );

  const openData = useCallback(
    (target?: { playbookId: string; caseId: string } | null) => {
      goTo(paths.data, {
        [PLAYBOOK]: target?.playbookId ?? null,
        [CASE]: target?.caseId ?? null,
      });
    },
    [goTo, paths],
  );

  const openMcp = useCallback(() => goTo(paths.mcp, {}), [goTo, paths]);
  const openAccounts = useCallback(() => goTo(paths.accounts, {}), [goTo, paths]);
  const openServices = useCallback(() => goTo(paths.services, {}), [goTo, paths]);
  const openCredits = useCallback(() => goTo(paths.credits, {}), [goTo, paths]);
  const openGroupMembers = useCallback(() => goTo(paths.groupMembers, {}), [goTo, paths]);
  const openApprovals = useCallback(
    (approvalId?: string | null) =>
      goTo(approvalId ? `${paths.approvals}/${encodeURIComponent(approvalId)}` : paths.approvals, {}),
    [goTo, paths],
  );
  const openDeleteAccount = useCallback(() => goTo(paths.deleteAccount, {}), [goTo, paths]);

  // Kept per person: the next one to sign in never goes back to another's page.
  const lastMain = useRef<{ actorId: string; location: string } | null>(null);
  const returnable =
    sidebarId === MAIN_SIDEBAR && page.kind !== 'not-found' && page.kind !== 'consent';
  useEffect(() => {
    if (actorId && returnable) lastMain.current = { actorId, location };
  }, [actorId, location, returnable]);
  const backToMain = useCallback(() => {
    const last = lastMain.current;
    if (last && last.actorId === actorId) go(new URL(`${window.location.origin}${last.location}`));
    else goTo(paths.chat, {});
  }, [actorId, goTo, paths]);

  const asked = useRef<string | null>(null);
  const ask = useCallback(
    (message: string) => {
      asked.current = message;
      selectSession(null);
    },
    [selectSession],
  );
  const [creditReads, setCreditReads] = useState(0);
  const refreshCredits = useCallback(() => setCreditReads((count) => count + 1), []);
  const [turns, setTurns] = useState(0);
  const [running, setRunning] = useState<readonly string[]>([]);
  const [answers, setAnswers] = useState<Answered | null>(null);
  // Per person: the next one to sign in never hands over another's.
  const [answersOf, setAnswersOf] = useState<string | null>(null);
  if (answersOf !== actorId) {
    setAnswersOf(actorId);
    setAnswers(actorId ? readAnswered(actorId) : null);
  }
  const signInLoading = auth.status === 'loading';
  useEffect(() => {
    if (!signInLoading) storeAnswered(actorId, answers);
  }, [actorId, answers, signInLoading]);
  const answered = answers && answers.sessionId === sessionId ? answers.labels : NO_ANSWERS;
  const keepAnswered = useCallback(
    (key: string, label: string) => {
      if (!sessionId) return;
      setAnswers((last) => ({
        sessionId,
        labels: { ...(last?.sessionId === sessionId ? last.labels : {}), [key]: label },
      }));
    },
    [sessionId],
  );
  // The turn reads what was answered until it starts.
  const turnStarted = useCallback((id: string) => {
    setRunning((ids) => [...ids, id]);
    setAnswers((last) => (last?.sessionId === id ? null : last));
  }, []);
  // The labels stay: they answer what comes after the turn already running.
  const turnResumed = useCallback((id: string) => setRunning((ids) => [...ids, id]), []);
  const turnEnded = useCallback((id?: string) => {
    setTurns((count) => count + 1);
    setRunning((ids) => ids.filter((item) => item !== id));
  }, []);
  const turnRunning = sessionId !== null && running.includes(sessionId);

  // A ref hands the message over once; the state wakes the chat up.
  const said = useRef<{ sessionId: string; message: string } | null>(null);
  const [saidCount, setSaidCount] = useState(0);
  const say = useCallback(
    (message: string) => {
      if (!wide) setDetailsOpen(false);
      if (!sessionId) {
        ask(message);
        return;
      }
      said.current = { sessionId, message };
      setSaidCount((count) => count + 1);
    },
    [ask, sessionId, wide],
  );
  const takeSaid = useCallback(
    (id: string) => {
      const left = said.current;
      if (!saidCount || left?.sessionId !== id) return null;
      said.current = null;
      return left.message;
    },
    [saidCount],
  );
  const buyCreditsUrl = props.buyCreditsUrl ?? null;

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
      handler,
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
      openCredits,
      openGroupMembers,
      openApprovals,
      openDeleteAccount,
      ask,
      takeAsked,
      say,
      takeSaid,
      answered,
      keepAnswered,
      query,
      setQuery,
      detailsOpen,
      setDetailsOpen,
      views: compiled,
      sidebar,
      backToMain,
      sidePanel,
      openPanel,
      closePanel,
      viewHref,
      openView,
      creditReads,
      refreshCredits,
      buyCreditsUrl,
      turns,
      turnRunning,
      turnResumed,
      turnStarted,
      turnEnded,
    }),
    [
      ask,
      auth,
      backToMain,
      basePath,
      buyCreditsUrl,
      closePanel,
      compiled,
      creditReads,
      detailsOpen,
      handler,
      openData,
      openMcp,
      openAccounts,
      openServices,
      openCredits,
      openGroupMembers,
      openApprovals,
      openDeleteAccount,
      openPanel,
      openView,
      page,
      paths,
      query,
      refreshCredits,
      selectSession,
      session,
      sessionId,
      sessionOpened,
      sessions,
      sidebar,
      sidePanel,
      takeAsked,
      say,
      takeSaid,
      answered,
      keepAnswered,
      turnEnded,
      turnRunning,
      turnResumed,
      turnStarted,
      turns,
      viewHref,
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
