import type { MessageId } from './catalog/en.js';
import type {
  DatasetColumn,
  DatasetColumnType,
  DatasetTimeSeriesAggregation,
  DatasetTimeSeriesInterval,
} from '../../shared/visualizations.js';

export type SignInMessages = {
  title: string;
  intro: string;
  emailLabel: string;
  emailPlaceholder: string;
  sendCode: string;
  sending: string;
  codeSent: (email: string) => string;
  codeLabel: string;
  verify: string;
  verifying: string;
  resend: string;
  changeEmail: string;
  signedIn: string;
  signOut: string;
  loading: string;
  continueWith: (name: string) => string;
  redirecting: string;
  or: string;
};


/** Friendly text per error code; `DEFAULT` covers any code not listed. */
export type ErrorMessages = Record<string, string> & { DEFAULT: string };


export type ChatMessages = {
  title: string;
  /** The title of a conversation that has no session yet. */
  newTitle: string;
  newConversation: string;
  empty: string;
  you: string;
  expert: string;
  thinking: string;
  messageLabel: string;
  messagePlaceholder: string;
  send: string;
  sending: string;
  loading: string;
  /** The link beside the out-of-credits refusal, to the app's buy URL. */
  buyCredits: string;
  /** The button after a cited statement; `source` is its name and pages. */
  citation: (number: number, source: string) => string;
  /** A source that has no name. */
  citationSource: string;
  citationPages: (page: number, pageEnd: number | null) => string;
};



export type ShellMessages = {
  brand: string;
  newSession: string;
  search: string;
  searchPlaceholder: string;
  sessions: string;
  noSessions: string;
  noMatches: string;
  sessionsUnavailable: string;
  loadMore: string;
  loading: string;
  /** The name shown for a session that has none. */
  untitled: (createdAt: string | null) => string;
  formatDate: (iso: string) => string;
  openMenu: string;
  close: string;
  account: string;
  signOut: string;
  /** The caption above the language switch. */
  language: string;
  /** The session's details: their label, and the header button's name. */
  details: string;
  detailsEmpty: string;
  /** The list of panels: its title, and the button's name that shows it. */
  panels: string;
  openPanels: string;
  closePanel: string;
  /** The side panel's link to the open view's own page. */
  openFullPage: string;
  resizePanel: string;
  /** The name of a page's breadcrumbs, for screen readers. */
  breadcrumbs: string;
  started: string;
  lastActivity: string;
  status: string;
  statuses: Record<'open' | 'closed' | 'expired', string>;
  /** The page shown on a path no page has: its title and paragraph. */
  notFound: string;
  notFoundIntro: string;
  /** The not-found page's link to the chat. */
  backToChat: string;
};



export type DataMessages = {
  /** The link to the data and the data page's title. */
  title: string;
  intro: string;
  loading: string;
  unavailable: string;
  noCases: string;
  loadMore: string;
  /** A playbook's title by its `name`, from `experts.data.playbookTitles.<name>`; a name not listed is shown readable. */
  playbookTitles: Record<string, string>;
  /** A case's name when its playbook has one case per person. */
  entryCase: string;
  notAnswered: string;
  stillNeeded: string;
  updated: string;
  fromUpstream: (upstream: string) => string;
  yes: string;
  no: string;
  states: Record<
    'blocked' | 'ready' | 'running' | 'waiting' | 'done' | 'stale' | 'failed' | 'rejected',
    string
  >;
  failed: string;
  rejected: string;
  /** Opens a case in a playbook with a case per subject. */
  newCase: string;
  /** Opens the case of a playbook with one case per person. */
  start: string;
  /** The subject field's label when the playbook does not describe it. */
  subject: string;
  open: string;
  cancel: string;
  openFailed: string;
  /** A playbook's case must exist first; `playbook` is its title. */
  startFirst: (playbook: string) => string;
  continueInChat: string;
  /** The first message of the conversation that continues a case. */
  continuePrompt: (args: { playbook: string; subject: string | null }) => string;
  edit: string;
  /** The edit button's accessible name; `field` is its label. */
  editField: (field: string) => string;
  save: string;
  choose: string;
  answerInvalid: string;
  /** The answer moved in a conversation since it was read. */
  conflict: string;
  saveFailed: string;
  /** A decision node's state while its decision waits for the person. */
  toConfirm: string;
  approve: string;
  reject: string;
  rejectReason: string;
  sendRejection: string;
  /** The decision answered was cancelled or expired. */
  decisionClosed: string;
  /** A decision node's last decision expired unanswered. */
  decisionExpired: string;
  confirmFailed: string;
  formatNumber: (value: number) => string;
  /** `currency` is an ISO 4217 code. */
  formatCurrency: (value: number, currency: string) => string;
  /** `value` is a percentage: 12.5 is 12.5%. */
  formatPercent: (value: number) => string;
  formatDate: (iso: string) => string;
};


/** How to connect one kind of AI client. */
export type McpClientGuide = {
  name: string;
  steps: string[];
  /** A command to run, shown after the steps. */
  command?: (url: string) => string;
};

/** The account menu item and the page holding the MCP, linked accounts and services tabs. */
export type ConnectionsMessages = {
  /** The menu item and the page's title. */
  title: string;
  intro: string;
  /** The tab connecting an AI client to the Expert's MCP server. */
  mcpTab: string;
  /** The tab of the accounts linked at other providers. */
  accountsTab: string;
  /** The tab of the services the person connected. */
  servicesTab: string;
};

/** The tab connecting an AI client to the Expert's MCP server. */
export type McpMessages = {
  intro: string;
  loading: string;
  unavailable: string;
  /** Shown when the Expert serves no MCP server. */
  notOffered: string;
  address: string;
  copy: string;
  copied: string;
  howTo: string;
  clients: McpClientGuide[];
  signInNote: string;
  actionsTitle: string;
  /** An action's text by its API name; a name not listed is shown readable. */
  actions: Record<string, string>;
  connected: string;
  noClients: string;
  /** A client that registered no name. */
  unnamedClient: string;
  connectedOn: (date: string) => string;
  lastUsed: (date: string) => string;
  neverUsed: string;
  disconnect: string;
  disconnecting: string;
  disconnectFailed: string;
  formatDate: (iso: string) => string;
};



/** The tab of the services the person connects their account at. */
export type ConnectedServicesMessages = {
  intro: string;
  loading: string;
  unavailable: string;
  /** Shown when the app offers no service. */
  none: string;
  notConnected: string;
  connectedOn: (date: string) => string;
  connected: string;
  connect: (service: string) => string;
  connecting: string;
  disconnect: string;
  disconnecting: string;
  /** After the service returned with the account connected. */
  connectedNow: (service: string) => string;
  /** Why a connection did not complete, by `service_error`. */
  errors: {
    SERVICE_CONNECT_EXPIRED: string;
    SERVICE_CONNECT_DENIED: string;
    SERVICE_CONNECT_UNAVAILABLE: string;
  };
  connectFailed: string;
  disconnectFailed: string;
  formatDate: (iso: string) => string;
};

/** The tab of the accounts linked at other providers. */
export type LinkedAccountsMessages = {
  intro: string;
  loading: string;
  unavailable: string;
  /** Shown when the app offers no provider. */
  none: string;
  notLinked: string;
  /** One linked account. */
  linkedOn: (date: string) => string;
  linked: string;
  link: (provider: string) => string;
  linking: string;
  unlink: string;
  unlinking: string;
  /** A linked account whose connection lacks scopes the app requests. */
  needsReconnect: (provider: string) => string;
  /** Authorizes a linked account again, keeping the link. */
  reconnect: string;
  /** After the provider returned with the account linked. */
  linkedNow: (provider: string) => string;
  /** Why a link did not complete, by `account_error`. */
  errors: {
    ACCOUNT_LINK_EXPIRED: string;
    ACCOUNT_LINK_DENIED: string;
    ACCOUNT_IN_USE: string;
    ACCOUNT_LINK_UNAVAILABLE: string;
  };
  linkFailed: string;
  unlinkFailed: string;
  /** The account is the only way the person signs in. */
  signInOnly: string;
  formatDate: (iso: string) => string;
};

/** The account menu item and the page confirming the account's deletion. */
export type DeleteAccountMessages = {
  /** The menu item. */
  link: string;
  title: string;
  intro: string;
  confirm: string;
  deleting: string;
  cancel: string;
  failed: string;
};

/**
 * The account menu's profiles: the actors one person works as, one at a
 * time. An app that calls them something else, such as projects, says so here.
 */
export type CreditsMessages = {
  /** The balance; `amount` is formatted in the locale. */
  balance: (amount: string) => string;
  /** The actor reaches no account in the ledger. */
  none: string;
  /** The link to the app's buy URL. */
  buy: string;
};

export type ProfilesMessages = {
  /** The caption above the list. */
  title: string;
  /** A profile that has no name. */
  untitled: string;
  /** The menu item that opens the form naming a new profile. */
  create: string;
  nameLabel: string;
  save: string;
  saving: string;
  cancel: string;
  /** The rename button's accessible name; `name` is the profile's. */
  rename: (name: string) => string;
  /** The person holds as many profiles as the app allows. */
  limitReached: string;
  failed: string;
};

/** The card where the person allows an AI client to connect as them. */
export type McpConsentMessages = {
  title: (client: string) => string;
  /** The client's name when it registered none. */
  unnamedClient: string;
  intro: (client: string, email: string | null) => string;
  actionsTitle: string;
  /** `host` is where the browser goes after the answer. */
  note: (host: string) => string;
  allow: string;
  allowing: string;
  cancel: string;
  notYou: string;
  loading: string;
  gone: string;
  unavailable: string;
  failed: string;
  /** The heading of the profiles the client may connect to, with profiles on. */
  profile: string;
};

/** The words of `<DatasetVisualization/>`, and how it writes a number. */
export type DatasetVisualizationMessages = {
  sample: string;
  timeSeries: string;
  histogram: string;
  loading: string;
  failed: string;
  rowNumber: string;
  headRows: string;
  showTail: string;
  tailRows: string;
  rowsShown: (shown: number, total: number) => string;
  noRows: string;
  dateColumn: string;
  valueColumn: string;
  countRows: string;
  interval: string;
  aggregation: string;
  intervals: Record<DatasetTimeSeriesInterval, string>;
  aggregations: Record<DatasetTimeSeriesAggregation, string>;
  noDateColumn: string;
  noPoints: string;
  column: string;
  bins: string;
  rangeMin: string;
  rangeMax: string;
  rangeMinPlaceholder: string;
  rangeMaxPlaceholder: string;
  noNumberColumn: string;
  noValues: string;
  histogramSummary: (summary: { count: number; outside: number; min: number; max: number }) => string;
  /** One line under each title: what the visualization shows. */
  sampleHint: string;
  timeSeriesHint: string;
  histogramHint: string;
  retry: string;
  /** Said after a failure when an earlier answer is still drawn. */
  stale: string;
  reset: string;
  download: string;
  /** Names the sample's scrolling table. */
  sampleTable: string;
  filterColumns: string;
  noColumns: string;
  /** Where a cell has no value. */
  emptyCell: string;
  columnTypes: Record<DatasetColumnType, string>;
  /** The columns read, after a visualization that has none to use. */
  columnsFound: (columns: DatasetColumn[]) => string;
  rangeInverted: string;
  /** Opens a chart's values as a table. */
  asTable: string;
  binStart: string;
  binEnd: string;
  binCount: string;
  formatNumber: (value: number) => string;
  /** An interval's first day (`YYYY-MM-DD`), as precise as the interval. */
  formatTime: (time: string, interval: DatasetTimeSeriesInterval) => string;
};

/**
 * Messages by locale, then by id (`experts.chat.empty`), over the shipped
 * catalogs. `experts.errors.<CODE>` names an error code in every part, and
 * `experts.data.playbookTitles.<name>` a playbook.
 */
export type LocaleMessages = Record<string, Partial<Record<MessageId, string>> & Record<string, string>>;
