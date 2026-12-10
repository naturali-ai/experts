import { MIN_SECRET_LENGTH } from './crypto.js';
import { errorResponse, json } from './errors.js';
import { createNaturali, type Refusal } from './naturali.js';
import { createSessionStore, type SessionResult } from './session.js';

const NATURALI_API_AUDIENCE = 'https://api.naturali.ai';

export type ExpertsConfig = {
  /** The project API key (`nat_sk_…`). Used only for sign-in and refresh. */
  apiKey: string;
  /** The naturali project the people sign in to (`proj_…`). */
  projectId: string;
  /** At least 32 characters; encrypts the session cookie. */
  sessionSecret: string;
  /**
   * The policies the person's access token acts under (`pol_…`), at least one;
   * for an Expert, the Expert's generated actor policy. The project key must
   * hold every grant they carry.
   */
  policyIds: string[];
  /** Where the handler is mounted. Default `/api/experts`. */
  basePath?: string;
  /**
   * The `aud` of the actor's access tokens: the API they are presented to.
   * Default `https://api.naturali.ai`, the only audience it accepts them for.
   */
  audience?: string;
  /** Default `experts_session`. */
  cookieName?: string;
  /** Mark the cookie `Secure`. Default `true`. */
  secureCookie?: boolean;
};

export type Actor = { actorId: string; accessToken: string };

// Refusals a person can act on reach the browser with naturali's code; any
// other refusal concerns the server's configuration and is not the browser's.
const PERSON_FACING_CODES = new Set([
  'INVALID_TOKEN',
  'EXPIRED_TOKEN',
  'TOO_MANY_ATTEMPTS',
  'QUOTA_EXCEEDED',
  'ACTOR_ISSUER_NOT_CONFIGURED',
]);
// Only the fields the person typed; a refused `audience` or `policy_ids` is
// the server's.
const PERSON_FIELDS = new Set(['email', 'code']);

const isPersonFacing = (refusal: Refusal): boolean =>
  PERSON_FACING_CODES.has(refusal.code) ||
  (refusal.code === 'VALIDATION_FAILED' &&
    refusal.field !== undefined &&
    PERSON_FIELDS.has(refusal.field));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const relay = (refusal: Refusal): Response => {
  if (isPersonFacing(refusal)) {
    return errorResponse({ status: refusal.status, code: refusal.code, message: refusal.message });
  }
  console.error(`experts-ui: naturali refused a sign-in call (${refusal.status} ${refusal.code})`);
  return errorResponse({
    status: 502,
    code: 'SIGN_IN_UNAVAILABLE',
    message: 'Sign-in is unavailable right now.',
  });
};

const withCookie = (response: Response, setCookie: string | null): Response => {
  if (!setCookie) return response;
  const copy = new Response(response.body, response);
  copy.headers.append('Set-Cookie', setCookie);
  return copy;
};

const readJson = async (request: Request): Promise<Record<string, unknown> | Response> => {
  // Requiring JSON makes a cross-site form post fail its CORS preflight.
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return errorResponse({
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Send the body as application/json.',
    });
  }
  try {
    const body: unknown = await request.json();
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // Falls through to the refusal below.
  }
  return errorResponse({
    status: 400,
    code: 'VALIDATION_FAILED',
    message: 'The body must be a JSON object.',
  });
};

const readEmail = (body: Record<string, unknown>): string | null => {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  return EMAIL.test(email) ? email : null;
};

const invalid = (message: string) =>
  errorResponse({ status: 400, code: 'VALIDATION_FAILED', message });

export const createExpertsHandler = (config: ExpertsConfig) => {
  for (const name of ['apiKey', 'projectId', 'sessionSecret'] as const) {
    if (!config[name]) throw new Error(`createExpertsHandler: \`${name}\` is required.`);
  }
  if (
    !Array.isArray(config.policyIds) ||
    config.policyIds.length === 0 ||
    !config.policyIds.every((id) => typeof id === 'string' && id.length > 0)
  ) {
    throw new Error('createExpertsHandler: `policyIds` must name at least one policy.');
  }
  const policyIds = [...config.policyIds];
  if (config.sessionSecret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `createExpertsHandler: \`sessionSecret\` must be at least ${MIN_SECRET_LENGTH} characters.`,
    );
  }
  const basePath = (config.basePath ?? '/api/experts').replace(/\/+$/, '');
  const naturali = createNaturali({ apiKey: config.apiKey, projectId: config.projectId });
  const sessions = createSessionStore({
    secret: config.sessionSecret,
    cookieName: config.cookieName ?? 'experts_session',
    secureCookie: config.secureCookie ?? true,
    naturali,
  });

  const sendCode = async (request: Request) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const email = readEmail(body);
    if (!email) return invalid('Enter a valid email address.');
    const sent = await naturali.sendCode({ email });
    if (!sent.ok) return relay(sent.refusal);
    return json({ status: 204 });
  };

  const verifyCode = async (request: Request) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const email = readEmail(body);
    if (!email) return invalid('Enter a valid email address.');
    const code = typeof body.code === 'string' ? body.code.replace(/\s/g, '') : '';
    if (!code) return invalid('Enter the code from the email.');
    const verified = await naturali.verifyCode({
      email,
      code,
      audience: config.audience ?? NATURALI_API_AUDIENCE,
      policyIds,
    });
    if (!verified.ok) return relay(verified.refusal);
    return json({
      status: 200,
      body: { actor: { id: verified.value.actorId } },
      headers: { 'Set-Cookie': await sessions.sessionCookie(verified.value) },
    });
  };

  const readSession = async (request: Request) => {
    const session = await sessions.getSession(request);
    return withCookie(
      json({
        status: 200,
        body: { actor: session.signedIn ? { id: session.actorId } : null },
      }),
      session.setCookie,
    );
  };

  const signOut = async (request: Request) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return json({ status: 204, headers: { 'Set-Cookie': sessions.clearCookie() } });
  };

  const routes: Record<string, Partial<Record<string, (request: Request) => Promise<Response>>>> = {
    'sign-in/code': { POST: sendCode },
    'sign-in/verify': { POST: verifyCode },
    'sign-out': { POST: signOut },
    session: { GET: readSession },
  };

  /** Serves every route under `basePath`; mount it for GET and POST. */
  const handler = async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    const route = pathname.startsWith(`${basePath}/`)
      ? routes[pathname.slice(basePath.length + 1).replace(/\/+$/, '')]
      : undefined;
    if (!route) {
      return errorResponse({ status: 404, code: 'NOT_FOUND', message: 'No such route.' });
    }
    const serve = route[request.method];
    if (!serve) {
      return errorResponse({
        status: 405,
        code: 'METHOD_NOT_ALLOWED',
        message: 'Method not allowed.',
        headers: { Allow: Object.keys(route).join(', ') },
      });
    }
    return serve(request);
  };

  /**
   * The signed-in actor for a request, refreshing an expired access token once.
   * Send `setCookie` back on the response when it is set.
   */
  const getSession = (request: Request): Promise<SessionResult> =>
    sessions.getSession(request);

  /**
   * Runs `run` as the signed-in actor and carries any refreshed cookie onto its
   * response; answers `401 UNAUTHENTICATED` when nobody is signed in.
   */
  const withActor = async (
    request: Request,
    run: (actor: Actor) => Promise<Response>,
  ): Promise<Response> => {
    const session = await sessions.getSession(request);
    if (!session.signedIn) {
      return withCookie(
        errorResponse({ status: 401, code: 'UNAUTHENTICATED', message: 'Sign in first.' }),
        session.setCookie,
      );
    }
    const response = await run({ actorId: session.actorId, accessToken: session.accessToken });
    return withCookie(response, session.setCookie);
  };

  return { handler, GET: handler, POST: handler, getSession, withActor };
};

export type ExpertsHandler = ReturnType<typeof createExpertsHandler>;
