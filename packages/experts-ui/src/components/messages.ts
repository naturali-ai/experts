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
  signInEyebrow: string;
  signInHeadline: string;
  signInTagline: string;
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
  signInEyebrow: 'Access',
  signInHeadline: 'Talk to the expert.',
  signInTagline: 'Sign in with a code sent to your email.',
};

/** Every string of `<ExpertsApp/>`, by part. */
export type ExpertsMessages = {
  shell: Partial<ShellMessages>;
  chat: Partial<ChatMessages>;
  signIn: Partial<SignInMessages>;
};
