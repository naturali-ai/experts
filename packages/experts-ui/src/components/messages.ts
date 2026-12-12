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
};

export const DEFAULT_SIGN_IN_MESSAGES: SignInMessages = {
  title: 'Sign in',
  intro: 'Enter your email and we will send you a sign-in code.',
  emailLabel: 'Email',
  emailPlaceholder: 'you@example.com',
  sendCode: 'Email me a code',
  sending: 'Sending…',
  codeSent: (email) => `We sent a code to ${email}. It expires in 10 minutes.`,
  codeLabel: 'Code',
  verify: 'Sign in',
  verifying: 'Signing in…',
  resend: 'Send a new code',
  changeEmail: 'Use another email',
  signedIn: 'You are signed in.',
  signOut: 'Sign out',
  loading: 'Loading…',
};

/** Friendly text per error code; `DEFAULT` covers any code not listed. */
export type ErrorMessages = Record<string, string> & { DEFAULT: string };

export const DEFAULT_ERROR_MESSAGES: ErrorMessages = {
  INVALID_TOKEN: 'That code is wrong or was already used. Check the email and try again.',
  EXPIRED_TOKEN: 'That code has expired. Send a new one.',
  TOO_MANY_ATTEMPTS: 'Too many wrong codes. Send a new one.',
  QUOTA_EXCEEDED: 'Too many codes requested. Wait a minute and try again.',
  VALIDATION_FAILED: 'Check the email address and try again.',
  ACTOR_ISSUER_NOT_CONFIGURED: 'Sign-in is unavailable right now. Try again later.',
  SIGN_IN_UNAVAILABLE: 'Sign-in is unavailable right now. Try again later.',
  NETWORK_ERROR: 'We could not reach the server. Check your connection and try again.',
  DEFAULT: 'Something went wrong. Try again.',
};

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
};

export const DEFAULT_CHAT_MESSAGES: ChatMessages = {
  title: 'Chat',
  newTitle: 'New conversation',
  newConversation: 'New conversation',
  empty: 'Ask anything to start.',
  you: 'You',
  expert: 'Expert',
  thinking: 'Thinking…',
  messageLabel: 'Message',
  messagePlaceholder: 'Write a message',
  send: 'Send',
  sending: 'Sending…',
  loading: 'Loading…',
};

export const DEFAULT_CHAT_ERROR_MESSAGES: ErrorMessages = {
  UNAUTHENTICATED: 'Sign in to chat.',
  RESOURCE_NOT_FOUND: 'This conversation is not available. Start a new one.',
  SESSION_CLOSED: 'This conversation has ended. Start a new one.',
  SESSION_EXPIRED: 'This conversation has ended. Start a new one.',
  GENERATION_ALREADY_IN_PROGRESS: 'The expert is still answering. Wait a moment.',
  QUOTA_EXCEEDED: 'Too many messages. Wait a minute and try again.',
  STREAM_INTERRUPTED: 'The answer stopped before it finished. Try again.',
  GENERATION_FAILED: 'The expert could not answer. Try again.',
  NETWORK_ERROR: 'We could not reach the server. Check your connection and try again.',
  DEFAULT: 'Something went wrong. Try again.',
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
  openTools: string;
  close: string;
  account: string;
  signOut: string;
  tools: string;
  toolsEmpty: string;
  started: string;
  lastActivity: string;
  status: string;
  statuses: Record<'open' | 'closed' | 'expired', string>;
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );

export const DEFAULT_SHELL_MESSAGES: ShellMessages = {
  brand: 'Experts',
  newSession: 'New conversation',
  search: 'Search',
  searchPlaceholder: 'Search conversations',
  sessions: 'Conversations',
  noSessions: 'No conversations yet.',
  noMatches: 'No conversation matches.',
  sessionsUnavailable: 'The conversations could not be loaded.',
  loadMore: 'Show more',
  loading: 'Loading…',
  untitled: (createdAt) => (createdAt ? `Conversation of ${formatDate(createdAt)}` : 'Conversation'),
  formatDate,
  openMenu: 'Open the menu',
  openTools: 'Open the session panel',
  close: 'Close',
  account: 'Account',
  signOut: 'Sign out',
  tools: 'Session',
  toolsEmpty: 'Start a conversation to see it here.',
  started: 'Started',
  lastActivity: 'Last activity',
  status: 'Status',
  statuses: { open: 'Open', closed: 'Closed', expired: 'Expired' },
};

export type DataMessages = {
  /** The link to the data and the data page's title. */
  title: string;
  intro: string;
  loading: string;
  unavailable: string;
  noCases: string;
  loadMore: string;
  back: string;
  /** A playbook's title by its `name`; a name not listed is shown readable. */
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
  /** A confirm node's state while it waits for the person. */
  toConfirm: string;
  approve: string;
  reject: string;
  rejectReason: string;
  sendRejection: string;
  notConfirmable: string;
  confirmFailed: string;
  formatNumber: (value: number) => string;
  /** `currency` is an ISO 4217 code. */
  formatCurrency: (value: number, currency: string) => string;
  /** `value` is a percentage: 12.5 is 12.5%. */
  formatPercent: (value: number) => string;
  formatDate: (iso: string) => string;
};

export const DEFAULT_DATA_MESSAGES: DataMessages = {
  title: 'Your data',
  intro: 'What you told the expert and what it worked out, case by case.',
  loading: 'Loading…',
  unavailable: 'Your data could not be loaded.',
  noCases: 'Nothing here yet.',
  loadMore: 'Show more',
  back: 'All your data',
  playbookTitles: {},
  entryCase: 'Open',
  notAnswered: 'Not answered yet',
  stillNeeded: 'Still needed',
  updated: 'Updated',
  fromUpstream: (upstream) => `From ${upstream}`,
  yes: 'Yes',
  no: 'No',
  states: {
    blocked: 'Waiting for answers',
    ready: 'Ready',
    running: 'Working',
    waiting: 'Working',
    done: 'Done',
    stale: 'Updating',
    failed: 'Needs attention',
    rejected: 'Rejected',
  },
  failed: 'This step could not be completed. Ask the expert about it in a conversation.',
  rejected: 'This step was rejected. Ask the expert about it in a conversation.',
  newCase: 'New',
  start: 'Start',
  subject: 'Name',
  open: 'Open',
  cancel: 'Cancel',
  openFailed: 'The case could not be opened.',
  startFirst: (playbook) => `Start ${playbook} first.`,
  continueInChat: 'Continue in the conversation',
  continuePrompt: ({ playbook, subject }) =>
    subject ? `Let’s continue my ${playbook}: ${subject}.` : `Let’s continue my ${playbook}.`,
  edit: 'Edit',
  editField: (field) => `Edit ${field}`,
  save: 'Save',
  choose: 'Choose…',
  answerInvalid: 'Check this answer: it is not accepted as it is.',
  conflict: 'This answer changed in a conversation. Here is the one saved now.',
  saveFailed: 'The answer could not be saved.',
  toConfirm: 'Waiting for your approval',
  approve: 'Approve',
  reject: 'Reject',
  rejectReason: 'What is wrong?',
  sendRejection: 'Send',
  notConfirmable: 'This step cannot be confirmed yet.',
  confirmFailed: 'This step could not be confirmed.',
  formatNumber: (value) => new Intl.NumberFormat().format(value),
  formatCurrency: (value, currency) =>
    new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(value),
  formatPercent: (value) =>
    new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(
      value / 100,
    ),
  formatDate: (iso) => {
    const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
    return Number.isNaN(date.getTime())
      ? iso
      : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
  },
};

/** How to connect one kind of AI client. */
export type McpClientGuide = {
  name: string;
  steps: string[];
  /** A command to run, shown after the steps. */
  command?: (url: string) => string;
};

export type McpMessages = {
  /** The menu item and the page's title. */
  title: string;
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

export const DEFAULT_MCP_MESSAGES: McpMessages = {
  title: 'Connect an AI',
  intro:
    'Talk to the expert from Claude, ChatGPT or another AI assistant. It reaches only your own conversations with the expert.',
  loading: 'Loading…',
  unavailable: 'The connection details could not be loaded.',
  notOffered: 'This expert cannot be connected to an AI assistant.',
  address: 'Address',
  copy: 'Copy',
  copied: 'Copied',
  howTo: 'How to connect',
  clients: [
    {
      name: 'Claude',
      steps: [
        'Open Settings → Connectors and choose Add custom connector.',
        'Paste the address above and add it.',
        'Choose Connect and sign in.',
      ],
    },
    {
      name: 'Claude Code',
      steps: ['Run this command, then run /mcp and sign in.'],
      command: (url) => `claude mcp add --transport http expert ${url}`,
    },
    {
      name: 'ChatGPT',
      steps: [
        'Open Settings → Apps & Connectors → Advanced settings and turn on Developer mode.',
        'Choose Create, paste the address above and choose OAuth.',
        'Connect and sign in.',
      ],
    },
    {
      name: 'Other',
      steps: [
        'Add the address above as a remote MCP server in any assistant that supports them, and sign in when it asks.',
      ],
    },
  ],
  signInNote: 'Sign in with the email you use here.',
  actionsTitle: 'What it can do',
  actions: {
    'create-session': 'Start conversations with the expert',
    'list-sessions': 'See your conversations',
    'get-session': 'Open a conversation',
    'list-session-messages': 'Read the messages of a conversation',
    'add-session-message': 'Send messages',
    'generate-session-response': 'Get the expert’s answers',
  },
  connected: 'Connected',
  noClients: 'No AI assistant is connected yet.',
  unnamedClient: 'Unnamed client',
  connectedOn: (date) => `Connected ${date}`,
  lastUsed: (date) => `last used ${date}`,
  neverUsed: 'not used yet',
  disconnect: 'Disconnect',
  disconnecting: 'Disconnecting…',
  disconnectFailed: 'The client could not be disconnected. Try again.',
  formatDate: (iso) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso)),
};

/** Every string of `<ExpertsApp/>`, by part. */
export type ExpertsMessages = {
  shell: Partial<ShellMessages>;
  data: Partial<DataMessages>;
  mcp: Partial<McpMessages>;
  chat: Partial<ChatMessages>;
  signIn: Partial<SignInMessages>;
};
