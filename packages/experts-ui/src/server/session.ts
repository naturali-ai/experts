import type { Admits } from './allowedEmails.js';
import { readCookie, serializeCookie } from './cookie.js';
import { deriveKey, seal, unseal } from './crypto.js';
import type { Naturali, Tokens } from './naturali.js';
import { isRefusedRefresh, shareRefresh } from './refreshes.js';

/** An actor's tokens as the cookie keeps them. */
type StoredTokens = {
  actorId: string;
  accessToken: string;
  accessExpiresAt: number;
  refreshToken: string;
  refreshExpiresAt: number;
};

export type StoredSession = StoredTokens & {
  v: 1;
  /** The address the person signed in with. */
  email?: string;
  /** How a provider names the person, for one who signed in without an address. */
  name?: string;
  /** The active profile, another actor the person owns; absent, the person's own. */
  profile?: StoredTokens;
};

/** Who a sign-in or a profile selection opens the session as. */
export type SessionActors = { person: Tokens; profile: Tokens | null };

export type Identity = { email: string | null; name: string | null };

export type SessionResult =
  | {
      signedIn: true;
      /** The active profile's actor: the person's own, or one they own. */
      actorId: string;
      /** The signed-in person's own actor. */
      personActorId: string;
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

/**
 * Thrown by `getSession` when naturali did not answer a token refresh: the
 * person stays signed in. Send `setCookie` back when it is set.
 */
export class SessionUnavailableError extends Error {
  readonly setCookie: string | null;

  constructor(setCookie: string | null) {
    super('The session could not be refreshed: naturali did not answer.');
    this.name = 'SessionUnavailableError';
    this.setCookie = setCookie;
  }
}

type Fresh =
  | { kind: 'fresh'; tokens: StoredTokens; changed: boolean }
  | { kind: 'refused' }
  | { kind: 'unanswered' };

const REFRESH_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
// Refresh slightly early so a token does not expire on its way to naturali.
const EXPIRY_SKEW_MS = 30 * 1000;

const isStoredTokens = (value: unknown): value is StoredTokens =>
  typeof value === 'object' &&
  value !== null &&
  'actorId' in value &&
  typeof value.actorId === 'string' &&
  'accessToken' in value &&
  typeof value.accessToken === 'string' &&
  'accessExpiresAt' in value &&
  typeof value.accessExpiresAt === 'number' &&
  'refreshToken' in value &&
  typeof value.refreshToken === 'string' &&
  'refreshExpiresAt' in value &&
  typeof value.refreshExpiresAt === 'number';

const isStoredSession = (value: unknown): value is StoredSession =>
  isStoredTokens(value) &&
  'v' in value &&
  value.v === 1 &&
  (!('email' in value) || typeof value.email === 'string') &&
  (!('name' in value) || typeof value.name === 'string') &&
  (!('profile' in value) || isStoredTokens(value.profile));

export const createSessionStore = (args: {
  secret: string;
  cookieName: string;
  secureCookie: boolean;
  projectId: string;
  naturali: Naturali;
  /** Whether the cookie may hold an active profile; off, a stored one is ignored. */
  profiles: boolean;
  admits: Admits;
}) => {
  const key = deriveKey({ secret: args.secret });
  const clearCookie = () =>
    serializeCookie({
      name: args.cookieName,
      value: '',
      maxAgeSeconds: 0,
      secure: args.secureCookie,
    });

  const storedTokens = (tokens: Tokens): StoredTokens => {
    const now = Date.now();
    return {
      actorId: tokens.actorId,
      accessToken: tokens.accessToken,
      accessExpiresAt: now + tokens.expiresIn * 1000,
      refreshToken: tokens.refreshToken,
      refreshExpiresAt: tokens.refreshExpiresAt ?? now + REFRESH_TOKEN_LIFETIME_MS,
    };
  };

  const sealSession = async (session: StoredSession): Promise<string> => {
    const value = await seal({ key: await key, value: session, context: args.cookieName });
    const profileExpiry = session.profile?.refreshExpiresAt ?? Infinity;
    return serializeCookie({
      name: args.cookieName,
      value,
      maxAgeSeconds: (Math.min(session.refreshExpiresAt, profileExpiry) - Date.now()) / 1000,
      secure: args.secureCookie,
    });
  };

  const build = (
    person: StoredTokens,
    profile: StoredTokens | null,
    identity: Identity,
  ): StoredSession => ({
    ...(identity.email ? { email: identity.email } : {}),
    ...(identity.name ? { name: identity.name } : {}),
    v: 1,
    actorId: person.actorId,
    accessToken: person.accessToken,
    accessExpiresAt: person.accessExpiresAt,
    refreshToken: person.refreshToken,
    refreshExpiresAt: person.refreshExpiresAt,
    ...(profile && args.profiles ? { profile } : {}),
  });

  const sessionCookie = (actors: SessionActors, identity: Identity): Promise<string> =>
    sealSession(
      build(
        storedTokens(actors.person),
        actors.profile ? storedTokens(actors.profile) : null,
        identity,
      ),
    );

  const refresh = (tokens: StoredTokens) =>
    shareRefresh({
      scope: { secret: args.secret, cookieName: args.cookieName, projectId: args.projectId },
      actorId: tokens.actorId,
      refreshToken: tokens.refreshToken,
      run: () =>
        args.naturali.refresh({ refreshToken: tokens.refreshToken, actorId: tokens.actorId }),
    });

  // The tokens, refreshed when the access token expired.
  const fresh = async (tokens: StoredTokens, now: number): Promise<Fresh> => {
    if (tokens.refreshExpiresAt <= now) return { kind: 'refused' };
    if (tokens.accessExpiresAt - EXPIRY_SKEW_MS > now) {
      return { kind: 'fresh', tokens, changed: false };
    }
    const refreshed = await refresh(tokens);
    if (refreshed.ok) return { kind: 'fresh', tokens: storedTokens(refreshed.value), changed: true };
    return isRefusedRefresh(refreshed.refusal) ? { kind: 'refused' } : { kind: 'unanswered' };
  };

  type Loaded =
    | {
        signedIn: true;
        session: StoredSession;
        changed: boolean;
        /** Whose tokens this request refreshed, whose refresh token is then spent. */
        refreshed: { person: boolean; profile: boolean };
      }
    | { signedIn: false; setCookie: string | null };

  // Person and profile refresh each on their own; a refused profile falls back
  // to the person's own. An unanswered refresh throws with what did rotate
  // sealed, since a rotated refresh token works once.
  const load = async (request: Request): Promise<Loaded> => {
    const sealed = readCookie({ request, name: args.cookieName });
    if (!sealed) return { signedIn: false, setCookie: null };
    const stored = await unseal({ key: await key, sealed, context: args.cookieName });
    if (!isStoredSession(stored) || !args.admits(stored.email ?? null)) return { signedIn: false, setCookie: clearCookie() };
    const now = Date.now();
    const storedProfile = args.profiles ? (stored.profile ?? null) : null;
    const [person, profile] = await Promise.all([
      fresh(stored, now),
      storedProfile ? fresh(storedProfile, now) : Promise.resolve(null),
    ]);
    if (person.kind === 'refused') return { signedIn: false, setCookie: clearCookie() };
    const kept = (tokens: StoredTokens, result: Fresh): StoredTokens | null =>
      result.kind === 'fresh' ? result.tokens : result.kind === 'unanswered' ? tokens : null;
    const profileTokens = storedProfile && profile ? kept(storedProfile, profile) : null;
    const identity = { email: stored.email ?? null, name: stored.name ?? null };
    const session = build(person.kind === 'fresh' ? person.tokens : stored, profileTokens, identity);
    const changed =
      (person.kind === 'fresh' && person.changed) ||
      (profile?.kind === 'fresh' && profile.changed) ||
      (storedProfile !== null && profileTokens === null);
    if (person.kind === 'unanswered' || profile?.kind === 'unanswered') {
      throw new SessionUnavailableError(changed ? await sealSession(session) : null);
    }
    const refreshed = {
      person: person.kind === 'fresh' && person.changed,
      profile: profile?.kind === 'fresh' && profile.changed,
    };
    return { signedIn: true, session, changed, refreshed };
  };

  const resultOf = async (loaded: Loaded): Promise<SessionResult> => {
    if (!loaded.signedIn) return loaded;
    const { session } = loaded;
    const active = session.profile ?? session;
    return {
      signedIn: true,
      actorId: active.actorId,
      personActorId: session.actorId,
      email: session.email ?? null,
      name: session.name ?? null,
      accessToken: active.accessToken,
      setCookie: loaded.changed ? await sealSession(session) : null,
    };
  };

  const getSession = async (request: Request): Promise<SessionResult> => resultOf(await load(request));

  /**
   * The session, and what to do once naturali answered `401` to its access
   * token: refresh the active tokens once, unless this request already did. A
   * refused person is signed out; a refused profile falls back to the person.
   */
  const open = async (request: Request) => {
    const loaded = await load(request);
    const refuse = async (): Promise<{ signedIn: boolean; setCookie: string }> => {
      if (!loaded.signedIn) return { signedIn: false, setCookie: clearCookie() };
      const { session } = loaded;
      const retried = async (tokens: StoredTokens, spent: boolean): Promise<StoredTokens | null> => {
        if (spent) return null;
        const refreshed = await refresh(tokens);
        if (refreshed.ok) return storedTokens(refreshed.value);
        if (isRefusedRefresh(refreshed.refusal)) return null;
        throw new SessionUnavailableError(loaded.changed ? await sealSession(session) : null);
      };
      if (session.profile) {
        const profile = await retried(session.profile, loaded.refreshed.profile);
        const next: StoredSession = { ...session };
        delete next.profile;
        if (profile) next.profile = profile;
        return { signedIn: true, setCookie: await sealSession(next) };
      }
      const person = await retried(session, loaded.refreshed.person);
      if (!person) return { signedIn: false, setCookie: clearCookie() };
      return { signedIn: true, setCookie: await sealSession({ ...session, ...person }) };
    };
    return { session: await resultOf(loaded), refuse };
  };

  /**
   * The cookie with `profile` active, or the person's own actor with `null`;
   * `null` when nobody is signed in.
   */
  const selectProfile = async (
    request: Request,
    profile: Tokens | null,
  ): Promise<string | null> => {
    const loaded = await load(request);
    if (!loaded.signedIn) return null;
    const next: StoredSession = { ...loaded.session };
    delete next.profile;
    if (profile && args.profiles) next.profile = storedTokens(profile);
    return sealSession(next);
  };

  return { getSession, open, sessionCookie, selectProfile, clearCookie };
};
