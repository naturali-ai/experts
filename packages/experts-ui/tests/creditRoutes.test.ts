import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExpertsHandler, type ExpertsConfig } from '../src/server/index.js';

const API_KEY = 'nat_sk_test_project_key';
const PROJECT = '/v1/projects/proj_test';
const ORIGIN = 'https://app.example.com';
const LEDGER_ID = 'ldg_credits';
const ANA = 'actor_ana';
const BRAND = 'actor_brand';

type Call = { method: string; path: string; query: URLSearchParams; authorization: string | null; body: unknown };
type Answer = (call: Call) => Response;

let calls: Call[];
/** naturali's answers by `METHOD /path` under the project; a test replaces the ones it is about. */
let naturali: Record<string, Answer>;

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });

const refusal = (status: number, code: string) =>
  reply(status, { error: { code, message: `${code} message` } });

const page = (data: unknown[], next_cursor: string | null = null) => reply(200, { data, next_cursor });

const expert = (creditsLedgerId: string | null) => () =>
  reply(200, {
    id: 'exp_coach',
    entry_playbook_id: 'pbk_entry',
    playbook_ids: [],
    credits_ledger_id: creditsLedgerId,
    generated: { agent_id: 'agt_coach', actor_policy_id: 'pol_actor' },
  });

const tokens = (actorId: string) => ({
  actor_id: actorId,
  access_token: `access_${actorId}`,
  refresh_token: `asrt_${actorId}`,
  expires_in: 600,
});

const actor = (id: string, tags: Record<string, string> = {}) => ({
  id,
  name: id,
  identities: [],
  tags,
  created_at: '2026-12-01T00:00:00.000Z',
});

const creditPackage = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  project_id: 'proj_test',
  name: '100 credits',
  price: '49.90',
  currency: 'BRL',
  credits: '100.00',
  ledger_id: LEDGER_ID,
  from_account: 'sales',
  status: 'active',
  archived_at: null,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
  ...fields,
});

beforeEach(() => {
  calls = [];
  naturali = {
    'GET /experts/exp_coach': expert(LEDGER_ID),
    'POST /actor-auth/code/verify': () => reply(201, { ...tokens(ANA), created: true }),
    [`GET /actors/${ANA}`]: () => reply(200, actor(ANA)),
    [`GET /actors/${BRAND}`]: () => reply(200, actor(BRAND, { owner_actor_id: ANA })),
    'POST /actor-tokens': (call) =>
      reply(201, tokens((call.body as { actor_id: string }).actor_id)),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | string, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const text = await request.text();
      const url = new URL(request.url);
      const call: Call = {
        method: request.method,
        path: decodeURIComponent(url.pathname.replace(PROJECT, '')),
        query: url.searchParams,
        authorization: request.headers.get('authorization'),
        body: text ? (JSON.parse(text) as unknown) : undefined,
      };
      calls.push(call);
      const answer = naturali[`${call.method} ${call.path}`];
      if (!answer) throw new Error(`unexpected naturali call: ${call.method} ${call.path}`);
      return answer(call);
    }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const experts = (options: Partial<ExpertsConfig> = {}) =>
  createExpertsHandler({
    apiKey: API_KEY,
    projectId: 'proj_test',
    sessionSecret: 'a-session-secret-of-at-least-32-characters',
    expertId: 'exp_coach',
    ...options,
  });

type Handler = ReturnType<typeof experts>;

const get = (path: string, cookie?: string) =>
  new Request(`${ORIGIN}/api/experts/${path}`, { headers: cookie ? { Cookie: cookie } : {} });

const post = (path: string, body: unknown, cookie?: string) =>
  new Request(`${ORIGIN}/api/experts/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

const verifyCode = (handler: Handler) =>
  handler.handler(post('sign-in/verify', { email: 'ana@example.com', code: '123456' }));

const cookieOf = (response: Response) => (response.headers.get('set-cookie') ?? '').split(';')[0]!;

const signIn = async (handler: Handler) => {
  const response = await verifyCode(handler);
  expect(response.status).toBe(200);
  calls = [];
  return cookieOf(response);
};

const selectBrand = async (handler: Handler, cookie: string) => {
  const response = await handler.handler(post(`profiles/${BRAND}/select`, {}, cookie));
  expect(response.status).toBe(200);
  calls = [];
  return cookieOf(response);
};

const errorOf = async (response: Response) => ({
  status: response.status,
  code: ((await response.json()) as { error: { code: string } }).error.code,
});

describe('GET /credit-packages', () => {
  it('lists the active packages of the Expert’s ledger, cheapest first, with the project key', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    naturali['GET /credit-packages'] = () =>
      page([
        creditPackage('cpkg_big', { name: '500 credits', price: '199.00', credits: '500.00' }),
        creditPackage('cpkg_small'),
        creditPackage('cpkg_other', { ledger_id: 'ldg_other' }),
      ]);
    const response = await handler.handler(get('credit-packages', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      packages: [
        { id: 'cpkg_small', name: '100 credits', credits: '100.00', price: '49.90', currency: 'BRL' },
        { id: 'cpkg_big', name: '500 credits', credits: '500.00', price: '199.00', currency: 'BRL' },
      ],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.authorization).toBe(`Bearer ${API_KEY}`);
    expect(calls[0]?.query.get('status')).toBe('active');
  });

  it('hides a refusal of the project key, and relays any other', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    naturali['GET /credit-packages'] = () => refusal(403, 'FORBIDDEN');
    expect(await errorOf(await handler.handler(get('credit-packages', cookie)))).toEqual({
      status: 502,
      code: 'CREDITS_UNAVAILABLE',
    });
    naturali['GET /credit-packages'] = () => refusal(429, 'QUOTA_EXCEEDED');
    expect(await errorOf(await handler.handler(get('credit-packages', cookie)))).toEqual({
      status: 429,
      code: 'QUOTA_EXCEEDED',
    });
  });
});

describe('POST /credit-packages/:id/checkouts', () => {
  const PACKAGE = '/credit-packages/cpkg_small';
  const BUY = 'credit-packages/cpkg_small/checkouts';

  beforeEach(() => {
    naturali[`GET ${PACKAGE}`] = () => reply(200, creditPackage('cpkg_small'));
    naturali[`POST ${PACKAGE}/checkouts`] = () =>
      reply(201, {
        id: 'cs_test_1',
        checkout_url: 'https://checkout.stripe.com/c/pay/cs_test_1',
        expires_at: '2026-12-28T00:00:00.000Z',
        livemode: false,
      });
  });

  const opened = () => calls.find((call) => call.path === `${PACKAGE}/checkouts`);

  it('opens the checkout for the active actor, returning to the app’s Credits page', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    const response = await handler.handler(post(BUY, {}, cookie));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      checkout_url: 'https://checkout.stripe.com/c/pay/cs_test_1',
    });
    expect(opened()).toMatchObject({
      authorization: `Bearer ${API_KEY}`,
      body: {
        payer: { type: 'actor', id: ANA },
        success_url: `${ORIGIN}/credits?checkout={CHECKOUT_SESSION_ID}`,
        cancel_url: `${ORIGIN}/credits`,
      },
    });
  });

  it('ignores a payer and return URLs the body names', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    await handler.handler(
      post(
        BUY,
        {
          payer: { type: 'actor', id: 'actor_bob' },
          actor_id: 'actor_bob',
          success_url: 'https://evil.example.com',
          cancel_url: 'https://evil.example.com',
        },
        cookie,
      ),
    );
    expect(opened()?.body).toEqual({
      payer: { type: 'actor', id: ANA },
      success_url: `${ORIGIN}/credits?checkout={CHECKOUT_SESSION_ID}`,
      cancel_url: `${ORIGIN}/credits`,
    });
  });

  it('returns to `publicUrl` and `credits.path` when set', async () => {
    const handler = experts({ publicUrl: 'https://www.acme.com', credits: { path: '/app/billing/' } });
    const cookie = await signIn(handler);
    await handler.handler(post(BUY, {}, cookie));
    expect(opened()?.body).toMatchObject({
      success_url: 'https://www.acme.com/app/billing?checkout={CHECKOUT_SESSION_ID}',
      cancel_url: 'https://www.acme.com/app/billing',
    });
  });

  it('refuses a `credits.path` that is not a path of the site', () => {
    for (const path of ['credits', '//evil.example.com', 'https://evil.example.com', '/a?b=1', '/a#b']) {
      expect(() => experts({ credits: { path } })).toThrow(/credits.path/);
    }
  });

  it('pays for the active profile after a switch', async () => {
    const handler = experts({ profiles: {} });
    const cookie = await selectBrand(handler, await signIn(handler));
    await handler.handler(post(BUY, {}, cookie));
    expect(opened()?.body).toMatchObject({ payer: { type: 'actor', id: BRAND } });
  });

  it('relays naturali’s refusal of an unknown or archived package', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    naturali['GET /credit-packages/cpkg_gone'] = () => refusal(404, 'RESOURCE_NOT_FOUND');
    expect(
      await errorOf(await handler.handler(post('credit-packages/cpkg_gone/checkouts', {}, cookie))),
    ).toEqual({ status: 404, code: 'RESOURCE_NOT_FOUND' });
    naturali[`POST ${PACKAGE}/checkouts`] = () => refusal(409, 'CREDIT_PACKAGE_ARCHIVED');
    expect(await errorOf(await handler.handler(post(BUY, {}, cookie)))).toEqual({
      status: 409,
      code: 'CREDIT_PACKAGE_ARCHIVED',
    });
  });

  it('opens nothing for a package of another ledger', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    naturali[`GET ${PACKAGE}`] = () =>
      reply(200, creditPackage('cpkg_small', { ledger_id: 'ldg_other' }));
    expect(await errorOf(await handler.handler(post(BUY, {}, cookie)))).toEqual({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
    });
    expect(opened()).toBeUndefined();
  });
});

describe('every credits route', () => {
  const requests = (cookie?: string): Request[] => [
    get('credits', cookie),
    get('credit-packages', cookie),
    post('credit-packages/cpkg_small/checkouts', {}, cookie),
  ];

  it('is 404 without a credits ledger on the Expert', async () => {
    naturali['GET /experts/exp_coach'] = expert(null);
    const handler = experts();
    const cookie = await signIn(handler);
    for (const request of requests(cookie)) {
      expect(await errorOf(await handler.handler(request))).toEqual({ status: 404, code: 'NOT_FOUND' });
    }
    expect(calls).toHaveLength(0);
  });

  it('is 401 signed out, without calling naturali', async () => {
    const handler = experts();
    for (const request of requests()) {
      expect(await errorOf(await handler.handler(request))).toEqual({
        status: 401,
        code: 'UNAUTHENTICATED',
      });
    }
    expect(calls).toHaveLength(0);
  });
});
