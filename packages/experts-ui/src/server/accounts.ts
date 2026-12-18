import type { AccountLinkError, AccountProviderView, LinkedAccountView } from '../shared/accounts.js';
import { readCookie, serializeCookie } from './cookie.js';
import { deriveKey, seal, unseal } from './crypto.js';
import { errorResponse, json } from './errors.js';
import type { IdentityRead, Naturali } from './naturali.js';
import { safeNext } from './oauthSignIn.js';
import type { Outcome, Refusal } from './sdk.js';
import type { SessionResult } from './session.js';

/**
 * An account at a provider the signed-in person links to their actor, through
 * an OAuth client of the project that declares `identity`, so the channel
 * addresses of that account speak as the person.
 */
export type AccountProvider = {
  /**
   * The `provider` of the OAuth client's `identity`, such as `discord`: the
   * prefix of the identity it links, `<provider>:<account id>`. Also the
   * route segment.
   */
  id: string;
  /** What the page calls it, such as `Discord`. */
  name: string;
  /** The OAuth client (`oac_…`) that reads the account. */
  oauthClientId: string;
  /**
   * The channel addresses of an account, bound to the person's actor while
   * the account is linked, such as `` (id) => [`discord:dm:${id}`] ``.
   */
  addresses?: (accountId: string) => string[];
};

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;
type Actor = { actorId: string; accessToken: string };

// naturali's authorize URL expires after 10 minutes.
const FLOW_TTL_SECONDS = 10 * 60;
const PROVIDER_ID = /^[a-z0-9][a-z0-9_-]{0,31}$/;
// A person links a handful of identities; past this many pages the list is cut.
const IDENTITY_PAGES_MAX = 5;

type Flow = { provider: string; actorId: string; nonce: string; next: string; expiresAt: number };

const isFlow = (value: unknown): value is Flow =>
  typeof value === 'object' &&
  value !== null &&
  'provider' in value &&
  typeof value.provider === 'string' &&
  'actorId' in value &&
  typeof value.actorId === 'string' &&
  'nonce' in value &&
  typeof value.nonce === 'string' &&
  'next' in value &&
  typeof value.next === 'string' &&
  'expiresAt' in value &&
  typeof value.expiresAt === 'number';

export const validateAccountProviders = (providers: AccountProvider[]): void => {
  const seen = new Set<string>();
  for (const provider of providers) {
    if (!PROVIDER_ID.test(provider.id) || seen.has(provider.id)) {
      throw new Error(
        `createExpertsHandler: account provider ids must be unique and match ${PROVIDER_ID}.`,
      );
    }
    if (!provider.name || !provider.oauthClientId) {
      throw new Error(
        `createExpertsHandler: account provider \`${provider.id}\` needs \`name\` and \`oauthClientId\`.`,
      );
    }
    seen.add(provider.id);
  }
};

const redirect = (location: string, setCookies: string[]): Response => {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of setCookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
};

const returnTo = (origin: string, next: string, param: string, value: string): string => {
  const url = new URL(next, origin);
  url.searchParams.set(param, value);
  return `${url.pathname}${url.search}${url.hash}`;
};

const unavailable = () =>
  errorResponse({
    status: 502,
    code: 'ACCOUNT_LINK_UNAVAILABLE',
    message: 'Linked accounts are unavailable right now.',
  });

const providerNotFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such account provider.' });

const logged = (refusal: Refusal, what: string) => {
  console.error(`experts-ui: ${what} (${refusal.status} ${refusal.code})`);
  return unavailable();
};

const accountIdOf = (provider: AccountProvider, identity: IdentityRead): string | null => {
  const prefix = `${provider.id}:`;
  return identity.identity.startsWith(prefix) ? identity.identity.slice(prefix.length) : null;
};

/**
 * `accounts` lists the providers and what the person linked;
 * `POST accounts/{provider}/link` answers where to send the browser, bound
 * to a flow cookie; naturali returns it to the callback, which binds the
 * account's addresses to the person's actor and goes back to `next` with
 * `account_linked` or `account_error`. `POST accounts/{provider}/unlink`
 * releases the addresses and unlinks the accounts. Every naturali call
 * carries the project key, always for the signed-in person's own actor.
 */
export const createAccountRoutes = (args: {
  providers: AccountProvider[];
  naturali: Naturali;
  secret: string;
  cookieName: string;
  secureCookie: boolean;
  basePath: string;
  /** Where the browser returns to; `null` for the origin of `request.url`. */
  publicOrigin: string | null;
  getSession: (request: Request) => Promise<SessionResult>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
  readJson: (request: Request) => Promise<Record<string, unknown> | Response>;
}) => {
  const key = deriveKey({ secret: args.secret });
  const flowCookie = `${args.cookieName}_link`;
  const flowPath = `${args.basePath}/accounts`;
  const byId = new Map(args.providers.map((provider) => [provider.id, provider]));
  const { naturali } = args;

  const clearFlow = () =>
    serializeCookie({
      name: flowCookie,
      value: '',
      maxAgeSeconds: 0,
      secure: args.secureCookie,
      path: flowPath,
    });

  const readIdentities = async (actorId: string): Promise<Outcome<IdentityRead[]>> => {
    const identities: IdentityRead[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < IDENTITY_PAGES_MAX; page += 1) {
      const read = await naturali.listIdentities({ actorId, cursor });
      if (!read.ok) return read;
      identities.push(...read.value.identities);
      cursor = read.value.nextCursor;
      if (!cursor) break;
    }
    return { ok: true, value: identities };
  };

  const linkedOf = (provider: AccountProvider, identities: IdentityRead[]): LinkedAccountView[] =>
    identities.flatMap((identity) => {
      const accountId = accountIdOf(provider, identity);
      return accountId ? [{ account_id: accountId, linked_at: identity.createdAt }] : [];
    });

  /**
   * Binds the account's addresses to the actor, leaving alone one already
   * bound to it. `false` when naturali refused one; the refusal is logged.
   */
  const bindAddresses = async (
    provider: AccountProvider,
    actorId: string,
    accountId: string,
  ): Promise<boolean> => {
    for (const identifier of provider.addresses?.(accountId) ?? []) {
      const found = await naturali.getAddressActor(identifier);
      if (found.ok && found.value.actorId === actorId) continue;
      if (!found.ok && found.refusal.status !== 404) {
        console.error(
          `experts-ui: a ${provider.id} address could not be read (${found.refusal.status} ${found.refusal.code})`,
        );
        return false;
      }
      const bound = await naturali.setAddressActor({ identifier, actorId });
      if (!bound.ok) {
        console.error(
          `experts-ui: a ${provider.id} address could not be bound (${bound.refusal.status} ${bound.refusal.code})`,
        );
        return false;
      }
    }
    return true;
  };

  // Releases only an address bound to this actor: another binding is not the person's.
  const releaseAddresses = async (
    provider: AccountProvider,
    actorId: string,
    accountId: string,
  ): Promise<Outcome<true>> => {
    for (const identifier of provider.addresses?.(accountId) ?? []) {
      const found = await naturali.getAddressActor(identifier);
      if (!found.ok) {
        if (found.refusal.status === 404) continue;
        return found;
      }
      if (found.value.actorId !== actorId) continue;
      const released = await naturali.setAddressActor({ identifier, actorId: null });
      if (!released.ok) return released;
    }
    return { ok: true, value: true };
  };

  const list: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const identities = await readIdentities(actor.actorId);
      if (!identities.ok) return logged(identities.refusal, 'the actor’s identities could not be listed');
      const accounts: AccountProviderView[] = args.providers.map((provider) => ({
        id: provider.id,
        name: provider.name,
        accounts: linkedOf(provider, identities.value),
      }));
      return json({ status: 200, body: { accounts } });
    });

  const start: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    return args.withActor(request, async (actor) => {
      const provider = byId.get(params.provider ?? '');
      if (!provider) return providerNotFound();
      const url = new URL(request.url);
      const next = safeNext(typeof body.next === 'string' ? body.next : null);
      const nonce = crypto.randomUUID();
      const returnUrl = new URL(
        `${flowPath}/${provider.id}/link/callback`,
        args.publicOrigin ?? url.origin,
      );
      returnUrl.searchParams.set('nonce', nonce);
      const started = await naturali.startAccountLink({
        oauthClientId: provider.oauthClientId,
        actorId: actor.actorId,
        returnUrl: returnUrl.toString(),
      });
      if (!started.ok) return logged(started.refusal, `naturali refused to start a ${provider.id} link`);
      const flow: Flow = {
        provider: provider.id,
        actorId: actor.actorId,
        nonce,
        next,
        expiresAt: Date.now() + FLOW_TTL_SECONDS * 1000,
      };
      const sealed = await seal({ key: await key, value: flow, context: flowCookie });
      return json({
        status: 200,
        body: { authorize_url: started.value },
        headers: {
          'Set-Cookie': serializeCookie({
            name: flowCookie,
            value: sealed,
            maxAgeSeconds: FLOW_TTL_SECONDS,
            secure: args.secureCookie,
            path: flowPath,
          }),
        },
      });
    });
  };

  const readFlow = async (request: Request): Promise<Flow | null> => {
    const sealed = readCookie({ request, name: flowCookie });
    if (!sealed) return null;
    const flow = await unseal({ key: await key, sealed, context: flowCookie });
    return isFlow(flow) && flow.expiresAt > Date.now() ? flow : null;
  };

  // naturali links the identity before it returns; this binds its addresses.
  const callback: Serve = async (request, params) => {
    const url = new URL(request.url);
    const flow = await readFlow(request);
    const back = (param: string, value: string, setCookies: string[] = []) =>
      redirect(returnTo(url.origin, flow?.next ?? '/', param, value), [clearFlow(), ...setCookies]);
    const fail = (code: AccountLinkError, setCookies?: string[]) =>
      back('account_error', code, setCookies);
    const provider = byId.get(params.provider ?? '');
    if (!flow || !provider || flow.provider !== provider.id) return fail('ACCOUNT_LINK_EXPIRED');
    if (url.searchParams.get('nonce') !== flow.nonce) return fail('ACCOUNT_LINK_EXPIRED');
    const session = await args.getSession(request);
    const kept = session.setCookie ? [session.setCookie] : [];
    if (!session.signedIn || session.actorId !== flow.actorId) {
      return fail('ACCOUNT_LINK_EXPIRED', kept);
    }
    const error = url.searchParams.get('error');
    if (error === 'IDENTITY_ALREADY_LINKED') return fail('ACCOUNT_IN_USE', kept);
    if (url.searchParams.get('status') !== 'connected') {
      if (error && error !== 'OAUTH_DENIED' && error !== 'access_denied') {
        console.error(`experts-ui: a ${provider.id} link failed (${error})`);
        return fail('ACCOUNT_LINK_UNAVAILABLE', kept);
      }
      return fail('ACCOUNT_LINK_DENIED', kept);
    }
    const identities = await readIdentities(flow.actorId);
    if (!identities.ok) {
      console.error(
        `experts-ui: the actor’s identities could not be listed (${identities.refusal.status} ${identities.refusal.code})`,
      );
      return fail('ACCOUNT_LINK_UNAVAILABLE', kept);
    }
    for (const account of linkedOf(provider, identities.value)) {
      if (!(await bindAddresses(provider, flow.actorId, account.account_id))) {
        return fail('ACCOUNT_LINK_UNAVAILABLE', kept);
      }
    }
    return back('account_linked', provider.id, kept);
  };

  const unlink: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    return args.withActor(request, async (actor) => {
      const provider = byId.get(params.provider ?? '');
      if (!provider) return providerNotFound();
      const identities = await readIdentities(actor.actorId);
      if (!identities.ok) return logged(identities.refusal, 'the actor’s identities could not be listed');
      const linked = identities.value.filter((identity) => accountIdOf(provider, identity));
      if (!linked.length) return json({ status: 204 });
      // An actor keeps one identity at least: the one the person signs in with.
      if (linked.length === identities.value.length) {
        return errorResponse({
          status: 409,
          code: 'ACCOUNT_SIGN_IN_ONLY',
          message: 'This account is how you sign in, so it cannot be unlinked.',
        });
      }
      for (const identity of linked) {
        const accountId = accountIdOf(provider, identity) ?? '';
        const released = await releaseAddresses(provider, actor.actorId, accountId);
        if (!released.ok) return logged(released.refusal, `a ${provider.id} address could not be released`);
        const unlinked = await naturali.unlinkIdentity({
          actorId: actor.actorId,
          identity: identity.identity,
        });
        if (!unlinked.ok && unlinked.refusal.status !== 404) {
          return logged(unlinked.refusal, `a ${provider.id} account could not be unlinked`);
        }
      }
      // The grant only read the account; nothing uses it once unlinked.
      const connections = await naturali.listConnections({
        actorId: actor.actorId,
        oauthClientId: provider.oauthClientId,
      });
      if (!connections.ok) {
        console.error(
          `experts-ui: the ${provider.id} connections could not be listed (${connections.refusal.status} ${connections.refusal.code})`,
        );
      } else {
        for (const id of connections.value) {
          const deleted = await naturali.deleteConnection(id);
          if (!deleted.ok && deleted.refusal.status !== 404) {
            console.error(
              `experts-ui: a ${provider.id} connection could not be deleted (${deleted.refusal.status} ${deleted.refusal.code})`,
            );
          }
        }
      }
      return json({ status: 204 });
    });
  };

  /**
   * After a sign-in through a provider that is also an account provider, binds
   * the account's addresses; a refusal is logged and the sign-in goes on.
   */
  const signedIn = async (providerId: string, actorId: string, accountId: string) => {
    const provider = byId.get(providerId);
    if (provider) await bindAddresses(provider, actorId, accountId);
  };

  return {
    signedIn,
    routes: {
      accounts: { GET: list },
      'accounts/:provider/link': { POST: start },
      'accounts/:provider/link/callback': { GET: callback },
      'accounts/:provider/unlink': { POST: unlink },
    } as Record<string, Partial<Record<string, Serve>>>,
  };
};
