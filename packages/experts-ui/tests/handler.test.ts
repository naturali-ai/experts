import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExpertsHandler, type ExpertsConfig } from '../src/server/index.js';

const API_KEY = 'nat_sk_test_project_key';
const PROJECT_ID = 'proj_test';
const SECRET = 'a-session-secret-of-at-least-32-characters';
const ORIGIN = 'https://app.example.com';
const NATURALI = `https://api.naturali.ai/v1/projects/${PROJECT_ID}`;
const POLICY_IDS = ['pol_expert_actor'];

type Call = { url: string; method: string; authorization: string | null; body: unknown };

let calls: Call[];
let replies: Response[];

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });

const refusal = (status: number, code: string, meta?: Record<string, unknown>) =>
  reply(status, {
    error: {
      code,
      message: `${code} message`,
      hint: 'hint',
      docs_url: 'https://naturali.ai/docs',
      ...(meta ? { meta } : {}),
    },
  });

const signIn = (n: number, overrides: Record<string, unknown> = {}) => ({
  actor_id: 'actor_ana',
  created: n === 1,
  access_token: `access_${n}`,
  refresh_token: `asrt_refresh_${n}`,
  expires_in: 600,
  ...overrides,
});

beforeEach(() => {
  calls = [];
  replies = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | string, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const text = await request.text();
      calls.push({
        url: request.url,
        method: request.method,
        authorization: request.headers.get('authorization'),
        body: text ? (JSON.parse(text) as unknown) : undefined,
      });
      const next = replies.shift();
      if (!next) throw new Error(`unexpected naturali call: ${request.method} ${request.url}`);
      return next;
    }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const config = {
  apiKey: API_KEY,
  projectId: PROJECT_ID,
  sessionSecret: SECRET,
  policyIds: POLICY_IDS,
};

const experts = () => createExpertsHandler(config);

const post = (path: string, body: unknown, cookie?: string) =>
  new Request(`${ORIGIN}/api/experts/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });

const get = (path: string, cookie?: string) =>
  new Request(`${ORIGIN}/api/experts/${path}`, {
    headers: cookie ? { Cookie: cookie } : {},
  });

const cookieOf = (response: Response) => {
  const header = response.headers.get('set-cookie');
  if (!header) throw new Error('no Set-Cookie');
  return header.split(';')[0] ?? '';
};

const verify = async (handler = experts()) => {
  replies.push(reply(200, signIn(1)));
  const response = await handler.handler(
    post('sign-in/verify', { email: 'Ana@Example.com ', code: '482 913' }),
  );
  return { response, cookie: cookieOf(response), handler };
};

describe('createExpertsHandler', () => {
  it('refuses a missing key, a short secret or no policy ids', () => {
    expect(() => createExpertsHandler({ ...config, apiKey: '' })).toThrow(/apiKey/);
    expect(() => createExpertsHandler({ ...config, sessionSecret: 'short' })).toThrow(
      /32 characters/,
    );
    expect(() => createExpertsHandler({ ...config, policyIds: [] })).toThrow(/policyIds/);
    expect(() => createExpertsHandler({ ...config, policyIds: [''] })).toThrow(/policyIds/);
    const withoutPolicies: Partial<ExpertsConfig> = { ...config };
    delete withoutPolicies.policyIds;
    expect(() => createExpertsHandler(withoutPolicies as ExpertsConfig)).toThrow(/policyIds/);
  });

  it('sends a code with the project key', async () => {
    replies.push(reply(204));
    const response = await experts().handler(post('sign-in/code', { email: ' Ana@Example.com' }));
    expect(response.status).toBe(204);
    expect(calls).toEqual([
      {
        url: `${NATURALI}/actor-auth/code`,
        method: 'POST',
        authorization: `Bearer ${API_KEY}`,
        body: { email: 'ana@example.com' },
      },
    ]);
  });

  it('refuses an invalid address without calling naturali', async () => {
    const response = await experts().handler(post('sign-in/code', { email: 'not-an-email' }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    expect(calls).toHaveLength(0);
  });

  it('refuses a body that is not JSON', async () => {
    const response = await experts().handler(
      new Request(`${ORIGIN}/api/experts/sign-in/code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'email=ana%40example.com',
      }),
    );
    expect(response.status).toBe(415);
    expect(calls).toHaveLength(0);
  });

  it('passes a rate limit through', async () => {
    replies.push(refusal(429, 'QUOTA_EXCEEDED'));
    const response = await experts().handler(post('sign-in/code', { email: 'ana@example.com' }));
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: { code: 'QUOTA_EXCEEDED', message: 'QUOTA_EXCEEDED message' },
    });
  });

  it('verifies a code, sets the session cookie and answers only the actor', async () => {
    const { response } = await verify();
    expect(calls).toEqual([
      {
        url: `${NATURALI}/actor-auth/code/verify`,
        method: 'POST',
        authorization: `Bearer ${API_KEY}`,
        body: {
          email: 'ana@example.com',
          code: '482913',
          audience: 'https://api.naturali.ai',
          policy_ids: POLICY_IDS,
        },
      },
    ]);
    expect(response.status).toBe(200);
    const text = await response.clone().text();
    expect(JSON.parse(text)).toEqual({ actor: { id: 'actor_ana' } });
    expect(text).not.toContain('asrt_');
    expect(text).not.toContain('access_1');
    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/^experts_session=[A-Za-z0-9_-]+; /);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain(`Max-Age=${30 * 24 * 60 * 60}`);
  });

  it('keeps the project key and the tokens out of the cookie', async () => {
    const { cookie } = await verify();
    const value = cookie.split('=')[1] ?? '';
    const decoded = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    for (const secret of [API_KEY, 'asrt_refresh_1', 'access_1', 'actor_ana']) {
      expect(cookie).not.toContain(secret);
      expect(decoded).not.toContain(secret);
    }
  });

  it('passes a wrong or spent code through as 401 INVALID_TOKEN and sets no cookie', async () => {
    replies.push(refusal(401, 'INVALID_TOKEN'));
    const response = await experts().handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '000000' }),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: 'INVALID_TOKEN', message: 'INVALID_TOKEN message' },
    });
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('hides a refusal of the server credential behind SIGN_IN_UNAVAILABLE', async () => {
    replies.push(refusal(401, 'UNAUTHORIZED'));
    const response = await experts().handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: 'SIGN_IN_UNAVAILABLE' } });
  });

  it.each([
    [403, 'POLICY_GRANT_NOT_HELD', undefined],
    [400, 'POLICY_NOT_FOUND', undefined],
    [400, 'POLICY_OUTSIDE_PROJECT', undefined],
    [400, 'VALIDATION_FAILED', { field: 'policy_ids' }],
  ])('hides a refusal of the configured policies (%s %s)', async (status, code, meta) => {
    replies.push(refusal(status, code, meta));
    const response = await experts().handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
    );
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ error: { code: 'SIGN_IN_UNAVAILABLE' } });
    expect(text).not.toContain(code);
    expect(text).not.toContain('policy');
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('passes a refusal of the address through', async () => {
    replies.push(refusal(400, 'VALIDATION_FAILED', { field: 'email' }));
    const response = await experts().handler(post('sign-in/code', { email: 'ana@example.com' }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });

  it('answers 502 when naturali cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    const response = await experts().handler(post('sign-in/code', { email: 'ana@example.com' }));
    expect(response.status).toBe(502);
  });

  it('reads the session from the cookie without calling naturali', async () => {
    const { cookie, handler } = await verify();
    calls = [];
    const response = await handler.handler(get('session', cookie));
    expect(await response.json()).toEqual({ actor: { id: 'actor_ana' } });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(calls).toHaveLength(0);
    const session = await handler.getSession(get('session', cookie));
    expect(session).toEqual({
      signedIn: true,
      actorId: 'actor_ana',
      accessToken: 'access_1',
      setCookie: null,
    });
  });

  it('answers no actor without a cookie', async () => {
    const response = await experts().handler(get('session'));
    expect(await response.json()).toEqual({ actor: null });
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('clears a tampered cookie', async () => {
    const { cookie, handler } = await verify();
    const tampered = `${cookie.slice(0, -2)}${cookie.endsWith('AA') ? 'BB' : 'AA'}`;
    const response = await handler.handler(get('session', tampered));
    expect(await response.json()).toEqual({ actor: null });
    expect(response.headers.get('set-cookie')).toMatch(/^experts_session=; .*Max-Age=0/);
  });

  it('does not accept a cookie sealed with another secret', async () => {
    const { cookie } = await verify();
    const other = createExpertsHandler({ ...config, sessionSecret: `${SECRET}-other` });
    expect((await other.getSession(get('session', cookie))).signedIn).toBe(false);
  });

  it('refreshes an expired access token once and rotates the cookie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { cookie, handler } = await verify();
    vi.setSystemTime(Date.now() + 601 * 1000);
    calls = [];
    replies.push(reply(200, { ...signIn(2), id: 'atok_1', created: undefined }));
    const response = await handler.handler(get('session', cookie));
    const text = await response.clone().text();
    expect(JSON.parse(text)).toEqual({ actor: { id: 'actor_ana' } });
    expect(text).not.toContain('asrt_');
    expect(calls).toEqual([
      {
        url: `${NATURALI}/actor-tokens/refresh`,
        method: 'POST',
        authorization: `Bearer ${API_KEY}`,
        body: { refresh_token: 'asrt_refresh_1' },
      },
    ]);
    const rotated = cookieOf(response);
    expect(rotated).not.toBe(cookie);

    calls = [];
    const session = await handler.getSession(get('session', rotated));
    expect(session).toMatchObject({ signedIn: true, accessToken: 'access_2', setCookie: null });
    expect(calls).toHaveLength(0);
  });

  it('spends a refresh token once for concurrent requests', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { cookie, handler } = await verify();
    vi.setSystemTime(Date.now() + 601 * 1000);
    calls = [];
    replies.push(reply(200, signIn(2)));
    const [a, b] = await Promise.all([
      handler.getSession(get('session', cookie)),
      handler.getSession(get('session', cookie)),
    ]);
    expect(calls).toHaveLength(1);
    expect(a).toMatchObject({ signedIn: true, accessToken: 'access_2' });
    expect(b).toMatchObject({ signedIn: true, accessToken: 'access_2' });
  });

  it('signs the person out when the refresh fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { cookie, handler } = await verify();
    vi.setSystemTime(Date.now() + 601 * 1000);
    replies.push(refusal(401, 'ACTOR_TOKEN_INVALID'));
    const response = await handler.handler(get('session', cookie));
    expect(await response.json()).toEqual({ actor: null });
    const cleared = response.headers.get('set-cookie') ?? '';
    expect(cleared).toMatch(/^experts_session=; /);
    expect(cleared).toContain('Max-Age=0');
  });

  it('signs out by clearing the cookie', async () => {
    const { cookie, handler } = await verify();
    const response = await handler.handler(post('sign-out', {}, cookie));
    expect(response.status).toBe(204);
    const cleared = response.headers.get('set-cookie') ?? '';
    expect(cleared).toMatch(/^experts_session=; /);
    expect(cleared).toContain('Max-Age=0');
    expect(cleared).toContain('HttpOnly');
  });

  it('runs withActor as the signed-in actor and refuses everyone else', async () => {
    const { cookie, handler } = await verify();
    const run = vi.fn(async (actor: { actorId: string; accessToken: string }) =>
      Response.json({ seen: actor.actorId }),
    );
    const ok = await handler.withActor(get('session', cookie), run);
    expect(await ok.json()).toEqual({ seen: 'actor_ana' });
    expect(run).toHaveBeenCalledWith({ actorId: 'actor_ana', accessToken: 'access_1' });

    const refused = await handler.withActor(get('session'), run);
    expect(refused.status).toBe(401);
    expect(await refused.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('answers 404 and 405 outside its routes', async () => {
    const handler = experts();
    expect((await handler.handler(get('nope'))).status).toBe(404);
    expect((await handler.handler(get('sign-out'))).status).toBe(405);
    expect((await handler.handler(new Request(`${ORIGIN}/elsewhere/session`))).status).toBe(404);
  });
});
