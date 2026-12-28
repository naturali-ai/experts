/** The wire shapes of the handler's `accounts` routes, read by the browser. */

/** One account at the provider linked to the person's actor. */
export type LinkedAccountView = {
  /** The provider's id of the account, such as a Discord user id or a WhatsApp number. */
  account_id: string;
  /** What a linked chat is called there; `null` for an account linked by OAuth. */
  name: string | null;
  /** `null` for a linked chat: naturali does not say when it was. */
  linked_at: string | null;
};

/** A provider the person can link an account of, and what they linked. */
export type AccountProviderView = {
  id: string;
  name: string;
  /**
   * How it links: `oauth` sends the browser to the provider; `chat` gives a
   * code the person sends from the chat they link.
   */
  method: 'oauth' | 'chat';
  /** How the person finds the channel to write to, such as `@acme`, when the app says it. */
  contact: string | null;
  /** Empty until the person links an account. */
  accounts: LinkedAccountView[];
  /**
   * The scopes the provider's OAuth client requests that the person's
   * connection was not granted; linking again grants them.
   */
  missing_scopes: string[];
};

/** A code the person sends from the chat they link, which then asks them to confirm. */
export type AccountCodeView = {
  code: string;
  /** Opens the chat with the code written, to send; `null` where the channel has no such link. */
  url: string | null;
  /** Seconds until the code stops working. */
  expires_in: number;
};

/** The person asked for as many codes as naturali gives in a day. */
export const CODE_LIMIT = 'CHANNEL_LINK_CODE_LIMIT';

/**
 * Why a link did not complete, in `?account_error=` on the return:
 * `ACCOUNT_LINK_EXPIRED` (the flow expired or another browser returned),
 * `ACCOUNT_LINK_DENIED` (the person did not allow it at the provider),
 * `ACCOUNT_IN_USE` (another person linked that account) and
 * `ACCOUNT_LINK_UNAVAILABLE` (anything else).
 */
export const ACCOUNT_LINK_ERRORS = [
  'ACCOUNT_LINK_EXPIRED',
  'ACCOUNT_LINK_DENIED',
  'ACCOUNT_IN_USE',
  'ACCOUNT_LINK_UNAVAILABLE',
] as const;

export type AccountLinkError = (typeof ACCOUNT_LINK_ERRORS)[number];
