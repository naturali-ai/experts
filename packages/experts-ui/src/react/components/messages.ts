import type { CreditTransferView } from '../../shared/credits.js';
import type { ApprovalModeId, ApprovalStatus } from '../../shared/approvals.js';
import type { MessageId } from './catalog/en.js';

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
  /** While the outcome of an action the person approved is on its way. */
  awaiting: string;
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
  /** The button of a `<CopyField/>`, before and after it copies. */
  copy: string;
  copied: string;
  account: string;
  signOut: string;
  /** The caption above the language switch. */
  language: string;
  /** The session's details: their label, and the header button's name. */
  details: string;
  detailsEmpty: string;
  /** Folds the conversation's own facts, below its case. */
  aboutSession: string;
  closePanel: string;
  /** The side panel's link to the open view's own page. */
  openFullPage: string;
  resizePanel: string;
  /** Below an inline view in the chat: opens the view's side panel. */
  viewDetails: string;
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
  /** At the bottom of a sidebar other than the main one. */
  backToMain: string;
  /** In place of a view that threw, and the button that renders it again. */
  viewFailed: string;
  retry: string;
  /** The name of the main sidebar's links to views, for screen readers. */
  pages: string;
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
  /** Beside the chat: the required answers given, of all. */
  progress: (args: { done: number; total: number }) => string;
  /** Shows the step's other fields. */
  showMore: (count: number) => string;
  showLess: string;
  stepsDone: (count: number) => string;
  stepsNext: (count: number) => string;
  /** A field the page has no editor for. */
  answerInChat: string;
  saving: string;
  saved: string;
  answersSaved: (count: number) => string;
  /** The same, when some are in a case not on screen; `names` is the cases'. */
  answersSavedIn: (args: { count: number; names: string }) => string;
  /** Hands the answers saved beside the chat to the Expert. */
  continueCase: string;
  /** The message that does; `fields` is their labels. */
  answeredPrompt: (fields: string) => string;
  answeredPromptMany: (count: number) => string;
  /** The same, when some are in a case the Expert is not on; `names` is the cases'. */
  answeredPromptManyIn: (args: { count: number; names: string }) => string;
  /** A case stopped because the person's account cannot pay. */
  outOfCredits: string;
  buyCredits: string;
  /** Continues it. */
  resumeCase: string;
  resumeFailed: string;
  /** The state of a step it stopped, in place of the working one. */
  stopped: string;
  /** Opens the list of the conversation's cases. */
  conversationCases: (count: number) => string;
  /** Marks the Expert's case in that list. */
  expertHere: string;
  /** The case shown is not the Expert's. */
  expertMoved: (name: string) => string;
  goToExpert: string;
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
  /** One linked chat, by what it is called there. */
  linkedAs: (name: string) => string;
  /** Beside a linked chat, what unlinking it does. */
  unlinkErases: string;
  /** The choice to move the chat's cases to the account, before the code. */
  bringCases: string;
  /** What leaving `bringCases` unchecked does. */
  bringCasesHelp: string;
  /** Goes on to the code. */
  goOn: string;
  /** While a code is asked for. */
  gettingCode: string;
  /** The link that opens the chat with the code written. */
  openChat: (provider: string) => string;
  /** Before the link that opens the chat. */
  openChatSteps: (provider: string) => string;
  /** Beside the QR code of the same link. */
  scan: string;
  /** What the QR code is, for who cannot see it. */
  qrCode: (provider: string) => string;
  /** Where to send a code no link writes. */
  sendCodeTo: (contact: string, provider: string) => string;
  /** The same, when the app names no contact. */
  sendCode: (provider: string) => string;
  /** The code field’s label. */
  codeLabel: string;
  copy: string;
  copied: string;
  /** What linking a chat does to what it held before. */
  codeErases: string;
  /** Why the code is not to be shared. */
  codePrivate: string;
  /** While the chat is not linked yet. */
  waiting: string;
  codeExpired: string;
  newCode: string;
  cancel: string;
  codeFailed: string;
  /** The person got every code of the day. */
  codeLimit: string;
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
  /** A subscription the app could not end: the person cancels it first. */
  cancelPlanFirst: string;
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
  /** The Credits page. */
  title: string;
  intro: string;
  balanceTitle: string;
  packagesTitle: string;
  /** The same three in a group, whose members share the balance. */
  groupIntro: string;
  groupBalanceTitle: (name: string) => string;
  groupPackagesTitle: (name: string) => string;
  /** A price in the package's currency, such as `R$ 49,90`. */
  price: (amount: string, currency: string) => string;
  buyPackage: string;
  /** Names a package's button for assistive technology. */
  buyPackageLabel: (name: string, price: string) => string;
  /** On the button while the payment page opens. */
  opening: string;
  loading: string;
  unavailable: string;
  packagesUnavailable: string;
  noPackages: string;
  /** The page of an app whose Expert names no credits ledger. */
  off: string;
  /** Back from a checkout, while its credits are looked for. */
  confirming: string;
  /** Once they landed, with how many. */
  paid: (amount: string) => string;
  /** While the payment is not confirmed, such as a Pix. */
  pending: string;
  /** Once the page stopped looking. */
  late: string;
  checkAgain: string;
  historyTitle: string;
  /** What a row of the history is; `packageName` on a purchase or a refund. */
  historyKind: (kind: CreditTransferView['kind'], packageName: string | null) => string;
  /** A day's usage with older movements of it still to load. */
  partialUsage: string;
  /** An amount with its sign, such as `+150.00`. */
  signedAmount: (amount: string) => string;
  noHistory: string;
  historyUnavailable: string;
  showMore: string;
  formatDate: (iso: string) => string;
  /** Before the reason a payment page did not open. */
  checkoutFailed: string;
  /** The reason by its code; any other code shows naturali's message. */
  errors: Record<string, string>;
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

/** The account menu's groups and the page of the active group's members. */
export type GroupsMessages = {
  /** The caption above the switch. */
  title: string;
  /** The option that acts in no group. */
  personal: string;
  /** The menu item, and the list's heading. */
  members: string;
  selectFailed: string;
  /** Above the group's name on its page. */
  group: string;
  intro: string;
  /** The page while the person acts in no group. */
  noGroup: string;
  loading: string;
  unavailable: string;
  loadMore: string;
  /** Beside the person's own row. */
  you: string;
  /** A member with no name the reader may see. */
  unnamed: string;
  addTitle: string;
  addIntro: string;
  emailLabel: string;
  emailPlaceholder: string;
  roleLabel: string;
  add: string;
  adding: string;
  cancel: string;
  remove: string;
  removeIntro: string;
  leave: string;
  leaveLabel: (name: string) => string;
  leaveIntro: string;
  /** After adding someone, when the app sent them no notice. */
  added: (email: string) => string;
  /** After adding someone the app sent its notice to. */
  addedNotified: (email: string) => string;
  /** A role control's accessible name. */
  roleOf: (name: string) => string;
  /** A remove button's accessible name. */
  removeLabel: (name: string) => string;
  removeTitle: (name: string) => string;
  leaveTitle: (name: string) => string;
  roles: Record<'admin' | 'member', string>;
  /** Why a change failed, by its code. */
  errors: ErrorMessages;
};

/** The requests waiting for the person, and how the assistant asks. */
export type ApprovalsMessages = {
  /** The menu item and the page's title. */
  title: string;
  intro: string;
  /** Above what the assistant wants to do. */
  cardTitle: string;
  /** An action naturali gives no name. */
  unnamedAction: string;
  approve: string;
  reject: string;
  answering: string;
  reasonLabel: string;
  cancel: string;
  expiresAt: (iso: string) => string;
  /** In mode `read`, on a request left open. */
  readOnly: string;
  statuses: Record<ApprovalStatus, string>;
  /** The title of one request's page. */
  requestTitle: string;
  waitingTitle: string;
  none: string;
  /** On a link to another person's request, or to none. */
  notFound: string;
  off: string;
  loading: string;
  modeTitle: string;
  modeUnavailable: string;
  /** The person's mode is gone and no stricter one is offered. */
  chooseAgain: string;
  modes: Record<ApprovalModeId, { name: string; about: string }>;
  /** Beside an approval refused for lack of credits. */
  buyCredits: string;
  errors: ErrorMessages;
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
  /** The option that connects it to every profile, those created later included. */
  allProfiles: string;
};

/**
 * Messages by locale, then by id (`experts.chat.empty`), over the shipped
 * catalogs. `experts.errors.<CODE>` names an error code in every part, and
 * `experts.data.playbookTitles.<name>` a playbook.
 */
export type LocaleMessages = Record<string, Partial<Record<MessageId, string>> & Record<string, string>>;
