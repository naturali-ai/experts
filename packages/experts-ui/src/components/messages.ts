export type SignInMessages = {
  title: string;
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
