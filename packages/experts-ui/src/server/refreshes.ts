import type { Naturali } from './naturali.js';
import type { Refusal } from './sdk.js';

type Refreshed = ReturnType<Naturali['refresh']>;

type SharedRefresh = { result: Refreshed; keepUntil: number };

export const SHARED_REFRESH_MS = 60 * 1000;
/** Past it the oldest leaves, though its token could then be spent again. */
export const MAX_SHARED_REFRESHES = 10_000;

/**
 * A refresh token works once and presenting it again revokes the actor token,
 * so requests in this process that carry the same one share one refresh,
 * including those sent before the rotated cookie reached the browser. Held
 * here and not in a handler: an app may build its handler again at any time.
 */
export const sharedRefreshes = new Map<string, SharedRefresh>();

/**
 * Whether naturali refused the refresh token itself, as opposed to not
 * answering: no response, a 5xx, a 408 or a 429.
 */
export const isRefusedRefresh = (refusal: Refusal): boolean =>
  refusal.status >= 400 && refusal.status < 500 && refusal.status !== 408 && refusal.status !== 429;

/** What tells one app's sessions from another's. */
export type RefreshScope = { secret: string; cookieName: string; projectId: string };

const keyOf = async (parts: string[]): Promise<string> => {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const forgetLater = (key: string, entry: SharedRefresh): void => {
  const timer: unknown = setTimeout(() => {
    if (sharedRefreshes.get(key) === entry) sharedRefreshes.delete(key);
  }, SHARED_REFRESH_MS);
  // In Node a pending timer would keep the process up.
  if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
    timer.unref();
  }
};

/** Runs `run`, or joins the refresh of the same token in the same scope. */
export const shareRefresh = async (args: {
  scope: RefreshScope;
  actorId: string;
  refreshToken: string;
  run: () => Refreshed;
}): Refreshed => {
  const { secret, cookieName, projectId } = args.scope;
  const key = await keyOf([secret, cookieName, projectId, args.actorId, args.refreshToken]);
  const now = Date.now();
  // Oldest first; a timer is late where the platform suspends the process.
  for (const [held, entry] of sharedRefreshes) {
    if (entry.keepUntil > now) break;
    sharedRefreshes.delete(held);
  }
  const shared = sharedRefreshes.get(key);
  if (shared) return shared.result;
  const result = args.run();
  if (sharedRefreshes.size >= MAX_SHARED_REFRESHES) {
    const [oldest] = sharedRefreshes.keys();
    if (oldest !== undefined) sharedRefreshes.delete(oldest);
  }
  const entry = { result, keepUntil: now + SHARED_REFRESH_MS };
  sharedRefreshes.set(key, entry);
  forgetLater(key, entry);
  // An unanswered refresh is not shared past its end, so the next request retries.
  void result.then((outcome) => {
    if (!outcome.ok && !isRefusedRefresh(outcome.refusal) && sharedRefreshes.get(key) === entry) {
      sharedRefreshes.delete(key);
    }
  });
  return result;
};
