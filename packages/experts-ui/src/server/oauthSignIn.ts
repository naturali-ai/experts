import { EMAIL_NOT_ALLOWED } from '../shared/signInCodes.js';
import type { Admits } from './allowedEmails.js';
import { readCookie, serializeCookie } from './cookie.js';
import { deriveKey, seal, unseal } from './crypto.js';
import type { ExpertIds, Naturali, OauthSignIn, SignInProfile } from './naturali.js';
import type { Identity, SessionActors } from './session.js';
import type { HeldActor } from './sessionActor.js';

/** A sign-in through an OAuth client of the project that declares `identity`. */
export type SignInProvider = {
  /** The route segment and the id the page names it by, such as `x`. */
  id: string;
  /** What the button says it continues with, such as `X`. */
  name: string;
  /** The OAuth client (`oauc_…`); naturali finds or creates the actor from its `identity`. */
  oauthClientId: string;
};

/** A person who just signed in, before the session cookie reaches the browser. */
export type SignInEvent = {
  actorId: string;
  /** Whether this sign-in created the actor. */
  created: boolean;
  /** `email`, or the provider's `id`. */
  method: string;
  email: string | null;
  /** The provider's account, for a provider sign-in. */
  profile: SignInProfile | null;
};

// naturali's authorize URL and sign-in code expire after 10 minutes.
const FLOW_TTL_SECONDS = 10 * 60;
const PROVIDER_ID = /^[a-z0-9-]{1,32}$/;

type Flow = { provider: string; nonce: string; next: string; expiresAt: number };

const isFlow = (value: unknown): value is Flow =>
  typeof value === 'object' &&
  value !== null &&
  'provider' in value &&
  typeof value.provider === 'string' &&
  'nonce' in value &&
  typeof value.nonce === 'string' &&
  'next' in value &&
  typeof value.next === 'string' &&
  'expiresAt' in value &&
  typeof value.expiresAt === 'number';

/** A same-site path only, so `next` cannot send a signed-in person elsewhere. */
export const safeNext = (next: string | null): string =>
  next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';

const redirect = (location: string, setCookies: string[]): Response => {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of setCookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
};

const withError = (origin: string, next: string, code: string): string => {
  const url = new URL(next, origin);
  url.searchParams.set('sign_in_error', code);
  return `${url.pathname}${url.search}${url.hash}`;
};

const nameOf = (profile: SignInProfile): string | null =>
  profile.username ? `@${profile.username}` : profile.name;

export const validateProviders = (providers: SignInProvider[]): void => {
  const seen = new Set<string>();
  for (const provider of providers) {
    if (!PROVIDER_ID.test(provider.id) || seen.has(provider.id)) {
      throw new Error(
        `createExpertsHandler: sign-in provider ids must be unique and match ${PROVIDER_ID}.`,
      );
    }
    if (!provider.name || !provider.oauthClientId) {
      throw new Error(
        `createExpertsHandler: sign-in provider \`${provider.id}\` needs \`name\` and \`oauthClientId\`.`,
      );
    }
    seen.add(provider.id);
  }
};

/**
 * `GET sign-in/oauth/{provider}?next=` sends the browser to the provider
 * through naturali; naturali redirects back to the callback, which opens the
 * session and returns to `next`. A refusal returns to `next` with
 * `sign_in_error`. A nonce in the return URL, bound to an encrypted cookie,
 * ties the return to the browser that started it.
 */
export const createOauthSignIn = (args: {
  providers: SignInProvider[];
  secret: string;
  cookieName: string;
  secureCookie: boolean;
  basePath: string;
  /** Where the browser returns to; `null` for the origin of `request.url`. */
  publicOrigin: string | null;
  audience: string;
  naturali: Naturali;
  expert: () => Promise<ExpertIds | null>;
  admits: Admits;
  sessionCookie: (actors: SessionActors, identity: Identity) => Promise<string>;
  /** Who the sign-in opens the session as; `null` refuses it. */
  land: (tokens: OauthSignIn) => Promise<SessionActors | null>;
  onSignIn: (event: SignInEvent) => Promise<void>;
  /** After the person signed in, before the session cookie is set. */
  signedIn?: (providerId: string, actor: HeldActor, accountId: string) => Promise<void>;
}) => {
  const key = deriveKey({ secret: args.secret });
  const flowCookie = `${args.cookieName}_oauth`;
  const flowPath = `${args.basePath}/sign-in/oauth`;
  const byId = new Map(args.providers.map((provider) => [provider.id, provider]));

  const clearFlow = () =>
    serializeCookie({
      name: flowCookie,
      value: '',
      maxAgeSeconds: 0,
      secure: args.secureCookie,
      path: flowPath,
    });

  const callbackPath = (provider: string) => `${flowPath}/${provider}/callback`;

  const start = async (request: Request, params: Record<string, string>): Promise<Response> => {
    const url = new URL(request.url);
    const next = safeNext(url.searchParams.get('next'));
    const provider = byId.get(params.provider ?? '');
    if (!provider) return redirect(withError(url.origin, next, 'SIGN_IN_UNAVAILABLE'), []);
    const nonce = crypto.randomUUID();
    const returnUrl = new URL(callbackPath(provider.id), args.publicOrigin ?? url.origin);
    returnUrl.searchParams.set('nonce', nonce);
    const started = await args.naturali.startOauthSignIn({
      oauthClientId: provider.oauthClientId,
      returnUrl: returnUrl.toString(),
    });
    if (!started.ok) {
      console.error(
        `experts-ui: naturali refused to start a ${provider.id} sign-in (${started.refusal.status} ${started.refusal.code})`,
      );
      return redirect(withError(url.origin, next, 'SIGN_IN_UNAVAILABLE'), []);
    }
    const flow: Flow = {
      provider: provider.id,
      nonce,
      next,
      expiresAt: Date.now() + FLOW_TTL_SECONDS * 1000,
    };
    const sealed = await seal({ key: await key, value: flow, context: flowCookie });
    return redirect(started.value, [
      serializeCookie({
        name: flowCookie,
        value: sealed,
        maxAgeSeconds: FLOW_TTL_SECONDS,
        secure: args.secureCookie,
        path: flowPath,
      }),
    ]);
  };

  const readFlow = async (request: Request): Promise<Flow | null> => {
    const sealed = readCookie({ request, name: flowCookie });
    if (!sealed) return null;
    const flow = await unseal({ key: await key, sealed, context: flowCookie });
    return isFlow(flow) && flow.expiresAt > Date.now() ? flow : null;
  };

  const callback = async (request: Request, params: Record<string, string>): Promise<Response> => {
    const url = new URL(request.url);
    const flow = await readFlow(request);
    const fail = (code: string) =>
      redirect(withError(url.origin, flow?.next ?? '/', code), [clearFlow()]);
    const provider = byId.get(params.provider ?? '');
    if (!flow || !provider || flow.provider !== provider.id) return fail('SIGN_IN_EXPIRED');
    if (url.searchParams.get('nonce') !== flow.nonce) return fail('SIGN_IN_EXPIRED');
    if (url.searchParams.get('error') === 'OAUTH_IDENTITY_FAILED') {
      return fail('OAUTH_IDENTITY_FAILED');
    }
    const signInCode = url.searchParams.get('sign_in_code');
    if (url.searchParams.get('status') !== 'connected' || !signInCode) return fail('OAUTH_DENIED');

    const ids = await args.expert();
    if (!ids) return fail('SIGN_IN_UNAVAILABLE');
    const verified = await args.naturali.verifyOauthSignIn({
      signInCode,
      audience: args.audience,
      policyIds: ids.actorPolicyIds,
    });
    if (!verified.ok) {
      console.error(
        `experts-ui: naturali refused a ${provider.id} sign-in (${verified.refusal.status} ${verified.refusal.code})`,
      );
      return fail('SIGN_IN_UNAVAILABLE');
    }
    if (!args.admits(verified.value.verifiedEmail)) return fail(EMAIL_NOT_ALLOWED);
    const { profile } = verified.value;
    const actors = await args.land(verified.value);
    if (!actors) return fail('SIGN_IN_UNAVAILABLE');
    try {
      await args.onSignIn({
        actorId: actors.person.actorId,
        created: verified.value.created && !actors.profile,
        method: provider.id,
        email: profile.email,
        profile,
      });
    } catch (error) {
      console.error(`experts-ui: onSignIn failed for a ${provider.id} sign-in`, error);
      return fail('SIGN_IN_UNAVAILABLE');
    }
    await args.signedIn?.(provider.id, verified.value, profile.id);
    const session = await args.sessionCookie(actors, {
      email: profile.email,
      name: nameOf(profile),
    });
    return redirect(flow.next, [clearFlow(), session]);
  };

  return {
    providers: args.providers.map(({ id, name }) => ({ id, name })),
    routes: {
      'sign-in/oauth/:provider': { GET: start },
      'sign-in/oauth/:provider/callback': { GET: callback },
    },
  };
};
