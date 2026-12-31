import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deriveKey, seal, unseal } from '../src/server/crypto.js';
import { createExpertsHandler, type ExpertsConfig } from '../src/server/index.js';

const API_KEY = 'nat_sk_test_project_key';
const PROJECT_ID = 'proj_test';
const SECRET = 'a-session-secret-of-at-least-32-characters';
const ORIGIN = 'https://app.example.com';
const NATURALI = `https://api.naturali.ai/v1/projects/${PROJECT_ID}`;
const EXPERT_ID = 'exp_coach';
const ACTOR_POLICY_ID = 'pol_expert_actor';
const MCP_SERVER_ID = 'mcps_coach';
const PERSON = 'actor_ana';
const BRAND = 'actor_brand';
const OTHER = 'actor_bob';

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

// The person and a profile refresh at once, in either order: each has its own answer.
const onRefresh = (actorId: string, response: Response) =>
  on('POST', `/actor-tokens/refresh asrt_${actorId}_1`, response);

beforeEach(() => {
  calls = [];
  answers = new Map();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | string, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const text = await request.text();
      const body = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
      calls.push({
        url: request.url,
        method: request.method,
        authorization: request.headers.get('authorization'),
        body,
      });
      const url = new URL(request.url);
      const key = `${request.method} ${url.origin}${url.pathname}`;
      const next = answers.get(`${key} ${String(body?.refresh_token)}`)?.shift() ?? answers.get(key)?.shift();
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
  entry_playbook_id: 'pbk_entry',
  playbook_ids: [],
  mcp: { actions: ['playbooks:ListPlaybooks'] },
  generated: {
    agent_id: 'agt_coach',
    actor_policy_id: ACTOR_POLICY_ID,
    mcp_server_id: MCP_SERVER_ID,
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
  name: id === PERSON ? 'Ana' : 'Brand',
  identities: [],
  tags: {},
  created_at: '2026-12-01T00:00:00.000Z',
  ...extra,
});

const owned = (id: string, extra: Record<string, unknown> = {}) =>
  actor(id, { owner_actor_id: PERSON, ...extra });

const page = (...items: unknown[]) => ({ data: items, next_cursor: null });

const base: ExpertsConfig = {
  apiKey: API_KEY,
  projectId: PROJECT_ID,
  sessionSecret: SECRET,
  expertId: EXPERT_ID,
};

const experts = (overrides: Partial<ExpertsConfig> = {}) =>
  createExpertsHandler({ ...base, profiles: {}, ...overrides });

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

/** Signs Ana in by email; `landsOn` is the actor holding the address. */
const signIn = async (handler = experts(), landsOn: Record<string, unknown> = actor(PERSON)) => {
  on('GET', `/experts/${EXPERT_ID}`, reply(200, expert));
  const landed = String(landsOn.id);
  on('POST', '/actor-auth/code/verify', reply(201, { ...tokens(landed, 1), created: false }));
  on('GET', `/actors/${landed}`, reply(200, landsOn));
  const response = await handler.handler(
    post('sign-in/verify', { email: 'ana@example.com', code: '123456' }),
  );
  expect(response.status).toBe(200);
  calls = [];
  return { handler, cookie: cookieOf(response), response };
};

/** Selects `actorId`, owned by Ana, and answers the new cookie. */
const select = async (handler: ReturnType<typeof experts>, cookie: string, actorId: string) => {
  on('GET', `/actors/${actorId}`, reply(200, owned(actorId)));
  on('POST', '/actor-tokens', reply(201, tokens(actorId, 1)));
  const response = await handler.handler(post(`profiles/${actorId}/select`, {}, cookie));
  expect(response.status).toBe(200);
  calls = [];
  return cookieOf(response);
};

describe('without profiles', () => {
  it('serves no profile route and signs in without reading the actor', async () => {
    const handler = createExpertsHandler(base);
    on('GET', `/experts/${EXPERT_ID}`, reply(200, expert));
    on('POST', '/actor-auth/code/verify', reply(201, tokens(PERSON, 1)));
    const signedIn = await handler.handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '123456' }),
    );
    expect(calls.map((call) => call.url)).toEqual([
      `${NATURALI}/experts/${EXPERT_ID}`,
      `${NATURALI}/actor-auth/code/verify`,
    ]);
    const cookie = cookieOf(signedIn);
    for (const request of [
      get('profiles', cookie),
      post('profiles', { name: 'Brand' }, cookie),
      post(`profiles/${BRAND}/select`, {}, cookie),
      send('PATCH', `profiles/${BRAND}`, { name: 'Brand' }, cookie),
    ]) {
      expect((await handler.handler(request)).status).toBe(404);
    }
  });

  it('ignores a profile a cookie holds once the option is off', async () => {
    const withProfiles = experts();
    const { cookie } = await signIn(withProfiles);
    const selected = await select(withProfiles, cookie, BRAND);
    const off = createExpertsHandler(base);
    expect(await off.getSession(get('session', selected))).toMatchObject({
      signedIn: true,
      actorId: PERSON,
      personActorId: PERSON,
      accessToken: `access_${PERSON}_1`,
    });
  });

  it('refuses a `max` that is not a positive integer', () => {
    expect(() => experts({ profiles: { max: 0 } })).toThrow(/profiles.max/);
    expect(() => experts({ profiles: { max: 1.5 } })).toThrow(/profiles.max/);
  });
});

describe('profiles', () => {
  it('lists the person’s own actor first, then those it owns', async () => {
    const { handler, cookie } = await signIn(
      experts({ accounts: [{ id: 'x', name: 'X', oauthClientId: 'oauc_x' }] }),
    );
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON, { identities: ['email:ana@example.com'] })));
    on(
      'GET',
      '/actors',
      reply(
        200,
        page(
          owned('actor_late', { name: 'Late', created_at: '2026-12-03T00:00:00.000Z' }),
          owned(BRAND, { identities: ['x:42', 'linkedin:7'] }),
          // The filter is naturali's; a row it lets through is checked again.
          actor(OTHER, { owner_actor_id: 'actor_someone' }),
          actor('actor_tagged', { tags: { owner_actor_id: PERSON } }),
        ),
      ),
    );
    const response = await handler.handler(get('profiles', cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      profiles: [
        { id: PERSON, name: 'Ana', primary: true, accounts: [] },
        { id: BRAND, name: 'Brand', primary: false, accounts: [{ provider: 'x', account_id: '42' }] },
        { id: 'actor_late', name: 'Late', primary: false, accounts: [] },
      ],
      active_id: PERSON,
      max: 10,
    });
    const listed = calls.find((call) => call.url.startsWith(`${NATURALI}/actors?`));
    expect(listed?.authorization).toBe(`Bearer ${API_KEY}`);
    const query = new URL(listed?.url ?? '').searchParams;
    expect(query.getAll('owner_actor_id')).toEqual([PERSON]);
    expect(query.getAll('tags')).toEqual([]);
  });

  describe('for a person whose actor was joined into another', () => {
    const KEPT = 'actor_ana_kept';

    // naturali moves the joined actor's profiles to the one that stays.
    const late = (owner: string) =>
      actor('actor_late', { name: 'Late', owner_actor_id: owner, created_at: '2026-12-03T00:00:00.000Z' });

    it('marks the actor naturali answers primary and lists what it owns, by the id that stays', async () => {
      const { handler, cookie } = await signIn();
      on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
      on('GET', '/actors', reply(200, page(owned(BRAND, { owner_actor_id: KEPT }), late(KEPT))));
      const response = await handler.handler(get('profiles', cookie));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        profiles: [
          { id: KEPT, name: 'Ana', primary: true, accounts: [] },
          { id: BRAND, name: 'Brand', primary: false, accounts: [] },
          { id: 'actor_late', name: 'Late', primary: false, accounts: [] },
        ],
        active_id: PERSON,
        max: 10,
      });
      const listed = calls.filter((call) => call.url.startsWith(`${NATURALI}/actors?`));
      expect(listed.map((call) => new URL(call.url).searchParams.getAll('owner_actor_id'))).toEqual([[KEPT]]);
      const own = calls.find((call) => call.url === `${NATURALI}/actors/${PERSON}`);
      expect(own?.authorization).toBe(`Bearer access_${PERSON}_1`);
    });

    it('lists, reads and selects the joined actor’s profiles when signed in as the one that stays', async () => {
      const { handler, cookie } = await signIn(experts(), actor(KEPT, { name: 'Ana' }));
      on('GET', `/actors/${KEPT}`, reply(200, actor(KEPT, { name: 'Ana' })));
      on('GET', '/actors', reply(200, page(late(KEPT))));
      const listed = await handler.handler(get('profiles', cookie));
      expect(await listed.json()).toMatchObject({
        profiles: [{ id: KEPT, primary: true }, { id: 'actor_late', primary: false }],
      });

      on('GET', '/actors/actor_late', reply(200, late(KEPT)));
      const read = await handler.handler(get('profiles/actor_late', cookie));
      expect(await read.json()).toMatchObject({ profile: { id: 'actor_late', primary: false } });

      on('GET', '/actors/actor_late', reply(200, late(KEPT)));
      on('POST', '/actor-tokens', reply(201, tokens('actor_late', 1)));
      const selected = await handler.handler(post('profiles/actor_late/select', {}, cookie));
      expect(selected.status).toBe(200);
      expect(await handler.getSession(get('session', cookieOf(selected)))).toMatchObject({
        actorId: 'actor_late',
        personActorId: KEPT,
      });
    });

    it('deletes the account from a session holding the joined id: its profiles, then the actor that stays', async () => {
      const onDeleteAccount = vi.fn(async () => {});
      const { handler, cookie } = await signIn(experts({ onDeleteAccount }));
      on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
      on('GET', '/actors', reply(200, page(late(KEPT))));
      on('DELETE', '/actors/actor_late', reply(204));
      on('DELETE', `/actors/${PERSON}`, refusal(409, 'ACTOR_JOINED'));
      on('DELETE', `/actors/${KEPT}`, reply(204));
      const response = await handler.handler(post('account/delete', {}, cookie));
      expect(response.status).toBe(204);
      expect(onDeleteAccount.mock.calls).toEqual([[{ actorId: 'actor_late' }], [{ actorId: KEPT }]]);
      expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.url)).toEqual([
        `${NATURALI}/actors/actor_late`,
        `${NATURALI}/actors/${KEPT}`,
      ]);
    });

    it('reads and selects a profile owned by the id naturali answers, from a session holding the joined id', async () => {
      const { handler, cookie } = await signIn();
      on('GET', '/actors/actor_late', reply(200, late(KEPT)));
      on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
      const read = await handler.handler(get('profiles/actor_late', cookie));
      expect(read.status).toBe(200);
      expect(await read.json()).toMatchObject({ profile: { id: 'actor_late', primary: false } });

      on('GET', '/actors/actor_late', reply(200, late(KEPT)));
      on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
      on('POST', '/actor-tokens', reply(201, tokens('actor_late', 1)));
      const selected = await handler.handler(post('profiles/actor_late/select', {}, cookie));
      expect(selected.status).toBe(200);
      expect(await handler.getSession(get('session', cookieOf(selected)))).toMatchObject({
        actorId: 'actor_late',
        personActorId: PERSON,
      });

      on('GET', `/actors/${KEPT}`, reply(200, actor(KEPT, { name: 'Ana' })));
      on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
      const own = await handler.handler(get(`profiles/${KEPT}`, cookie));
      expect(own.status).toBe(200);
      expect(await own.json()).toMatchObject({ profile: { id: KEPT, primary: true } });
    });

    it('selects the actor naturali answers as the person’s own, minting nothing', async () => {
      const { handler, cookie } = await signIn();
      on('GET', `/actors/${KEPT}`, reply(200, actor(KEPT, { name: 'Ana' })));
      on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
      const response = await handler.handler(post(`profiles/${KEPT}/select`, {}, cookie));
      expect(response.status).toBe(200);
      expect(calls.some((call) => call.url.endsWith('/actor-tokens'))).toBe(false);
      expect(await handler.getSession(get('session', cookieOf(response)))).toMatchObject({
        actorId: PERSON,
        personActorId: PERSON,
      });
    });
  });

  it('refuses a signed-out caller', async () => {
    const handler = experts();
    for (const request of [
      get('profiles'),
      post('profiles', { name: 'Brand' }),
      get(`profiles/${BRAND}`),
      send('PATCH', `profiles/${BRAND}`, { name: 'Brand' }),
      post(`profiles/${BRAND}/select`, {}),
    ]) {
      const response = await handler.handler(request);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    }
    expect(calls).toHaveLength(0);
  });

  it('creates a profile actor with the project key and names the person its owner', async () => {
    const onProfileCreated = vi.fn(async () => {});
    const { handler, cookie } = await signIn(experts({ onProfileCreated }));
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
    on('GET', '/actors', reply(200, page()));
    on('POST', '/actors', reply(201, actor(BRAND, { name: 'Brand' })));
    on('PATCH', `/actors/${BRAND}`, reply(200, owned(BRAND, { name: 'Brand' })));
    const response = await handler.handler(post('profiles', { name: '  Brand  ' }, cookie));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      profile: { id: BRAND, name: 'Brand', primary: false, accounts: [] },
    });
    expect(calls.slice(2)).toEqual([
      { url: `${NATURALI}/actors`, method: 'POST', authorization: `Bearer ${API_KEY}`, body: { name: 'Brand' } },
      {
        url: `${NATURALI}/actors/${BRAND}`,
        method: 'PATCH',
        authorization: `Bearer ${API_KEY}`,
        body: { owner_actor_id: PERSON },
      },
    ]);
    expect(onProfileCreated).toHaveBeenCalledWith({ actorId: BRAND, personActorId: PERSON });
  });

  it('deletes the actor when its owner cannot be written or the app refuses it', async () => {
    const refuse = vi.fn(async () => {
      throw new Error('no');
    });
    const { handler, cookie } = await signIn(experts({ onProfileCreated: refuse }));
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)), reply(200, actor(PERSON)));
    on('GET', '/actors', reply(200, page()), reply(200, page()));
    on('POST', '/actors', reply(201, actor(BRAND)), reply(201, actor('actor_two')));
    on('PATCH', `/actors/${BRAND}`, refusal(500, 'INTERNAL_ERROR'));
    on('DELETE', `/actors/${BRAND}`, reply(204));
    on('PATCH', '/actors/actor_two', reply(200, owned('actor_two')));
    on('DELETE', '/actors/actor_two', reply(204));
    const unowned = await handler.handler(post('profiles', { name: 'Brand' }, cookie));
    expect(unowned.status).toBe(502);
    expect(await unowned.json()).toMatchObject({ error: { code: 'PROFILE_UNAVAILABLE' } });
    const refused = await handler.handler(post('profiles', { name: 'Two' }, cookie));
    expect(refused.status).toBe(502);
    expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.url)).toEqual([
      `${NATURALI}/actors/${BRAND}`,
      `${NATURALI}/actors/actor_two`,
    ]);
  });

  it('refuses a create beyond `max`, counting the person’s own actor', async () => {
    const { handler, cookie } = await signIn(experts({ profiles: { max: 2 } }));
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
    on('GET', '/actors', reply(200, page(owned(BRAND))));
    const response = await handler.handler(post('profiles', { name: 'Third' }, cookie));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: 'PROFILE_LIMIT_REACHED' } });
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('refuses a missing or too long name without calling naturali', async () => {
    const { handler, cookie } = await signIn();
    for (const name of ['', '   ', 'x'.repeat(81), 3]) {
      const created = await handler.handler(post('profiles', { name }, cookie));
      expect(created.status).toBe(400);
      const renamed = await handler.handler(send('PATCH', `profiles/${BRAND}`, { name }, cookie));
      expect(renamed.status).toBe(400);
    }
    expect(calls).toHaveLength(0);
  });

  it('renames a profile the person owns, and their own actor', async () => {
    const { handler, cookie } = await signIn();
    on('GET', `/actors/${BRAND}`, reply(200, owned(BRAND)));
    on('PATCH', `/actors/${BRAND}`, reply(200, owned(BRAND, { name: 'Acme' })));
    const response = await handler.handler(send('PATCH', `profiles/${BRAND}`, { name: 'Acme' }, cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      profile: { id: BRAND, name: 'Acme', primary: false, accounts: [] },
    });
    expect(calls[1]).toEqual({
      url: `${NATURALI}/actors/${BRAND}`,
      method: 'PATCH',
      authorization: `Bearer ${API_KEY}`,
      body: { name: 'Acme' },
    });

    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
    on('PATCH', `/actors/${PERSON}`, reply(200, actor(PERSON, { name: 'Ana Personal' })));
    const own = await handler.handler(send('PATCH', `profiles/${PERSON}`, { name: 'Ana Personal' }, cookie));
    expect(await own.json()).toMatchObject({ profile: { id: PERSON, primary: true, name: 'Ana Personal' } });
  });

  it('refuses a PATCH that is not JSON', async () => {
    const { handler, cookie } = await signIn();
    const response = await handler.handler(
      new Request(`${ORIGIN}/api/experts/profiles/${BRAND}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'text/plain', Cookie: cookie },
        body: 'name=Acme',
      }),
    );
    expect(response.status).toBe(415);
  });

  it('answers 404 for an actor the person does not own, whatever the route', async () => {
    const { handler, cookie } = await signIn();
    const requests = [
      () => get(`profiles/${OTHER}`, cookie),
      () => send('PATCH', `profiles/${OTHER}`, { name: 'Mine' }, cookie),
      () => post(`profiles/${OTHER}/select`, {}, cookie),
    ];
    for (const record of [
      reply(200, actor(OTHER, { owner_actor_id: 'actor_bob_owner' })),
      reply(200, actor(OTHER, { tags: { owner_actor_id: PERSON } })),
      reply(200, actor(OTHER)),
      refusal(404, 'RESOURCE_NOT_FOUND'),
    ]) {
      for (const request of requests) {
        on('GET', `/actors/${OTHER}`, record.clone());
        // Neither the actor nor its owner is the person's id: whom naturali answers for it is read.
        if (record.status === 200) on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
        const response = await handler.handler(request());
        expect(response.status).toBe(404);
        expect(await response.json()).toMatchObject({ error: { code: 'RESOURCE_NOT_FOUND' } });
      }
    }
    expect(calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('selects a profile: every route then acts for its actor, and the person’s own back', async () => {
    const { handler, cookie } = await signIn();
    on('GET', `/actors/${BRAND}`, reply(200, owned(BRAND)));
    on('POST', '/actor-tokens', reply(201, tokens(BRAND, 1)));
    const response = await handler.handler(post(`profiles/${BRAND}/select`, {}, cookie));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      actor: { id: BRAND, email: 'ana@example.com', name: null },
    });
    expect(calls[1]).toEqual({
      url: `${NATURALI}/actor-tokens`,
      method: 'POST',
      authorization: `Bearer ${API_KEY}`,
      body: { actor_id: BRAND, audience: 'https://api.naturali.ai', policy_ids: [ACTOR_POLICY_ID] },
    });
    const selected = cookieOf(response);
    expect(response.headers.get('set-cookie')?.match(/experts_session=/g)).toHaveLength(1);

    const run = vi.fn(async () => new Response(null, { status: 204 }));
    await handler.withActor(get('session', selected), run);
    expect(run).toHaveBeenCalledWith({
      actorId: BRAND,
      accessToken: `access_${BRAND}_1`,
      groupId: null,
      personActorId: PERSON,
      personAccessToken: 'access_actor_ana_1',
    });
    const session = await handler.handler(get('session', selected));
    expect(await session.json()).toMatchObject({ actor: { id: BRAND, email: 'ana@example.com' } });

    // The MCP consent is answered with the profile's token: the grant is its actor's.
    on(
      'GET',
      `/mcp-servers/${MCP_SERVER_ID}/consent-requests/mcpcr_1`,
      reply(200, { id: 'mcpcr_1', redirect_uri: 'https://claude.ai/cb', expires_at: '2026-12-20T00:00:00.000Z' }),
    );
    on('GET', `/mcp-servers/${MCP_SERVER_ID}`, reply(200, { id: MCP_SERVER_ID, url: 'https://mcp.test/s', tools: [] }));
    calls = [];
    const consent = await handler.handler(get('mcp/consent/mcpcr_1', selected));
    expect(consent.status).toBe(200);
    expect(calls[0]?.authorization).toBe(`Bearer access_${BRAND}_1`);

    calls = [];
    const back = await handler.handler(post(`profiles/${PERSON}/select`, {}, selected));
    expect(back.status).toBe(200);
    expect(calls).toHaveLength(0);
    expect(await handler.getSession(get('session', cookieOf(back)))).toMatchObject({
      actorId: PERSON,
      personActorId: PERSON,
      accessToken: `access_${PERSON}_1`,
    });
  });

  it('links accounts and connects services for the active profile, each client its own', async () => {
    const services = [
      { id: 'x', name: 'X', oauthClientId: 'oauc_x' },
      { id: 'linkedin', name: 'LinkedIn', oauthClientId: 'oauc_linkedin' },
    ];
    const handler = experts({ services, accounts: [{ id: 'x', name: 'X', oauthClientId: 'oauc_x_id' }] });
    const { cookie } = await signIn(handler);
    const brand = await select(handler, cookie, BRAND);
    const other = await select(handler, cookie, 'actor_second');
    const started = (n: number) => reply(201, { authorize_url: `https://auth.example/${n}` });
    on('POST', '/oauth-connections', started(1), started(2), started(3), started(4));
    for (const [selected, service] of [
      [brand, 'x'],
      [brand, 'linkedin'],
      [other, 'x'],
    ] as const) {
      const response = await handler.handler(post(`services/${service}/connect`, { next: '/' }, selected));
      expect(response.status).toBe(200);
    }
    const linked = await handler.handler(post('accounts/x/link', { next: '/' }, brand));
    expect(linked.status).toBe(200);
    expect(calls.map((call) => call.body)).toEqual([
      expect.objectContaining({ oauth_client_id: 'oauc_x', actor_id: BRAND }),
      expect.objectContaining({ oauth_client_id: 'oauc_linkedin', actor_id: BRAND }),
      expect.objectContaining({ oauth_client_id: 'oauc_x', actor_id: 'actor_second' }),
      expect.objectContaining({ oauth_client_id: 'oauc_x_id', actor_id: BRAND, link: true }),
    ]);
  });

  it('signs in through a profile’s identity as its owner, with that profile active', async () => {
    const onSignIn = vi.fn(async () => {});
    const handler = experts({ onSignIn });
    on('POST', '/actor-tokens', reply(201, tokens(PERSON, 1)));
    const { cookie, response } = await signIn(handler, owned(BRAND));
    expect(await response.json()).toMatchObject({ actor: { id: BRAND } });
    expect(onSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: PERSON, created: false, method: 'email' }),
    );
    expect(await handler.getSession(get('session', cookie))).toMatchObject({
      actorId: BRAND,
      personActorId: PERSON,
      accessToken: `access_${BRAND}_1`,
    });
  });

  it('refuses a sign-in when the landed actor cannot be read', async () => {
    const handler = experts();
    on('GET', `/experts/${EXPERT_ID}`, reply(200, expert));
    on('POST', '/actor-auth/code/verify', reply(201, tokens(PERSON, 1)));
    on('GET', `/actors/${PERSON}`, refusal(500, 'INTERNAL_ERROR'));
    const response = await handler.handler(
      post('sign-in/verify', { email: 'ana@example.com', code: '123456' }),
    );
    expect(response.status).toBe(502);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('refreshes the person and the profile each on its own', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { handler, cookie } = await signIn();
    const selected = await select(handler, cookie, BRAND);
    vi.setSystemTime(Date.now() + 601 * 1000);
    onRefresh(PERSON, reply(200, tokens(PERSON, 2)));
    onRefresh(BRAND, reply(200, tokens(BRAND, 2)));
    const session = await handler.getSession(get('session', selected));
    expect(session).toMatchObject({ actorId: BRAND, accessToken: `access_${BRAND}_2` });
    expect(calls.map((call) => call.body)).toEqual(
      expect.arrayContaining([
        { refresh_token: `asrt_${PERSON}_1` },
        { refresh_token: `asrt_${BRAND}_1` },
      ]),
    );
  });

  it('falls back to the person’s own actor when the profile’s refresh fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { handler, cookie } = await signIn();
    const selected = await select(handler, cookie, BRAND);
    vi.setSystemTime(Date.now() + 601 * 1000);
    onRefresh(PERSON, reply(200, tokens(PERSON, 2)));
    onRefresh(BRAND, refusal(401, 'ACTOR_TOKEN_INVALID'));
    const session = await handler.getSession(get('session', selected));
    expect(session).toMatchObject({
      signedIn: true,
      actorId: PERSON,
      personActorId: PERSON,
      accessToken: `access_${PERSON}_2`,
    });
    if (!session.signedIn || !session.setCookie) throw new Error('expected a rotated cookie');
    calls = [];
    const rotated = session.setCookie.split(';')[0] ?? '';
    expect(await handler.getSession(get('session', rotated))).toMatchObject({ actorId: PERSON });
    expect(calls).toHaveLength(0);
  });

  it('falls back to the person’s own actor when naturali refuses the profile’s token and refresh', async () => {
    const { handler, cookie } = await signIn();
    const selected = await select(handler, cookie, BRAND);
    on('POST', '/actor-tokens/refresh', refusal(401, 'ACTOR_TOKEN_INVALID'));
    on(
      'GET',
      `/mcp-servers/${MCP_SERVER_ID}/consent-requests/mcpcr_1`,
      refusal(401, 'ACTOR_TOKEN_INVALID'),
    );
    const response = await handler.handler(get('mcp/consent/mcpcr_1', selected));
    expect(calls.map((call) => [call.authorization, call.body])).toEqual([
      [`Bearer access_${BRAND}_1`, undefined],
      [`Bearer ${API_KEY}`, { refresh_token: `asrt_${BRAND}_1` }],
    ]);
    expect(await handler.getSession(get('session', cookieOf(response)))).toMatchObject({
      signedIn: true,
      actorId: PERSON,
      accessToken: `access_${PERSON}_1`,
    });
  });

  it('keeps the profile active when its refresh gets no answer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { handler, cookie } = await signIn();
    const selected = await select(handler, cookie, BRAND);
    vi.setSystemTime(Date.now() + 601 * 1000);
    onRefresh(PERSON, reply(200, tokens(PERSON, 2)));
    onRefresh(BRAND, refusal(503, 'SERVICE_UNAVAILABLE'));
    const response = await handler.handler(get('session', selected));
    expect(response.status).toBe(503);
    const kept = cookieOf(response);
    calls = [];
    on('POST', '/actor-tokens/refresh', reply(200, tokens(BRAND, 2)));
    expect(await handler.getSession(get('session', kept))).toMatchObject({
      actorId: BRAND,
      personActorId: PERSON,
      accessToken: `access_${BRAND}_2`,
    });
    expect(calls.map((call) => call.body)).toEqual([{ refresh_token: `asrt_${BRAND}_1` }]);
  });

  it('keeps the profile active when the person’s refresh gets no answer', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { handler, cookie } = await signIn();
    const selected = await select(handler, cookie, BRAND);
    vi.setSystemTime(Date.now() + 601 * 1000);
    onRefresh(PERSON, refusal(500, 'INTERNAL_ERROR'));
    onRefresh(BRAND, reply(200, tokens(BRAND, 2)));
    const response = await handler.handler(get('session', selected));
    expect(response.status).toBe(503);
    const kept = cookieOf(response);
    calls = [];
    on('POST', '/actor-tokens/refresh', reply(200, tokens(PERSON, 2)));
    expect(await handler.getSession(get('session', kept))).toMatchObject({
      actorId: BRAND,
      personActorId: PERSON,
      accessToken: `access_${BRAND}_2`,
    });
    expect(calls.map((call) => call.body)).toEqual([{ refresh_token: `asrt_${PERSON}_1` }]);
  });

  it('signs a cookie whose active actor is under an unread key in as the person’s own', async () => {
    const { handler, cookie } = await signIn();
    const selected = await select(handler, cookie, BRAND);
    const [name, sealed] = selected.split('=') as [string, string];
    const key = await deriveKey({ secret: SECRET });
    const { profile, ...stored } = (await unseal({ key, sealed, context: name })) as {
      profile: unknown;
    };
    // The key cookies sealed before profiles held the active actor under.
    const legacyKey = ['work', 'space'].join('');
    const legacy = await seal({ key, value: { ...stored, [legacyKey]: profile }, context: name });
    expect(await handler.getSession(get('session', `${name}=${legacy}`))).toMatchObject({
      signedIn: true,
      actorId: PERSON,
      personActorId: PERSON,
      accessToken: `access_${PERSON}_1`,
    });
    expect(calls).toHaveLength(0);
  });

  it('deletes the person’s profiles with their account, their own actor last', async () => {
    const onDeleteAccount = vi.fn(async () => {});
    const { handler, cookie } = await signIn(experts({ onDeleteAccount }));
    const selected = await select(handler, cookie, BRAND);
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
    on('GET', '/actors', reply(200, page(owned(BRAND))));
    on('DELETE', `/actors/${BRAND}`, reply(204));
    on('DELETE', `/actors/${PERSON}`, reply(204));
    const response = await handler.handler(post('account/delete', {}, selected));
    expect(response.status).toBe(204);
    expect(onDeleteAccount.mock.calls).toEqual([[{ actorId: BRAND }], [{ actorId: PERSON }]]);
    expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.url)).toEqual([
      `${NATURALI}/actors/${BRAND}`,
      `${NATURALI}/actors/${PERSON}`,
    ]);
  });
});

describe('the MCP consent with several profiles', () => {
  const APPROVE = `/mcp-servers/${MCP_SERVER_ID}/consent-requests/mcpcr_1/approve`;

  it('approves with a token per profile ticked, minting one for each but the active', async () => {
    const { handler, cookie } = await signIn();
    on('GET', `/actors/${BRAND}`, reply(200, owned(BRAND)));
    on('POST', '/actor-tokens', reply(201, tokens(BRAND, 1)));
    on('POST', APPROVE, reply(200, { grant_id: 'mcpag_1', resume_url: 'https://mcp.example/resume' }));
    const response = await handler.handler(
      post('mcp/consent/mcpcr_1/approve', { profile_ids: [PERSON, BRAND, BRAND] }, cookie),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ redirect_url: 'https://mcp.example/resume' });
    const approved = calls.find((call) => call.url.endsWith('/approve'));
    expect(approved).toMatchObject({
      authorization: `Bearer access_${PERSON}_1`,
      body: { actor_tokens: [`access_${PERSON}_1`, `access_${BRAND}_1`] },
    });
  });

  it('refuses a profile the person does not own, approving nothing', async () => {
    const { handler, cookie } = await signIn();
    on('GET', `/actors/${OTHER}`, reply(200, actor(OTHER, { owner_actor_id: 'actor_eve' })));
    on('GET', `/actors/${PERSON}`, reply(200, actor(PERSON)));
    const response = await handler.handler(
      post('mcp/consent/mcpcr_1/approve', { profile_ids: [OTHER] }, cookie),
    );
    expect(response.status).toBe(404);
    expect(calls.some((call) => call.url.endsWith('/approve'))).toBe(false);
  });

  it('refuses an empty or malformed list before calling naturali', async () => {
    const { handler, cookie } = await signIn();
    for (const profileIds of [[], 'actor_ana', [1]]) {
      const response = await handler.handler(
        post('mcp/consent/mcpcr_1/approve', { profile_ids: profileIds }, cookie),
      );
      expect(response.status).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it('refuses `profile_ids` when profiles are off', async () => {
    const { handler, cookie } = await signIn(experts({ profiles: undefined }));
    const response = await handler.handler(
      post('mcp/consent/mcpcr_1/approve', { profile_ids: [PERSON] }, cookie),
    );
    expect(response.status).toBe(400);
    expect(calls).toEqual([]);
  });

  const readConsent = async (
    handler: ReturnType<typeof experts>,
    cookie: string,
    auth: Record<string, unknown>,
  ) => {
    on(
      'GET',
      `/mcp-servers/${MCP_SERVER_ID}/consent-requests/mcpcr_1`,
      reply(200, { id: 'mcpcr_1', redirect_uri: 'https://claude.ai/cb', expires_at: '2026-12-20T00:00:00.000Z' }),
    );
    on(
      'GET',
      `/mcp-servers/${MCP_SERVER_ID}`,
      reply(200, { id: MCP_SERVER_ID, url: 'https://mcp.test/s', tools: [], auth }),
    );
    const response = await handler.handler(get('mcp/consent/mcpcr_1', cookie));
    const { consent } = (await response.json()) as { consent: { all_profiles: boolean } };
    return consent.all_profiles;
  };

  // A server's `owner_tag` reads a tag, and a profile carries none.
  it('never offers every profile, whatever owner tag the server reads', async () => {
    for (const auth of [
      { type: 'oauth', mode: 'actors', owner_tag: 'owner_actor_id' },
      { type: 'oauth', mode: 'actors' },
    ]) {
      const { handler, cookie } = await signIn();
      expect(await readConsent(handler, cookie, auth)).toBe(false);
    }
  });

  it('refuses `all_profiles`, which is never offered', async () => {
    const on1 = await signIn();
    const off = await signIn(experts({ profiles: undefined }));
    for (const [{ handler, cookie }, body] of [
      [on1, { all_profiles: true, profile_ids: [PERSON] }],
      [on1, { all_profiles: 'yes' }],
      [on1, { all_profiles: true }],
      [off, { all_profiles: true }],
    ] as const) {
      const response = await handler.handler(post('mcp/consent/mcpcr_1/approve', body, cookie));
      expect(response.status).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it('lists a client of every profile in each, and one of a single profile in that one', async () => {
    const { handler, cookie } = await signIn();
    const selected = await select(handler, cookie, BRAND);
    const grant = (id: string, actorId: string, all: boolean) => ({
      id,
      actor_id: actorId,
      all_actors: all,
      client_name: id,
      created_at: '2026-12-01T00:00:00.000Z',
      last_used_at: null,
    });
    on('GET', `/mcp-servers/${MCP_SERVER_ID}`, reply(200, { id: MCP_SERVER_ID, url: 'https://mcp.test/s', tools: [] }));
    on(
      'GET',
      `/mcp-servers/${MCP_SERVER_ID}/grants`,
      reply(
        200,
        page(grant('every', PERSON, true), grant('persons', PERSON, false), grant('brands', BRAND, false)),
      ),
    );
    const response = await handler.handler(get('mcp', selected));
    const { mcp } = (await response.json()) as { mcp: { clients: { id: string }[] } };
    expect(mcp.clients.map((client) => client.id)).toEqual(['every', 'brands']);
  });

  it('lists a client of every profile connected by the actor a joined person’s actor leads to', async () => {
    const KEPT = 'actor_ana_kept';
    const { handler, cookie } = await signIn();
    const selected = await select(handler, cookie, BRAND);
    const grant = (id: string, actorId: string, all: boolean) => ({
      id,
      actor_id: actorId,
      all_actors: all,
      client_name: id,
      created_at: '2026-12-01T00:00:00.000Z',
      last_used_at: null,
    });
    on('GET', `/mcp-servers/${MCP_SERVER_ID}`, reply(200, { id: MCP_SERVER_ID, url: 'https://mcp.test/s', tools: [] }));
    on(
      'GET',
      `/mcp-servers/${MCP_SERVER_ID}/grants`,
      reply(200, page(grant('every', KEPT, true), grant('kept', KEPT, false), grant('brands', BRAND, false))),
    );
    on('GET', `/actors/${BRAND}`, reply(200, owned(BRAND)));
    on('GET', `/actors/${PERSON}`, reply(200, actor(KEPT, { name: 'Ana' })));
    const response = await handler.handler(get('mcp', selected));
    const { mcp } = (await response.json()) as { mcp: { clients: { id: string }[] } };
    expect(mcp.clients.map((client) => client.id)).toEqual(['every', 'brands']);
  });
});

describe('unlinking an account', () => {
  const X = {
    id: 'x',
    name: 'X',
    oauthClientId: 'oauc_x',
    addresses: (id: string) => [`x:dm:${id}`],
  };
  const identities = (...names: string[]) =>
    reply(200, page(...names.map((identity) => ({ identity, created_at: '2026-12-01T00:00:00.000Z' }))));
  const unlinks = () =>
    calls.filter((call) => call.method === 'DELETE' && call.url.includes('/identities/'));

  it('unlinks the only account of a profile, which links again', async () => {
    const { handler, cookie } = await signIn(experts({ accounts: [X] }));
    const selected = await select(handler, cookie, BRAND);
    on('GET', `/actors/${BRAND}/identities`, identities('x:42'));
    on('GET', '/addresses', reply(200, page({ id: 'addr_1', identifier: 'x:dm:42', actor_id: BRAND })));
    on('PATCH', '/addresses/addr_1', reply(200, { id: 'addr_1', identifier: 'x:dm:42', actor_id: null }));
    on('DELETE', `/actors/${BRAND}/identities/x%3A42`, reply(204));
    on('GET', '/oauth-connections', reply(200, page({ id: 'oauthc_1' })));
    on('DELETE', '/oauth-connections/oauthc_1', reply(204));

    const response = await handler.handler(post('accounts/x/unlink', {}, selected));

    expect(response.status).toBe(204);
    expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ actor_id: null });
    expect(unlinks().map((call) => call.url)).toEqual([
      `${NATURALI}/actors/${BRAND}/identities/x%3A42?allow_last=true`,
    ]);
    expect(calls.at(-1)?.url).toBe(`${NATURALI}/oauth-connections/oauthc_1`);

    const authorize = 'https://x.example.com/authorize';
    on('POST', '/oauth-connections', reply(201, { id: 'oauthc_2', status: 'pending', authorize_url: authorize }));
    const linking = await handler.handler(post('accounts/x/link', {}, selected));
    expect(await linking.json()).toEqual({ authorize_url: authorize });
  });

  it('asks for the last one only when it empties the profile', async () => {
    const { handler, cookie } = await signIn(experts({ accounts: [{ id: X.id, name: X.name, oauthClientId: X.oauthClientId }] }));
    const selected = await select(handler, cookie, BRAND);
    on('GET', `/actors/${BRAND}/identities`, identities('x:42', 'x:43'));
    on('DELETE', `/actors/${BRAND}/identities/x%3A42`, reply(204));
    on('DELETE', `/actors/${BRAND}/identities/x%3A43`, reply(204));
    on('GET', '/oauth-connections', reply(200, page()));

    expect((await handler.handler(post('accounts/x/unlink', {}, selected))).status).toBe(204);
    expect(unlinks().map((call) => new URL(call.url).search)).toEqual(['', '?allow_last=true']);
  });

  it('refuses the only account of the person’s own actor', async () => {
    const { handler, cookie } = await signIn(experts({ accounts: [X] }));
    on('GET', `/actors/${PERSON}/identities`, identities('x:42'));

    const response = await handler.handler(post('accounts/x/unlink', {}, cookie));

    expect(response.status).toBe(409);
    expect(unlinks()).toEqual([]);
  });
});
