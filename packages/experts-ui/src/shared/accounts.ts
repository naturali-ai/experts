/** The wire shapes of the handler's `accounts` routes, read by the browser. */

/** One account at the provider linked to the person's actor. */
export type LinkedAccountView = {
  /** The provider's id of the account, such as a Discord user id. */
  account_id: string;
  linked_at: string | null;
};

/** A provider the person can link an account of, and what they linked. */
export type AccountProviderView = {
  id: string;
  name: string;
  /** Empty until the person links an account. */
  accounts: LinkedAccountView[];
  /**
   * The scopes the provider's OAuth client requests that the person's
   * connection was not granted; linking again grants them.
   */
  missing_scopes: string[];
};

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
