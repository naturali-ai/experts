import { readCookie, serializeCookie } from './cookie.js';
import { deriveKey, seal, unseal } from './crypto.js';
import type { Naturali, Tokens } from './naturali.js';

export type StoredSession = {
  v: 1;
  actorId: string;
  accessToken: string;
  accessExpiresAt: number;
  refreshToken: string;
  refreshExpiresAt: number;
  /** The address the person signed in with. */
  email?: string;
  /** How a provider names the person, for one who signed in without an address. */
  name?: string;
};

export type Identity = { email: string | null; name: string | null };

export type SessionResult =
  | {
      signedIn: true;
      actorId: string;
      email: string | null;
      name: string | null;
      accessToken: string;
      /** A `Set-Cookie` value to send back, when the tokens were refreshed. */
      setCookie: string | null;
    }
  | {
      signedIn: false;
      /** A `Set-Cookie` value clearing a cookie that no longer signs anyone in. */
      setCookie: string | null;
    };

const REFRESH_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
// Refresh slightly early so a token does not expire on its way to naturali.
const EXPIRY_SKEW_MS = 30 * 1000;
const SHARED_REFRESH_MS = 60 * 1000;

const isStoredSession = (value: unknown): value is StoredSession =>
  typeof value === 'object' &&
  value !== null &&
  'v' in value &&
  value.v === 1 &&
  'actorId' in value &&
  typeof value.actorId === 'string' &&
  'accessToken' in value &&
  typeof value.accessToken === 'string' &&
  'accessExpiresAt' in value &&
  typeof value.accessExpiresAt === 'number' &&
  'refreshToken' in value &&
  typeof value.refreshToken === 'string' &&
  'refreshExpiresAt' in value &&
  typeof value.refreshExpiresAt === 'number' &&
  (!('email' in value) || typeof value.email === 'string') &&
  (!('name' in value) || typeof value.name === 'string');

export const createSessionStore = (args: {
  secret: string;
  cookieName: string;
  secureCookie: boolean;
  naturali: Naturali;
}) => {
  const key = deriveKey({ secret: args.secret });
  // A refresh token works once and presenting it again revokes the actor
  // token, so requests on this instance that carry the same refresh token
  // share one refresh, including requests sent before the rotated cookie
  // reached the browser.
  const refreshes = new Map<
    string,
    { result: ReturnType<Naturali['refresh']>; keepUntil: number }
  >();

  const clearCookie = () =>
    serializeCookie({
      name: args.cookieName,
      value: '',
      maxAgeSeconds: 0,
      secure: args.secureCookie,
    });

  const fromTokens = (tokens: Tokens, identity: Identity): StoredSession => {
    const now = Date.now();
    return {
      ...(identity.email ? { email: identity.email } : {}),
      ...(identity.name ? { name: identity.name } : {}),
      v: 1,
      actorId: tokens.actorId,
      accessToken: tokens.accessToken,
      accessExpiresAt: now + tokens.expiresIn * 1000,
      refreshToken: tokens.refreshToken,
      refreshExpiresAt: tokens.refreshExpiresAt ?? now + REFRESH_TOKEN_LIFETIME_MS,
    };
  };

  const sessionCookie = async (tokens: Tokens, identity: Identity): Promise<string> => {
    const session = fromTokens(tokens, identity);
    const value = await seal({ key: await key, value: session, context: args.cookieName });
    return serializeCookie({
      name: args.cookieName,
      value,
      maxAgeSeconds: (session.refreshExpiresAt - Date.now()) / 1000,
      secure: args.secureCookie,
    });
  };

  const refresh = (session: StoredSession) => {
    const now = Date.now();
    for (const [token, entry] of refreshes) {
      if (entry.keepUntil <= now) refreshes.delete(token);
    }
    const shared = refreshes.get(session.refreshToken);
    if (shared) return shared.result;
    const result = args.naturali.refresh({
      refreshToken: session.refreshToken,
      actorId: session.actorId,
    });
    refreshes.set(session.refreshToken, { result, keepUntil: now + SHARED_REFRESH_MS });
    return result;
  };

  const getSession = async (request: Request): Promise<SessionResult> => {
    const sealed = readCookie({ request, name: args.cookieName });
    if (!sealed) return { signedIn: false, setCookie: null };
    const stored = await unseal({ key: await key, sealed, context: args.cookieName });
    const now = Date.now();
    if (!isStoredSession(stored) || stored.refreshExpiresAt <= now) {
      return { signedIn: false, setCookie: clearCookie() };
    }
    const identity = { email: stored.email ?? null, name: stored.name ?? null };
    if (stored.accessExpiresAt - EXPIRY_SKEW_MS > now) {
      return {
        signedIn: true,
        actorId: stored.actorId,
        ...identity,
        accessToken: stored.accessToken,
        setCookie: null,
      };
    }
    const refreshed = await refresh(stored);
    if (!refreshed.ok) return { signedIn: false, setCookie: clearCookie() };
    return {
      signedIn: true,
      actorId: refreshed.value.actorId,
      ...identity,
      accessToken: refreshed.value.accessToken,
      setCookie: await sessionCookie(refreshed.value, identity),
    };
  };

  return { getSession, sessionCookie, clearCookie };
};
