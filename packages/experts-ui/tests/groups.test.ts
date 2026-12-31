import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExpertsHandler, type ExpertsConfig } from '../src/server/index.js';

const API_KEY = 'nat_sk_test_project_key';
const PROJECT_ID = 'proj_test';
const SECRET = 'a-session-secret-of-at-least-32-characters';
const ORIGIN = 'https://app.example.com';
const NATURALI = `https://api.naturali.ai/v1/projects/${PROJECT_ID}`;
const EXPERT_ID = 'exp_coach';
const ACTOR_POLICY_ID = 'pol_expert_actor';
const PERSON = 'actor_ana';
const BOB = 'actor_bob';
const GROUP = 'agrp_bakery';

type Call = { url: string; method: string; authorization: string | null; body: unknown };

let calls: Call[];
// Answers by `METHOD path`, each queue in order, so parallel calls need no fixed order.
let answers: Map<string, Response[]>;

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });

const refusal = (status: number, code: string) =>
  reply(status, { error: { code, message: `${code} message` } });

const on = (method: string, path: string, ...responses: Response[]) => {
  const key = `${method} ${NATURALI}${path}`;
  answers.set(key, [...(answers.get(key) ?? []), ...responses]);
};

beforeEach(() => {
  calls = [];
  answers = new Map();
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
      const url = new URL(request.url);
      const next = answers.get(`${request.method} ${url.origin}${url.pathname}`)?.shift();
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

const expert = {
  id: EXPERT_ID,
  credits_ledger_id: 'ldg_1',
  entry_playbook_id: 'pbk_entry',
  playbook_ids: [],
  generated: {
    agent_id: 'agt_coach',
    actor_policy_id: ACTOR_POLICY_ID,
  },
};

const tokens = (actorId: string, n: number) => ({
  actor_id: actorId,
  access_token: `access_${actorId}_${n}`,
  refresh_token: `asrt_${actorId}_${n}`,
  expires_in: 600,
});

const actor = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  srn: `srn:actor:${id}`,
  name: id === PERSON ? 'Ana' : 'Bob',
  identities: [],
  tags: {},
  created_at: '2026-12-01T00:00:00.000Z',
  ...extra,
});

const page = (...items: unknown[]) => ({ data: items, next_cursor: null });

const base: ExpertsConfig = {
  apiKey: API_KEY,
  projectId: PROJECT_ID,
  sessionSecret: SECRET,
  expertId: EXPERT_ID,
};

const experts = (overrides: Partial<ExpertsConfig> = {}) =>
  createExpertsHandler({ ...base, groups: true, ...overrides });

const send = (method: string, path: string, body: unknown, cookie?: string) =>
  new Request(`${ORIGIN}/api/experts/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

const post = (path: string, body: unknown, cookie?: string) => send('POST', path, body, cookie);

const get = (path: string, cookie?: string) =>
  new Request(`${ORIGIN}/api/experts/${path}`, { headers: cookie ? { Cookie: cookie } : {} });

const cookieOf = (response: Response) => {
  const header = response.headers.get('set-cookie');
  if (!header) throw new Error('no Set-Cookie');
  return header.split(';')[0] ?? '';
};

/** Signs Ana in by email. */
const signIn = async (handler = experts()) => {
  on('GET', `/experts/${EXPERT_ID}`, reply(200, expert));
  on('POST', '/actor-auth/code/verify', reply(201, { ...tokens(PERSON, 1), created: false }));
  const response = await handler.handler(
    post('sign-in/verify', { email: 'ana@example.com', code: '123456' }),
  );
  expect(response.status).toBe(200);
  calls = [];
  return { handler, cookie: cookieOf(response) };
};

type Role = 'admin' | 'member';
const members = (...rows: [string, Role][]) =>
  page(...rows.map(([actorId, role]) => ({ actor_group_id: GROUP, actor_id: actorId, role })));

/** What each route on the group reads first: the group and who is in it. */
const groupReads = (...rows: [string, Role][]) => {
  on('GET', `/actor-groups/${GROUP}`, reply(200, { id: GROUP, name: 'Bakery' }));
  on('GET', `/actor-groups/${GROUP}/members`, reply(200, members(...rows)));
};

const inGroup = async (handler = experts(), role: Role = 'admin') => {
  const { cookie } = await signIn(handler);
  groupReads([PERSON, role]);
  on('POST', '/actor-tokens', reply(201, { ...tokens(PERSON, 1), access_token: 'access_in_group' }));
  const response = await handler.handler(post('groups/select', { group_id: GROUP }, cookie));
  expect(response.status).toBe(200);
  const minted = calls.at(-1);
  calls = [];
  return { handler, cookie: cookieOf(response), response, minted, own: cookie };
};

const codeOf = async (response: Response) => {
  const body = (await response.json()) as { error?: { code: string } };
  return body.error?.code;
};
const writes = () => calls.filter((call) => call.method !== 'GET');

describe('without groups', () => {
  it('serves no group route, and ignores a group a cookie holds', async () => {
    const { cookie } = await inGroup();
    const off = experts({ groups: false });
    for (const request of [
      get('groups', cookie),
      post('groups/select', { group_id: GROUP }, cookie),
      get(`groups/${GROUP}/members`, cookie),
    ]) {
      expect((await off.handler(request)).status).toBe(404);
    }
    expect(await off.getSession(get('session', cookie))).toMatchObject({
      group: null,
      accessToken: `access_${PERSON}_1`,
    });
  });
});

describe('the active group', () => {
  it('mints the person a token in the group, which every call then carries', async () => {
    const { handler, cookie, response, minted } = await inGroup();
    expect(minted?.body).toMatchObject({ actor_id: PERSON, actor_group_id: GROUP });
    expect(await response.json()).toMatchObject({
      actor: { id: PERSON, group: { id: GROUP, name: 'Bakery' } },
    });
    const run = vi.fn(async () => new Response(null, { status: 204 }));
    await handler.withActor(get('session', cookie), run);
    expect(run).toHaveBeenCalledWith({
      actorId: PERSON,
      personActorId: PERSON,
      personAccessToken: 'access_actor_ana_1',
      groupId: GROUP,
      accessToken: 'access_in_group',
    });
  });

  it('is left out of the code that links a chat, which is the person’s alone', async () => {
    const accounts = [{ id: 'x', name: 'X', channelId: 'chan_x' }];
    const { handler, cookie } = await inGroup(experts({ accounts }));
    on(
      'POST',
      '/actor-auth/link/channel-code',
      reply(201, { channel_id: 'chan_x', code: 'LINK-1', url: null, expires_at: '2099-01-01T00:00:00Z' }),
    );
    const response = await handler.handler(post('accounts/x/code', {}, cookie));
    expect(response.status).toBe(201);
    expect(calls.map((call) => call.authorization)).toEqual([`Bearer access_${PERSON}_1`]);
  });

  it('goes back to the person’s own token with null', async () => {
    const { handler, cookie } = await inGroup();
    const response = await handler.handler(post('groups/select', { group_id: null }, cookie));
    expect(await handler.getSession(get('session', cookieOf(response)))).toMatchObject({
      group: null,
      accessToken: `access_${PERSON}_1`,
    });
  });

  it('is not found for a person who is not in it', async () => {
    const { handler, cookie } = await signIn();
    groupReads([BOB, 'admin']);
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
    const response = await handler.handler(post('groups/select', { group_id: GROUP }, cookie));
    expect(response.status).toBe(404);
    expect(writes()).toEqual([]);
  });

  it('falls back to the person when naturali refuses its refresh', async () => {
    const { handler, cookie } = await inGroup();
    on('GET', '/sessions', refusal(401, 'UNAUTHENTICATED'));
    on('POST', '/actor-tokens/refresh', refusal(401, 'ACTOR_TOKEN_INVALID'));
    const response = await handler.handler(get('chat/sessions', cookie));
    expect(await handler.getSession(get('session', cookieOf(response)))).toMatchObject({
      signedIn: true,
      group: null,
    });
  });

  it('is left once the person was taken out of it', async () => {
    const { handler, cookie } = await inGroup();
    on('GET', '/actor-groups', reply(200, page()));
    const response = await handler.handler(get('groups', cookie));
    expect(await response.json()).toEqual({ groups: [], active_id: null });
    expect(await handler.getSession(get('session', cookieOf(response)))).toMatchObject({
      group: null,
    });
  });

  it('keeps the sessions of each context apart', async () => {
    const session = (id: string, groupId: string | null) => ({
      id,
      agent_id: 'agt_coach',
      status: 'open',
      actor_group_id: groupId,
      created_at: '2026-12-01T00:00:00.000Z',
      last_activity_at: '2026-12-01T00:00:00.000Z',
    });
    const { handler, cookie, own } = await inGroup();
    on('GET', '/sessions', reply(200, page(session('ses_group', GROUP))));
    await handler.handler(get('chat/sessions', cookie));
    expect(new URL(calls[0]?.url ?? '').searchParams.get('actor_group_id')).toBe(GROUP);

    on('GET', '/sessions', reply(200, page(session('ses_group', GROUP), session('ses_own', null))));
    const listed = JSON.stringify(await (await handler.handler(get('chat/sessions', own))).json());
    expect(listed).toContain('ses_own');
    expect(listed).not.toContain('ses_group');

    on('GET', '/sessions/ses_group', reply(200, session('ses_group', GROUP)));
    const other = await handler.handler(get('chat/sessions/ses_group/messages', own));
    expect(other.status).toBe(404);
  });
});

describe('the members', () => {
  const bob = actor(BOB, { identities: ['email:bob@example.com'] });

  it('show addresses to an admin alone', async () => {
    for (const [role, email] of [['admin', 'bob@example.com'], ['member', null]] as const) {
      const { handler, cookie } = await signIn();
      groupReads([PERSON, role], [BOB, 'admin']);
      on('GET', `/actor-groups/${GROUP}/members`, reply(200, members([PERSON, role], [BOB, 'admin'])));
      on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
      on('GET', `/actors/${BOB}`, reply(200, bob));
      const response = await handler.handler(get(`groups/${GROUP}/members`, cookie));
      expect(await response.json()).toMatchObject({
        role,
        members: [{ actor_id: PERSON, you: true }, { actor_id: BOB, name: 'Bob', email, you: false }],
      });
    }
  });

  it('hide from a member a name that is an address', async () => {
    const { handler, cookie } = await signIn();
    groupReads([PERSON, 'member'], [BOB, 'admin']);
    on('GET', `/actor-groups/${GROUP}/members`, reply(200, members([BOB, 'admin'])));
    on('GET', `/actors/${BOB}`, reply(200, { ...bob, name: 'bob@example.com' }));
    const response = await handler.handler(get(`groups/${GROUP}/members`, cookie));
    expect(await response.text()).not.toContain('bob@example.com');
  });

  it('are written by an admin alone', async () => {
    const { handler, cookie } = await signIn();
    for (const request of [
      post(`groups/${GROUP}/members`, { email: 'eve@example.com', role: 'admin' }, cookie),
      send('PATCH', `groups/${GROUP}/members/${PERSON}`, { role: 'admin' }, cookie),
      post(`groups/${GROUP}/members/${BOB}/remove`, {}, cookie),
    ]) {
      groupReads([PERSON, 'member'], [BOB, 'admin']);
      const response = await handler.handler(request);
      expect(response.status).toBe(403);
      expect(await codeOf(response)).toBe('GROUP_ADMIN_REQUIRED');
    }
    expect(writes()).toEqual([]);
  });

  it('are added by email, with the app’s notice', async () => {
    const onGroupMemberAdded = vi.fn(async () => undefined);
    const { handler, cookie } = await signIn(experts({ onGroupMemberAdded }));
    groupReads([PERSON, 'admin']);
    on('POST', '/actors', reply(201, bob));
    on('PUT', `/actor-groups/${GROUP}/members/${BOB}`, reply(200, {}));
    const response = await handler.handler(
      post(`groups/${GROUP}/members`, { email: 'bob@example.com', role: 'member' }, cookie),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ notified: true, member: { actor_id: BOB } });
    expect(writes().map((call) => [call.authorization, call.body])).toEqual([
      [`Bearer ${API_KEY}`, { name: 'bob@example.com', external_id: 'email:bob@example.com' }],
      [`Bearer ${API_KEY}`, { role: 'member' }],
    ]);
    expect(onGroupMemberAdded).toHaveBeenCalledWith({
      actorId: BOB,
      email: 'bob@example.com',
      role: 'member',
      group: { id: GROUP, name: 'Bakery' },
      addedByActorId: PERSON,
    });
  });

  it('stay when the notice fails', async () => {
    const onGroupMemberAdded = vi.fn(async () => Promise.reject(new Error('no mail')));
    const { handler, cookie } = await signIn(experts({ onGroupMemberAdded }));
    groupReads([PERSON, 'admin']);
    on('POST', '/actors', reply(201, bob));
    on('PUT', `/actor-groups/${GROUP}/members/${BOB}`, reply(200, {}));
    const response = await handler.handler(
      post(`groups/${GROUP}/members`, { email: 'bob@example.com', role: 'member' }, cookie),
    );
    expect(await response.json()).toMatchObject({ notified: false });
    expect(writes()).toHaveLength(2);
  });

  it('keep the role they have when added again', async () => {
    const { handler, cookie } = await signIn();
    groupReads([PERSON, 'admin'], [BOB, 'admin']);
    on('POST', '/actors', reply(200, bob));
    const response = await handler.handler(
      post(`groups/${GROUP}/members`, { email: 'bob@example.com', role: 'member' }, cookie),
    );
    expect(await codeOf(response)).toBe('GROUP_MEMBER_EXISTS');
  });

  it('are not added at an address that may not sign in', async () => {
    const { handler, cookie } = await signIn(
      experts({ signIn: { allowedEmails: ['ana@example.com'] } }),
    );
    groupReads([PERSON, 'admin']);
    const response = await handler.handler(
      post(`groups/${GROUP}/members`, { email: 'bob@example.com', role: 'member' }, cookie),
    );
    expect(await codeOf(response)).toBe('EMAIL_NOT_ALLOWED');
    expect(writes()).toEqual([]);
  });

  it('change role and leave the group', async () => {
    const { handler, cookie } = await signIn();
    groupReads([PERSON, 'admin'], [BOB, 'member']);
    on('PUT', `/actor-groups/${GROUP}/members/${BOB}`, reply(200, {}));
    const path = `groups/${GROUP}/members/${BOB}`;
    expect((await handler.handler(send('PATCH', path, { role: 'admin' }, cookie))).status).toBe(200);
    groupReads([PERSON, 'admin'], [BOB, 'admin']);
    on('DELETE', `/actor-groups/${GROUP}/members/${BOB}`, reply(204));
    expect((await handler.handler(post(`${path}/remove`, {}, cookie))).status).toBe(204);
  });

  it('always keep an admin', async () => {
    const { handler, cookie } = await signIn();
    for (const request of [
      send('PATCH', `groups/${GROUP}/members/${PERSON}`, { role: 'member' }, cookie),
      post(`groups/${GROUP}/members/${PERSON}/remove`, {}, cookie),
      post(`groups/${GROUP}/leave`, {}, cookie),
    ]) {
      groupReads([PERSON, 'admin'], [BOB, 'member']);
      expect(await codeOf(await handler.handler(request))).toBe('GROUP_LAST_ADMIN');
    }
    expect(writes()).toEqual([]);
  });

  it('know a person whose actor was joined into another by the id naturali answers', async () => {
    const KEPT = 'actor_ana_kept';
    const { handler, cookie } = await signIn();
    groupReads([KEPT, 'member'], [BOB, 'admin']);
    on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
    on('GET', `/actor-groups/${GROUP}/members`, reply(200, members([KEPT, 'member'], [BOB, 'admin'])));
    on('GET', `/actors/${KEPT}`, reply(200, actor(KEPT, { name: 'Ana' })));
    on('GET', `/actors/${BOB}`, reply(200, bob));
    const listed = await handler.handler(get(`groups/${GROUP}/members`, cookie));
    expect(await listed.json()).toMatchObject({
      role: 'member',
      members: [{ actor_id: KEPT, you: true }, { actor_id: BOB, you: false }],
    });
    const own = calls.find((call) => call.url === `${NATURALI}/actors/${PERSON}`);
    expect(own?.authorization).toBe(`Bearer access_${PERSON}_1`);

    groupReads([KEPT, 'member'], [BOB, 'admin']);
    on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
    on('DELETE', `/actor-groups/${GROUP}/members/${KEPT}`, reply(204));
    const left = await handler.handler(post(`groups/${GROUP}/leave`, {}, cookie));
    expect(left.status).toBe(204);
  });

  it('may leave, and then act on their own', async () => {
    const { handler, cookie } = await inGroup(experts(), 'member');
    groupReads([PERSON, 'member'], [BOB, 'admin']);
    on('DELETE', `/actor-groups/${GROUP}/members/${PERSON}`, reply(204));
    const response = await handler.handler(post(`groups/${GROUP}/leave`, {}, cookie));
    expect(response.status).toBe(204);
    expect(await handler.getSession(get('session', cookieOf(response)))).toMatchObject({
      group: null,
    });
  });
});

describe('the credits in a group', () => {
  const account = `/ledgers/ldg_1/accounts/${encodeURIComponent(`actor_group:${GROUP}`)}`;

  it('are the group’s, read once the person’s membership is', async () => {
    const { handler, cookie } = await inGroup(experts(), 'member');
    on('GET', `/actor-groups/${GROUP}/members`, reply(200, members([PERSON, 'member'])));
    on('GET', account, reply(200, { balance: '40', min_balance: '0', status: 'open' }));
    const response = await handler.handler(get('credits', cookie));
    expect(await response.json()).toMatchObject({ credits: { balance: '40' } });
    expect(calls.at(-1)?.authorization).toBe(`Bearer ${API_KEY}`);
  });

  it('are not read for a person taken out of it', async () => {
    const { handler, cookie } = await inGroup();
    on('GET', `/actor-groups/${GROUP}/members`, reply(200, members([BOB, 'admin'])));
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
    const response = await handler.handler(get('credits', cookie));
    expect(await response.json()).toEqual({ credits: null });
  });

  it('show their history to an admin alone', async () => {
    const { handler, cookie } = await inGroup(experts(), 'member');
    on('GET', `/actor-groups/${GROUP}/members`, reply(200, members([PERSON, 'member'])));
    const history = await handler.handler(get('credits/transfers', cookie));
    expect(await codeOf(history)).toBe('GROUP_ADMIN_REQUIRED');
  });

  const sold = {
    id: 'crp_1',
    name: 'Starter',
    price: '49.90',
    currency: 'BRL',
    credits: '100',
    ledger_id: 'ldg_1',
    status: 'active',
  };

  it.each([
    ['an admin', 'admin', [], true],
    ['a member the group’s policies let buy', 'member', ['pol_buy'], true],
    ['any other member', 'member', [], false],
  ] as const)('are on sale to %s: %s with %j, %s', async (_who, role, policyIds, mayBuy) => {
    const { handler, cookie } = await inGroup(experts(), role);
    on('GET', `/actor-groups/${GROUP}/members`, reply(200, members([PERSON, role])));
    if (role === 'member') {
      on('GET', `/actor-groups/${GROUP}`, reply(200, { id: GROUP, name: 'Bakery', member_policy_ids: policyIds }));
    }
    if (mayBuy) on('GET', '/stripe/credit-packages', reply(200, page(sold)));
    const response = await handler.handler(get('credit-packages', cookie));
    const body = (await response.json()) as { packages: { id: string }[]; may_buy: boolean };
    expect(body.may_buy).toBe(mayBuy);
    expect(body.packages.map((item) => item.id)).toEqual(mayBuy ? ['crp_1'] : []);
  });

  it('are not on sale to a person taken out of it', async () => {
    const { handler, cookie } = await inGroup();
    on('GET', `/actor-groups/${GROUP}/members`, reply(200, members([BOB, 'admin'])));
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
    const response = await handler.handler(get('credit-packages', cookie));
    expect(await response.json()).toEqual({ packages: [], may_buy: false });
  });

  it('are bought with the person’s own token, for the group', async () => {
    const { handler, cookie } = await inGroup();
    on('GET', '/stripe/credit-packages/crp_1', reply(200, sold));
    on('POST', '/stripe/credit-packages/crp_1/checkouts', reply(201, { checkout_url: 'https://checkout.stripe.com/c/1' }));
    const response = await handler.handler(post('credit-packages/crp_1/checkouts', {}, cookie));
    expect(response.status).toBe(201);
    expect(calls.at(-1)).toMatchObject({
      authorization: 'Bearer access_in_group',
      body: { payer: { type: 'actor_group', id: GROUP } },
    });
  });

  it('are refused as naturali refuses them', async () => {
    const { handler, cookie } = await inGroup(experts(), 'member');
    on('GET', '/stripe/credit-packages/crp_1', reply(200, sold));
    on('POST', '/stripe/credit-packages/crp_1/checkouts', reply(403, { error: { code: 'FORBIDDEN', message: 'no' } }));
    const response = await handler.handler(post('credit-packages/crp_1/checkouts', {}, cookie));
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('FORBIDDEN');
  });

  it('land in the group’s account', async () => {
    const { handler, cookie } = await inGroup();
    const key = `actor_group:${GROUP}`;
    on('GET', '/ledgers/ldg_1/transfers', reply(200, page({
      id: 'ltr_1',
      from: 'sales',
      to: key,
      amount: '100',
      external_ref: 'stripe:checkout_session:cs_1',
      metadata: {},
      created_at: '2026-12-01T00:00:00.000Z',
    })));
    const response = await handler.handler(get('credits/checkouts/cs_1', cookie));
    expect(await response.json()).toEqual({ checkout: { status: 'paid', credits: '100' } });
    expect(new URL(calls.at(-1)?.url ?? '').searchParams.get('account')).toBe(key);
  });
});
