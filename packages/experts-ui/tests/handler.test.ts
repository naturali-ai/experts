import type {
  Address,
  AddressCreate,
  AddressUpdate,
  CreateAddressData,
  ListAddressesData,
  ListAddressesResponse,
  UpdateAddressData,
} from '@naturali/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createExpertsHandler,
  SessionUnavailableError,
  type ExpertsConfig,
} from '../src/server/index.js';

const API_KEY = 'nat_sk_test_project_key';
const PROJECT_ID = 'proj_test';
const SECRET = 'a-session-secret-of-at-least-32-characters';
const ORIGIN = 'https://app.example.com';
const NATURALI = `https://api.naturali.ai/v1/projects/${PROJECT_ID}`;
const EXPERT_ID = 'exp_coach';
const ACTOR_POLICY_ID = 'pol_expert_actor';
const SIGN_IN = { email: true, providers: [] };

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

const expert = (generated: Record<string, unknown> = {}, fields: Record<string, unknown> = {}) => ({
  id: EXPERT_ID,
  name: 'coach',
  status: 'deployed',
  entry_playbook_id: 'pbk_entry',
  playbook_ids: ['pbk_month', 'pbk_entry'],
  credits_ledger_id: null,
  ...fields,
  generated: {
    agent_id: AGENT_ID,
    case_tool_id: 'tool_case',
    policy_id: 'pol_expert',
    actor_policy_id: ACTOR_POLICY_ID,
    ...generated,
  },
});

const expertRead = {
  url: `${NATURALI}/experts/${EXPERT_ID}`,
  method: 'GET',
  authorization: `Bearer ${API_KEY}`,
  body: undefined,
};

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
  expertId: EXPERT_ID,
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

const verify = async (handler = experts(), expertBody = expert()) => {
  replies.push(
    reply(200, expertBody),
    reply(
      201,
      signIn(1, {
        id: 'atok_1',
        project_id: PROJECT_ID,
        audience: 'https://api.naturali.ai',
        policy_ids: [ACTOR_POLICY_ID],
        last_refreshed_at: null,
        created_at: '2026-12-17T11:00:00.000Z',
      }),
    ),
  );
  const response = await handler.handler(
    post('sign-in/verify', { email: 'Ana@Example.com ', code: '482 913' }),
  );
  return { response, cookie: cookieOf(response), handler };
};

describe('createExpertsHandler', () => {
  it('refuses a missing key, a short secret or no Expert', () => {
    expect(() => createExpertsHandler({ ...config, apiKey: '' })).toThrow(/apiKey/);
    expect(() => createExpertsHandler({ ...config, sessionSecret: 'short' })).toThrow(
      /32 characters/,
    );
    expect(() => createExpertsHandler({ ...config, expertId: '' })).toThrow(/expertId/);
    const withoutExpert: Partial<ExpertsConfig> = { ...config };
    delete withoutExpert.expertId;
    expect(() => createExpertsHandler(withoutExpert as ExpertsConfig)).toThrow(/expertId/);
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

  it.each(['ACTOR_SIGN_IN_CODE_ADDRESS_LIMIT', 'QUOTA_EXCEEDED'])(
    'passes the rate limit %s through',
    async (code) => {
      replies.push(refusal(429, code, { limit: 10 }));
      const response = await experts().handler(post('sign-in/code', { email: 'ana@example.com' }));
      expect(response.status).toBe(429);
      expect(await response.json()).toEqual({ error: { code, message: `${code} message` } });
    },
  );

  it('keeps the Retry-After of a relayed 429', async () => {
    const limited = refusal(429, 'QUOTA_EXCEEDED');
    limited.headers.set('Retry-After', '30');
    replies.push(limited);
    const response = await experts().handler(post('sign-in/code', { email: 'ana@example.com' }));
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('30');
  });

  it('refuses a body past 256 KiB, counted in bytes, without calling naturali', async () => {
    const response = await experts().handler(
      post('sign-in/code', { email: 'ana@example.com', pad: 'é'.repeat(140_000) }),
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
    expect(calls).toHaveLength(0);
  });

  it.each([
    [429, 'ACTOR_SIGN_IN_CODE_PROJECT_LIMIT'],
    [503, 'ACTOR_SIGN_IN_CODE_DELIVERY_NOT_CONFIGURED'],
    [502, 'ACTOR_SIGN_IN_CODE_DELIVERY_FAILED'],
  ])('hides a refusal of the project (%s %s) behind SIGN_IN_UNAVAILABLE', async (status, code) => {
    replies.push(refusal(status, code, { limit: 500 }));
    const response = await experts().handler(post('sign-in/code', { email: 'ana@example.com' }));
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ error: { code: 'SIGN_IN_UNAVAILABLE' } });
    expect(text).not.toContain(code);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(code));
  });

  it('verifies a code, sets the session cookie and answers only the actor', async () => {
    const { response } = await verify();
    expect(calls).toEqual([
      expertRead,
      {
        url: `${NATURALI}/actor-auth/code/verify`,
        method: 'POST',
        authorization: `Bearer ${API_KEY}`,
        body: {
          email: 'ana@example.com',
          code: '482913',
          audience: 'https://api.naturali.ai',
          policy_ids: [ACTOR_POLICY_ID],
        },
      },
    ]);
    expect(response.status).toBe(200);
    const text = await response.clone().text();
    expect(JSON.parse(text)).toEqual({ actor: { id: 'actor_ana', email: 'ana@example.com', name: null } });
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

  it('reads the Expert once and signs everyone in under its actor policy', async () => {
    const { handler } = await verify();
    calls = [];
    replies.push(reply(201, signIn(2)));
    await handler.handler(post('sign-in/verify', { email: 'ana@example.com', code: '111111' }));
    expect(calls.map((call) => call.url)).toEqual([`${NATURALI}/actor-auth/code/verify`]);
    expect(calls[0]?.body).toMatchObject({ policy_ids: [ACTOR_POLICY_ID] });
  });

  it.each([
    ['an Expert with no actor policy', () => reply(200, expert({ actor_policy_id: null }))],
    ['an Expert that is not found', () => refusal(404, 'RESOURCE_NOT_FOUND')],
  ])('hides %s behind SIGN_IN_UNAVAILABLE and reads it again', async (_, answer) => {
    const handler = experts();
    replies.push(answer());
    const refused = await handler.handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
    );
    expect(refused.status).toBe(502);
    const text = await refused.text();
    expect(JSON.parse(text)).toMatchObject({ error: { code: 'SIGN_IN_UNAVAILABLE' } });
    expect(text).not.toContain(EXPERT_ID);
    expect(calls.map((call) => call.url)).toEqual([`${NATURALI}/experts/${EXPERT_ID}`]);

    const { response } = await verify(handler);
    expect(response.status).toBe(200);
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

  it.each([
    [401, 'INVALID_TOKEN'],
    [401, 'EXPIRED_TOKEN'],
    [429, 'TOO_MANY_ATTEMPTS'],
  ])('passes a refused code through as %s %s and sets no cookie', async (status, code) => {
    replies.push(reply(200, expert()), refusal(status, code));
    const response = await experts().handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '000000' }),
    );
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code, message: `${code} message` } });
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('hides a refusal of the server credential behind SIGN_IN_UNAVAILABLE', async () => {
    replies.push(reply(200, expert()), refusal(401, 'UNAUTHORIZED'));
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
    replies.push(reply(200, expert()), refusal(status, code, meta));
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
    expect(await response.json()).toEqual({ actor: { id: 'actor_ana', email: 'ana@example.com', name: null }, sign_in: SIGN_IN });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(calls).toHaveLength(0);
    const session = await handler.getSession(get('session', cookie));
    expect(session).toEqual({
      signedIn: true,
      actorId: 'actor_ana',
      personActorId: 'actor_ana',
      personAccessToken: 'access_1',
      group: null,
      email: 'ana@example.com',
      name: null,
      accessToken: 'access_1',
      setCookie: null,
    });
  });

  it('answers no actor without a cookie', async () => {
    const response = await experts().handler(get('session'));
    expect(await response.json()).toEqual({ actor: null, sign_in: SIGN_IN });
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('clears a tampered cookie', async () => {
    const { cookie, handler } = await verify();
    const tampered = `${cookie.slice(0, -2)}${cookie.endsWith('AA') ? 'BB' : 'AA'}`;
    const response = await handler.handler(get('session', tampered));
    expect(await response.json()).toEqual({ actor: null, sign_in: SIGN_IN });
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
    expect(JSON.parse(text)).toEqual({ actor: { id: 'actor_ana', email: 'ana@example.com', name: null }, sign_in: SIGN_IN });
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
    expect(session).toMatchObject({
      signedIn: true,
      email: 'ana@example.com',
      accessToken: 'access_2',
      setCookie: null,
    });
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
    expect(await response.json()).toEqual({ actor: null, sign_in: SIGN_IN });
    const cleared = response.headers.get('set-cookie') ?? '';
    expect(cleared).toMatch(/^experts_session=; /);
    expect(cleared).toContain('Max-Age=0');
  });

  it.each<[string, Response[]]>([
    ['a 5xx', [refusal(503, 'SERVICE_UNAVAILABLE')]],
    ['a 429', [refusal(429, 'RATE_LIMITED')]],
    ['no answer', []],
  ])('keeps the session when the refresh gets %s', async (_, failure) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { cookie, handler } = await verify();
    vi.setSystemTime(Date.now() + 601 * 1000);
    replies.push(...failure);
    const response = await handler.handler(get('session', cookie));
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('5');
    expect(await response.json()).toMatchObject({ error: { code: 'SESSION_UNAVAILABLE' } });
    expect(response.headers.get('set-cookie')).toBeNull();

    replies.push(...failure);
    await expect(handler.getSession(get('session', cookie))).rejects.toBeInstanceOf(
      SessionUnavailableError,
    );
    replies.push(...failure);
    const run = vi.fn(async () => Response.json({}));
    const guarded = await handler.withActor(get('session', cookie), run);
    expect(guarded.status).toBe(503);
    expect(run).not.toHaveBeenCalled();

    replies.push(reply(200, signIn(2)));
    const back = await handler.handler(get('session', cookie));
    expect(await back.json()).toMatchObject({ actor: { id: 'actor_ana' } });
    expect(cookieOf(back)).not.toBe(cookie);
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
    expect(run).toHaveBeenCalledWith({
      actorId: 'actor_ana',
      accessToken: 'access_1',
      personActorId: 'actor_ana',
      personAccessToken: 'access_1',
      groupId: null,
    });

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

const AGENT_ID = 'agent_expert';
const ACTOR_TOKEN = 'Bearer access_1';

const sse = (frames: string[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const frame of frames) controller.enqueue(new TextEncoder().encode(frame));
        controller.close();
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
  );

const progress = (seq: number, row: Record<string, unknown>) =>
  `event: progress\nid: ${seq}\ndata: ${JSON.stringify({ seq, created_at: '2026-12-10T00:00:00Z', step: null, ...row })}\n\n`;

// What the session grant alone sees: the answer's text arrives as deltas
// with no event name, and every step is null.
const delta = (content: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;

const sessionRecord = (overrides: Record<string, unknown> = {}) => ({
  id: 'sess_ana',
  srn: 'srn:sessions:sess_ana',
  agent_id: AGENT_ID,
  conversation_id: 'conv_ana',
  actor_id: 'actor_ana',
  status: 'open',
  name: null,
  created_at: '2026-12-10T10:00:00.000Z',
  last_activity_at: '2026-12-10T10:05:00.000Z',
  ...overrides,
});

const summary = (overrides: Record<string, unknown> = {}) => ({
  id: 'sess_ana',
  name: null,
  status: 'open',
  created_at: '2026-12-10T10:00:00.000Z',
  last_activity_at: '2026-12-10T10:05:00.000Z',
  ...overrides,
});

const readEvents = async (response: Response) => {
  const text = await response.text();
  return text
    .split('\n\n')
    .filter((frame) => frame.trim())
    .map((frame) => {
      const event = /^event: (.*)$/m.exec(frame)?.[1];
      const data = /^data: (.*)$/m.exec(frame)?.[1];
      return { event, data: data ? (JSON.parse(data) as unknown) : undefined };
    });
};

describe('chat', () => {
  const signedIn = async () => {
    const { cookie, handler } = await verify();
    calls = [];
    return { cookie, handler };
  };

  it('finds the person’s open session with the Expert as the person', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(200, { data: [sessionRecord()], next_cursor: null }));
    const response = await handler.handler(get('chat/session', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ session: summary() });
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]?.url ?? '');
    expect(`${url.origin}${url.pathname}`).toBe(`${NATURALI}/sessions`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      agent_id: AGENT_ID,
      actor_id: 'actor_ana',
      status: 'open',
      limit: '1',
    });
    expect(calls[0]?.authorization).toBe(ACTOR_TOKEN);
  });

  it('answers no session when the person has none open', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(200, { data: [], next_cursor: null }));
    const response = await handler.handler(get('chat/session', cookie));
    expect(await response.json()).toEqual({ session: null });
  });

  it('reads the Expert before the first chat call of a fresh handler', async () => {
    const { cookie } = await signedIn();
    replies.push(reply(200, expert()), reply(200, { data: [], next_cursor: null }));
    const response = await experts().handler(get('chat/session', cookie));
    expect(response.status).toBe(200);
    expect(calls[0]).toEqual(expertRead);
    expect(calls[1]?.url).toContain(`agent_id=${AGENT_ID}`);
    expect(calls[1]?.authorization).toBe(ACTOR_TOKEN);
  });

  it('answers 502 EXPERT_UNAVAILABLE when the Expert cannot be read', async () => {
    const { cookie } = await signedIn();
    replies.push(refusal(404, 'RESOURCE_NOT_FOUND'));
    const response = await experts().handler(get('chat/session', cookie));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: 'EXPERT_UNAVAILABLE' } });
  });

  it('opens a new session for the person with the Expert’s agent', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(201, sessionRecord({ id: 'sess_new' })));
    const response = await handler.handler(post('chat/sessions', {}, cookie));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ session: summary({ id: 'sess_new' }) });
    expect(calls).toEqual([
      {
        url: `${NATURALI}/sessions`,
        method: 'POST',
        authorization: ACTOR_TOKEN,
        body: { agent_id: AGENT_ID, actor_id: 'actor_ana' },
      },
    ]);
  });

  it('lists the person’s open sessions with the Expert as the person', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, {
        data: [sessionRecord({ name: 'Horas extras' }), sessionRecord({ id: 'sess_old' })],
        next_cursor: 'cur_2',
      }),
    );
    const response = await handler.handler(get('chat/sessions?cursor=cur_1', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sessions: [summary({ name: 'Horas extras' }), summary({ id: 'sess_old' })],
      next_cursor: 'cur_2',
    });
    const url = new URL(calls[0]?.url ?? '');
    expect(`${url.origin}${url.pathname}`).toBe(`${NATURALI}/sessions`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      agent_id: AGENT_ID,
      actor_id: 'actor_ana',
      status: 'open',
      limit: '50',
      cursor: 'cur_1',
    });
    expect(calls[0]?.authorization).toBe(ACTOR_TOKEN);
  });

  it('refuses an oversized cursor without calling naturali', async () => {
    const { cookie, handler } = await signedIn();
    const response = await handler.handler(get(`chat/sessions?cursor=${'c'.repeat(513)}`, cookie));
    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('names a new session with the name sent, on one line and bounded', async () => {
    const { cookie, handler } = await signedIn();
    const long = `Minha cliente\n saiu   da empresa ${'x'.repeat(100)}`;
    replies.push(reply(201, sessionRecord({ id: 'sess_new', name: 'stored' })));
    const response = await handler.handler(post('chat/sessions', { name: long }, cookie));
    expect(response.status).toBe(201);
    const name = (calls[0]!.body as { name: string }).name;
    expect(name.startsWith('Minha cliente saiu da empresa x')).toBe(true);
    expect(name).toHaveLength(80);
    expect(name.endsWith('…')).toBe(true);
    expect(await response.json()).toEqual({ session: summary({ id: 'sess_new', name: 'stored' }) });
  });

  it('reads the session’s history through the session, every page', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, sessionRecord()),
      reply(200, {
        data: [
          { document_id: 'doc_1', role: 'user', position: 0, content: 'Hi' },
          { document_id: 'doc_s', role: 'system', position: 1, content: 'internal' },
        ],
        next_cursor: 'cur_2',
      }),
      reply(200, {
        data: [{ document_id: 'doc_2', role: 'assistant', position: 2, content: 'Hello, Ana.' }],
        next_cursor: null,
      }),
    );
    const response = await handler.handler(get('chat/sessions/sess_ana/messages', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      messages: [
        { id: 'doc_1', role: 'user', content: 'Hi' },
        { id: 'doc_2', role: 'assistant', content: 'Hello, Ana.' },
      ],
      generating: false,
    });
    expect(calls.map((call) => call.url)).toEqual([
      `${NATURALI}/sessions/sess_ana`,
      `${NATURALI}/sessions/sess_ana/messages?limit=100`,
      `${NATURALI}/sessions/sess_ana/messages?limit=100&cursor=cur_2`,
    ]);
    expect(calls.every((call) => call.authorization === ACTOR_TOKEN)).toBe(true);
  });

  it('says with the history whether a turn is still running', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, sessionRecord({ generating_at: '2026-12-10T10:05:00.000Z' })),
      reply(200, {
        data: [{ document_id: 'doc_1', role: 'user', position: 0, content: 'Hi' }],
        next_cursor: null,
      }),
    );
    const response = await handler.handler(get('chat/sessions/sess_ana/messages', cookie));
    expect(await response.json()).toEqual({
      messages: [{ id: 'doc_1', role: 'user', content: 'Hi' }],
      generating: true,
    });
  });

  it('posts a message and streams the turn as it runs', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, sessionRecord()),
      reply(201, { role: 'user', content: 'What next?', document_id: 'doc_3' }),
      sse([
        `event: accepted\ndata: ${JSON.stringify({ status: 'accepted', session_id: 'sess_ana', generation_id: 'gen_1', trace_id: 'trace_1' })}\n\n`,
        ': heartbeat\n\n',
        progress(1, { type: 'generations.started' }),
        delta('Open '),
        progress(2, { type: 'generations.step_ended', step_index: 0 }),
        delta('your case.'),
        delta(''),
        progress(3, { type: 'generations.step_ended', step_index: 1 }),
        progress(4, { type: 'generations.completed', status: 'completed' }),
        'data: [DONE]\n\n',
      ]),
    );
    const response = await handler.handler(
      post('chat/sessions/sess_ana/messages', { message: ' What next? ' }, cookie),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    expect(await readEvents(response)).toEqual([
      { event: 'text', data: { text: 'Open ' } },
      { event: 'text', data: { text: 'your case.' } },
      { event: 'done', data: { status: 'completed' } },
    ]);
    expect(calls).toEqual([
      { url: `${NATURALI}/sessions/sess_ana`, method: 'GET', authorization: ACTOR_TOKEN, body: undefined },
      {
        url: `${NATURALI}/sessions/sess_ana/messages`,
        method: 'POST',
        authorization: ACTOR_TOKEN,
        body: { message: 'What next?' },
      },
      {
        url: `${NATURALI}/sessions/sess_ana/generate`,
        method: 'POST',
        authorization: ACTOR_TOKEN,
        body: { stream: true },
      },
    ]);
  });

  it('answers what a message cites, its sources named once with the project key', async () => {
    const { cookie, handler } = await signedIn();
    const citation = (over: Record<string, unknown>) => ({
      origin: 'retrieval',
      document_id: 'doc_guide',
      file_id: null,
      page: 3,
      page_end: 4,
      quoted_text: 'at most 40 mg',
      source_span: { start: 0, end: 13 },
      answer_span: { start: 4, end: 9 },
      ...over,
    });
    const history = {
      data: [
        {
          document_id: 'doc_2',
          role: 'assistant',
          content: 'Up to 40 mg.',
          citations: [
            citation({}),
            citation({ document_id: null, file_id: 'file_1', page: null, page_end: null }),
            citation({ answer_span: null }),
          ],
        },
        { document_id: 'doc_3', role: 'assistant', content: 'Yes.', citations: null },
      ],
      next_cursor: null,
    };
    replies.push(
      reply(200, sessionRecord()),
      reply(200, history),
      reply(200, { id: 'doc_guide', filename: 'guide.pdf', title: 'Pricing guide' }),
      refusal(403, 'FORBIDDEN'),
      reply(200, sessionRecord()),
      reply(200, history),
      refusal(403, 'FORBIDDEN'),
    );
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const read = async () =>
      (await handler.handler(get('chat/sessions/sess_ana/messages', cookie))).json();
    const quoted = { start: 4, end: 9, quote: 'at most 40 mg' };
    const expected = {
      messages: [
        {
          id: 'doc_2',
          role: 'assistant',
          content: 'Up to 40 mg.',
          citations: [
            { ...quoted, page: 3, page_end: 4, source_name: 'Pricing guide' },
            { ...quoted, page: null, page_end: null, source_name: null },
          ],
        },
        { id: 'doc_3', role: 'assistant', content: 'Yes.' },
      ],
      generating: false,
    };
    expect(await read()).toEqual(expected);
    expect(await read()).toEqual(expected);
    const named = calls.filter((call) => call.url === `${NATURALI}/documents/doc_guide`);
    expect(named).toHaveLength(1);
    expect(named[0]!.authorization).not.toBe(ACTOR_TOKEN);
    errors.mockRestore();
  });

  it('renders the text deltas once, not a step’s text as well', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, sessionRecord()),
      reply(201, { role: 'user', content: 'Hi' }),
      sse([
        delta('Hello.'),
        progress(1, {
          type: 'generations.step_ended',
          step_index: 0,
          step: { index: 0, text: 'Hello.' },
        }),
        progress(2, { type: 'generations.completed', status: 'completed' }),
        'data: [DONE]\n\n',
      ]),
    );
    const response = await handler.handler(
      post('chat/sessions/sess_ana/messages', { message: 'Hi' }, cookie),
    );
    expect(await readEvents(response)).toEqual([
      { event: 'text', data: { text: 'Hello.' } },
      { event: 'done', data: { status: 'completed' } },
    ]);
  });

  it('ends the stream with the error naturali sends after it opened', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, sessionRecord()),
      reply(201, { role: 'user', content: 'Hi' }),
      sse([
        progress(1, { type: 'generations.started' }),
        `data: ${JSON.stringify({ error: { code: 'AI_PROVIDER_ERROR', message: 'Provider returned 500', meta: { generation_id: 'gen_1' } } })}\n\n`,
      ]),
    );
    const response = await handler.handler(
      post('chat/sessions/sess_ana/messages', { message: 'Hi' }, cookie),
    );
    expect(await readEvents(response)).toEqual([
      { event: 'error', data: { error: { code: 'AI_PROVIDER_ERROR', message: 'Provider returned 500' } } },
    ]);
  });

  it('reports a stream that stops without finishing', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, sessionRecord()),
      reply(201, { role: 'user', content: 'Hi' }),
      sse([progress(1, { type: 'generations.started' })]),
    );
    const response = await handler.handler(
      post('chat/sessions/sess_ana/messages', { message: 'Hi' }, cookie),
    );
    expect(await readEvents(response)).toEqual([
      { event: 'error', data: { error: { code: 'STREAM_INTERRUPTED', message: 'The answer stopped before it finished.' } } },
    ]);
  });

  it('refuses an empty message without calling naturali', async () => {
    const { cookie, handler } = await signedIn();
    const response = await handler.handler(
      post('chat/sessions/sess_ana/messages', { message: '  ' }, cookie),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    expect(calls).toHaveLength(0);
  });

  it('sends the keys on with the session, the message and the turn', async () => {
    const { cookie, handler } = await signedIn();
    const bodies = () => calls.filter((call) => call.method === 'POST').map((call) => call.body);
    replies.push(reply(201, sessionRecord()));
    await handler.handler(post('chat/sessions', { name: 'Hi', idempotency_key: 'key-1' }, cookie));
    expect(bodies()).toEqual([
      { agent_id: AGENT_ID, actor_id: 'actor_ana', name: 'Hi', idempotency_key: 'key-1' },
    ]);
    for (const [keys, turnKey] of [
      [{ idempotency_key: 'key-1' }, 'key-1'],
      [{ idempotency_key: 'key-1', turn_idempotency_key: 'key-2' }, 'key-2'],
    ] as const) {
      calls = [];
      replies.push(reply(200, sessionRecord()), reply(200, {}), sse(['data: [DONE]\n\n']));
      await handler.handler(
        post('chat/sessions/sess_ana/messages', { message: 'Hi', ...keys }, cookie),
      );
      expect(bodies()).toEqual([
        { message: 'Hi', idempotency_key: 'key-1' },
        { stream: true, idempotency_key: turnKey },
      ]);
    }
  });

  it.each([[''], ['two words'], ['k'.repeat(256)], [1], [null]])(
    'refuses the key %j without calling naturali',
    async (key) => {
      const { cookie, handler } = await signedIn();
      for (const request of [
        post('chat/sessions', { idempotency_key: key }, cookie),
        post('chat/sessions/sess_ana/messages', { message: 'Hi', idempotency_key: key }, cookie),
        post('chat/sessions/sess_ana/messages', { message: 'Hi', turn_idempotency_key: key }, cookie),
      ]) {
        const response = await handler.handler(request);
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
      }
      expect(calls).toHaveLength(0);
    },
  );

  it('relays naturali’s 404 for a session that is not the person’s', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(404, 'RESOURCE_NOT_FOUND'));
    const read = await handler.handler(get('chat/sessions/sess_bia/messages', cookie));
    expect(read.status).toBe(404);
    expect(await read.json()).toEqual({
      error: { code: 'RESOURCE_NOT_FOUND', message: 'RESOURCE_NOT_FOUND message' },
    });
    replies.push(refusal(404, 'RESOURCE_NOT_FOUND'));
    const write = await handler.handler(
      post('chat/sessions/sess_bia/messages', { message: 'Hi' }, cookie),
    );
    expect(write.status).toBe(404);
    expect(calls.map((call) => `${call.method} ${call.url} ${call.authorization}`)).toEqual([
      `GET ${NATURALI}/sessions/sess_bia ${ACTOR_TOKEN}`,
      `GET ${NATURALI}/sessions/sess_bia ${ACTOR_TOKEN}`,
    ]);
  });

  it('answers 404 for a session with another agent', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(200, sessionRecord({ agent_id: 'agent_other' })));
    const response = await handler.handler(get('chat/sessions/sess_ana/messages', cookie));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'RESOURCE_NOT_FOUND' } });
    expect(calls).toHaveLength(1);
  });

  it('answers 404 for a malformed session id without calling naturali', async () => {
    const { cookie, handler } = await signedIn();
    const response = await handler.handler(get('chat/sessions/..%2Fsessions/messages', cookie));
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('refuses the chat to someone not signed in', async () => {
    const handler = experts();
    for (const request of [
      get('chat/session'),
      get('chat/sessions'),
      post('chat/sessions', {}),
      get('chat/sessions/sess_ana/messages'),
      post('chat/sessions/sess_ana/messages', { message: 'Hi' }),
    ]) {
      const response = await handler.handler(request);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    }
    expect(calls).toHaveLength(0);
  });

  it('chats with the refreshed token and carries the rotated cookie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { cookie, handler } = await signedIn();
    vi.setSystemTime(Date.now() + 601 * 1000);
    replies.push(reply(200, signIn(2)), reply(200, { data: [], next_cursor: null }));
    const response = await handler.handler(get('chat/session', cookie));
    expect(response.status).toBe(200);
    expect(calls.map((call) => call.authorization)).toEqual([
      `Bearer ${API_KEY}`,
      'Bearer access_2',
    ]);
    expect(calls[0]?.url).toBe(`${NATURALI}/actor-tokens/refresh`);
    expect(response.headers.get('set-cookie')).toMatch(/^experts_session=[A-Za-z0-9_-]+; /);
  });
});

describe('a refused access token', () => {
  const signedIn = async () => {
    const { cookie, handler } = await verify();
    calls = [];
    return { cookie, handler };
  };
  const cleared = (response: Response) =>
    expect(response.headers.get('set-cookie')).toMatch(/^experts_session=; .*Max-Age=0/);

  it('signs the person out once a refresh is refused too', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(401, 'ACTOR_TOKEN_INVALID'), refusal(401, 'ACTOR_TOKEN_INVALID'));
    const response = await handler.handler(get('chat/session', cookie));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    cleared(response);
    expect(calls.map((call) => [call.url, call.authorization])).toEqual([
      [expect.stringContaining(`${NATURALI}/sessions?`), ACTOR_TOKEN],
      [`${NATURALI}/actor-tokens/refresh`, `Bearer ${API_KEY}`],
    ]);
  });

  it('keeps the session on the refreshed tokens when the refresh succeeds', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(401, 'ACTOR_TOKEN_INVALID'), reply(200, signIn(2)));
    const response = await handler.handler(get('chat/session', cookie));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'ACTOR_TOKEN_INVALID' } });
    const rotated = cookieOf(response);
    expect(rotated).not.toBe(cookie);
    expect(await handler.getSession(get('session', rotated))).toMatchObject({
      signedIn: true,
      accessToken: 'access_2',
    });
  });

  it('refreshes no second time in a request that already refreshed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { cookie, handler } = await signedIn();
    vi.setSystemTime(Date.now() + 601 * 1000);
    replies.push(reply(200, signIn(2)), refusal(401, 'ACTOR_TOKEN_INVALID'));
    const response = await handler.handler(get('chat/session', cookie));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    cleared(response);
    expect(calls.map((call) => call.authorization)).toEqual([`Bearer ${API_KEY}`, 'Bearer access_2']);
  });

  it('keeps the cookie when naturali does not answer the refresh', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(401, 'ACTOR_TOKEN_INVALID'), refusal(503, 'SERVICE_UNAVAILABLE'));
    const response = await handler.handler(get('chat/session', cookie));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: 'SESSION_UNAVAILABLE' } });
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('signs nobody out on a 401 to the project key', async () => {
    const { cookie } = await signedIn();
    replies.push(refusal(401, 'UNAUTHENTICATED'));
    const response = await experts().handler(get('chat/session', cookie));
    expect(response.status).toBe(502);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(calls.map((call) => call.authorization)).toEqual([`Bearer ${API_KEY}`]);
  });

  it('signs in again on the account naturali answers', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(401, 'ACTOR_TOKEN_INVALID'), refusal(401, 'ACTOR_TOKEN_INVALID'));
    await handler.handler(get('chat/session', cookie));
    replies.push(reply(201, signIn(3, { actor_id: 'actor_kept', created: false })));
    const again = await handler.handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
    );
    expect(await again.json()).toMatchObject({ actor: { id: 'actor_kept' } });
    expect(await handler.getSession(get('session', cookieOf(again)))).toMatchObject({
      signedIn: true,
      actorId: 'actor_kept',
      accessToken: 'access_3',
    });
  });
});

const playbookRecord = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  name: id === 'pbk_entry' ? 'onboarding' : 'month',
  description: id === 'pbk_entry' ? 'The person and their business.' : 'One case per month.',
  version: 3,
  definition: {
    subject:
      id === 'pbk_entry'
        ? { per: 'actor' }
        : { schema: { type: 'string' }, description: 'The month, as YYYY-MM' },
    nodes: [],
  },
  ...overrides,
});

const monthDefinition = {
  subject: { schema: { type: 'string' }, description: 'The month, as YYYY-MM' },
  nodes: [
    {
      id: 'sales',
      title: 'Sales',
      kind: 'collect',
      inputs: [
        {
          name: 'revenue',
          schema: { type: 'number', title: 'Revenue', minimum: 0 },
          description: 'What was sold',
          source: 'manual',
        },
        { name: 'discounts', schema: { type: 'number' }, required: true },
        {
          name: 'channels',
          schema: {
            type: 'array',
            items: { anyOf: [{ const: 'store', title: 'Physical store' }, { const: 'online' }] },
          },
        },
        { name: 'regime', schema: { type: 'string', enum: ['simple', 'presumed'] } },
        {
          name: 'month',
          schema: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}$' },
          source: { case: 'subject' },
        },
      ],
    },
    {
      id: 'result',
      title: 'Result',
      kind: 'execute',
      final: true,
      inputs: [{ name: 'revenue', schema: { type: 'number' }, source: { node_id: 'sales', field: 'output.revenue' } }],
      executor: { type: 'tool', id: 'tool_calc' },
    },
  ],
};

const caseRecord = (overrides: Record<string, unknown> = {}) => ({
  id: 'pbk_case_oct',
  playbook_id: 'pbk_month',
  playbook_version: 2,
  subject: '2026-10',
  actor_id: 'actor_ana',
  revision: 4,
  created_at: '2026-12-10T10:00:00.000Z',
  updated_at: '2026-12-10T10:05:00.000Z',
  nodes: [
    {
      id: 'sales',
      state: 'done',
      missing: [],
      inputs: [
        { name: 'revenue', value: 30000, revision: 1 },
        { name: 'discounts', value: 0, revision: 2 },
        { name: 'month', value: '2026-10', revision: 1 },
      ],
      output: { value: { revenue: 30000, discounts: 0 }, revision: 3 },
    },
    {
      id: 'result',
      state: 'done',
      missing: [],
      inputs: [{ name: 'revenue', value: 30000, revision: 3 }],
      output: {
        value: {
          net: 30000,
          presentation: {
            summary: { label: 'Net', value: 30000, format: 'currency', currency: 'BRL' },
            rows: [
              { label: 'Revenue', value: 30000, format: 'currency', currency: 'BRL', emphasis: true },
              { label: 'Broken', value: { nested: true }, format: 'currency' },
              { value: 1, format: 'number' },
            ],
            indicators: [{ label: 'Margin', value: 50.3, format: 'percent' }],
          },
        },
        revision: 4,
      },
    },
  ],
  ...overrides,
});

describe('data', () => {
  const signedIn = async () => {
    const { cookie, handler } = await verify();
    calls = [];
    return { cookie, handler };
  };

  const projectRead = (path: string) => ({
    url: `${NATURALI}/${path}`,
    method: 'GET',
    authorization: `Bearer ${API_KEY}`,
    body: undefined,
  });

  it('lists the Expert’s playbooks, entry first, read with the project key', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(200, playbookRecord('pbk_entry')), reply(200, playbookRecord('pbk_month')));
    const response = await handler.handler(get('data/playbooks', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      playbooks: [
        {
          id: 'pbk_entry',
          name: 'onboarding',
          description: 'The person and their business.',
          entry: true,
          per_actor: true,
          subject: null,
        },
        {
          id: 'pbk_month',
          name: 'month',
          description: 'One case per month.',
          entry: false,
          per_actor: false,
          subject: 'The month, as YYYY-MM',
        },
      ],
    });
    expect(calls).toEqual([projectRead('playbooks/pbk_entry'), projectRead('playbooks/pbk_month')]);

    const again = await handler.handler(get('data/playbooks', cookie));
    expect(again.status).toBe(200);
    expect(calls).toHaveLength(2);
  });

  it('answers 502 EXPERT_UNAVAILABLE when a playbook cannot be read, and retries next time', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(403, 'PERMISSION_DENIED'), reply(200, playbookRecord('pbk_month')));
    const response = await handler.handler(get('data/playbooks', cookie));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: 'EXPERT_UNAVAILABLE' } });
    replies.push(reply(200, playbookRecord('pbk_entry')), reply(200, playbookRecord('pbk_month')));
    expect((await handler.handler(get('data/playbooks', cookie))).status).toBe(200);
  });

  it('lists the person’s cases in a playbook with their token', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, playbookRecord('pbk_entry')),
      reply(200, playbookRecord('pbk_month')),
      reply(200, { data: [caseRecord()], next_cursor: 'next_page' }),
    );
    const response = await handler.handler(get('data/playbooks/pbk_month/cases', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      cases: [
        {
          id: 'pbk_case_oct',
          playbook_id: 'pbk_month',
          subject: '2026-10',
          created_at: '2026-12-10T10:00:00.000Z',
          updated_at: '2026-12-10T10:05:00.000Z',
        },
      ],
      next_cursor: 'next_page',
    });
    const url = new URL(calls[2]?.url ?? '');
    expect(`${url.origin}${url.pathname}`).toBe(`${NATURALI}/playbook-cases`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      playbook_id: 'pbk_month',
      actor_id: 'actor_ana',
      limit: '50',
    });
    expect(calls[2]?.authorization).toBe(ACTOR_TOKEN);
  });

  it('answers 404 for a playbook that is not the Expert’s without listing cases', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(200, playbookRecord('pbk_entry')), reply(200, playbookRecord('pbk_month')));
    const response = await handler.handler(get('data/playbooks/pbk_other/cases', cookie));
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(2);
  });

  it('lays a case out by its version’s definition, read once', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, playbookRecord('pbk_entry')),
      reply(200, playbookRecord('pbk_month')),
      reply(200, caseRecord()),
      reply(200, { playbook_id: 'pbk_month', version: 2, config: { definition: monthDefinition } }),
    );
    const response = await handler.handler(get('data/playbooks/pbk_month/cases/pbk_case_oct', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      case: {
        id: 'pbk_case_oct',
        playbook_id: 'pbk_month',
        subject: '2026-10',
        created_at: '2026-12-10T10:00:00.000Z',
        updated_at: '2026-12-10T10:05:00.000Z',
        paused: null,
        nodes: [
          {
            id: 'sales',
            title: 'Sales',
            kind: 'collect',
            state: 'done',
            final: false,
            missing: [],
            fields: [
              {
                name: 'revenue',
                title: 'Revenue',
                description: 'What was sold',
                type: 'number',
                format: null,
                options: null,
                minimum: 0,
                maximum: null,
                pattern: null,
                required: false,
                manual: true,
                editable: true,
                value: 30000,
                revision: 1,
              },
              {
                name: 'discounts',
                title: null,
                description: null,
                type: 'number',
                format: null,
                options: null,
                minimum: null,
                maximum: null,
                pattern: null,
                required: true,
                manual: true,
                editable: true,
                value: 0,
                revision: 2,
              },
              {
                name: 'channels',
                title: null,
                description: null,
                type: 'array',
                format: null,
                options: { store: 'Physical store', online: null },
                minimum: null,
                maximum: null,
                pattern: null,
                required: false,
                manual: true,
                editable: true,
                value: null,
                revision: null,
              },
              {
                name: 'regime',
                title: null,
                description: null,
                type: 'string',
                format: null,
                options: { simple: null, presumed: null },
                minimum: null,
                maximum: null,
                pattern: null,
                required: false,
                manual: true,
                editable: true,
                value: null,
                revision: null,
              },
              {
                name: 'month',
                title: null,
                description: null,
                type: 'string',
                format: null,
                options: null,
                minimum: null,
                maximum: null,
                pattern: '^[0-9]{4}-[0-9]{2}$',
                required: false,
                manual: false,
                editable: false,
                value: '2026-10',
                revision: 1,
              },
            ],
            output: null,
            presentation: null,
            upstream: null,
            decision_id: null,
            decision_expired: false,
          },
          {
            id: 'result',
            title: 'Result',
            kind: 'execute',
            state: 'done',
            final: true,
            missing: [],
            fields: [],
            output: caseRecord().nodes[1]?.output?.value,
            presentation: {
              summary: { label: 'Net', value: 30000, format: 'currency', currency: 'BRL' },
              rows: [
                {
                  label: 'Revenue',
                  value: 30000,
                  format: 'currency',
                  currency: 'BRL',
                  emphasis: true,
                  deduction: false,
                },
              ],
              indicators: [{ label: 'Margin', value: 50.3, format: 'percent' }],
            },
            upstream: null,
            decision_id: null,
            decision_expired: false,
          },
        ],
      },
    });
    expect(calls[2]?.url).toBe(`${NATURALI}/playbook-cases/pbk_case_oct?actor_id=actor_ana`);
    expect(calls[2]?.authorization).toBe(ACTOR_TOKEN);
    expect(calls[3]).toEqual(projectRead('playbooks/pbk_month/versions/2'));

    replies.push(reply(200, caseRecord()));
    const again = await handler.handler(get('data/playbooks/pbk_month/cases/pbk_case_oct', cookie));
    expect(again.status).toBe(200);
    expect(calls).toHaveLength(5);
  });

  describe('the case a conversation works on', () => {
    const playbooks = () => [
      reply(200, playbookRecord('pbk_entry')),
      reply(200, playbookRecord('pbk_month')),
    ];
    const ask = async (cookie: string, handler: Awaited<ReturnType<typeof signedIn>>['handler']) => {
      const response = await handler.handler(get('chat/sessions/sess_ana/case', cookie));
      return { status: response.status, body: await response.json() };
    };

    it('is the one naturali names on the session', async () => {
      const { cookie, handler } = await signedIn();
      replies.push(
        reply(200, sessionRecord({ playbook_case_id: 'pbk_case_oct' })),
        ...playbooks(),
        reply(200, caseRecord()),
      );
      expect(await ask(cookie, handler)).toEqual({
        status: 200,
        body: { case: { playbook_id: 'pbk_month', case_id: 'pbk_case_oct' } },
      });
      expect(calls.at(-1)?.authorization).toBe(ACTOR_TOKEN);
    });

    it('is none when naturali names none, or one that is gone or not the Expert’s', async () => {
      const { cookie, handler } = await signedIn();
      replies.push(reply(200, sessionRecord({ playbook_case_id: null })));
      expect((await ask(cookie, handler)).body).toEqual({ case: null });
      replies.push(reply(200, sessionRecord()));
      const before = calls.length;
      expect((await ask(cookie, handler)).body).toEqual({ case: null });
      expect(calls).toHaveLength(before + 1);
      const named = reply(200, sessionRecord({ playbook_case_id: 'pbk_case_oct' }));
      replies.push(named.clone(), ...playbooks(), refusal(404, 'RESOURCE_NOT_FOUND'));
      expect((await ask(cookie, handler)).body).toEqual({ case: null });
      replies.push(named, reply(200, caseRecord({ playbook_id: 'pbk_other' })));
      expect((await ask(cookie, handler)).body).toEqual({ case: null });
    });

    it('lists those changed since the conversation started and the one it is on, as opened', async () => {
      const { cookie, handler } = await signedIn();
      const old = { updated_at: '2026-12-01T10:00:00.000Z' };
      const record = (id: string, playbook_id: string, day: string, own = {}) =>
        caseRecord({ id, playbook_id, created_at: `2026-11-${day}T10:00:00.000Z`, ...own });
      const page = (...data: unknown[]) => reply(200, { data, next_cursor: null });
      replies.push(
        reply(200, sessionRecord({ playbook_case_id: 'pbk_case_me' })),
        ...playbooks(),
        page(record('pbk_case_me', 'pbk_entry', '09', old)),
        page(record('pbk_case_oct', 'pbk_month', '05'), record('pbk_case_sep', 'pbk_month', '04', old)),
      );
      const response = await handler.handler(get('chat/sessions/sess_ana/cases', cookie));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { cases: { id: string }[] };
      expect(body.cases.map((item) => item.id)).toEqual(['pbk_case_oct', 'pbk_case_me']);
      expect(calls.at(-1)?.authorization).toBe(ACTOR_TOKEN);
    });

    it('answers 404 for a session of another agent', async () => {
      const { cookie, handler } = await signedIn();
      replies.push(reply(200, sessionRecord({ agent_id: 'agent_other' })));
      expect((await ask(cookie, handler)).status).toBe(404);
    });
  });

  it('answers 404 for a case of another playbook', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, playbookRecord('pbk_entry')),
      reply(200, playbookRecord('pbk_month')),
      reply(200, caseRecord({ playbook_id: 'pbk_entry' })),
    );
    const response = await handler.handler(get('data/playbooks/pbk_month/cases/pbk_case_oct', cookie));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'RESOURCE_NOT_FOUND' } });
    expect(calls).toHaveLength(3);
  });

  it('relays naturali’s 404 for a case that is not the person’s', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, playbookRecord('pbk_entry')),
      reply(200, playbookRecord('pbk_month')),
      refusal(404, 'RESOURCE_NOT_FOUND'),
    );
    const response = await handler.handler(get('data/playbooks/pbk_month/cases/pbk_case_x', cookie));
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(3);
  });

  it('refuses the data to someone not signed in', async () => {
    for (const path of [
      'data/playbooks',
      'data/playbooks/pbk_month/cases',
      'data/playbooks/pbk_month/cases/pbk_case_oct',
    ]) {
      const response = await experts().handler(get(path));
      expect(response.status).toBe(401);
    }
    const created = await experts().handler(post('data/playbooks/pbk_month/cases', { subject: '2026-11' }));
    expect(created.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  describe('answering and confirming', () => {
    const reviewDefinition = {
      ...monthDefinition,
      nodes: [
        ...monthDefinition.nodes,
        {
          id: 'review',
          title: 'Review',
          kind: 'decision',
          inputs: [
            { name: 'revenue', schema: { type: 'number' }, source: { node_id: 'sales', field: 'output.revenue' } },
          ],
        },
      ],
    };
    const reviewCase = (review: Record<string, unknown> = {}, overrides: Record<string, unknown> = {}) =>
      caseRecord({
        nodes: [
          ...caseRecord().nodes,
          {
            id: 'review',
            state: 'ready',
            missing: [],
            blocked_by: [],
            decision_id: 'dcs_1',
            inputs: [{ name: 'revenue', value: 30000, revision: 3 }],
            ...review,
          },
        ],
        ...overrides,
      });
    const caseRead = (read: unknown = reviewCase()) => {
      replies.push(
        reply(200, playbookRecord('pbk_entry')),
        reply(200, playbookRecord('pbk_month')),
        reply(200, read),
        reply(200, { playbook_id: 'pbk_month', version: 2, config: { definition: reviewDefinition } }),
      );
    };

    it('writes the person’s answers with their token and answers the case again', async () => {
      const { cookie, handler } = await signedIn();
      caseRead();
      replies.push(reply(200, reviewCase()), reply(200, reviewCase({}, { updated_at: '2026-12-10T11:00:00.000Z' })));
      const writes = [{ node_id: 'sales', name: 'revenue', value: 31000, expected_revision: 1 }];
      const response = await handler.handler(
        post('data/playbooks/pbk_month/cases/pbk_case_oct/inputs', { inputs: writes }, cookie),
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { case: { updated_at: string } };
      expect(body.case.updated_at).toBe('2026-12-10T11:00:00.000Z');
      expect(calls[4]).toEqual({
        url: `${NATURALI}/playbook-cases/pbk_case_oct/inputs`,
        method: 'POST',
        authorization: ACTOR_TOKEN,
        body: { inputs: writes },
      });
      expect(calls[5]?.url).toBe(`${NATURALI}/playbook-cases/pbk_case_oct?actor_id=actor_ana`);
    });

    it('writes an answer the page draws no editor for', async () => {
      const { cookie, handler } = await signedIn();
      const items = { type: 'array', items: { type: 'object', properties: { text: { type: 'string' } } } };
      replies.push(
        reply(200, playbookRecord('pbk_entry')),
        reply(200, playbookRecord('pbk_month')),
        reply(200, reviewCase()),
        reply(200, {
          playbook_id: 'pbk_month',
          version: 2,
          config: {
            definition: {
              ...reviewDefinition,
              nodes: reviewDefinition.nodes.map((node) =>
                node.id === 'sales'
                  ? { ...node, inputs: [...node.inputs, { name: 'evidence', schema: items, source: 'manual' }] }
                  : node,
              ),
            },
          },
        }),
        reply(200, reviewCase()),
        reply(200, reviewCase()),
      );
      const inputs = [
        { node_id: 'sales', name: 'evidence', value: [{ text: 'Payslip' }], expected_revision: null },
      ];
      const response = await handler.handler(
        post('data/playbooks/pbk_month/cases/pbk_case_oct/inputs', { inputs }, cookie),
      );
      expect(response.status).toBe(200);
      expect(calls[4]).toMatchObject({ method: 'POST', authorization: ACTOR_TOKEN, body: { inputs } });
      const body = (await response.json()) as { case: { nodes: { fields: unknown[] }[] } };
      expect(body.case.nodes[0]?.fields).toContainEqual(
        expect.objectContaining({ name: 'evidence', manual: true, editable: false }),
      );
    });

    it('writes no answer to a field the person does not fill', async () => {
      const { cookie, handler } = await signedIn();
      for (const [round, write] of [
        { node_id: 'sales', name: 'month', value: '2026-11', expected_revision: 1 },
        { node_id: 'result', name: 'revenue', value: 1, expected_revision: 3 },
        { node_id: 'review', name: 'revenue', value: 1, expected_revision: 3 },
        { node_id: 'sales', name: 'unknown', value: 1, expected_revision: null },
      ].entries()) {
        // The playbooks and the definition are read once, then cached.
        if (round === 0) caseRead();
        else replies.push(reply(200, reviewCase()));
        const response = await handler.handler(
          post('data/playbooks/pbk_month/cases/pbk_case_oct/inputs', { inputs: [write] }, cookie),
        );
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
      }
      expect(calls.some((call) => call.method === 'POST')).toBe(false);
    });

    it('refuses a malformed write before calling naturali', async () => {
      const { cookie, handler } = await signedIn();
      for (const body of [
        {},
        { inputs: [] },
        { inputs: [{ node_id: 'sales', name: 'revenue', value: 1 }] },
        { inputs: [{ node_id: 'sales', name: 'revenue', expected_revision: 1 }] },
        { inputs: [{ node_id: 7, name: 'revenue', value: 1, expected_revision: 1 }] },
      ]) {
        const response = await handler.handler(
          post('data/playbooks/pbk_month/cases/pbk_case_oct/inputs', body, cookie),
        );
        expect(response.status).toBe(400);
      }
      expect(calls).toHaveLength(0);
    });

    it('relays a conflict when the answer moved since it was read', async () => {
      const { cookie, handler } = await signedIn();
      caseRead();
      replies.push(refusal(409, 'PLAYBOOK_INPUT_CONFLICT', { conflicts: [{ node_id: 'sales', name: 'revenue' }] }));
      const response = await handler.handler(
        post(
          'data/playbooks/pbk_month/cases/pbk_case_oct/inputs',
          { inputs: [{ node_id: 'sales', name: 'revenue', value: 1, expected_revision: 0 }] },
          cookie,
        ),
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ error: { code: 'PLAYBOOK_INPUT_CONFLICT' } });
    });

    it('answers 404 for a case of another playbook without writing', async () => {
      const { cookie, handler } = await signedIn();
      replies.push(
        reply(200, playbookRecord('pbk_entry')),
        reply(200, playbookRecord('pbk_month')),
        reply(200, caseRecord({ playbook_id: 'pbk_entry' })),
      );
      const response = await handler.handler(
        post(
          'data/playbooks/pbk_month/cases/pbk_case_oct/inputs',
          { inputs: [{ node_id: 'sales', name: 'revenue', value: 1, expected_revision: 1 }] },
          cookie,
        ),
      );
      expect(response.status).toBe(404);
      expect(calls).toHaveLength(3);
    });

    const confirmation = (body: unknown, cookie: string) =>
      post('data/playbooks/pbk_month/cases/pbk_case_oct/nodes/review/confirmation', body, cookie);
    const answerCall = (answer: Record<string, unknown>) => ({
      url: `${NATURALI}/decisions/dcs_1/answer`,
      method: 'POST',
      authorization: ACTOR_TOKEN,
      body: { answers: [{ name: 'approval', ...answer }] },
    });

    it('shows a decision node with its pending decision, and one whose decision expired', async () => {
      const { cookie, handler } = await signedIn();
      caseRead();
      const pending = await handler.handler(get('data/playbooks/pbk_month/cases/pbk_case_oct', cookie));
      const body = (await pending.json()) as { case: { nodes: Record<string, unknown>[] } };
      expect(body.case.nodes[2]).toMatchObject({
        id: 'review',
        kind: 'decision',
        state: 'ready',
        decision_id: 'dcs_1',
        decision_expired: false,
        fields: [{ name: 'revenue', value: 30000, revision: 3, editable: false }],
      });
      for (const [review, expired] of [
        [{ decision_id: null }, true],
        [{ decision_id: null, state: 'stale' }, true],
        [{ decision_id: null, state: 'rejected' }, false],
        [{ decision_id: null, state: 'done' }, false],
        [{ decision_id: null, state: 'blocked', missing: ['revenue'] }, false],
      ] as const) {
        replies.push(reply(200, reviewCase(review)));
        const read = await handler.handler(get('data/playbooks/pbk_month/cases/pbk_case_oct', cookie));
        const view = (await read.json()) as { case: { nodes: Record<string, unknown>[] } };
        expect(view.case.nodes[2]).toMatchObject({ decision_id: null, decision_expired: expired });
      }
    });

    it('approves a node by answering its pending decision with the person’s token', async () => {
      const { cookie, handler } = await signedIn();
      caseRead();
      replies.push(reply(200, { id: 'dcs_1', status: 'completed' }), reply(200, reviewCase({ state: 'done', decision_id: null })));
      const response = await handler.handler(confirmation({ decision: 'approve', decision_id: 'dcs_1' }, cookie));
      expect(response.status).toBe(200);
      expect(calls[4]).toEqual(answerCall({ approved: true }));
      expect(calls[5]?.url).toBe(`${NATURALI}/playbook-cases/pbk_case_oct?actor_id=actor_ana`);
      const body = (await response.json()) as { case: { nodes: Record<string, unknown>[] } };
      expect(body.case.nodes[2]).toMatchObject({ state: 'done', decision_id: null });
      expect(calls.some((call) => call.url.includes('/confirmation'))).toBe(false);
    });

    it('rejects a node with the reason, and answers a stale node’s decision', async () => {
      const { cookie, handler } = await signedIn();
      caseRead(reviewCase({ state: 'stale' }));
      replies.push(reply(200, { id: 'dcs_1', status: 'completed' }), reply(200, reviewCase({ state: 'rejected', decision_id: null })));
      const response = await handler.handler(
        confirmation({ decision: 'reject', reason: ' Revenue is wrong ', decision_id: 'dcs_1' }, cookie),
      );
      expect(response.status).toBe(200);
      expect(calls[4]).toEqual(answerCall({ approved: false, reason: 'Revenue is wrong' }));
    });

    it('answers no decision but the node’s pending one', async () => {
      const { cookie, handler } = await signedIn();
      // An input changed since the person read the node: its decision was cancelled and another opened.
      caseRead(reviewCase({ decision_id: 'dcs_2' }));
      const replaced = await handler.handler(confirmation({ decision: 'approve', decision_id: 'dcs_1' }, cookie));
      expect(replaced.status).toBe(409);
      expect(await replaced.json()).toMatchObject({ error: { code: 'DECISION_NOT_PENDING' } });
      replies.push(reply(200, reviewCase({ decision_id: null })));
      const none = await handler.handler(confirmation({ decision: 'approve', decision_id: 'dcs_1' }, cookie));
      expect(none.status).toBe(409);
      expect(await none.json()).toMatchObject({ error: { code: 'DECISION_NOT_PENDING' } });
      expect(calls.some((call) => call.method === 'POST')).toBe(false);
    });

    it('relays a cancelled or expired decision, and a refused credential', async () => {
      const { cookie, handler } = await signedIn();
      for (const [round, [status, code]] of [
        [409, 'DECISION_NOT_PENDING'],
        [409, 'DECISION_EXPIRED'],
        [403, 'FORBIDDEN'],
      ].entries()) {
        if (round === 0) caseRead();
        else replies.push(reply(200, reviewCase()));
        replies.push(refusal(status as number, code as string));
        const response = await handler.handler(confirmation({ decision: 'approve', decision_id: 'dcs_1' }, cookie));
        expect(response.status).toBe(status);
        expect(await response.json()).toMatchObject({ error: { code } });
      }
    });

    it('answers only a decision node, and a rejection needs a reason', async () => {
      const { cookie, handler } = await signedIn();
      caseRead();
      const notDecision = await handler.handler(
        post(
          'data/playbooks/pbk_month/cases/pbk_case_oct/nodes/sales/confirmation',
          { decision: 'approve', decision_id: 'dcs_1' },
          cookie,
        ),
      );
      expect(notDecision.status).toBe(400);
      for (const body of [
        { decision: 'maybe', decision_id: 'dcs_1' },
        { decision: 'reject', decision_id: 'dcs_1' },
        { decision: 'approve' },
        { decision: 'approve', decision_id: 7 },
      ]) {
        const response = await handler.handler(confirmation(body, cookie));
        expect(response.status).toBe(400);
      }
      expect(calls.some((call) => call.method === 'POST')).toBe(false);
    });

    it('refuses answers and confirmations to someone not signed in', async () => {
      for (const [path, body] of [
        ['data/playbooks/pbk_month/cases/pbk_case_oct/inputs', { inputs: [{ node_id: 'sales', name: 'revenue', value: 1, expected_revision: 1 }] }],
        ['data/playbooks/pbk_month/cases/pbk_case_oct/nodes/review/confirmation', { decision: 'approve', decision_id: 'dcs_1' }],
      ] as const) {
        expect((await experts().handler(post(path, body))).status).toBe(401);
      }
      expect(calls).toHaveLength(0);
    });
  });

  describe('a paused case', () => {
    const casePath = 'data/playbooks/pbk_month/cases/pbk_case_oct';
    const resumePath = `${casePath}/resume`;
    const paused = { automation_status: 'paused', pause_requested_at: '2026-12-10T10:06:00.000Z' };
    const run = (status: string, code: string | null) => ({
      id: `pbk_exe_${status}`,
      node_id: 'result',
      status,
      error: code && { code, message: `${code} message` },
    });
    const unpayable = run('queued', 'ACTOR_SPEND_UNPAYABLE');
    const runs = (...data: unknown[]) => reply(200, { data, next_cursor: null });
    const playbooksRead = () => [
      reply(200, playbookRecord('pbk_entry')),
      reply(200, playbookRecord('pbk_month')),
    ];
    const definitionRead = () =>
      reply(200, { playbook_id: 'pbk_month', version: 2, config: { definition: monthDefinition } });
    const caseReads = (read: unknown) => {
      replies.push(...playbooksRead(), reply(200, read), definitionRead());
    };
    const pausedIn = async (response: Response) => {
      expect(response.status).toBe(200);
      return ((await response.json()) as { case: { paused: unknown } }).case.paused;
    };
    const runsRead = projectRead(
      'playbook-cases/pbk_case_oct/executions?actor_id=actor_ana&playbook_id=pbk_month&limit=100',
    );
    const resumed = {
      url: `${NATURALI}/playbook-cases/pbk_case_oct/resume?actor_id=actor_ana&playbook_id=pbk_month`,
      method: 'POST',
      authorization: `Bearer ${API_KEY}`,
      body: undefined,
    };
    const resumes = () => calls.filter((call) => call.method === 'POST');

    it('says it stopped for lack of credits when a run of it waits unpaid', async () => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord(paused));
      // One beside it failed on its own since.
      replies.push(runs(run('failed', 'AI_PROVIDER_ERROR'), unpayable, run('completed', null)));
      expect(await pausedIn(await handler.handler(get(casePath, cookie)))).toBe('credits');
      expect(calls[2]?.authorization).toBe(ACTOR_TOKEN);
      expect(calls.slice(4)).toEqual([runsRead]);
    });

    it.each([
      ['no run', []],
      ['a run the project cannot pay', [run('queued', 'SPEND_UNPAYABLE')]],
      ['an unpaid run that has started again', [run('running', 'ACTOR_SPEND_UNPAYABLE')]],
      ['runs that wait their turn', [run('queued', null)]],
    ])('says it is another pause with %s', async (_, list) => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord(paused));
      replies.push(runs(...list));
      expect(await pausedIn(await handler.handler(get(casePath, cookie)))).toBe('other');
    });

    it('reads no runs of a case that is not paused itself', async () => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord({ automation_status: 'running', pause_requested_at: null }));
      expect(await pausedIn(await handler.handler(get(casePath, cookie)))).toBeNull();
      replies.push(reply(200, caseRecord({ automation_status: 'paused', pause_requested_at: null })));
      expect(await pausedIn(await handler.handler(get(casePath, cookie)))).toBe('other');
      expect(calls).toHaveLength(5);
    });

    it('still shows the case when its runs cannot be read', async () => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord(paused));
      replies.push(refusal(403, 'FORBIDDEN'));
      expect(await pausedIn(await handler.handler(get(casePath, cookie)))).toBe('other');
      expect(console.error).toHaveBeenCalled();
    });

    it('continues one stopped for lack of credits, held to the person', async () => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord(paused));
      replies.push(runs(unpayable), reply(200, caseRecord()), reply(200, caseRecord()));
      const response = await handler.handler(post(resumePath, { actor_id: 'actor_bia' }, cookie));
      expect(await pausedIn(response)).toBeNull();
      expect(calls.slice(4)).toEqual([
        runsRead,
        resumed,
        {
          url: `${NATURALI}/playbook-cases/pbk_case_oct?actor_id=actor_ana`,
          method: 'GET',
          authorization: ACTOR_TOKEN,
          body: undefined,
        },
      ]);
    });

    it('answers it stopped again when the person still cannot pay', async () => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord(paused));
      replies.push(
        runs(unpayable),
        reply(200, caseRecord()),
        reply(200, caseRecord(paused)),
        runs(unpayable),
      );
      expect(await pausedIn(await handler.handler(post(resumePath, {}, cookie)))).toBe('credits');
      expect(resumes()).toHaveLength(1);
    });

    it('leaves any other pause, and a case that runs, as they are', async () => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord(paused));
      replies.push(runs(run('failed', 'AI_PROVIDER_ERROR')));
      expect(await pausedIn(await handler.handler(post(resumePath, {}, cookie)))).toBe('other');
      replies.push(reply(200, caseRecord()));
      expect(await pausedIn(await handler.handler(post(resumePath, {}, cookie)))).toBeNull();
      expect(resumes()).toHaveLength(0);
    });

    it('continues once from two tabs at the same time, and both succeed', async () => {
      const { cookie, handler } = await signedIn();
      let stopped = true;
      let lifted = 0;
      let reading = 0;
      let bothRead = () => {};
      const both = new Promise<void>((resolve) => {
        bothRead = resolve;
      });
      vi.mocked(fetch).mockImplementation(async (input) => {
        const { pathname } = new URL((input as Request).url);
        const path = pathname.split(`${PROJECT_ID}/`)[1] ?? '';
        if (path.endsWith('/versions/2')) return definitionRead();
        if (path.startsWith('playbooks/')) return reply(200, playbookRecord(path.split('/')[1] ?? ''));
        if (path.endsWith('/executions')) {
          // Each tab sees the stop before either lifts it.
          reading += 1;
          if (reading === 2) bothRead();
          await both;
          return runs(unpayable);
        }
        if (path.endsWith('/resume')) {
          if (!stopped) return refusal(409, 'PLAYBOOK_CASE_NOT_PAUSED');
          stopped = false;
          lifted += 1;
        }
        return reply(200, caseRecord(stopped ? paused : {}));
      });
      const answers = await Promise.all(
        [1, 2].map(() => handler.handler(post(resumePath, {}, cookie))),
      );
      expect(await Promise.all(answers.map(pausedIn))).toEqual([null, null]);
      expect(lifted).toBe(1);
    });

    it.each([casePath, resumePath])('answers 404 at %s for a case of another person', async (path) => {
      const { cookie, handler } = await signedIn();
      replies.push(...playbooksRead(), refusal(404, 'RESOURCE_NOT_FOUND'));
      const request = path === resumePath ? post(path, {}, cookie) : get(path, cookie);
      const response = await handler.handler(request);
      expect(response.status).toBe(404);
      expect(calls).toHaveLength(3);
      expect(calls[2]?.url).toContain('actor_id=actor_ana');
    });

    it.each([
      ['the case is gone', refusal(404, 'RESOURCE_NOT_FOUND'), 404, 'RESOURCE_NOT_FOUND'],
      ['the project is paused', refusal(409, 'PROJECT_PAUSED'), 409, 'PROJECT_PAUSED'],
      ['the project key may not', refusal(403, 'FORBIDDEN'), 502, 'EXPERT_UNAVAILABLE'],
    ])('says why it did not continue when %s', async (_, refused, status, code) => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord(paused));
      replies.push(runs(unpayable), refused);
      const response = await handler.handler(post(resumePath, {}, cookie));
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ error: { code } });
    });

    it('does not continue one whose runs cannot be read', async () => {
      const { cookie, handler } = await signedIn();
      caseReads(caseRecord(paused));
      replies.push(refusal(403, 'FORBIDDEN'));
      expect((await handler.handler(post(resumePath, {}, cookie))).status).toBe(502);
      expect(resumes()).toHaveLength(0);
    });

    it('refuses someone not signed in', async () => {
      expect((await experts().handler(post(resumePath, {}))).status).toBe(401);
      expect(calls).toHaveLength(0);
    });
  });

  describe('opening a case', () => {
    const playbooksRead = () =>
      replies.push(reply(200, playbookRecord('pbk_entry')), reply(200, playbookRecord('pbk_month')));

    it('opens the person’s case on the subject with their token, or answers the one they have', async () => {
      const { cookie, handler } = await signedIn();
      playbooksRead();
      replies.push(reply(201, caseRecord({ id: 'pbk_case_nov', subject: '2026-11' })));
      const response = await handler.handler(
        post('data/playbooks/pbk_month/cases', { subject: ' 2026-11 ' }, cookie),
      );
      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({
        case: {
          id: 'pbk_case_nov',
          playbook_id: 'pbk_month',
          subject: '2026-11',
          created_at: '2026-12-10T10:00:00.000Z',
          updated_at: '2026-12-10T10:05:00.000Z',
        },
      });
      expect(calls[2]).toEqual({
        url: `${NATURALI}/playbooks/pbk_month/cases`,
        method: 'POST',
        authorization: ACTOR_TOKEN,
        body: { subject: '2026-11', actor_id: 'actor_ana', reuse_existing: true },
      });

      replies.push(reply(200, caseRecord()));
      const existing = await handler.handler(
        post('data/playbooks/pbk_month/cases', { subject: '2026-10' }, cookie),
      );
      expect(existing.status).toBe(200);
    });

    it('opens the case of a playbook with one case per person on the person', async () => {
      const { cookie, handler } = await signedIn();
      playbooksRead();
      replies.push(reply(201, caseRecord({ id: 'pbk_case_entry', playbook_id: 'pbk_entry', subject: 'actor_ana' })));
      const response = await handler.handler(post('data/playbooks/pbk_entry/cases', {}, cookie));
      expect(response.status).toBe(201);
      expect(calls[2]?.body).toEqual({ subject: 'actor_ana', actor_id: 'actor_ana', reuse_existing: true });
    });

    it('asks for the subject before opening a case', async () => {
      const { cookie, handler } = await signedIn();
      playbooksRead();
      for (const body of [{}, { subject: '  ' }, { subject: 7 }, { subject: 'x'.repeat(201) }]) {
        const response = await handler.handler(post('data/playbooks/pbk_month/cases', body, cookie));
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
      }
      expect(calls).toHaveLength(2);
    });

    it('answers 404 for a playbook that is not the Expert’s', async () => {
      const { cookie, handler } = await signedIn();
      playbooksRead();
      const response = await handler.handler(
        post('data/playbooks/pbk_other/cases', { subject: 'x' }, cookie),
      );
      expect(response.status).toBe(404);
      expect(calls).toHaveLength(2);
    });

    it('names the playbook whose case comes first', async () => {
      const { cookie, handler } = await signedIn();
      playbooksRead();
      replies.push(
        refusal(400, 'PLAYBOOK_CASE_UPSTREAM_INVALID', { upstream: 'onboarding', playbook_id: 'pbk_entry' }),
      );
      const response = await handler.handler(
        post('data/playbooks/pbk_month/cases', { subject: '2026-11' }, cookie),
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: {
          code: 'PLAYBOOK_CASE_UPSTREAM_INVALID',
          message: 'PLAYBOOK_CASE_UPSTREAM_INVALID message',
          playbook_id: 'pbk_entry',
        },
      });
    });

    it('relays naturali’s refusal of a subject', async () => {
      const { cookie, handler } = await signedIn();
      playbooksRead();
      replies.push(refusal(400, 'VALIDATION_FAILED', { field: 'subject' }));
      const response = await handler.handler(
        post('data/playbooks/pbk_month/cases', { subject: 'novembro' }, cookie),
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    });
  });
});

describe('mcp', () => {
  const MCP_SERVER_ID = 'mcps_coach';
  const MCP_URL = `https://mcp.naturali.ai/servers/${MCP_SERVER_ID}`;
  const SERVED = ['create-session', 'add-session-message', 'generate-session-response'];

  const signedIn = async (record: unknown) => {
    const handler = experts();
    replies.push(reply(200, record), reply(200, signIn(1)));
    const response = await handler.handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
    );
    calls = [];
    return { cookie: cookieOf(response), handler };
  };

  const withMcp = () => ({
    ...expert({ mcp_server_id: MCP_SERVER_ID }),
    mcp: { auth: { type: 'oauth', mode: 'actors' }, actions: SERVED },
  });

  const grant = (id: string, actorId = 'actor_ana') => ({
    id,
    mcp_server_id: MCP_SERVER_ID,
    actor_id: actorId,
    client_id: `client_${id}`,
    client_name: id === 'mcpag_unnamed' ? null : 'Claude',
    created_at: '2026-12-02T14:10:00.000Z',
    last_used_at: null,
  });

  const serverRecord = {
    id: MCP_SERVER_ID,
    name: 'expert-coach',
    title: 'Coach',
    url: MCP_URL,
    tools: [
      ...SERVED.map((name) => ({ tool_id: 'tool_sessions', action: name, name, description: null })),
      { tool_id: 'tool_x', action: 'call-tool', name: 'list-posts', description: 'The latest posts.' },
    ],
  };

  it('answers mcp: null for an Expert that serves no MCP server, calling nothing', async () => {
    const { cookie, handler } = await signedIn(expert());
    const response = await handler.handler(get('mcp', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ mcp: null });
    expect(calls).toEqual([]);
  });

  it('answers mcp: null until the deploy generated the MCP server', async () => {
    const { cookie, handler } = await signedIn({ ...withMcp(), generated: expert().generated });
    expect(await (await handler.handler(get('mcp', cookie))).json()).toEqual({ mcp: null });
  });

  it('answers the server, its actions and the person’s clients, their actor read with their token', async () => {
    const { cookie, handler } = await signedIn(withMcp());
    replies.push(
      reply(200, serverRecord),
      reply(200, {
        data: [grant('mcpag_one'), grant('mcpag_other', 'actor_bob'), grant('mcpag_unnamed')],
        next_cursor: null,
      }),
      // Another actor's grant: whom naturali answers for the session's actor is read.
      reply(200, { id: 'actor_ana', name: 'Ana', identities: [], tags: {} }),
    );
    const response = await handler.handler(get('mcp', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      mcp: {
        url: MCP_URL,
        title: 'Coach',
        actions: SERVED,
        tools: [{ name: 'list-posts', description: 'The latest posts.' }],
        clients: [
          {
            id: 'mcpag_one',
            name: 'Claude',
            connected_at: '2026-12-02T14:10:00.000Z',
            last_used_at: null,
          },
          {
            id: 'mcpag_unnamed',
            name: null,
            connected_at: '2026-12-02T14:10:00.000Z',
            last_used_at: null,
          },
        ],
      },
    });
    expect(calls.map((call) => call.authorization)).toEqual([
      `Bearer ${API_KEY}`,
      `Bearer ${API_KEY}`,
      'Bearer access_1',
    ]);
    expect(calls[2]).toMatchObject({ url: `${NATURALI}/actors/actor_ana`, method: 'GET' });
    const server = calls.find((call) => call.url.endsWith(`/mcp-servers/${MCP_SERVER_ID}`));
    expect(server).toBeDefined();
    const grants = new URL(calls.find((call) => call.url.includes('/grants'))?.url ?? '');
    expect(grants.searchParams.get('actor_id')).toBe('actor_ana');
  });

  it('answers 401 signed out, calling nothing', async () => {
    const response = await experts().handler(get('mcp'));
    expect(response.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('answers 502 EXPERT_UNAVAILABLE when the server cannot be read', async () => {
    const { cookie, handler } = await signedIn(withMcp());
    replies.push(refusal(403, 'PERMISSION_DENIED'), reply(200, { data: [], next_cursor: null }));
    const response = await handler.handler(get('mcp', cookie));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: 'EXPERT_UNAVAILABLE' } });
  });

  it('disconnects one of the person’s clients', async () => {
    const { cookie, handler } = await signedIn(withMcp());
    replies.push(reply(200, { data: [grant('mcpag_one')], next_cursor: null }), reply(204));
    const response = await handler.handler(post('mcp/clients/mcpag_one/disconnect', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls[1]).toMatchObject({
      url: `${NATURALI}/mcp-servers/${MCP_SERVER_ID}/grants/mcpag_one`,
      method: 'DELETE',
      authorization: `Bearer ${API_KEY}`,
    });
  });

  it('sends a joined actor’s session to sign-in when its clients are read', async () => {
    const { cookie, handler } = await signedIn(withMcp());
    replies.push(
      reply(200, serverRecord),
      reply(200, { data: [grant('mcpag_one', 'actor_kept')], next_cursor: null }),
      refusal(401, 'UNAUTHORIZED'),
      refusal(401, 'ACTOR_TOKEN_INVALID'),
    );
    const response = await handler.handler(get('mcp', cookie));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    expect(response.headers.get('set-cookie') ?? '').toMatch(/^experts_session=; /);
    expect(calls[2]).toMatchObject({
      url: `${NATURALI}/actors/actor_ana`,
      authorization: 'Bearer access_1',
    });
    expect(calls[3]).toMatchObject({ url: `${NATURALI}/actor-tokens/refresh` });
  });

  it('disconnects a client of an actor not joined when a grant names an id it does not hold', async () => {
    const { cookie, handler } = await signedIn(withMcp());
    replies.push(
      reply(200, { data: [grant('mcpag_one'), grant('mcpag_bob', 'actor_bob')], next_cursor: null }),
      reply(200, { id: 'actor_ana', name: 'Ana', identities: [], tags: {} }),
      reply(204),
    );
    const response = await handler.handler(post('mcp/clients/mcpag_one/disconnect', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls[1]).toMatchObject({ url: `${NATURALI}/actors/actor_ana`, authorization: 'Bearer access_1' });
    expect(calls[2]).toMatchObject({
      url: `${NATURALI}/mcp-servers/${MCP_SERVER_ID}/grants/mcpag_one`,
      method: 'DELETE',
    });
  });

  it('answers 404 for a client of another person, revoking nothing', async () => {
    const { cookie, handler } = await signedIn(withMcp());
    replies.push(reply(200, { data: [grant('mcpag_one')], next_cursor: null }));
    const response = await handler.handler(post('mcp/clients/mcpag_bob/disconnect', {}, cookie));
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(1);
  });

  it('refuses a disconnect that is not JSON', async () => {
    const { cookie, handler } = await signedIn(withMcp());
    const response = await handler.handler(
      new Request(`${ORIGIN}/api/experts/mcp/clients/mcpag_one/disconnect`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'x=1',
      }),
    );
    expect(response.status).toBe(415);
    expect(calls).toEqual([]);
  });

  describe('consent', () => {
    const REQUEST_ID = '3f1c2a9e-5b7d';
    const requestRecord = {
      id: REQUEST_ID,
      mcp_server_id: MCP_SERVER_ID,
      client_id: 'client_claude',
      client_name: 'Claude',
      redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
      scopes: ['mcp:access'],
      expires_at: '2026-12-12T11:00:00.000Z',
    };
    const consentPath = `${NATURALI}/mcp-servers/${MCP_SERVER_ID}/consent-requests/${REQUEST_ID}`;

    it('reads the request with the person’s token and names the client’s host and what it may call', async () => {
      const { cookie, handler } = await signedIn(withMcp());
      replies.push(reply(200, requestRecord), reply(200, serverRecord));
      const response = await handler.handler(get(`mcp/consent/${REQUEST_ID}`, cookie));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        consent: {
          id: REQUEST_ID,
          client_name: 'Claude',
          redirect_host: 'claude.ai',
          actions: SERVED,
          tools: [{ name: 'list-posts', description: 'The latest posts.' }],
          all_profiles: false,
          expires_at: '2026-12-12T11:00:00.000Z',
        },
      });
      expect(calls[0]).toMatchObject({ url: consentPath, method: 'GET', authorization: ACTOR_TOKEN });
      expect(calls[1]).toMatchObject({
        url: `${NATURALI}/mcp-servers/${MCP_SERVER_ID}`,
        authorization: `Bearer ${API_KEY}`,
      });
    });

    it('answers 502 when the server cannot be read, so nothing is approved unseen', async () => {
      const { cookie, handler } = await signedIn(withMcp());
      replies.push(reply(200, requestRecord), refusal(403, 'PERMISSION_DENIED'));
      const response = await handler.handler(get(`mcp/consent/${REQUEST_ID}`, cookie));
      expect(response.status).toBe(502);
    });

    it('approves as the person and answers the URL naturali gives', async () => {
      const { cookie, handler } = await signedIn(withMcp());
      const resume = `${MCP_URL}/authorize?consent_request=${REQUEST_ID}&approval=x`;
      replies.push(reply(200, { grant_id: 'mcpag_one', resume_url: resume }));
      const response = await handler.handler(post(`mcp/consent/${REQUEST_ID}/approve`, {}, cookie));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ redirect_url: resume });
      expect(calls[0]).toMatchObject({
        url: `${consentPath}/approve`,
        method: 'POST',
        authorization: ACTOR_TOKEN,
      });
    });

    it('denies as the person and answers the client’s redirect', async () => {
      const { cookie, handler } = await signedIn(withMcp());
      const back = 'https://claude.ai/api/mcp/auth_callback?error=access_denied';
      replies.push(reply(200, { redirect_url: back }));
      const response = await handler.handler(post(`mcp/consent/${REQUEST_ID}/deny`, {}, cookie));
      expect(await response.json()).toEqual({ redirect_url: back });
      expect(calls[0]).toMatchObject({ url: `${consentPath}/deny`, authorization: ACTOR_TOKEN });
    });

    it('answers 404 CONSENT_NOT_FOUND for an expired or answered request', async () => {
      const { cookie, handler } = await signedIn(withMcp());
      replies.push(refusal(404, 'RESOURCE_NOT_FOUND'), refusal(404, 'RESOURCE_NOT_FOUND'));
      for (const response of [
        await handler.handler(get(`mcp/consent/${REQUEST_ID}`, cookie)),
        await handler.handler(post(`mcp/consent/${REQUEST_ID}/approve`, {}, cookie)),
      ]) {
        expect(response.status).toBe(404);
        expect(await response.json()).toMatchObject({ error: { code: 'CONSENT_NOT_FOUND' } });
      }
    });

    it('answers 404 for an Expert that serves no MCP server, calling nothing', async () => {
      const { cookie, handler } = await signedIn(expert());
      const response = await handler.handler(post(`mcp/consent/${REQUEST_ID}/approve`, {}, cookie));
      expect(response.status).toBe(404);
      expect(calls).toEqual([]);
    });

    it('answers 401 signed out, calling nothing', async () => {
      const response = await experts().handler(post(`mcp/consent/${REQUEST_ID}/approve`, {}));
      expect(response.status).toBe(401);
      expect(calls).toEqual([]);
    });
  });
});

describe('signIn.allowedEmails', () => {
  const only = (...allowedEmails: string[]) =>
    createExpertsHandler({ ...config, signIn: { allowedEmails } });
  const refused = {
    error: { code: 'EMAIL_NOT_ALLOWED', message: 'This address may not sign in.' },
  };

  it('refuses an address off the list before a code is sent', async () => {
    const response = await only('bia@example.com').handler(
      post('sign-in/code', { email: 'ana@example.com' }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(refused);
    expect(calls).toHaveLength(0);
  });

  it('refuses the code of an address off the list without spending it', async () => {
    const response = await only('bia@example.com').handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(refused);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('admits a listed address whatever its case and the space around it', async () => {
    const handler = only('  ANA@example.com ');
    replies.push(reply(204));
    const sent = await handler.handler(post('sign-in/code', { email: ' Ana@Example.COM' }));
    expect(sent.status).toBe(204);
    const { response, cookie } = await verify(handler);
    expect(response.status).toBe(200);
    const session = await handler.handler(get('session', cookie));
    expect(await session.json()).toMatchObject({ actor: { email: 'ana@example.com' } });
  });

  it('admits nobody with an empty list', async () => {
    for (const path of ['sign-in/code', 'sign-in/verify']) {
      const response = await only().handler(
        post(path, { email: 'ana@example.com', code: '482913' }),
      );
      expect(response.status).toBe(403);
    }
    expect(calls).toHaveLength(0);
  });

  it('signs a person out once their address leaves the list', async () => {
    const { cookie } = await verify(only('ana@example.com'));
    calls = [];
    const after = only('bia@example.com');
    const session = await after.handler(get('session', cookie));
    expect(await session.json()).toMatchObject({ actor: null });
    expect(session.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await after.getSession(get('session', cookie))).toMatchObject({ signedIn: false });
    const chat = await after.handler(get('chat/session', cookie));
    expect(chat.status).toBe(401);
    const run = vi.fn(async () => new Response());
    expect((await after.withActor(get('mine', cookie), run)).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('refreshes no token of a person off the list', async () => {
    const start = new Date('2026-12-17T12:00:00.000Z');
    vi.useFakeTimers({ now: start });
    const { cookie } = await verify(only('ana@example.com'));
    calls = [];
    vi.setSystemTime(new Date(start.getTime() + 60 * 60 * 1000));
    const response = await only().handler(get('session', cookie));
    expect(await response.json()).toMatchObject({ actor: null });
    expect(calls).toHaveLength(0);
  });

  it('checks a session opened before the list was given', async () => {
    const { cookie } = await verify();
    expect(await only('bia@example.com').getSession(get('session', cookie))).toMatchObject({
      signedIn: false,
    });
    expect(await only('ana@example.com').getSession(get('session', cookie))).toMatchObject({
      signedIn: true,
    });
  });
});

describe('sign-in through a provider', () => {
  const OAUTH_CLIENT_ID = 'oac_x';
  const AUTHORIZE_URL = 'https://x.com/i/oauth2/authorize?state=abc';
  const withX = (overrides: Partial<ExpertsConfig> = {}) =>
    createExpertsHandler({
      ...config,
      signIn: { email: false, providers: [{ id: 'x', name: 'X', oauthClientId: OAUTH_CLIENT_ID }] },
      ...overrides,
    });

  const xSignIn = {
    ...signIn(1),
    created: true,
    profile: { id: '42', name: 'Ana', username: 'ana', avatar_url: 'https://pbs.twimg.com/a.jpg' },
  };

  const start = async (handler: ReturnType<typeof withX>, next = '/app?consent_request=cr_1') => {
    replies.push(reply(201, { id: 'oauthc_1', status: 'pending', authorize_url: AUTHORIZE_URL }));
    const response = await handler.handler(get(`sign-in/oauth/x?next=${encodeURIComponent(next)}`));
    const flow = response.headers.getSetCookie()[0] ?? '';
    const returnUrl = new URL(
      (calls.at(-1)?.body as { return_url: string } | undefined)?.return_url ?? '',
    );
    return { response, flow, flowCookie: flow.split(';')[0] ?? '', returnUrl };
  };

  const back = (returnUrl: URL, params: Record<string, string>, cookie: string) => {
    const url = new URL(returnUrl);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return new Request(url, { headers: { Cookie: cookie } });
  };

  it('sends the browser to the provider through naturali, bound to a flow cookie', async () => {
    const { response, flow, returnUrl } = await start(withX());
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(AUTHORIZE_URL);
    expect(calls).toEqual([
      {
        url: `${NATURALI}/oauth-connections`,
        method: 'POST',
        authorization: `Bearer ${API_KEY}`,
        body: { oauth_client_id: OAUTH_CLIENT_ID, return_url: returnUrl.toString(), sign_in: true },
      },
    ]);
    expect(returnUrl.origin + returnUrl.pathname).toBe(
      `${ORIGIN}/api/experts/sign-in/oauth/x/callback`,
    );
    expect(returnUrl.searchParams.get('nonce')).toMatch(/.{20,}/);
    expect(flow).toContain('Path=/api/experts/sign-in/oauth');
    expect(flow).toContain('HttpOnly');
  });

  it('returns the browser to publicUrl, not the address the server listens on', async () => {
    const handler = withX({ publicUrl: `${ORIGIN}/ignored/path` });
    replies.push(reply(201, { id: 'oauthc_1', status: 'pending', authorize_url: AUTHORIZE_URL }));
    const response = await handler.handler(
      new Request('http://0.0.0.0:3000/api/experts/sign-in/oauth/x?next=%2Fapp'),
    );
    expect(response.status).toBe(303);
    const returnUrl = new URL((calls.at(-1)!.body as { return_url: string }).return_url);
    expect(returnUrl.origin + returnUrl.pathname).toBe(
      `${ORIGIN}/api/experts/sign-in/oauth/x/callback`,
    );
  });

  it('returns the browser to the request\'s origin without publicUrl', async () => {
    replies.push(reply(201, { id: 'oauthc_1', status: 'pending', authorize_url: AUTHORIZE_URL }));
    await withX().handler(new Request('http://0.0.0.0:3000/api/experts/sign-in/oauth/x'));
    const returnUrl = new URL((calls.at(-1)!.body as { return_url: string }).return_url);
    expect(returnUrl.origin).toBe('http://0.0.0.0:3000');
  });

  it('refuses a publicUrl that is not an absolute http(s) URL', () => {
    for (const publicUrl of ['', 'app.example.com', '/app', 'ftp://app.example.com']) {
      expect(() => withX({ publicUrl })).toThrow(/publicUrl/);
    }
    expect(() => withX({ publicUrl: 'http://localhost:3000' })).not.toThrow();
  });

  it('opens the session, runs onSignIn and returns to next', async () => {
    const onSignIn = vi.fn(async () => undefined);
    const handler = withX({ onSignIn });
    const { flowCookie, returnUrl } = await start(handler);
    replies.push(reply(200, expert()), reply(200, xSignIn));
    const response = await handler.handler(
      back(returnUrl, { status: 'connected', sign_in_code: 'sic_1' }, flowCookie),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/app?consent_request=cr_1');
    expect(calls.at(-1)).toEqual({
      url: `${NATURALI}/oauth-connections/sign-in/verify`,
      method: 'POST',
      authorization: `Bearer ${API_KEY}`,
      body: { sign_in_code: 'sic_1', audience: 'https://api.naturali.ai', policy_ids: [ACTOR_POLICY_ID] },
    });
    expect(onSignIn).toHaveBeenCalledWith({
      actorId: 'actor_ana',
      created: true,
      method: 'x',
      email: null,
      profile: {
        id: '42',
        name: 'Ana',
        username: 'ana',
        email: null,
        avatarUrl: 'https://pbs.twimg.com/a.jpg',
      },
    });
    const [cleared, session] = response.headers.getSetCookie();
    expect(cleared).toContain('Max-Age=0');
    const read = await handler.handler(get('session', session?.split(';')[0]));
    expect(await read.json()).toEqual({
      actor: { id: 'actor_ana', email: null, name: '@ana' },
      sign_in: { email: false, providers: [{ id: 'x', name: 'X' }] },
    });
  });

  it('returns to a view\'s page with its path and whole query', async () => {
    const handler = withX();
    const next = '/projects/p%201/runs?status=failed&after=2026-12-01';
    const { flowCookie, returnUrl } = await start(handler, next);
    replies.push(reply(200, expert()), reply(200, xSignIn));
    const response = await handler.handler(
      back(returnUrl, { status: 'connected', sign_in_code: 'sic_1' }, flowCookie),
    );
    expect(response.headers.get('location')).toBe(next);
    const { flowCookie: again, returnUrl: returnAgain } = await start(handler, next);
    const denied = await handler.handler(back(returnAgain, { status: 'denied' }, again));
    expect(denied.headers.get('location')).toBe(`${next}&sign_in_error=OAUTH_DENIED`);
  });

  it('refuses a return without the browser\'s nonce before calling naturali', async () => {
    const handler = withX();
    const { flowCookie, returnUrl } = await start(handler);
    const before = calls.length;
    const wrongNonce = await handler.handler(
      back(returnUrl, { nonce: 'other', status: 'connected', sign_in_code: 'sic_1' }, flowCookie),
    );
    expect(wrongNonce.headers.get('location')).toBe(
      '/app?consent_request=cr_1&sign_in_error=SIGN_IN_EXPIRED',
    );
    const noCookie = await handler.handler(
      back(returnUrl, { status: 'connected', sign_in_code: 'sic_1' }, ''),
    );
    expect(noCookie.headers.get('location')).toBe('/?sign_in_error=SIGN_IN_EXPIRED');
    expect(calls).toHaveLength(before);
  });

  describe('with allowedEmails', () => {
    const signInWith = async (
      profile: Record<string, unknown>,
      allowedEmails: string[] | undefined = ['ana@example.com'],
    ) => {
      const onSignIn = vi.fn(async () => undefined);
      const providers = [{ id: 'x', name: 'X', oauthClientId: OAUTH_CLIENT_ID }];
      const handler = withX({ onSignIn, signIn: { providers, allowedEmails } });
      const { flowCookie, returnUrl } = await start(handler, '/app');
      replies.push(reply(200, expert()), reply(200, { ...xSignIn, profile: { id: '42', ...profile } }));
      const response = await handler.handler(
        back(returnUrl, { status: 'connected', sign_in_code: 'sic_1' }, flowCookie),
      );
      return { response, onSignIn };
    };

    it.each([
      ['another address', { email: 'bia@example.com', email_verified: true }],
      ['no address', {}],
      ['a listed address the provider did not verify', { email: 'ana@example.com', email_verified: false }],
      ['a listed address with nothing said of it', { email: 'ana@example.com' }],
    ])('refuses an account with %s', async (_, profile) => {
      const { response, onSignIn } = await signInWith(profile);
      expect(response.headers.get('location')).toBe('/app?sign_in_error=EMAIL_NOT_ALLOWED');
      expect(response.headers.getSetCookie()).toHaveLength(1);
      expect(onSignIn).not.toHaveBeenCalled();
    });

    it('refuses everyone with an empty list', async () => {
      const { response } = await signInWith({ email: 'ana@example.com', email_verified: true }, []);
      expect(response.headers.get('location')).toBe('/app?sign_in_error=EMAIL_NOT_ALLOWED');
    });

    it('admits an account whose verified address is listed', async () => {
      const { response, onSignIn } = await signInWith({
        email: 'Ana@Example.com',
        email_verified: true,
      });
      expect(response.headers.get('location')).toBe('/app');
      expect(response.headers.getSetCookie()).toHaveLength(2);
      expect(onSignIn).toHaveBeenCalledOnce();
    });
  });

  it('returns a denied or unreadable account as the error code', async () => {
    const handler = withX();
    const { flowCookie, returnUrl } = await start(handler, '/app');
    const denied = await handler.handler(back(returnUrl, { status: 'denied' }, flowCookie));
    expect(denied.headers.get('location')).toBe('/app?sign_in_error=OAUTH_DENIED');
    const unreadable = await handler.handler(
      back(returnUrl, { error: 'OAUTH_IDENTITY_FAILED' }, flowCookie),
    );
    expect(unreadable.headers.get('location')).toBe('/app?sign_in_error=OAUTH_IDENTITY_FAILED');
  });

  it('opens no session when onSignIn throws', async () => {
    const handler = withX({
      onSignIn: async () => {
        throw new Error('provisioning failed');
      },
    });
    const { flowCookie, returnUrl } = await start(handler, '/app');
    replies.push(reply(200, expert()), reply(200, xSignIn));
    const response = await handler.handler(
      back(returnUrl, { status: 'connected', sign_in_code: 'sic_1' }, flowCookie),
    );
    expect(response.headers.get('location')).toBe('/app?sign_in_error=SIGN_IN_UNAVAILABLE');
    expect(response.headers.getSetCookie()).toHaveLength(1);
  });

  it('returns only to a same-site path', async () => {
    const { flowCookie, returnUrl, response } = await start(withX(), '//evil.example/x');
    expect(response.status).toBe(303);
    const denied = await withX().handler(back(returnUrl, { status: 'denied' }, flowCookie));
    expect(denied.headers.get('location')).toBe('/?sign_in_error=OAUTH_DENIED');
  });

  it('serves no email sign-in when it is off, and needs one method', async () => {
    const response = await withX().handler(post('sign-in/code', { email: 'ana@example.com' }));
    expect(response.status).toBe(404);
    expect(() => withX({ signIn: { email: false } })).toThrow(/signIn/);
    expect(() =>
      withX({ signIn: { providers: [{ id: 'X!', name: 'X', oauthClientId: 'oac_x' }] } }),
    ).toThrow(/provider ids/);
  });

  it('runs onSignIn for an email sign-in too', async () => {
    const onSignIn = vi.fn(async () => undefined);
    await verify(createExpertsHandler({ ...config, onSignIn }));
    expect(onSignIn).toHaveBeenCalledWith({
      actorId: 'actor_ana',
      created: true,
      method: 'email',
      email: 'ana@example.com',
      profile: null,
    });
  });
});

describe('account deletion', () => {
  const deleted = {
    actor_id: 'actor_ana',
    deleted: { playbook_cases: 1, sessions: 2, memories: 3 },
  };
  const actorDelete = {
    url: `${NATURALI}/actors/actor_ana`,
    method: 'DELETE',
    authorization: `Bearer ${API_KEY}`,
    body: undefined,
  };
  const expectCleared = (response: Response) => {
    const cleared = response.headers.get('set-cookie') ?? '';
    expect(cleared).toMatch(/^experts_session=; /);
    expect(cleared).toContain('Max-Age=0');
  };

  it('deletes the person’s actor with the project key and signs them out', async () => {
    const { cookie, handler } = await verify();
    calls = [];
    replies.push(reply(200, deleted));
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls).toEqual([actorDelete]);
    expectCleared(response);
  });

  it('runs onDeleteAccount first, while the actor still exists', async () => {
    const seen: { actorId: string; callsBefore: number }[] = [];
    const handler = createExpertsHandler({
      ...config,
      onDeleteAccount: async (event) => {
        seen.push({ actorId: event.actorId, callsBefore: calls.length });
      },
    });
    const { cookie } = await verify(handler);
    calls = [];
    replies.push(reply(200, deleted));
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(204);
    expect(seen).toEqual([{ actorId: 'actor_ana', callsBefore: 0 }]);
    expect(calls).toEqual([actorDelete]);
  });

  it('deletes nothing and keeps the session when onDeleteAccount throws', async () => {
    const handler = createExpertsHandler({
      ...config,
      onDeleteAccount: async () => {
        throw new Error('store down');
      },
    });
    const { cookie } = await verify(handler);
    calls = [];
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: 'ACCOUNT_DELETION_UNAVAILABLE' } });
    expect(calls).toEqual([]);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('keeps the session and logs when naturali refuses the deletion', async () => {
    const { cookie, handler } = await verify();
    replies.push(refusal(403, 'FORBIDDEN'));
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: 'ACCOUNT_DELETION_UNAVAILABLE' } });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it('signs the person out when their actor is already gone', async () => {
    const { cookie, handler } = await verify();
    replies.push(refusal(404, 'RESOURCE_NOT_FOUND'));
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(204);
    expectCleared(response);
  });

  it('answers 401 signed out, calling nothing', async () => {
    const onDeleteAccount = vi.fn(async () => undefined);
    const handler = createExpertsHandler({ ...config, onDeleteAccount });
    const response = await handler.handler(post('account/delete', {}));
    expect(response.status).toBe(401);
    expect(calls).toEqual([]);
    expect(onDeleteAccount).not.toHaveBeenCalled();
  });

  const renews = (...ids: string[]) => refusal(409, 'SUBSCRIPTION_ACTIVE', { subscription_ids: ids });
  const cancelNow = (id: string) => ({
    url: `${NATURALI}/stripe/subscriptions/${id}/cancel`,
    method: 'POST',
    authorization: `Bearer ${API_KEY}`,
    body: { at: 'now' },
  });

  it('ends each subscription that renews at once, then deletes the actor', async () => {
    const { cookie, handler } = await verify();
    calls = [];
    replies.push(
      renews('sub_a', 'sub_b'),
      reply(200, { id: 'sub_a' }),
      reply(200, { id: 'sub_b' }),
      reply(200, deleted),
    );
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(204);
    expectCleared(response);
    expect(calls).toEqual([actorDelete, cancelNow('sub_a'), cancelNow('sub_b'), actorDelete]);
  });

  it('asks the person to cancel a plan it cannot end, keeping the account and the session', async () => {
    const { cookie, handler } = await verify();
    calls = [];
    replies.push(renews('sub_elsewhere'), refusal(409, 'SUBSCRIPTION_REQUIRED'));
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: 'SUBSCRIPTION_ACTIVE' } });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(calls).toEqual([actorDelete, cancelNow('sub_elsewhere')]);
  });

  it('asks the person to cancel when a subscription still renews after ending the others', async () => {
    const { cookie, handler } = await verify();
    calls = [];
    replies.push(renews('sub_a'), reply(200, { id: 'sub_a' }), renews('sub_new'));
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: 'SUBSCRIPTION_ACTIVE' } });
    expect(calls).toEqual([actorDelete, cancelNow('sub_a'), actorDelete]);
  });

  it('keeps the account when Stripe cannot be reached, and deletes on a repeat', async () => {
    const { cookie, handler } = await verify();
    calls = [];
    replies.push(renews('sub_a'), refusal(502, 'STRIPE_CANCELLATION_NOT_REACHED'));
    const failed = await handler.handler(post('account/delete', {}, cookie));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toMatchObject({ error: { code: 'ACCOUNT_DELETION_UNAVAILABLE' } });
    expect(failed.headers.get('set-cookie')).toBeNull();
    expect(calls).toEqual([actorDelete, cancelNow('sub_a')]);

    calls = [];
    replies.push(renews('sub_a'), reply(200, { id: 'sub_a' }), reply(200, deleted));
    const repeated = await handler.handler(post('account/delete', {}, cookie));
    expect(repeated.status).toBe(204);
    expect(calls).toEqual([actorDelete, cancelNow('sub_a'), actorDelete]);
  });

  const ownRead = {
    url: `${NATURALI}/actors/actor_ana`,
    method: 'GET',
    authorization: 'Bearer access_1',
    body: undefined,
  };

  it('sends a joined actor’s session to sign-in, reading its actor with the person’s token only', async () => {
    const onDeleteAccount = vi.fn(async () => undefined);
    const { cookie, handler } = await verify(createExpertsHandler({ ...config, onDeleteAccount }));
    calls = [];
    replies.push(
      refusal(409, 'ACTOR_JOINED'),
      refusal(401, 'UNAUTHENTICATED'),
      refusal(401, 'UNAUTHENTICATED'),
    );
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    expectCleared(response);
    expect(calls.slice(0, 2)).toEqual([actorDelete, ownRead]);
    expect(calls[2]).toMatchObject({ url: `${NATURALI}/actor-tokens/refresh` });
    expect(calls).toHaveLength(3);
  });

  it('deletes the actor that stays when the person’s token answers it', async () => {
    const onDeleteAccount = vi.fn(async () => undefined);
    const { cookie, handler } = await verify(createExpertsHandler({ ...config, onDeleteAccount }));
    calls = [];
    replies.push(
      refusal(409, 'ACTOR_JOINED'),
      reply(200, { id: 'actor_kept', identities: [] }),
      reply(204),
    );
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(204);
    expectCleared(response);
    expect(calls).toEqual([actorDelete, ownRead, { ...actorDelete, url: `${NATURALI}/actors/actor_kept` }]);
    expect(onDeleteAccount.mock.calls).toEqual([[{ actorId: 'actor_ana' }], [{ actorId: 'actor_kept' }]]);
  });

  it('signs out with a cleared cookie, not a refreshed one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { cookie, handler } = await verify();
    vi.setSystemTime(Date.now() + 601 * 1000);
    calls = [];
    replies.push(reply(200, signIn(2)), reply(200, deleted));
    const response = await handler.handler(post('account/delete', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls[1]).toEqual(actorDelete);
    expect(response.headers.get('set-cookie') ?? '').toMatch(/^experts_session=; /);
  });

  const expectUnavailable = async (response: Response) => {
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('5');
    expect(await response.json()).toMatchObject({ error: { code: 'SESSION_UNAVAILABLE' } });
    expect(response.headers.get('set-cookie')).toBeNull();
  };

  it('answers 503 and deletes nothing when the session’s refresh goes unanswered', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const onDeleteAccount = vi.fn(async () => undefined);
    const { cookie, handler } = await verify(createExpertsHandler({ ...config, onDeleteAccount }));
    vi.setSystemTime(Date.now() + 601 * 1000);
    calls = [];
    replies.push(refusal(503, 'SERVICE_UNAVAILABLE'));
    await expectUnavailable(await handler.handler(post('account/delete', {}, cookie)));
    expect(onDeleteAccount).not.toHaveBeenCalled();
    expect(calls.map((call) => call.method)).toEqual(['POST']);
  });

  it('answers 503 when a joined actor’s refresh goes unanswered', async () => {
    const { cookie, handler } = await verify();
    calls = [];
    replies.push(
      refusal(409, 'ACTOR_JOINED'),
      refusal(401, 'UNAUTHENTICATED'),
      refusal(503, 'SERVICE_UNAVAILABLE'),
    );
    await expectUnavailable(await handler.handler(post('account/delete', {}, cookie)));
    expect(calls).toHaveLength(3);
  });
});

describe('linked accounts', () => {
  const OAUTH_CLIENT_ID = 'oac_discord';
  const AUTHORIZE_URL = 'https://discord.com/oauth2/authorize?state=abc';
  // Paths and bodies are typed by naturali's published spec, through the SDK.
  const projectUrl = (url: ListAddressesData['url'] | CreateAddressData['url'] | UpdateAddressData['url']) =>
    `https://api.naturali.ai${url.replace('{project_id}', PROJECT_ID)}`;
  const ADDRESSES = projectUrl('/v1/projects/{project_id}/addresses');
  const FIND_ADDRESS = `${ADDRESSES}?identifier=discord%3Adm%3A1290`;
  const ADDRESS = projectUrl('/v1/projects/{project_id}/addresses/{address_id}').replace(
    '{address_id}',
    'addr_1',
  );
  const address = (actorId: string | null): Address => ({
    id: 'addr_1',
    srn: 'srn:naturali:proj_test:address/addr_1',
    project_id: PROJECT_ID,
    kind: 'discord',
    identifier: 'discord:dm:1290',
    display_name: null,
    actor_id: actorId,
    action: null,
    agent_id: null,
    text: null,
    repeat: null,
    language: null,
    config: null,
    warnings: [],
    last_message_at: null,
    created_at: new Date('2026-12-18T10:00:00.000Z'),
    updated_at: new Date('2026-12-18T10:00:00.000Z'),
  });
  const addresses = (...items: Address[]) =>
    reply(200, { data: items, next_cursor: null } satisfies ListAddressesResponse);
  const createBody = { identifier: 'discord:dm:1290', actor_id: 'actor_ana' } satisfies AddressCreate;
  const bindBody = (actorId: string | null) => ({ actor_id: actorId }) satisfies AddressUpdate;
  const discord = {
    id: 'discord',
    name: 'Discord',
    oauthClientId: OAUTH_CLIENT_ID,
    addresses: (id: string) => [`discord:dm:${id}`],
  };
  const withDiscord = (overrides: Partial<ExpertsConfig> = {}) =>
    createExpertsHandler({ ...config, accounts: [discord], ...overrides });

  const signedIn = async (handler = withDiscord()) => {
    replies.push(reply(200, expert()), reply(200, signIn(1)));
    const response = await handler.handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
    );
    calls = [];
    return { cookie: cookieOf(response), handler };
  };

  const identities = (...items: string[]) =>
    reply(200, {
      data: items.map((identity) => ({
        identity,
        provider: identity.split(':')[0],
        source: { type: 'oauth_client', id: OAUTH_CLIENT_ID },
        created_at: '2026-12-18T10:00:00.000Z',
      })),
      next_cursor: null,
    });

  const start = async (handler: ReturnType<typeof withDiscord>, cookie: string, next = '/accounts') => {
    replies.push(reply(201, { id: 'oauthc_1', status: 'pending', authorize_url: AUTHORIZE_URL }));
    const response = await handler.handler(post('accounts/discord/link', { next }, cookie));
    const flowCookie = (response.headers.getSetCookie()[0] ?? '').split(';')[0] ?? '';
    const returnUrl = new URL(
      (calls.at(-1)?.body as { return_url: string } | undefined)?.return_url ?? '',
    );
    return { response, flowCookie, returnUrl };
  };

  const back = (returnUrl: URL, params: Record<string, string>, cookie: string) => {
    const url = new URL(returnUrl);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return new Request(url, { headers: { Cookie: cookie } });
  };

  it('serves no accounts route without account providers', async () => {
    const { cookie, handler } = await signedIn(experts());
    const response = await handler.handler(get('accounts', cookie));
    expect(response.status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('refuses invalid account providers', () => {
    expect(() => withDiscord({ accounts: [{ ...discord, id: 'Discord!' }] })).toThrow(/account provider ids/);
    expect(() => withDiscord({ accounts: [discord, discord] })).toThrow(/account provider ids/);
    expect(() => withDiscord({ accounts: [{ ...discord, oauthClientId: '' }] })).toThrow(/oauthClientId/);
  });

  const CLIENT = `${NATURALI}/oauth-clients/${OAUTH_CLIENT_ID}`;
  const CONNECTIONS = `${NATURALI}/oauth-connections?actor_id=actor_ana&oauth_client_id=${OAUTH_CLIENT_ID}&limit=100`;
  const client = (scopes: string[]) => reply(200, { id: OAUTH_CLIENT_ID, scopes });
  const connections = (...scopes: string[][]) =>
    reply(200, {
      data: scopes.map((granted, index) => ({
        id: `oauthc_${index + 1}`,
        status: 'connected',
        scopes: granted,
      })),
      next_cursor: null,
    });

  it('lists the providers and the accounts the person linked, read with the project key', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      identities('email:ana@example.com', 'discord:1290'),
      client(['identify', 'guilds']),
      connections(['guilds', 'identify']),
    );
    const response = await handler.handler(get('accounts', cookie));
    expect(await response.json()).toEqual({
      accounts: [
        {
          id: 'discord',
          name: 'Discord',
          method: 'oauth',
          contact: null,
          accounts: [{ account_id: '1290', name: null, linked_at: '2026-12-18T10:00:00.000Z' }],
          missing_scopes: [],
        },
      ],
    });
    expect(calls).toEqual(
      [`${NATURALI}/actors/actor_ana/identities?limit=100`, CLIENT, CONNECTIONS].map((url) => ({
        url,
        method: 'GET',
        authorization: `Bearer ${API_KEY}`,
        body: undefined,
      })),
    );
  });

  it('names the scopes the client requests that the linked account’s connection lacks', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      identities('discord:1290'),
      client(['identify', 'guilds', 'messages.read']),
      connections(['identify']),
    );
    const response = await handler.handler(get('accounts', cookie));
    expect(await response.json()).toMatchObject({
      accounts: [{ id: 'discord', missing_scopes: ['guilds', 'messages.read'] }],
    });
  });

  it('reads no client or connection for a provider with nothing linked', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(identities('email:ana@example.com'));
    const response = await handler.handler(get('accounts', cookie));
    expect(await response.json()).toEqual({
      accounts: [{ id: 'discord', name: 'Discord', method: 'oauth', contact: null, accounts: [], missing_scopes: [] }],
    });
    expect(calls).toHaveLength(1);
  });

  it('answers 502 when the client or its connections cannot be read', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(identities('discord:1290'), refusal(500, 'INTERNAL_ERROR'));
    const clientFailed = await handler.handler(get('accounts', cookie));
    expect(clientFailed.status).toBe(502);
    expect(await clientFailed.json()).toMatchObject({ error: { code: 'ACCOUNT_LINK_UNAVAILABLE' } });
    replies.push(identities('discord:1290'), client(['identify']), refusal(500, 'INTERNAL_ERROR'));
    const connectionsFailed = await handler.handler(get('accounts', cookie));
    expect(connectionsFailed.status).toBe(502);
  });

  it('reconnects the account the person signs in with on its own connection, keeping the link', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(200, { id: 'oauthc_1', status: 'connected', authorize_url: AUTHORIZE_URL }));
    const started = await handler.handler(post('accounts/discord/link', { next: '/accounts' }, cookie));
    expect(await started.json()).toEqual({ authorize_url: AUTHORIZE_URL });
    expect(calls[0]?.body).toMatchObject({ oauth_client_id: OAUTH_CLIENT_ID, actor_id: 'actor_ana', link: true });
    const flowCookie = (started.headers.getSetCookie()[0] ?? '').split(';')[0] ?? '';
    const returnUrl = new URL((calls[0]!.body as { return_url: string }).return_url);
    calls = [];
    replies.push(
      identities('discord:1290'),
      addresses(address('actor_ana')),
    );
    const response = await handler.handler(
      back(returnUrl, { status: 'connected', oauth_connection_id: 'oauthc_1' }, `${cookie}; ${flowCookie}`),
    );
    expect(response.headers.get('location')).toBe('/accounts?account_linked=discord');
    expect(calls.map((call) => call.method)).toEqual(['GET', 'GET']);
  });

  it('answers 401 signed out, calling nothing', async () => {
    const handler = withDiscord();
    expect((await handler.handler(get('accounts'))).status).toBe(401);
    expect((await handler.handler(post('accounts/discord/link', {}))).status).toBe(401);
    expect((await handler.handler(post('accounts/discord/unlink', {}))).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('starts a link for the person’s own actor, bound to a flow cookie', async () => {
    const { cookie, handler } = await signedIn();
    const { response, returnUrl } = await start(handler, cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authorize_url: AUTHORIZE_URL });
    expect(calls).toEqual([
      {
        url: `${NATURALI}/oauth-connections`,
        method: 'POST',
        authorization: `Bearer ${API_KEY}`,
        body: {
          oauth_client_id: OAUTH_CLIENT_ID,
          actor_id: 'actor_ana',
          link: true,
          return_url: returnUrl.toString(),
        },
      },
    ]);
    expect(returnUrl.origin + returnUrl.pathname).toBe(
      `${ORIGIN}/api/experts/accounts/discord/link/callback`,
    );
    const flow = response.headers.getSetCookie()[0] ?? '';
    expect(flow).toContain('Path=/api/experts/accounts');
    expect(flow).toContain('HttpOnly');
  });

  it('answers 404 for a provider it does not serve', async () => {
    const { cookie, handler } = await signedIn();
    const response = await handler.handler(post('accounts/x/link', {}, cookie));
    expect(response.status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('binds the linked account’s addresses to the person and returns to next', async () => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie);
    calls = [];
    replies.push(
      identities('email:ana@example.com', 'discord:1290'),
      addresses(),
      reply(201, address('actor_ana')),
    );
    const response = await handler.handler(
      back(returnUrl, { status: 'connected', oauth_connection_id: 'oauthc_1' }, `${cookie}; ${flowCookie}`),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/accounts?account_linked=discord');
    expect(calls.slice(1)).toEqual([
      { url: FIND_ADDRESS, method: 'GET', authorization: `Bearer ${API_KEY}`, body: undefined },
      {
        url: ADDRESSES,
        method: 'POST',
        authorization: `Bearer ${API_KEY}`,
        body: createBody,
      },
    ]);
    expect(response.headers.getSetCookie()[0]).toContain('Max-Age=0');
  });

  it('leaves alone an address already bound to the person', async () => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie);
    calls = [];
    replies.push(
      identities('email:ana@example.com', 'discord:1290'),
      addresses(address('actor_ana')),
    );
    const response = await handler.handler(
      back(returnUrl, { status: 'connected' }, `${cookie}; ${flowCookie}`),
    );
    expect(response.headers.get('location')).toBe('/accounts?account_linked=discord');
    expect(calls.map((call) => call.method)).toEqual(['GET', 'GET']);
  });

  it.each([
    ['one another actor speaks as', [addresses(address('actor_other'))]],
    ['one created since it was looked up', [addresses(), reply(200, address('actor_other'))]],
  ])('rebinds an address: %s', async (_name, read) => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie);
    calls = [];
    replies.push(
      identities('discord:1290'),
      ...read,
      reply(200, { id: 'actor_ana', name: 'Ana', tags: {} }),
      reply(200, address('actor_ana')),
    );
    const response = await handler.handler(
      back(returnUrl, { status: 'connected' }, `${cookie}; ${flowCookie}`),
    );
    expect(response.headers.get('location')).toBe('/accounts?account_linked=discord');
    expect(calls.at(-1)).toMatchObject({
      url: ADDRESS,
      method: 'PATCH',
      body: bindBody('actor_ana'),
    });
  });

  it('returns an account another person linked, or a denial, as the error code', async () => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie);
    const both = `${cookie}; ${flowCookie}`;
    const inUse = await handler.handler(
      back(returnUrl, { status: 'failed', error: 'IDENTITY_ALREADY_LINKED' }, both),
    );
    expect(inUse.headers.get('location')).toBe('/accounts?account_error=ACCOUNT_IN_USE');
    const denied = await handler.handler(back(returnUrl, { status: 'failed' }, both));
    expect(denied.headers.get('location')).toBe('/accounts?account_error=ACCOUNT_LINK_DENIED');
  });

  it('refuses a return without the nonce, or for someone else, before calling naturali', async () => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie);
    calls = [];
    const wrongNonce = await handler.handler(
      back(returnUrl, { nonce: 'other', status: 'connected' }, `${cookie}; ${flowCookie}`),
    );
    expect(wrongNonce.headers.get('location')).toBe('/accounts?account_error=ACCOUNT_LINK_EXPIRED');
    const signedOut = await handler.handler(back(returnUrl, { status: 'connected' }, flowCookie));
    expect(signedOut.headers.get('location')).toBe('/accounts?account_error=ACCOUNT_LINK_EXPIRED');
    expect(calls).toEqual([]);
  });

  it('releases the addresses, unlinks the account and deletes its connection', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      identities('email:ana@example.com', 'discord:1290'),
      addresses(address('actor_ana')),
      reply(200, address(null)),
      reply(204),
      reply(200, { data: [{ id: 'oauthc_1' }], next_cursor: null }),
      reply(204),
    );
    const response = await handler.handler(post('accounts/discord/unlink', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls.slice(1).map((call) => [call.method, call.url, call.body])).toEqual([
      ['GET', FIND_ADDRESS, undefined],
      ['PATCH', ADDRESS, bindBody(null)],
      ['DELETE', `${NATURALI}/actors/actor_ana/identities/discord%3A1290`, undefined],
      [
        'GET',
        `${NATURALI}/oauth-connections?actor_id=actor_ana&oauth_client_id=${OAUTH_CLIENT_ID}&limit=100`,
        undefined,
      ],
      ['DELETE', `${NATURALI}/oauth-connections/oauthc_1`, undefined],
    ]);
  });

  it('keeps an address another actor speaks as', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      identities('email:ana@example.com', 'discord:1290'),
      addresses(address('actor_other')),
      reply(200, { id: 'actor_ana', name: 'Ana', tags: {} }),
      reply(204),
      reply(200, { data: [], next_cursor: null }),
    );
    const response = await handler.handler(post('accounts/discord/unlink', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  // naturali answers a joined actor's id as the one it was joined into.
  it('releases the address of an actor joined into another before unlinking', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      identities('email:ana@example.com', 'discord:1290'),
      addresses(address('actor_into')),
      reply(200, { id: 'actor_into', name: 'Ana', tags: {} }),
      reply(200, address(null)),
      reply(204),
      reply(200, { data: [], next_cursor: null }),
    );
    const response = await handler.handler(post('accounts/discord/unlink', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls.slice(1).map((call) => [call.method, call.url, call.body])).toEqual([
      ['GET', FIND_ADDRESS, undefined],
      ['GET', `${NATURALI}/actors/actor_ana`, undefined],
      ['PATCH', ADDRESS, bindBody(null)],
      ['DELETE', `${NATURALI}/actors/actor_ana/identities/discord%3A1290`, undefined],
      [
        'GET',
        `${NATURALI}/oauth-connections?actor_id=actor_ana&oauth_client_id=${OAUTH_CLIENT_ID}&limit=100`,
        undefined,
      ],
    ]);
  });

  it('unlinks nothing when the actor an address is bound to cannot be told apart', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      identities('email:ana@example.com', 'discord:1290'),
      addresses(address('actor_into')),
      refusal(500, 'INTERNAL_ERROR'),
    );
    const response = await handler.handler(post('accounts/discord/unlink', {}, cookie));
    expect(response.status).toBe(502);
    expect(calls.map((call) => call.method)).toEqual(['GET', 'GET', 'GET']);
  });

  it('never reads a 404 from the address lookup as no address', async () => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie);
    calls = [];
    replies.push(identities('discord:1290'), refusal(404, 'NOT_FOUND'));
    const linked = await handler.handler(
      back(returnUrl, { status: 'connected' }, `${cookie}; ${flowCookie}`),
    );
    expect(linked.headers.get('location')).toBe('/accounts?account_error=ACCOUNT_LINK_UNAVAILABLE');
    expect(calls.map((call) => call.method)).toEqual(['GET', 'GET']);
    calls = [];
    replies.push(identities('email:ana@example.com', 'discord:1290'), refusal(404, 'NOT_FOUND'));
    const unlinked = await handler.handler(post('accounts/discord/unlink', {}, cookie));
    expect(unlinked.status).toBe(502);
    expect(calls.map((call) => call.method)).toEqual(['GET', 'GET']);
  });

  it('refuses to unlink the account the person signs in with', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(identities('discord:1290'));
    const response = await handler.handler(post('accounts/discord/unlink', {}, cookie));
    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'ACCOUNT_SIGN_IN_ONLY',
    );
    expect(calls).toHaveLength(1);
  });

  it('binds the addresses when the person signs in with that provider', async () => {
    const handler = withDiscord({
      signIn: { providers: [{ id: 'discord', name: 'Discord', oauthClientId: OAUTH_CLIENT_ID }] },
    });
    replies.push(reply(201, { id: 'oauthc_2', status: 'pending', authorize_url: AUTHORIZE_URL }));
    const started = await handler.handler(get('sign-in/oauth/discord?next=%2F'));
    const flowCookie = (started.headers.getSetCookie()[0] ?? '').split(';')[0] ?? '';
    const returnUrl = new URL((calls.at(-1)!.body as { return_url: string }).return_url);
    calls = [];
    replies.push(
      reply(200, expert()),
      reply(200, { ...signIn(1), profile: { id: '1290', name: 'Ana', username: 'ana' } }),
      addresses(),
      reply(201, address('actor_ana')),
    );
    const response = await handler.handler(
      back(returnUrl, { status: 'connected', sign_in_code: 'sic_1' }, flowCookie),
    );
    expect(response.headers.get('location')).toBe('/');
    expect(calls.at(-1)).toEqual({
      url: ADDRESSES,
      method: 'POST',
      authorization: `Bearer ${API_KEY}`,
      body: createBody,
    });
  });
});

describe('connected services', () => {
  const OAUTH_CLIENT_ID = 'oac_calendar';
  const AUTHORIZE_URL = 'https://calendar.example.com/oauth/authorize?state=abc';
  const CONNECTIONS = `${NATURALI}/oauth-connections?actor_id=actor_ana&oauth_client_id=${OAUTH_CLIENT_ID}&limit=100`;
  const calendar = {
    id: 'calendar',
    name: 'Calendar',
    oauthClientId: OAUTH_CLIENT_ID,
    description: 'Your meetings',
  };
  const withCalendar = (overrides: Partial<ExpertsConfig> = {}) =>
    createExpertsHandler({ ...config, services: [calendar], ...overrides });

  const signedIn = async (handler = withCalendar()) => {
    replies.push(reply(200, expert()), reply(200, signIn(1)));
    const response = await handler.handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
    );
    calls = [];
    return { cookie: cookieOf(response), handler };
  };

  const connections = (...items: Record<string, unknown>[]) =>
    reply(200, { data: items, next_cursor: null });

  const start = async (handler: ReturnType<typeof withCalendar>, cookie: string, next = '/services') => {
    replies.push(reply(201, { id: 'oauthc_1', status: 'pending', authorize_url: AUTHORIZE_URL }));
    const response = await handler.handler(post('services/calendar/connect', { next }, cookie));
    const flowCookie = (response.headers.getSetCookie()[0] ?? '').split(';')[0] ?? '';
    const returnUrl = new URL(
      (calls.at(-1)?.body as { return_url: string } | undefined)?.return_url ?? '',
    );
    return { response, flowCookie, returnUrl };
  };

  const back = (returnUrl: URL, params: Record<string, string>, cookie: string) => {
    const url = new URL(returnUrl);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return new Request(url, { headers: { Cookie: cookie } });
  };

  it('serves no services route without services', async () => {
    const { cookie, handler } = await signedIn(experts());
    const response = await handler.handler(get('services', cookie));
    expect(response.status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('refuses invalid services', () => {
    expect(() => withCalendar({ services: [{ ...calendar, id: 'Calendar!' }] })).toThrow(/service ids/);
    expect(() => withCalendar({ services: [calendar, calendar] })).toThrow(/service ids/);
    expect(() => withCalendar({ services: [{ ...calendar, oauthClientId: '' }] })).toThrow(/oauthClientId/);
    expect(() => withCalendar({ services: [{ ...calendar, name: '' }] })).toThrow(/name/);
  });

  it('lists the services and whether the person connected each, read with the project key', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      connections(
        { id: 'oauthc_0', status: 'disconnected', created_at: '2026-12-01T10:00:00.000Z' },
        {
          id: 'oauthc_1',
          status: 'connected',
          connected_at: '2026-12-18T10:00:00.000Z',
          created_at: '2026-12-18T09:59:00.000Z',
        },
      ),
    );
    const response = await handler.handler(get('services', cookie));
    expect(await response.json()).toEqual({
      services: [
        {
          id: 'calendar',
          name: 'Calendar',
          description: 'Your meetings',
          connected: true,
          connected_at: '2026-12-18T10:00:00.000Z',
        },
      ],
    });
    expect(calls).toEqual([
      { url: CONNECTIONS, method: 'GET', authorization: `Bearer ${API_KEY}`, body: undefined },
    ]);
  });

  it('lists a service with no connected connection as not connected', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(connections({ id: 'oauthc_0', status: 'pending' }));
    const response = await handler.handler(get('services', cookie));
    expect(await response.json()).toEqual({
      services: [
        { id: 'calendar', name: 'Calendar', description: 'Your meetings', connected: false, connected_at: null },
      ],
    });
  });

  it('answers 502 when naturali refuses the list', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(403, 'FORBIDDEN'));
    const response = await handler.handler(get('services', cookie));
    expect(response.status).toBe(502);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'SERVICE_CONNECT_UNAVAILABLE',
    );
  });

  it('answers 401 signed out, calling nothing', async () => {
    const handler = withCalendar();
    expect((await handler.handler(get('services'))).status).toBe(401);
    expect((await handler.handler(post('services/calendar/connect', {}))).status).toBe(401);
    expect((await handler.handler(post('services/calendar/disconnect', {}))).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('starts a connection for the person’s own actor, bound to a flow cookie', async () => {
    const { cookie, handler } = await signedIn();
    const { response, returnUrl } = await start(handler, cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authorize_url: AUTHORIZE_URL });
    expect(calls).toEqual([
      {
        url: `${NATURALI}/oauth-connections`,
        method: 'POST',
        authorization: `Bearer ${API_KEY}`,
        body: {
          oauth_client_id: OAUTH_CLIENT_ID,
          actor_id: 'actor_ana',
          return_url: returnUrl.toString(),
        },
      },
    ]);
    expect(returnUrl.origin + returnUrl.pathname).toBe(
      `${ORIGIN}/api/experts/services/calendar/connect/callback`,
    );
    expect(returnUrl.searchParams.get('nonce')).toBeTruthy();
    const flow = response.headers.getSetCookie()[0] ?? '';
    expect(flow).toMatch(/^experts_session_service=/);
    expect(flow).toContain('Path=/api/experts/services');
    expect(flow).toContain('HttpOnly');
  });

  it('returns to publicUrl when it is set', async () => {
    const { cookie, handler } = await signedIn(withCalendar({ publicUrl: 'https://public.example.com' }));
    const { returnUrl } = await start(handler, cookie);
    expect(returnUrl.origin).toBe('https://public.example.com');
  });

  it('answers 502 when naturali refuses to start', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(422, 'VALIDATION_FAILED'));
    const response = await handler.handler(post('services/calendar/connect', { next: '/' }, cookie));
    expect(response.status).toBe(502);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('answers 404 for a service it does not serve', async () => {
    const { cookie, handler } = await signedIn();
    const connect = await handler.handler(post('services/x/connect', {}, cookie));
    expect(connect.status).toBe(404);
    expect(((await connect.json()) as { error: { code: string } }).error.code).toBe('RESOURCE_NOT_FOUND');
    expect((await handler.handler(post('services/x/disconnect', {}, cookie))).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('returns to next with the service connected', async () => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie, '/services?tab=1');
    calls = [];
    const response = await handler.handler(
      back(returnUrl, { status: 'connected', oauth_connection_id: 'oauthc_1' }, `${cookie}; ${flowCookie}`),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/services?tab=1&service_connected=calendar');
    expect(response.headers.getSetCookie()[0]).toContain('Max-Age=0');
    expect(calls).toEqual([]);
  });

  it('returns a denial, or another failure, as the error code', async () => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie);
    const both = `${cookie}; ${flowCookie}`;
    const denied = await handler.handler(back(returnUrl, { status: 'failed', error: 'OAUTH_DENIED' }, both));
    expect(denied.headers.get('location')).toBe('/services?service_error=SERVICE_CONNECT_DENIED');
    const accessDenied = await handler.handler(back(returnUrl, { error: 'access_denied' }, both));
    expect(accessDenied.headers.get('location')).toBe('/services?service_error=SERVICE_CONNECT_DENIED');
    const failed = await handler.handler(back(returnUrl, { status: 'failed', error: 'TOKEN_EXCHANGE_FAILED' }, both));
    expect(failed.headers.get('location')).toBe('/services?service_error=SERVICE_CONNECT_UNAVAILABLE');
  });

  it('refuses a return without the flow, with another nonce, or for someone else', async () => {
    const { cookie, handler } = await signedIn();
    const { flowCookie, returnUrl } = await start(handler, cookie);
    calls = [];
    const noFlow = await handler.handler(back(returnUrl, { status: 'connected' }, cookie));
    expect(noFlow.headers.get('location')).toBe('/?service_error=SERVICE_CONNECT_EXPIRED');
    const wrongNonce = await handler.handler(
      back(returnUrl, { nonce: 'other', status: 'connected' }, `${cookie}; ${flowCookie}`),
    );
    expect(wrongNonce.headers.get('location')).toBe('/services?service_error=SERVICE_CONNECT_EXPIRED');
    const signedOut = await handler.handler(back(returnUrl, { status: 'connected' }, flowCookie));
    expect(signedOut.headers.get('location')).toBe('/services?service_error=SERVICE_CONNECT_EXPIRED');
    expect(calls).toEqual([]);
  });

  it('refuses a flow cookie of a linked account', async () => {
    const handler = withCalendar({
      accounts: [{ id: 'calendar', name: 'Calendar', oauthClientId: 'oac_other' }],
    });
    const { cookie } = await signedIn(handler);
    replies.push(reply(201, { id: 'oauthc_2', status: 'pending', authorize_url: AUTHORIZE_URL }));
    const linked = await handler.handler(post('accounts/calendar/link', { next: '/accounts' }, cookie));
    const accountFlow = (linked.headers.getSetCookie()[0] ?? '').split(';')[0] ?? '';
    const { returnUrl } = await start(handler, cookie);
    const response = await handler.handler(
      back(returnUrl, { status: 'connected' }, `${cookie}; ${accountFlow}`),
    );
    expect(response.headers.get('location')).toBe('/?service_error=SERVICE_CONNECT_EXPIRED');
  });

  it('disconnects every connection of the person through the service’s client', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      connections({ id: 'oauthc_1', status: 'connected' }, { id: 'oauthc_2', status: 'disconnected' }),
      reply(204),
      refusal(404, 'RESOURCE_NOT_FOUND'),
    );
    const response = await handler.handler(post('services/calendar/disconnect', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls.map((call) => [call.method, call.url, call.authorization])).toEqual([
      ['GET', CONNECTIONS, `Bearer ${API_KEY}`],
      ['DELETE', `${NATURALI}/oauth-connections/oauthc_1`, `Bearer ${API_KEY}`],
      ['DELETE', `${NATURALI}/oauth-connections/oauthc_2`, `Bearer ${API_KEY}`],
    ]);
  });

  it('answers 502 when a connection cannot be deleted', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(connections({ id: 'oauthc_1', status: 'connected' }), refusal(500, 'INTERNAL_ERROR'));
    const response = await handler.handler(post('services/calendar/disconnect', {}, cookie));
    expect(response.status).toBe(502);
  });
});

describe('credits', () => {
  const LEDGER_ID = 'ldg_credits';
  const ACCOUNT = `${NATURALI}/ledgers/${LEDGER_ID}/accounts/actor:actor_ana`;

  const signedIn = async () => {
    const { cookie, handler } = await verify(experts(), expert({}, { credits_ledger_id: LEDGER_ID }));
    calls = [];
    return { cookie, handler };
  };

  const account = (overrides: Record<string, unknown> = {}) => ({
    srn: `srn:project/${PROJECT_ID}/ledger/${LEDGER_ID}/ledger_account/actor:actor_ana`,
    ledger_id: LEDGER_ID,
    key: 'actor:actor_ana',
    balance: '12.50',
    min_balance: '0.00',
    status: 'active',
    metadata: {},
    balance_updated_at: '2026-12-20T10:00:00.000Z',
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-20T10:00:00.000Z',
    ...overrides,
  });

  it('signs the person in under the Expert’s actor policy alone', async () => {
    await verify(experts(), expert({}, { credits_ledger_id: LEDGER_ID }));
    expect(calls[1]?.body).toMatchObject({ policy_ids: [ACTOR_POLICY_ID] });
  });

  it('serves no credits when the Expert names no ledger', async () => {
    const { cookie, handler } = await verify();
    calls = [];
    const response = await handler.handler(get('credits', cookie));
    expect(response.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('reads the actor’s own account with the actor’s token', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(200, account()));
    const response = await handler.handler(get('credits', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      credits: { balance: '12.50', min_balance: '0.00', frozen: false },
    });
    expect(calls.map((call) => [call.method, decodeURIComponent(call.url), call.authorization])).toEqual([
      ['GET', ACCOUNT, ACTOR_TOKEN],
    ]);
  });

  it('answers a frozen or unbounded account as it is', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(reply(200, account({ status: 'frozen', min_balance: null })));
    const response = await handler.handler(get('credits', cookie));
    expect(await response.json()).toEqual({
      credits: { balance: '12.50', min_balance: null, frozen: true },
    });
  });

  it('answers no credits when the actor reaches no account', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(404, 'RESOURCE_NOT_FOUND'));
    const response = await handler.handler(get('credits', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ credits: null });
  });

  it('relays any other refusal', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(refusal(429, 'QUOTA_EXCEEDED'));
    const response = await handler.handler(get('credits', cookie));
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ error: { code: 'QUOTA_EXCEEDED' } });
  });

  it('refuses a signed-out request without calling naturali', async () => {
    const response = await experts().handler(get('credits'));
    expect(response.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('relays the refusal of a turn the actor cannot pay', async () => {
    const { cookie, handler } = await signedIn();
    replies.push(
      reply(200, {
        id: 'sess_ana',
        agent_id: AGENT_ID,
        actor_id: 'actor_ana',
        status: 'open',
        name: null,
        created_at: '2026-12-10T10:00:00.000Z',
        last_activity_at: '2026-12-10T10:00:00.000Z',
      }),
      refusal(402, 'ACTOR_SPEND_UNPAYABLE', {
        actor_id: 'actor_ana',
        account_key: 'actor:actor_ana',
        balance: '0.00',
        min_balance: '0.00',
      }),
    );
    const response = await handler.handler(
      post('chat/sessions/sess_ana/messages', { message: 'Hi' }, cookie),
    );
    expect(response.status).toBe(402);
    expect(await response.json()).toMatchObject({ error: { code: 'ACTOR_SPEND_UNPAYABLE' } });
  });
});
