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

const actor = (id: string, owner: string | null = null) => ({
  id,
  name: id,
  identities: [],
  tags: {},
  owner_actor_id: owner,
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
    [`GET /actors/${BRAND}`]: () => reply(200, actor(BRAND, ANA)),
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
    naturali['GET /stripe/credit-packages'] = () =>
      page([
        creditPackage('cpkg_big', { name: '500 credits', price: '199.00', credits: '500.00' }),
        creditPackage('cpkg_small'),
        creditPackage('cpkg_other', { ledger_id: 'ldg_other' }),
      ]);
    const response = await handler.handler(get('credit-packages', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      may_buy: true,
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
    naturali['GET /stripe/credit-packages'] = () => refusal(403, 'FORBIDDEN');
    expect(await errorOf(await handler.handler(get('credit-packages', cookie)))).toEqual({
      status: 502,
      code: 'CREDITS_UNAVAILABLE',
    });
    naturali['GET /stripe/credit-packages'] = () => refusal(429, 'QUOTA_EXCEEDED');
    expect(await errorOf(await handler.handler(get('credit-packages', cookie)))).toEqual({
      status: 429,
      code: 'QUOTA_EXCEEDED',
    });
  });
});

describe('POST /credit-packages/:id/checkouts', () => {
  const PACKAGE = '/stripe/credit-packages/cpkg_small';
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
    naturali['GET /stripe/credit-packages/cpkg_gone'] = () => refusal(404, 'RESOURCE_NOT_FOUND');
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

const transfer = (id: string, fields: Record<string, unknown>) => ({
  id,
  srn: `srn:${id}`,
  ledger_id: LEDGER_ID,
  from: 'sales',
  to: `actor:${ANA}`,
  amount: '100.00',
  external_ref: null,
  description: null,
  metadata: {},
  created_at: '2026-12-27T10:00:00.000Z',
  ...fields,
});

describe('GET /credits/checkouts/:id', () => {
  const TRANSFERS = `GET /ledgers/${LEDGER_ID}/transfers`;
  const sale = (fields: Record<string, unknown> = {}) =>
    transfer('ltr_sale', { external_ref: 'stripe:checkout_session:cs_test_1', ...fields });
  const read = async (handler: Handler, cookie: string) => {
    const response = await handler.handler(get('credits/checkouts/cs_test_1', cookie));
    expect(response.status).toBe(200);
    return response.json();
  };

  it('is paid once the sale’s transfer is in the active actor’s account, whatever page it is on', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    naturali[TRANSFERS] = (call) =>
      call.query.get('cursor') === 'two'
        ? page([sale()])
        : page([transfer('ltr_1', { external_ref: 'stripe:checkout_session:cs_test_2' })], 'two');
    expect(await read(handler, cookie)).toEqual({ checkout: { status: 'paid', credits: '100.00' } });
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.query.get('account')).toBe(`actor:${ANA}`);
      expect(call.authorization).toBe(`Bearer ${API_KEY}`);
    }
  });

  it('is pending without the transfer, and for one that paid someone else', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    for (const transfers of [[], [sale({ to: 'actor:actor_bob' })]]) {
      naturali[TRANSFERS] = () => page(transfers);
      expect(await read(handler, cookie)).toEqual({ checkout: { status: 'pending', credits: null } });
    }
  });

  it('stops looking after a few pages', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    naturali[TRANSFERS] = () => page([], 'more');
    expect(await read(handler, cookie)).toMatchObject({ checkout: { status: 'pending' } });
    expect(calls).toHaveLength(3);
  });
});

describe('GET /credits/transfers', () => {
  const TRANSFERS = `GET /ledgers/${LEDGER_ID}/transfers`;

  it('lists each kind of movement, signed, with the package’s name even once archived', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    const mine = `actor:${ANA}`;
    naturali['GET /stripe/credit-packages'] = () =>
      page([creditPackage('cpkg_small', { name: 'Starter', status: 'archived' })]);
    const sold = { credit_package_id: 'cpkg_small', payment_intent_id: 'pi_1' };
    naturali[TRANSFERS] = () =>
      page(
        [
          transfer('ltr_usage', {
            from: mine,
            to: 'usage',
            amount: '1.20',
            external_ref: 'evt_1',
            description: 'tokens some-model',
            metadata: { usage_event_id: 'evt_1', cost_usd: '0.0012' },
          }),
          transfer('ltr_refund', {
            from: mine,
            to: 'sales',
            external_ref: 'stripe:payment:pi_1:1',
            metadata: { origin: 'credit_package_reversal', ...sold },
          }),
          transfer('ltr_back', { metadata: { origin: 'credit_package_reversal', ...sold } }),
          transfer('ltr_sale', { metadata: { origin: 'credit_package', ...sold } }),
          transfer('ltr_gone', {
            metadata: { origin: 'credit_package', credit_package_id: 'cpkg_unknown' },
          }),
          transfer('ltr_welcome', { from: 'purchases', amount: '150.00', external_ref: `welcome:${ANA}` }),
          transfer('ltr_other', { from: 'support', amount: '5.00' }),
        ],
        'next',
      );
    const response = await handler.handler(get('credits/transfers', cookie));
    expect(response.status).toBe(200);
    const row = (id: string, kind: string, amount: string, package_name: string | null = null) => ({
      id,
      kind,
      amount,
      package_name,
      created_at: '2026-12-27T10:00:00.000Z',
    });
    expect(await response.json()).toEqual({
      transfers: [
        row('ltr_usage', 'usage', '-1.20'),
        row('ltr_refund', 'refund', '-100.00', 'Starter'),
        row('ltr_back', 'refund', '100.00', 'Starter'),
        row('ltr_sale', 'purchase', '100.00', 'Starter'),
        row('ltr_gone', 'purchase', '100.00'),
        row('ltr_welcome', 'welcome', '150.00'),
        row('ltr_other', 'other', '5.00'),
      ],
      next_cursor: 'next',
    });
    expect(calls.every((call) => call.authorization === `Bearer ${API_KEY}`)).toBe(true);
  });

  it('follows the cursor, and refuses one too long', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    naturali[TRANSFERS] = () => page([]);
    await handler.handler(get('credits/transfers?cursor=abc', cookie));
    expect(calls[0]?.query.get('cursor')).toBe('abc');
    calls = [];
    const long = await handler.handler(get(`credits/transfers?cursor=${'a'.repeat(513)}`, cookie));
    expect(long.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('never reaches another actor’s account, whatever the request asks', async () => {
    const handler = experts({ profiles: {} });
    const cookie = await signIn(handler);
    naturali[TRANSFERS] = () => page([transfer('ltr_bob', { to: 'actor:actor_bob' })]);
    const request = 'credits/transfers?account=actor:actor_bob&actor_id=actor_bob';
    const response = await handler.handler(get(request, cookie));
    expect(calls[0]?.query.getAll('account')).toEqual([`actor:${ANA}`]);
    expect(await response.json()).toEqual({ transfers: [], next_cursor: null });

    const brand = await selectBrand(handler, cookie);
    await handler.handler(get(request, brand));
    expect(calls[0]?.query.getAll('account')).toEqual([`actor:${BRAND}`]);
  });

  it('is empty for an actor with no account, and lists without names when they cannot be read', async () => {
    const handler = experts();
    const cookie = await signIn(handler);
    naturali[TRANSFERS] = () => refusal(404, 'RESOURCE_NOT_FOUND');
    const empty = await handler.handler(get('credits/transfers', cookie));
    expect(await empty.json()).toEqual({ transfers: [], next_cursor: null });
    const checkout = await handler.handler(get('credits/checkouts/cs_test_1', cookie));
    expect(await checkout.json()).toEqual({ checkout: { status: 'pending', credits: null } });

    naturali[TRANSFERS] = () =>
      page([transfer('ltr_sale', { metadata: { origin: 'credit_package', credit_package_id: 'cpkg_small' } })]);
    naturali['GET /stripe/credit-packages'] = () => refusal(403, 'FORBIDDEN');
    const unnamed = await handler.handler(get('credits/transfers', cookie));
    expect(await unnamed.json()).toMatchObject({ transfers: [{ kind: 'purchase', package_name: null }] });
  });
});

describe('every credits route', () => {
  const requests = (cookie?: string): Request[] => [
    get('credits', cookie),
    get('credits/checkouts/cs_test_1', cookie),
    get('credits/transfers', cookie),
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

describe('welcome credits', () => {
  const LEDGER = `/ledgers/${LEDGER_ID}`;
  const welcome = { welcome: '150', from: 'purchases' };

  type Transfer = { from: string; to: string; amount: string; external_ref: string };
  let accounts: Set<string>;
  let transfers: Transfer[];

  /** A ledger that writes an `external_ref` once, as naturali's does. */
  const openLedger = (actorIds: string[]) => {
    accounts = new Set(['purchases']);
    transfers = [];
    for (const actorId of actorIds) {
      naturali[`PUT ${LEDGER}/accounts/actor:${actorId}`] = () => {
        accounts.add(`actor:${actorId}`);
        return reply(200, { key: `actor:${actorId}`, balance: '0.00', min_balance: '0.00' });
      };
    }
    naturali[`POST ${LEDGER}/transfers`] = (call) => {
      const body = call.body as Transfer;
      if (!accounts.has(body.to)) return refusal(404, 'RESOURCE_NOT_FOUND');
      const before = transfers.find((item) => item.external_ref === body.external_ref);
      if (before) {
        return before.amount === body.amount
          ? reply(200, before)
          : refusal(409, 'LEDGER_EXTERNAL_REF_CONFLICT');
      }
      transfers.push(body);
      return reply(201, body);
    };
  };

  const grants = () => transfers.map(({ from, to, amount, external_ref }) => [from, to, amount, external_ref]);
  const ANA_GRANT = ['purchases', `actor:${ANA}`, '150', `welcome:${ANA}`];
  const BRAND_GRANT = ['purchases', `actor:${BRAND}`, '150', `welcome:${BRAND}`];

  beforeEach(() => openLedger([ANA, BRAND]));

  it('opens the account and grants once, with the project key, before the app’s onSignIn', async () => {
    const seen: unknown[] = [];
    const onSignIn = vi.fn(async () => {
      seen.push(...grants());
    });
    const handler = experts({ credits: welcome, onSignIn });
    expect((await verifyCode(handler)).status).toBe(200);
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([ANA_GRANT]);
    for (const call of calls.filter((item) => item.path.startsWith(LEDGER))) {
      expect(call.authorization).toBe(`Bearer ${API_KEY}`);
    }
    expect((await verifyCode(handler)).status).toBe(200);
    expect(grants()).toEqual([ANA_GRANT]);
  });

  it('grants once to concurrent sign-ins', async () => {
    const handler = experts({ credits: welcome });
    const responses = await Promise.all([verifyCode(handler), verifyCode(handler), verifyCode(handler)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);
    expect(grants()).toEqual([ANA_GRANT]);
  });

  it('grants nothing more once the amount changes', async () => {
    await verifyCode(experts({ credits: welcome }));
    const response = await verifyCode(experts({ credits: { ...welcome, welcome: '200' } }));
    expect(response.status).toBe(200);
    expect(grants()).toEqual([ANA_GRANT]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('signs the person in when the grant fails, and grants on the next sign-in', async () => {
    const ledgerTransfers = naturali[`POST ${LEDGER}/transfers`]!;
    naturali[`POST ${LEDGER}/transfers`] = () => refusal(409, 'LEDGER_INSUFFICIENT_BALANCE');
    const handler = experts({ credits: welcome });
    expect((await verifyCode(handler)).status).toBe(200);
    expect(grants()).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('LEDGER_INSUFFICIENT_BALANCE'));
    naturali[`POST ${LEDGER}/transfers`] = ledgerTransfers;
    await verifyCode(handler);
    expect(grants()).toEqual([ANA_GRANT]);
  });

  it('opens and grants nothing without the option, or without a credits ledger', async () => {
    await verifyCode(experts());
    await verifyCode(experts({ credits: { path: '/credits' } }));
    naturali['GET /experts/exp_coach'] = expert(null);
    expect((await verifyCode(experts({ credits: welcome }))).status).toBe(200);
    expect(calls.some((call) => call.path.startsWith(LEDGER))).toBe(false);
  });

  it('gives each profile its own account and grant, on creation or when first selected', async () => {
    const handler = experts({ credits: welcome, profiles: {} });
    const cookie = await signIn(handler);
    expect(grants()).toEqual([ANA_GRANT]);

    naturali['GET /actors'] = () => page([]);
    naturali['POST /actors'] = () => reply(201, actor(BRAND));
    naturali[`PATCH /actors/${BRAND}`] = () => reply(200, actor(BRAND, ANA));
    const created = await handler.handler(post('profiles', { name: 'Brand' }, cookie));
    expect(created.status).toBe(201);
    expect(grants()).toEqual([ANA_GRANT, BRAND_GRANT]);
    await selectBrand(handler, cookie);
    expect(grants()).toEqual([ANA_GRANT, BRAND_GRANT]);

    transfers = [];
    await selectBrand(handler, cookie);
    expect(grants()).toEqual([BRAND_GRANT]);
  });

  it('grants the owner and the profile a sign-in lands on', async () => {
    naturali['POST /actor-auth/code/verify'] = () =>
      reply(201, { ...tokens(BRAND), created: false });
    await signIn(experts({ credits: welcome, profiles: {} }));
    expect(grants()).toEqual([ANA_GRANT, BRAND_GRANT]);
  });

  it('refuses an amount without its account, an account without an amount, or a bad amount', () => {
    for (const credits of [
      { welcome: '150' },
      { from: 'purchases' },
      { welcome: '0', from: 'purchases' },
      { welcome: '-1', from: 'purchases' },
      { welcome: '1,5', from: 'purchases' },
    ]) {
      expect(() => experts({ credits: credits as ExpertsConfig['credits'] })).toThrow(/credits.welcome/);
    }
  });
});
