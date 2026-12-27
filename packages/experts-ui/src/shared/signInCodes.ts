/**
 * naturali's sign-in refusals a person can act on: the handler relays these to
 * the browser, and every shipped catalog has a message for each.
 */
export const PERSON_FACING_SIGN_IN_CODES = [
  'INVALID_TOKEN',
  'EXPIRED_TOKEN',
  'TOO_MANY_ATTEMPTS',
  'ACTOR_SIGN_IN_CODE_ADDRESS_LIMIT',
  'QUOTA_EXCEEDED',
  'ACTOR_ISSUER_NOT_CONFIGURED',
] as const;

/** The handler's own refusal of an address `signIn.allowedEmails` does not list. */
export const EMAIL_NOT_ALLOWED = 'EMAIL_NOT_ALLOWED';
