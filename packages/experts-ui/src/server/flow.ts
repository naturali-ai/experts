import { readCookie, serializeCookie } from './cookie.js';
import { deriveKey, seal, unseal } from './crypto.js';

/**
 * A browser's round trip through naturali to a provider and back, started
 * for one person's actor: `id` names what it is for, such as a provider.
 */
export type Flow = { id: string; actorId: string; nonce: string; next: string; expiresAt: number };

// naturali's authorize URL expires after 10 minutes.
export const FLOW_TTL_SECONDS = 10 * 60;

const isFlow = (value: unknown): value is Flow =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'actorId' in value &&
  typeof value.actorId === 'string' &&
  'nonce' in value &&
  typeof value.nonce === 'string' &&
  'next' in value &&
  typeof value.next === 'string' &&
  'expiresAt' in value &&
  typeof value.expiresAt === 'number';

/** The sealed, httpOnly cookie that binds a flow to the browser that started it. */
export const createFlowCookie = (args: {
  secret: string;
  name: string;
  path: string;
  secureCookie: boolean;
}) => {
  const key = deriveKey({ secret: args.secret });
  const cookie = (value: string, maxAgeSeconds: number) =>
    serializeCookie({ name: args.name, value, maxAgeSeconds, secure: args.secureCookie, path: args.path });
  return {
    /** Starts a flow; answers the `Set-Cookie` value. */
    set: async (flow: Omit<Flow, 'expiresAt'>): Promise<string> => {
      const value: Flow = { ...flow, expiresAt: Date.now() + FLOW_TTL_SECONDS * 1000 };
      return cookie(await seal({ key: await key, value, context: args.name }), FLOW_TTL_SECONDS);
    },
    /** The browser's unexpired flow, or `null`. */
    read: async (request: Request): Promise<Flow | null> => {
      const sealed = readCookie({ request, name: args.name });
      if (!sealed) return null;
      const flow = await unseal({ key: await key, sealed, context: args.name });
      return isFlow(flow) && flow.expiresAt > Date.now() ? flow : null;
    },
    clear: () => cookie('', 0),
  };
};

export const redirect = (location: string, setCookies: string[]): Response => {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of setCookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
};

/** `next` on this origin with `param` set to `value`, as a path. */
export const returnTo = (origin: string, next: string, param: string, value: string): string => {
  const url = new URL(next, origin);
  url.searchParams.set(param, value);
  return `${url.pathname}${url.search}${url.hash}`;
};
