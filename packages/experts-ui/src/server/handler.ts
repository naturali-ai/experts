import { EMAIL_NOT_ALLOWED, PERSON_FACING_SIGN_IN_CODES } from '../shared/signInCodes.js';
import { createAccountRoutes, validateAccountProviders, type AccountProvider } from './accounts.js';
import { createChannelCodes } from './channelCodes.js';
import { createApprovals, type ApprovalsConfig } from './approvals.js';
import { createAdmits } from './allowedEmails.js';
import { createCases } from './cases.js';
import { createServiceRoutes, validateServiceProviders, type ServiceProvider } from './services.js';
import { createToolRoutes, validateTools, type ExpertTool } from './tools.js';
import { createClients, type NaturaliFetch } from './client.js';
import { createChat, type ChatSession, type IdempotencyKey } from './chat.js';
import { prefixDemands } from './cookie.js';
import { createCitationNames } from './citations.js';
import {
  createCreditRoutes,
  createWelcome,
  readCreditsPath,
  readWelcome,
  type CreditsConfig,
} from './credits.js';
import { createGroupRoutes, type GroupMemberAddedEvent } from './groups.js';
import { MIN_SECRET_LENGTH } from './crypto.js';
import { errorResponse, json, relayRefusal } from './errors.js';
import { readJson } from './readJson.js';
import { createDataRoutes } from './dataRoutes.js';
import { createConsent } from './consent.js';
import { createMcpRoutes } from './mcpRoutes.js';
import { createMint } from './mint.js';
import { createNaturali, type ExpertIds } from './naturali.js';
import {
  createOauthSignIn,
  validateProviders,
  type SignInEvent,
  type SignInProvider,
} from './oauthSignIn.js';
import type { Outcome, Refusal } from './sdk.js';
import { createReadOwnActor, type HeldActor } from './sessionActor.js';
import { createSessionStore, SessionUnavailableError, type SessionResult } from './session.js';
import { eventStream, relayTurn, type ChatStreamEvent } from './stream.js';
import type { ApprovalModeId } from '../shared/approvals.js';
import {
  createProfiles,
  validateProfiles,
  type ProfileCreatedEvent,
  type ProfilesConfig,
} from './profiles.js';

const NATURALI_API_AUDIENCE = 'https://api.naturali.ai';

export type ExpertsConfig = {
  /** The project API key (`nat_sk_…`). Used only for sign-in and refresh. */
  apiKey: string;
  /** The naturali project the people sign in to (`proj_…`). */
  projectId: string;
  /** At least 32 characters; encrypts the session cookie. */
  sessionSecret: string;
  /**
   * The Expert people talk to (`exp_…`). Its generated agent answers the chat;
   * its generated actor policy is the grant of a person's access token, beside
   * `approvals.policyId`.
   */
  expertId: string;
  /** Where the handler is mounted. Default `/api/experts`. */
  basePath?: string;
  /**
   * The origin people reach the app at, such as `https://app.example.com`:
   * a provider sign-in and a checkout return the browser there. Set it when the server sits
   * behind a proxy or `request.url` does not carry the public host. Default:
   * the origin of `request.url`.
   */
  publicUrl?: string;
  /**
   * The `aud` of the actor's access tokens: the API they are presented to.
   * Default `https://api.naturali.ai`, the only audience it accepts them for.
   */
  audience?: string;
  /**
   * The session cookie's name, and the start of every other one's. Default
   * `experts_session`. A `__Host-` name, which needs https and `secureCookie`,
   * keeps sibling subdomains from setting them.
   */
  cookieName?: string;
  /** Mark the cookie `Secure`. Default `true`. */
  secureCookie?: boolean;
  /** How people sign in. Default: by a code emailed to them, and no provider. */
  signIn?: {
    /** Sign-in by an emailed code. Default `true`. */
    email?: boolean;
    /** One button each, through an OAuth client of the project declaring `identity`. */
    providers?: SignInProvider[];
    /**
     * The only addresses that may sign in, whatever their case; an empty list
     * admits nobody. A provider must say it verified the account's address.
     * Default: anyone.
     */
    allowedEmails?: string[];
  };
  /**
   * Runs after every sign-in, before the session cookie is set: what the app
   * keeps for the person. A throw refuses the sign-in.
   */
  onSignIn?: (event: SignInEvent) => Promise<void>;
  /**
   * Accounts a signed-in person links to their actor, so their chats with the
   * Expert's channels speak as them: by OAuth at a provider, such as Discord,
   * or by a code sent from the chat, such as WhatsApp and X. Default: none.
   */
  accounts?: AccountProvider[];
  /**
   * Services a signed-in person connects their account at, each through an
   * OAuth client of the project without `identity`, so the Expert's tools
   * that use the client reach the service as them. Default: none.
   */
  services?: ServiceProvider[];
  /**
   * Tools of the project the app's screens call with `useTool`. Every
   * signed-in person can call each, with any input its schema accepts; a tool
   * it does not list is `404`. Default: none.
   */
  tools?: ExpertTool[];
  /**
   * What each actor gets once, and where the app sells credits, when the
   * Expert names a credits ledger. Default: no welcome credits.
   */
  credits?: CreditsConfig;
  /**
   * Runs when a person deletes their account, before naturali deletes their
   * actor and everything that belongs to it: erase what the app keeps for
   * them outside naturali. A throw refuses the deletion.
   */
  onDeleteAccount?: (event: DeleteAccountEvent) => Promise<void>;
  /**
   * Lets a signed-in person own more actors of the project, their
   * profiles, and work as one at a time. Default: off, one actor a person.
   */
  profiles?: ProfilesConfig;
  /**
   * Runs after a profile actor is created and tagged as the person's, before
   * the browser hears of it: what the app provisions per actor. A throw
   * deletes the actor and refuses the creation.
   */
  onProfileCreated?: (event: ProfileCreatedEvent) => Promise<void>;
  /**
   * Lets a signed-in person act in one of the project's actor groups they are
   * in, and an admin of a group manage its members. Default: off.
   */
  groups?: boolean;
  /**
   * Runs after a group's admin added a member by email: send them the app's
   * own notice. A throw keeps the member and tells the admin none was sent.
   */
  onGroupMemberAdded?: (event: GroupMemberAddedEvent) => Promise<void>;
  /**
   * Lets each person choose how the Expert asks before it changes something:
   * never, or by a click. A guardrail of the project
   * holds the actions. Default: off.
   */
  approvals?: ApprovalsConfig;
  /**
   * Sends every request the handler makes to naturali, whether it carries the
   * project key or a person's access token. A server that reaches naturali
   * another way rewrites the request here. Default: the global `fetch`.
   */
  fetch?: NaturaliFetch;
};

export type DeleteAccountEvent = { actorId: string };

export type Actor = {
  /** The active profile's actor; the person's own without profiles. */
  actorId: string;
  accessToken: string;
  /** The signed-in person's own actor. */
  personActorId: string;
  /** The access token of `personActorId`; `accessToken` is the active actor's. */
  personAccessToken: string;
  /** The actor group the call acts in; `null` for none. */
  groupId: string | null;
};

// Refusals a person can act on reach the browser with naturali's code; any
// other refusal concerns the server's configuration and is not the browser's.
const PERSON_FACING_CODES: ReadonlySet<string> = new Set(PERSON_FACING_SIGN_IN_CODES);
// Only the fields the person typed; a refused `audience` or `policy_ids` is
// the server's.
const PERSON_FIELDS = new Set(['email', 'code']);

const isPersonFacing = (refusal: Refusal): boolean =>
  PERSON_FACING_CODES.has(refusal.code) ||
  (refusal.code === 'VALIDATION_FAILED' &&
    refusal.field !== undefined &&
    PERSON_FIELDS.has(refusal.field));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const unauthenticated = () =>
  errorResponse({ status: 401, code: 'UNAUTHENTICATED', message: 'Sign in first.' });

const signInUnavailable = () =>
  errorResponse({
    status: 502,
    code: 'SIGN_IN_UNAVAILABLE',
    message: 'Sign-in is unavailable right now.',
  });

const emailNotAllowed = () =>
  errorResponse({
    status: 403,
    code: EMAIL_NOT_ALLOWED,
    message: 'This address may not sign in.',
  });

const expertUnavailable = () =>
  errorResponse({
    status: 502,
    code: 'EXPERT_UNAVAILABLE',
    message: 'The Expert is unavailable right now.',
  });

const relay = (refusal: Refusal): Response => {
  if (isPersonFacing(refusal)) {
    return relayRefusal(refusal);
  }
  console.error(`experts-ui: naturali refused a sign-in call (${refusal.status} ${refusal.code})`);
  return signInUnavailable();
};

const withCookie = (response: Response, setCookie: string | null): Response => {
  if (!setCookie) return response;
  const copy = new Response(response.body, response);
  copy.headers.append('Set-Cookie', setCookie);
  return copy;
};

// Seconds a browser waits before asking again after naturali did not answer a refresh.
const SESSION_RETRY_AFTER_SECONDS = 5;

const sessionUnavailable = (error: SessionUnavailableError): Response =>
  withCookie(
    errorResponse({
      status: 503,
      code: 'SESSION_UNAVAILABLE',
      message: 'Your session could not be checked right now. Try again shortly.',
      headers: { 'Retry-After': String(SESSION_RETRY_AFTER_SECONDS) },
    }),
    error.setCookie,
  );

// Every write must be JSON: a cross-site form post then fails its CORS preflight.
const isJson = (request: Request): boolean =>
  request.headers.get('content-type')?.toLowerCase().startsWith('application/json') === true;

const notJson = () =>
  errorResponse({
    status: 415,
    code: 'UNSUPPORTED_MEDIA_TYPE',
    message: 'Send the body as application/json.',
  });

const readEmail = (body: Record<string, unknown>): string | null => {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  return EMAIL.test(email) ? email : null;
};

// naturali answers for the person's own request, so its refusal is relayed.
const relayChat = (refusal: Refusal): Response =>
  relayRefusal(refusal);

// Every route parameter is a naturali id.
const ROUTE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const SESSION_NAME_MAX = 80;
const CURSOR_MAX = 512;
// Visible ASCII, up to naturali's own limit.
const IDEMPOTENCY_KEY = /^[\x21-\x7e]{1,255}$/;

// The fields the browser reads; the agent and the conversation stay server-side.
const sessionBody = (session: ChatSession) => ({
  id: session.id,
  name: session.name,
  status: session.status,
  created_at: session.createdAt,
  last_activity_at: session.lastActivityAt,
});

const readSessionName = (body: Record<string, unknown>): string | null => {
  const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : '';
  if (!name) return null;
  return name.length > SESSION_NAME_MAX ? `${name.slice(0, SESSION_NAME_MAX - 1)}…` : name;
};

const readKey = (body: Record<string, unknown>, field: string): IdempotencyKey | Response => {
  const key = body[field];
  if (key === undefined || (typeof key === 'string' && IDEMPOTENCY_KEY.test(key))) return key;
  return invalid(`\`${field}\` must be 1 to 255 visible ASCII characters.`);
};

const sessionNotFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such session.' });

const notFound = () => errorResponse({ status: 404, code: 'NOT_FOUND', message: 'No such route.' });

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;

// An explicit setting, never a request header: a request must not choose
// where a sign-in code is sent.
const readOrigin = (publicUrl: string): string => {
  let url: URL | null = null;
  try {
    url = new URL(publicUrl);
  } catch {
    // Falls through to the refusal below.
  }
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    throw new Error('createExpertsHandler: `publicUrl` must be an absolute http(s) URL.');
  }
  return url.origin;
};

const deletionUnavailable = () =>
  errorResponse({
    status: 502,
    code: 'ACCOUNT_DELETION_UNAVAILABLE',
    message: 'Your account could not be deleted right now.',
  });

const cancelPlanFirst = () =>
  errorResponse({
    status: 409,
    code: 'SUBSCRIPTION_ACTIVE',
    message: 'Cancel your plan first, then delete your account.',
  });

const invalid = (message: string) =>
  errorResponse({ status: 400, code: 'VALIDATION_FAILED', message });

export const createExpertsHandler = (config: ExpertsConfig) => {
  for (const name of ['apiKey', 'projectId', 'sessionSecret', 'expertId'] as const) {
    if (!config[name]) throw new Error(`createExpertsHandler: \`${name}\` is required.`);
  }
  if (config.sessionSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `createExpertsHandler: \`sessionSecret\` must be at least ${MIN_SECRET_LENGTH} characters.`,
    );
  }
  const basePath = (config.basePath ?? '/api/experts').replace(/\/+$/, '');
  const publicOrigin = config.publicUrl === undefined ? null : readOrigin(config.publicUrl);
  const emailSignIn = config.signIn?.email ?? true;
  const providers = config.signIn?.providers ?? [];
  validateProviders(providers);
  const admits = createAdmits(config.signIn?.allowedEmails);
  const accountProviders = config.accounts ?? [];
  validateAccountProviders(accountProviders);
  const serviceProviders = config.services ?? [];
  validateServiceProviders(serviceProviders);
  const tools = config.tools ?? [];
  validateTools(tools);
  if (!emailSignIn && providers.length === 0) {
    throw new Error('createExpertsHandler: `signIn` must allow email or name a provider.');
  }
  const audience = config.audience ?? NATURALI_API_AUDIENCE;
  const cookieName = config.cookieName ?? 'experts_session';
  const secureCookie = config.secureCookie ?? true;
  if (!secureCookie && prefixDemands(cookieName).secure) {
    throw new Error(
      'createExpertsHandler: a `cookieName` starting with `__Host-` or `__Secure-` needs `secureCookie`.',
    );
  }
  const onSignIn = config.onSignIn ?? (async () => {});
  const onDeleteAccount = config.onDeleteAccount ?? (async () => {});
  const creditsPath = readCreditsPath(config.credits);
  const welcome = readWelcome(config.credits);
  const profilesMax = validateProfiles(config.profiles);
  const { clientFor, watchToken } = createClients(config.fetch);
  const naturali = createNaturali({
    apiKey: config.apiKey,
    projectId: config.projectId,
    clientFor,
  });
  const readOwn = createReadOwnActor({ clientFor, projectId: config.projectId });
  const sessions = createSessionStore({
    secret: config.sessionSecret,
    cookieName,
    secureCookie,
    projectId: config.projectId,
    naturali,
    profiles: profilesMax !== null,
    groups: config.groups === true,
    admits,
  });

  const actorPolicyIds = config.approvals ? [config.approvals.policyId] : [];

  // Read once per process; a failed read is not kept, so the next request retries.
  let expertIds: Promise<ExpertIds | null> | null = null;
  const expert = (): Promise<ExpertIds | null> => {
    expertIds ??= naturali.getExpert(config.expertId).then((read) => {
      if (read.ok) {
        return {
          ...read.value,
          actorPolicyIds: [...read.value.actorPolicyIds, ...actorPolicyIds],
        };
      }
      console.error(
        `experts-ui: the Expert could not be read (${read.refusal.status} ${read.refusal.code})`,
      );
      expertIds = null;
      return null;
    });
    return expertIds;
  };

  /**
   * Runs `run` as the signed-in actor and carries any refreshed cookie onto its
   * response; answers `401 UNAUTHENTICATED` when nobody is signed in or
   * naturali refuses the actor's token and its refresh, and
   * `503 SESSION_UNAVAILABLE` when naturali did not answer a refresh.
   */
  const withActor = async (
    request: Request,
    run: (actor: Actor) => Promise<Response>,
  ): Promise<Response> => runAs(request, {}, run);

  /** The same outside any group: what the person connects is theirs alone. */
  const withOwnActor = (
    request: Request,
    run: (actor: Actor) => Promise<Response>,
  ): Promise<Response> => runAs(request, { own: true }, run);

  const runAs = async (
    request: Request,
    options: { own?: boolean },
    run: (actor: Actor) => Promise<Response>,
  ): Promise<Response> => {
    try {
      const { session, refuse } = await sessions.open(request, options);
      if (!session.signedIn) return withCookie(unauthenticated(), session.setCookie);
      const ran = await watchToken(session.accessToken, () =>
        run({
          actorId: session.actorId,
          accessToken: session.accessToken,
          personActorId: session.personActorId,
          personAccessToken: session.personAccessToken,
          groupId: session.group?.id ?? null,
        }),
      );
      if (!ran.refused) return withCookie(ran.value, session.setCookie);
      const after = await refuse();
      return withCookie(after.signedIn ? ran.value : unauthenticated(), after.setCookie);
    } catch (error) {
      if (error instanceof SessionUnavailableError) return sessionUnavailable(error);
      throw error;
    }
  };

  const mint = createMint({ naturali, expert, audience });
  const profiles = createProfiles({
    max: profilesMax,
    naturali,
    readOwn,
    mint,
    accountProviders: [...new Set([...accountProviders, ...providers].map((item) => item.id))],
    welcome: createWelcome({ welcome, naturali, expert }),
    onProfileCreated: config.onProfileCreated ?? (async () => {}),
    getSession: sessions.getSession,
    selectProfile: sessions.selectProfile,
    withActor,
    readJson,
  });

  const sendCode = async (request: Request) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const email = readEmail(body);
    if (!email) return invalid('Enter a valid email address.');
    if (!admits(email)) return emailNotAllowed();
    const sent = await naturali.sendCode({ email });
    if (!sent.ok) return relay(sent.refusal);
    return json({ status: 204 });
  };

  const verifyCode = async (request: Request) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const email = readEmail(body);
    if (!email) return invalid('Enter a valid email address.');
    if (!admits(email)) return emailNotAllowed();
    const code = typeof body.code === 'string' ? body.code.replace(/\s/g, '') : '';
    if (!code) return invalid('Enter the code from the email.');
    const ids = await expert();
    if (!ids) return signInUnavailable();
    const verified = await naturali.verifyCode({
      email,
      code,
      audience,
      policyIds: ids.actorPolicyIds,
    });
    if (!verified.ok) return relay(verified.refusal);
    const actors = await profiles.land(verified.value);
    if (!actors) return signInUnavailable();
    try {
      await onSignIn({
        actorId: actors.person.actorId,
        created: verified.value.created && !actors.profile,
        method: 'email',
        email,
        profile: null,
      });
    } catch (error) {
      console.error('experts-ui: onSignIn failed for an email sign-in', error);
      return signInUnavailable();
    }
    return json({
      status: 200,
      body: { actor: { id: verified.value.actorId, email, name: null } },
      headers: {
        'Set-Cookie': await sessions.sessionCookie(actors, { email, name: null }),
      },
    });
  };

  // Bound once the account routes exist, below; a sign-in only runs after.
  let accountSignedIn: (providerId: string, actor: HeldActor, accountId: string) => Promise<void> =
    async () => {};

  const oauthSignIn = createOauthSignIn({
    providers,
    secret: config.sessionSecret,
    cookieName,
    secureCookie,
    basePath,
    publicOrigin,
    audience,
    naturali,
    expert,
    admits,
    sessionCookie: sessions.sessionCookie,
    land: profiles.land,
    onSignIn,
    signedIn: (providerId, actor, accountId) => accountSignedIn(providerId, actor, accountId),
  });

  const signInMethods = { email: emailSignIn, providers: oauthSignIn.providers };

  const readSession = async (request: Request) => {
    const session = await sessions.getSession(request);
    return withCookie(
      json({
        status: 200,
        body: {
          actor: session.signedIn
            ? {
                id: session.actorId,
                email: session.email,
                name: session.name,
                ...(session.group ? { group: session.group } : {}),
              }
            : null,
          sign_in: signInMethods,
        },
      }),
      session.setCookie,
    );
  };

  const signOut = async (request: Request) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return json({ status: 204, headers: { 'Set-Cookie': sessions.clearCookie() } });
  };

  // naturali keeps an actor whose subscription will renew, which deleting it
  // would not cancel: each is ended now, else the person cancels it first.
  const deleteEndingSubscriptions = async (
    actorId: string,
  ): Promise<Outcome<true> | 'cancel-first'> => {
    const deleted = await naturali.deleteActor(actorId);
    if (deleted.ok || deleted.refusal.code !== 'SUBSCRIPTION_ACTIVE') return deleted;
    for (const subscriptionId of deleted.refusal.subscriptionIds ?? []) {
      const cancelled = await naturali.cancelSubscriptionNow(subscriptionId);
      if (cancelled.ok) continue;
      if (cancelled.refusal.status === 404 || cancelled.refusal.status === 409) return 'cancel-first';
      return cancelled;
    }
    const again = await naturali.deleteActor(actorId);
    return !again.ok && again.refusal.code === 'SUBSCRIPTION_ACTIVE' ? 'cancel-first' : again;
  };

  // The cookie is cleared, never refreshed: the actor it names is gone.
  const deleteAccount = async (request: Request) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const { session, refuse } = await sessions.open(request, { own: true });
    if (!session.signedIn) {
      return withCookie(unauthenticated(), session.setCookie);
    }
    const kept = (response: Response) => withCookie(response, session.setCookie);
    // The person's profiles go with them, their own actor last.
    const account = await profiles.accountIds({
      actorId: session.personActorId,
      accessToken: session.personAccessToken,
    });
    if (!account.ok) {
      console.error(
        `experts-ui: the profiles could not be listed (${account.refusal.status} ${account.refusal.code})`,
      );
      return kept(deletionUnavailable());
    }
    const actorIds = [...account.value];
    for (const actorId of actorIds) {
      try {
        await onDeleteAccount({ actorId });
      } catch (error) {
        console.error('experts-ui: onDeleteAccount failed', error);
        return kept(deletionUnavailable());
      }
      const deleted = await deleteEndingSubscriptions(actorId);
      if (deleted === 'cancel-first') return kept(cancelPlanFirst());
      if (deleted.ok || deleted.refusal.status === 404) continue;
      // Joined, the session's own actor is read with its token, which naturali
      // refuses once joined: the session then goes to sign-in.
      if (deleted.refusal.code === 'ACTOR_JOINED' && actorId === session.actorId) {
        const own = await watchToken(session.accessToken, () =>
          readOwn(session),
        );
        if (own.refused) {
          const after = await refuse();
          return withCookie(after.signedIn ? deletionUnavailable() : unauthenticated(), after.setCookie);
        }
        if (own.value.ok && own.value.value.id !== actorId) {
          actorIds.push(own.value.value.id);
          continue;
        }
      }
      console.error(
        `experts-ui: naturali refused an actor deletion (${deleted.refusal.status} ${deleted.refusal.code})`,
      );
      return kept(deletionUnavailable());
    }
    return json({ status: 204, headers: { 'Set-Cookie': sessions.clearCookie() } });
  };

  /**
   * The signed-in actor for a request, refreshing an expired access token once.
   * Send `setCookie` back on the response when it is set. Throws
   * `SessionUnavailableError` when naturali did not answer the refresh.
   */
  const getSession = (request: Request): Promise<SessionResult> =>
    sessions.getSession(request);

  const nameCitations = createCitationNames({ nameOf: naturali.getSourceName });

  type Chat = ReturnType<typeof createChat>;
  let chat: Chat | null = null;

  // Signed-in first, so nobody else makes the handler read the Expert.
  const withChat = (request: Request, run: (chat: Chat, actor: Actor) => Promise<Response>) =>
    withActor(request, async (actor) => {
      if (!chat) {
        const ids = await expert();
        if (!ids) return expertUnavailable();
        chat = createChat({
          projectId: config.projectId,
          agentId: ids.agentId,
          clientFor,
          groups: config.groups === true,
        });
      }
      return run(chat, actor);
    });

  // A session of another agent is not this chat's, whatever naturali allows.
  const chatSession = async (
    chat: Chat,
    actor: Actor,
    sessionId: string,
  ): Promise<ChatSession | Response> => {
    const found = await chat.getSession(actor, sessionId);
    if (!found.ok) return relayChat(found.refusal);
    // One opened in another group, or in none, is not this context's.
    const here = !config.groups || found.value.groupId === actor.groupId;
    return found.value.agentId === chat.agentId && here ? found.value : sessionNotFound();
  };

  const approvals = config.approvals
    ? createApprovals({
        config: config.approvals,
        projectId: config.projectId,
        clientFor,
        withActor,
        readJson,
      })
    : null;

  /**
   * The approval mode in force for an actor, for the route a guardrail's
   * context tool calls. Throws what `approvals.getMode` throws, so that the
   * route fails and the guardrail refuses the change.
   */
  const approvalMode = async (actorId: string): Promise<ApprovalModeId> => {
    if (!approvals) throw new Error('experts-ui: `approvalMode` needs the `approvals` option.');
    return approvals.modeOf(actorId);
  };

  const streamed = (events: AsyncIterable<ChatStreamEvent>) =>
    new Response(eventStream(events), {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
      },
    });

  const chatRoutes: Record<string, Partial<Record<string, Serve>>> = {
    'chat/session': {
      GET: (request) =>
        withChat(request, async (chat, actor) => {
          const current = await chat.currentSession(actor);
          if (!current.ok) return relayChat(current.refusal);
          const session = current.value.session;
          return json({ status: 200, body: { session: session ? sessionBody(session) : null } });
        }),
    },
    'chat/sessions': {
      GET: async (request) => {
        const cursor = new URL(request.url).searchParams.get('cursor') || null;
        if (cursor && cursor.length > CURSOR_MAX) return invalid('The cursor is not valid.');
        return withChat(request, async (chat, actor) => {
          const page = await chat.listSessions(actor, cursor);
          if (!page.ok) return relayChat(page.refusal);
          return json({
            status: 200,
            body: { sessions: page.value.items.map(sessionBody), next_cursor: page.value.nextCursor },
          });
        });
      },
      POST: async (request) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const key = readKey(body, 'idempotency_key');
        if (key instanceof Response) return key;
        return withChat(request, async (chat, actor) => {
          const opened = await chat.openSession(actor, { name: readSessionName(body), key });
          if (!opened.ok) return relayChat(opened.refusal);
          return json({ status: 201, body: { session: sessionBody(opened.value) } });
        });
      },
    },
    'chat/sessions/:sessionId/messages': {
      GET: (request, params) =>
        withChat(request, async (chat, actor) => {
          const session = await chatSession(chat, actor, params.sessionId ?? '');
          if (session instanceof Response) return session;
          const history = await chat.history(actor, session);
          if (!history.ok) return relayChat(history.refusal);
          return json({
            status: 200,
            // Read before the history, so an idle session's history holds its answer.
            body: { messages: await nameCitations(history.value), generating: session.generating },
          });
        }),
      POST: async (request, params) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const message = typeof body.message === 'string' ? body.message.trim() : '';
        if (!message) return invalid('Write a message.');
        const key = readKey(body, 'idempotency_key');
        if (key instanceof Response) return key;
        const turnKey = readKey(body, 'turn_idempotency_key');
        if (turnKey instanceof Response) return turnKey;
        return withChat(request, async (chat, actor) => {
          const session = await chatSession(chat, actor, params.sessionId ?? '');
          if (session instanceof Response) return session;
          const added = await chat.addMessage(actor, session.id, { text: message, key });
          if (!added.ok) return relayChat(added.refusal);
          const turn = await chat.generate(actor, session.id, turnKey ?? key);
          if (!turn.ok) return relayChat(turn.refusal);
          return streamed(relayTurn(turn.value));
        });
      },
    },
  };

  const accounts = createAccountRoutes({
    providers: accountProviders,
    naturali,
    readOwn,
    requestCode: createChannelCodes({ projectId: config.projectId, clientFor }),
    secret: config.sessionSecret,
    cookieName,
    secureCookie,
    basePath,
    publicOrigin,
    getSession,
    withActor: withOwnActor,
    readJson,
  });
  accountSignedIn = accounts.signedIn;

  const routes: Record<string, Partial<Record<string, Serve>>> = {
    ...(emailSignIn ? { 'sign-in/code': { POST: sendCode }, 'sign-in/verify': { POST: verifyCode } } : {}),
    ...oauthSignIn.routes,
    'sign-out': { POST: signOut },
    'account/delete': { POST: deleteAccount },
    session: { GET: readSession },
    ...profiles.routes,
    ...(config.groups
      ? createGroupRoutes({
          naturali,
          readOwn,
          mint,
          admits,
          onGroupMemberAdded: config.onGroupMemberAdded ?? null,
          getSession,
          selectGroup: sessions.selectGroup,
          readEmail,
          readJson,
        })
      : {}),
    ...chatRoutes,
    ...createDataRoutes({
      naturali,
      cases: createCases({ projectId: config.projectId, clientFor }),
      expert,
      withActor,
      withSession: (request, sessionId, run) =>
        withChat(request, async (chat, actor) => {
          const session = await chatSession(chat, actor, sessionId);
          return session instanceof Response ? session : run(session, actor);
        }),
    }),
    ...approvals?.routes,
    ...(accountProviders.length ? accounts.routes : {}),
    ...createCreditRoutes({
      projectId: config.projectId,
      naturali,
      readOwn,
      clientFor,
      path: creditsPath,
      publicOrigin,
      expert,
      withActor,
    }),
    ...(serviceProviders.length
      ? createServiceRoutes({
          services: serviceProviders,
          naturali,
          secret: config.sessionSecret,
          cookieName,
          secureCookie,
          basePath,
          publicOrigin,
          getSession,
          withActor,
          readJson,
        })
      : {}),
    ...createToolRoutes({ tools, naturali, withActor }),
    ...createMcpRoutes({
      naturali,
      readOwn,
      consent: createConsent({ projectId: config.projectId, clientFor }),
      expert,
      withActor: withOwnActor,
      profileTokens: profiles.tokensFor,
      profilesMax: profilesMax ?? 1,
      readJson,
    }),
  };

  const match = (path: string) => {
    const exact = routes[path];
    if (exact) return { route: exact, params: {} };
    const segments = path.split('/');
    for (const [pattern, route] of Object.entries(routes)) {
      const parts = pattern.split('/');
      if (parts.length !== segments.length) continue;
      const params: Record<string, string> = {};
      const matches = parts.every((part, index) => {
        const segment = segments[index] ?? '';
        if (!part.startsWith(':')) return part === segment;
        params[part.slice(1)] = segment;
        return ROUTE_ID.test(segment);
      });
      if (matches) return { route, params };
    }
    return null;
  };

  /** Serves every route under `basePath`; mount it for GET and POST, and PATCH with `profiles` or `groups`. */
  const handler = async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    const matched = pathname.startsWith(`${basePath}/`)
      ? match(pathname.slice(basePath.length + 1).replace(/\/+$/, ''))
      : null;
    if (!matched) return notFound();
    const serve = matched.route[request.method];
    if (!serve) {
      return errorResponse({
        status: 405,
        code: 'METHOD_NOT_ALLOWED',
        message: 'Method not allowed.',
        headers: { Allow: Object.keys(matched.route).join(', ') },
      });
    }
    if ((request.method === 'POST' || request.method === 'PATCH') && !isJson(request)) {
      return notJson();
    }
    try {
      return await serve(request, matched.params);
    } catch (error) {
      if (error instanceof SessionUnavailableError) return sessionUnavailable(error);
      throw error;
    }
  };

  return { handler, GET: handler, POST: handler, PATCH: handler, getSession, withActor, approvalMode };
};

export type ExpertsHandler = ReturnType<typeof createExpertsHandler>;
