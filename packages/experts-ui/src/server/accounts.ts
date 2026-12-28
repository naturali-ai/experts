import {
  CODE_LIMIT,
  type AccountCodeView,
  type AccountLinkError,
  type AccountProviderView,
  type LinkedAccountView,
} from '../shared/accounts.js';
import type { RequestChannelCode } from './channelCodes.js';
import { errorResponse, json } from './errors.js';
import { createFlowCookie, redirect, returnTo } from './flow.js';
import type { ActorAddressRead, IdentityRead, Naturali } from './naturali.js';
import { safeNext } from './oauthSignIn.js';
import type { Outcome, Refusal } from './sdk.js';
import type { SessionResult } from './session.js';

/**
 * An account at a provider the signed-in person links to their actor, through
 * an OAuth client of the project that declares `identity`, so the channel
 * addresses of that account speak as the person.
 */
export type OauthAccountProvider = {
  /**
   * The `provider` of the OAuth client's `identity`, such as `discord`: the
   * prefix of the identity it links, `<provider>:<account id>`. Also the
   * route segment.
   */
  id: string;
  /** What the page calls it, such as `Discord`. */
  name: string;
  /** The OAuth client (`oauc_…`) that reads the account. */
  oauthClientId: string;
  /**
   * The channel addresses of an account, bound to the person's actor while
   * the account is linked, such as `` (id) => [`discord:dm:${id}`] ``.
   */
  addresses?: (accountId: string) => string[];
  channelId?: undefined;
};

/**
 * A chat the signed-in person links to their actor by sending a code from it,
 * on a channel of any kind.
 */
export type ChatAccountProvider = {
  /** The channel's kind, such as `whatsapp`: how its addresses start. Also the route segment. */
  id: string;
  /** What the page calls it, such as `WhatsApp`. */
  name: string;
  /** The channel (`chan_…`) the person writes to. */
  channelId: string;
  /**
   * How the person finds the channel there, such as `@acme`. The page says it
   * for a kind with no link that opens the chat, such as X.
   */
  contact?: string;
  oauthClientId?: undefined;
};

/**
 * An account the signed-in person links to their actor, by OAuth or by a code
 * sent from a chat. Each `id` is listed once, so an account links one way.
 */
export type AccountProvider = OauthAccountProvider | ChatAccountProvider;

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;
type Actor = { actorId: string; accessToken: string; personActorId: string };

const PROVIDER_ID = /^[a-z0-9][a-z0-9_-]{0,31}$/;
// A person links a handful of identities; past this many pages the list is cut.
const IDENTITY_PAGES_MAX = 5;
// A BCP 47 tag, such as `pt-BR`.
const LANGUAGE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/;

const isChat = (provider: AccountProvider): provider is ChatAccountProvider =>
  provider.channelId !== undefined;
const isOauth = (provider: AccountProvider): provider is OauthAccountProvider => !isChat(provider);

export const validateAccountProviders = (providers: AccountProvider[]): void => {
  const seen = new Set<string>();
  for (const provider of providers) {
    if (!PROVIDER_ID.test(provider.id) || seen.has(provider.id)) {
      throw new Error(
        `createExpertsHandler: account provider ids must be unique and match ${PROVIDER_ID}.`,
      );
    }
    if (!provider.name || !provider.oauthClientId === !provider.channelId) {
      throw new Error(
        `createExpertsHandler: account provider \`${provider.id}\` needs \`name\` and one of \`oauthClientId\` and \`channelId\`.`,
      );
    }
    seen.add(provider.id);
  }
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

const accountIdOf = (provider: OauthAccountProvider, identity: IdentityRead): string | null => {
  const prefix = `${provider.id}:`;
  return identity.identity.startsWith(prefix) ? identity.identity.slice(prefix.length) : null;
};

/**
 * `accounts` lists the providers, what the person linked and the scopes
 * their connection lacks; `POST accounts/{provider}/link` answers where to
 * send the browser, bound to a flow cookie; naturali returns it to the
 * callback, which binds the account's addresses to the person's actor and
 * goes back to `next` with `account_linked` or `account_error`. Linking a
 * linked account again re-authorizes its connection with the client's
 * scopes. `POST accounts/{provider}/unlink` releases the addresses and
 * unlinks the accounts, a profile's only one too: its owner signs in as
 * their own actor. `POST accounts/{provider}/code` answers a code that links
 * the chat it is sent from; the chat confirms and naturali binds it. That call
 * carries the person's own token, every other one the project key, always for
 * the session's active actor.
 */
export const createAccountRoutes = (args: {
  providers: AccountProvider[];
  naturali: Naturali;
  requestCode: RequestChannelCode;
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
  const flowPath = `${args.basePath}/accounts`;
  const flows = createFlowCookie({
    secret: args.secret,
    name: `${args.cookieName}_link`,
    path: flowPath,
    secureCookie: args.secureCookie,
  });
  const byId = new Map(args.providers.filter(isOauth).map((provider) => [provider.id, provider]));
  const chatsById = new Map(args.providers.filter(isChat).map((provider) => [provider.id, provider]));
  const { naturali } = args;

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

  const linkedOf = (provider: OauthAccountProvider, identities: IdentityRead[]): LinkedAccountView[] =>
    identities.flatMap((identity) => {
      const accountId = accountIdOf(provider, identity);
      return accountId ? [{ account_id: accountId, name: null, linked_at: identity.createdAt }] : [];
    });

  /**
   * Whether an address naturali answers bound to `boundId` is bound to the
   * actor the session holds as `actorId`. A joined actor's id leads to the one
   * it was joined into, which naturali answers in its place.
   */
  const boundTo = async (boundId: string | null, actorId: string): Promise<Outcome<boolean>> => {
    if (boundId === null) return { ok: true, value: false };
    if (boundId === actorId) return { ok: true, value: true };
    const read = await naturali.getActor(actorId);
    return read.ok ? { ok: true, value: read.value.id === boundId } : read;
  };

  /** The addresses bound to the person's actor: another's is never theirs to see or release. */
  const readAddresses = async (actorId: string): Promise<Outcome<ActorAddressRead[]>> => {
    const read = await naturali.listActorAddresses(actorId);
    if (!read.ok) return read;
    if (read.value.every((address) => address.actorId === actorId)) return read;
    const actor = await naturali.getActor(actorId);
    if (!actor.ok) return actor;
    const mine = (address: ActorAddressRead) =>
      address.actorId === actorId || address.actorId === actor.value.id;
    return { ok: true, value: read.value.filter(mine) };
  };

  const bindAddress = async (identifier: string, actorId: string): Promise<Outcome<true>> => {
    const found = await naturali.findAddress(identifier);
    if (!found.ok) return found;
    let { address } = found.value;
    if (!address) {
      // Someone's first message may have created it since: its actor says.
      const created = await naturali.createAddress({ identifier, actorId });
      if (!created.ok) return created;
      address = created.value;
    }
    const bound = await boundTo(address.actorId, actorId);
    if (!bound.ok) return bound;
    if (bound.value) return { ok: true, value: true };
    return naturali.setAddressActor({ addressId: address.id, actorId });
  };

  /**
   * Binds the account's addresses to the actor, leaving alone one already
   * bound to it. `false` when naturali refused one; the refusal is logged.
   */
  const bindAddresses = async (
    provider: OauthAccountProvider,
    actorId: string,
    accountId: string,
  ): Promise<boolean> => {
    for (const identifier of provider.addresses?.(accountId) ?? []) {
      const bound = await bindAddress(identifier, actorId);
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
    provider: OauthAccountProvider,
    actorId: string,
    accountId: string,
  ): Promise<Outcome<true>> => {
    for (const identifier of provider.addresses?.(accountId) ?? []) {
      const found = await naturali.findAddress(identifier);
      if (!found.ok) return found;
      const { address } = found.value;
      if (!address) continue;
      const bound = await boundTo(address.actorId, actorId);
      if (!bound.ok) return bound;
      if (!bound.value) continue;
      const released = await naturali.setAddressActor({ addressId: address.id, actorId: null });
      if (!released.ok) return released;
    }
    return { ok: true, value: true };
  };

  // The client's scopes are read on every list: an app widens them without telling the handler.
  const missingScopes = async (
    provider: OauthAccountProvider,
    actorId: string,
  ): Promise<Outcome<string[]>> => {
    const requested = await naturali.getClientScopes(provider.oauthClientId);
    if (!requested.ok) return requested;
    const connections = await naturali.listConnections({
      actorId,
      oauthClientId: provider.oauthClientId,
    });
    if (!connections.ok) return connections;
    const missing = new Set<string>();
    for (const connection of connections.value) {
      for (const scope of requested.value) {
        if (!connection.scopes.includes(scope)) missing.add(scope);
      }
    }
    return { ok: true, value: [...missing] };
  };

  const oauthView = async (
    provider: OauthAccountProvider,
    actorId: string,
    identities: IdentityRead[],
  ): Promise<Outcome<AccountProviderView>> => {
    const linked = linkedOf(provider, identities);
    const missing = linked.length ? await missingScopes(provider, actorId) : null;
    if (missing && !missing.ok) return missing;
    return {
      ok: true,
      value: {
        id: provider.id,
        name: provider.name,
        method: 'oauth',
        contact: null,
        accounts: linked,
        missing_scopes: missing?.value ?? [],
      },
    };
  };

  const chatView = (
    provider: ChatAccountProvider,
    addresses: ActorAddressRead[],
  ): AccountProviderView => ({
    id: provider.id,
    name: provider.name,
    method: 'chat',
    contact: provider.contact ?? null,
    accounts: addresses
      .filter((address) => address.kind === provider.id)
      .map((address) => ({ account_id: address.place, name: address.name, linked_at: null })),
    missing_scopes: [],
  });

  const list: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const [identities, addresses] = await Promise.all([
        byId.size ? readIdentities(actor.actorId) : null,
        chatsById.size ? readAddresses(actor.actorId) : null,
      ]);
      if (identities && !identities.ok) {
        return logged(identities.refusal, 'the actor’s identities could not be listed');
      }
      if (addresses && !addresses.ok) {
        return logged(addresses.refusal, 'the actor’s addresses could not be listed');
      }
      const accounts: AccountProviderView[] = [];
      for (const provider of args.providers) {
        if (isChat(provider)) {
          accounts.push(chatView(provider, addresses?.value ?? []));
          continue;
        }
        const view = await oauthView(provider, actor.actorId, identities?.value ?? []);
        if (!view.ok) return logged(view.refusal, `the ${provider.id} connection could not be read`);
        accounts.push(view.value);
      }
      return json({ status: 200, body: { accounts } });
    });

  const code: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const { language, bring_cases: bringCases } = body;
    if (language !== undefined && (typeof language !== 'string' || !LANGUAGE.test(language))) {
      return errorResponse({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: '`language` must be a language tag such as `pt-BR`.',
      });
    }
    // Refused, never guessed: `false` deletes the chat's cases.
    if (bringCases !== undefined && typeof bringCases !== 'boolean') {
      return errorResponse({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: '`bring_cases` must be a boolean.',
      });
    }
    return args.withActor(request, async (actor) => {
      const provider = chatsById.get(params.provider ?? '');
      if (!provider) return providerNotFound();
      const issued = await args.requestCode({
        accessToken: actor.accessToken,
        channelId: provider.channelId,
        language: language ?? null,
        bringCases: bringCases ?? null,
      });
      if (!issued.ok) {
        const { refusal } = issued;
        if (refusal.code === CODE_LIMIT) {
          return errorResponse({ status: refusal.status, code: refusal.code, message: refusal.message });
        }
        return logged(refusal, `naturali refused a ${provider.id} link code`);
      }
      const { expiresAt, ...value } = issued.value;
      // Seconds, not a time: the browser's clock may be wrong.
      const expiresIn = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
      return json({
        status: 201,
        body: { ...value, expires_in: expiresIn } satisfies AccountCodeView,
      });
    });
  };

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
      return json({
        status: 200,
        body: { authorize_url: started.value },
        headers: {
          'Set-Cookie': await flows.set({ id: provider.id, actorId: actor.actorId, nonce, next }),
        },
      });
    });
  };

  // naturali links the identity before it returns; this binds its addresses.
  const callback: Serve = async (request, params) => {
    const url = new URL(request.url);
    const flow = await flows.read(request);
    const back = (param: string, value: string, setCookies: string[] = []) =>
      redirect(returnTo(url.origin, flow?.next ?? '/', param, value), [flows.clear(), ...setCookies]);
    const fail = (code: AccountLinkError, setCookies?: string[]) =>
      back('account_error', code, setCookies);
    const provider = byId.get(params.provider ?? '');
    if (!flow || !provider || flow.id !== provider.id) return fail('ACCOUNT_LINK_EXPIRED');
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

  const unlinkChats = async (provider: ChatAccountProvider, actorId: string): Promise<Response> => {
    const addresses = await readAddresses(actorId);
    if (!addresses.ok) {
      return logged(addresses.refusal, 'the actor’s addresses could not be listed');
    }
    for (const address of addresses.value.filter((item) => item.kind === provider.id)) {
      const released = await naturali.setAddressActor({ addressId: address.id, actorId: null });
      if (!released.ok && released.refusal.status !== 404) {
        return logged(released.refusal, `a ${provider.id} address could not be released`);
      }
    }
    return json({ status: 204 });
  };

  const unlink: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    return args.withActor(request, async (actor) => {
      const chat = chatsById.get(params.provider ?? '');
      if (chat) return unlinkChats(chat, actor.actorId);
      const provider = byId.get(params.provider ?? '');
      if (!provider) return providerNotFound();
      const identities = await readIdentities(actor.actorId);
      if (!identities.ok) return logged(identities.refusal, 'the actor’s identities could not be listed');
      const linked = identities.value.filter((identity) => accountIdOf(provider, identity));
      if (!linked.length) return json({ status: 204 });
      const leavesNone = linked.length === identities.value.length;
      // The person's own actor keeps one identity at least: the one they sign in with.
      if (leavesNone && actor.actorId === actor.personActorId) {
        return errorResponse({
          status: 409,
          code: 'ACCOUNT_SIGN_IN_ONLY',
          message: 'This account is how you sign in, so it cannot be unlinked.',
        });
      }
      for (const [index, identity] of linked.entries()) {
        const accountId = accountIdOf(provider, identity) ?? '';
        const released = await releaseAddresses(provider, actor.actorId, accountId);
        if (!released.ok) return logged(released.refusal, `a ${provider.id} address could not be released`);
        const unlinked = await naturali.unlinkIdentity({
          actorId: actor.actorId,
          identity: identity.identity,
          last: leavesNone && index === linked.length - 1,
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
        for (const connection of connections.value) {
          const deleted = await naturali.deleteConnection(connection.id);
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
      'accounts/:provider/code': { POST: code },
      'accounts/:provider/unlink': { POST: unlink },
    } as Record<string, Partial<Record<string, Serve>>>,
  };
};
