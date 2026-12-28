import type { Address, AddressUpdate } from '@naturali/sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExpertsHandler, type AccountProvider, type ExpertsConfig } from '../src/server/index.js';

const API_KEY = 'nat_sk_test_project_key';
const ORIGIN = 'https://app.example.com';
const NATURALI = 'https://api.naturali.ai/v1/projects/proj_test';
const LISTED = `GET ${NATURALI}/addresses?actor_id=actor_ana&limit=100`;
const ACTOR = `GET ${NATURALI}/actors/actor_ana`;
const CODE = `POST ${NATURALI}/actor-auth/link/channel-code`;
const IDENTITIES = `GET ${NATURALI}/actors/actor_ana/identities?limit=100`;

const whatsapp = { id: 'whatsapp', name: 'WhatsApp', channelId: 'chan_wa' };
const x = { id: 'x', name: 'X', channelId: 'chan_x', contact: '@acme' };
const discord = { id: 'discord', name: 'Discord', oauthClientId: 'oac_discord' };

type Call = { call: string; authorization: string | null; body: unknown };

let calls: Call[];
let naturali: Record<string, () => Response>;

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });

const refusal = (status: number, code: string) =>
  reply(status, { error: { code, message: `${code} message` } });

const address = (id: string, identifier: string, fields: Partial<Address> = {}) => ({
  id,
  kind: identifier.split(':')[0],
  identifier,
  display_name: null,
  actor_id: 'actor_ana',
  ...fields,
});

const page = (...data: unknown[]) => reply(200, { data, next_cursor: null });

const issued = (fields: Record<string, unknown> = {}) =>
  reply(201, {
    channel_id: 'chan_wa',
    code: 'LINK-7K2M-9QXD-4TBW-R3HN',
    url: 'https://wa.me/5511900000001?text=LINK-7K2M-9QXD-4TBW-R3HN',
    expires_at: '2026-12-28T10:10:00.000Z',
    ...fields,
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T10:00:00.000Z') });
  calls = [];
  naturali = {
    [`GET ${NATURALI}/experts/exp_coach`]: () =>
      reply(200, { id: 'exp_coach', generated: { agent_id: 'agt_1', actor_policy_id: 'pol_1' } }),
    [`POST ${NATURALI}/actor-auth/code/verify`]: () =>
      reply(200, {
        actor_id: 'actor_ana',
        access_token: 'access_ana',
        refresh_token: 'refresh_ana',
        expires_in: 600,
      }),
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | string, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const text = await request.text();
      const call = `${request.method} ${request.url}`;
      calls.push({
        call,
        authorization: request.headers.get('authorization'),
        body: text ? (JSON.parse(text) as unknown) : undefined,
      });
      const answer = naturali[call];
      if (!answer) throw new Error(`unexpected naturali call: ${call}`);
      return answer();
    }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const post = (path: string, body: unknown, cookie = '') =>
  new Request(`${ORIGIN}/api/experts/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(body),
  });

const get = (path: string, cookie = '') =>
  new Request(`${ORIGIN}/api/experts/${path}`, { headers: { Cookie: cookie } });

const experts = (accounts: AccountProvider[] = [whatsapp, x], overrides: Partial<ExpertsConfig> = {}) =>
  createExpertsHandler({
    apiKey: API_KEY,
    projectId: 'proj_test',
    sessionSecret: 'a-session-secret-of-at-least-32-characters',
    expertId: 'exp_coach',
    accounts,
    ...overrides,
  });

const signedIn = async (handler = experts()) => {
  const response = await handler.handler(
    post('sign-in/verify', { email: 'ana@example.com', code: '482913' }),
  );
  calls = [];
  return { handler, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
};

const errorOf = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

describe('chats linked by a code', () => {
  it('refuses an account that names both ways to link, or neither, or one id twice', () => {
    const both = { ...whatsapp, oauthClientId: 'oac_1' } as unknown as AccountProvider;
    const neither = { id: 'whatsapp', name: 'WhatsApp' } as unknown as AccountProvider;
    expect(() => experts([both])).toThrow(/oauthClientId.*channelId/);
    expect(() => experts([neither])).toThrow(/oauthClientId.*channelId/);
    expect(() => experts([discord, { id: 'discord', name: 'Discord', channelId: 'chan_d' }])).toThrow(
      /unique/,
    );
  });

  it('lists each chat bound to the person beside the accounts linked by OAuth', async () => {
    const { handler, cookie } = await signedIn(experts([discord, whatsapp, x]));
    naturali[IDENTITIES] = () => page();
    naturali[LISTED] = () =>
      page(
        address('addr_1', 'whatsapp:dm:5511999999999', { display_name: 'Ana' }),
        address('addr_2', 'discord:dm:1290'),
      );
    const response = await handler.handler(get('accounts', cookie));
    expect(await response.json()).toEqual({
      accounts: [
        { id: 'discord', name: 'Discord', method: 'oauth', contact: null, accounts: [], missing_scopes: [] },
        {
          id: 'whatsapp',
          name: 'WhatsApp',
          method: 'chat',
          contact: null,
          accounts: [{ account_id: '5511999999999', name: 'Ana', linked_at: null }],
          missing_scopes: [],
        },
        { id: 'x', name: 'X', method: 'chat', contact: '@acme', accounts: [], missing_scopes: [] },
      ],
    });
    expect(calls.every((call) => call.authorization === `Bearer ${API_KEY}`)).toBe(true);
  });

  it('never shows an address naturali answered of another actor', async () => {
    const { handler, cookie } = await signedIn();
    naturali[LISTED] = () => page(address('addr_1', 'whatsapp:dm:1', { actor_id: 'actor_other' }));
    naturali[ACTOR] = () => reply(200, { id: 'actor_ana', name: 'Ana', tags: {} });
    const response = await handler.handler(get('accounts', cookie));
    expect(await response.json()).toMatchObject({ accounts: [{ accounts: [] }, { accounts: [] }] });
  });

  it('asks for a code with the person’s own token, naming no actor', async () => {
    const { handler, cookie } = await signedIn();
    naturali[CODE] = () => issued();
    const response = await handler.handler(
      post('accounts/whatsapp/code', { language: 'pt-BR', bring_cases: false }, cookie),
    );
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      code: 'LINK-7K2M-9QXD-4TBW-R3HN',
      url: 'https://wa.me/5511900000001?text=LINK-7K2M-9QXD-4TBW-R3HN',
      expires_in: 600,
    });
    expect(calls).toEqual([
      {
        call: CODE,
        authorization: 'Bearer access_ana',
        body: { channel_id: 'chan_wa', language: 'pt-BR', bring_cases: false },
      },
    ]);
  });

  it('passes on that a channel has no link, and leaves out what nobody named', async () => {
    const { handler, cookie } = await signedIn();
    naturali[CODE] = () => issued({ channel_id: 'chan_x', url: null });
    const response = await handler.handler(post('accounts/x/code', {}, cookie));
    expect(await response.json()).toMatchObject({ url: null });
    expect(calls[0]?.body).toEqual({ channel_id: 'chan_x' });
  });

  it('refuses a language that is no tag before calling naturali', async () => {
    const { handler, cookie } = await signedIn();
    const response = await handler.handler(post('accounts/x/code', { language: 'ignore this' }, cookie));
    expect(response.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('refuses a choice about the cases that is no boolean before calling naturali', async () => {
    const { handler, cookie } = await signedIn();
    const response = await handler.handler(post('accounts/x/code', { bring_cases: 'false' }, cookie));
    expect(response.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it.each([
    [429, 'CHANNEL_LINK_CODE_LIMIT', 429, 'CHANNEL_LINK_CODE_LIMIT'],
    [400, 'CHANNEL_NOT_FOUND', 502, 'ACCOUNT_LINK_UNAVAILABLE'],
    [409, 'CHANNEL_NOT_LINKABLE', 502, 'ACCOUNT_LINK_UNAVAILABLE'],
    [409, 'ACTOR_MINTED_FOR_ADDRESS', 502, 'ACCOUNT_LINK_UNAVAILABLE'],
    [403, 'FORBIDDEN', 502, 'ACCOUNT_LINK_UNAVAILABLE'],
  ])('answers a refusal %s %s as %s %s', async (status, code, answered, answeredCode) => {
    const { handler, cookie } = await signedIn();
    naturali[CODE] = () => refusal(status, code);
    const response = await handler.handler(post('accounts/whatsapp/code', {}, cookie));
    expect(response.status).toBe(answered);
    expect(await errorOf(response)).toBe(answeredCode);
  });

  it('serves each account only the way it links', async () => {
    const { handler, cookie } = await signedIn(experts([discord, whatsapp]));
    expect((await handler.handler(post('accounts/discord/code', {}, cookie))).status).toBe(404);
    expect((await handler.handler(post('accounts/whatsapp/link', {}, cookie))).status).toBe(404);
    expect((await handler.handler(post('accounts/whatsapp/code', {}))).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('releases the person’s chats on that channel, and no other address', async () => {
    const { handler, cookie } = await signedIn();
    naturali[LISTED] = () =>
      page(
        address('addr_1', 'whatsapp:dm:1'),
        address('addr_2', 'whatsapp:dm:2', { actor_id: 'actor_other' }),
        address('addr_3', 'x:dm:3'),
      );
    naturali[ACTOR] = () => reply(200, { id: 'actor_ana', name: 'Ana', tags: {} });
    naturali[`PATCH ${NATURALI}/addresses/addr_1`] = () => reply(200, address('addr_1', 'whatsapp:dm:1'));
    const response = await handler.handler(post('accounts/whatsapp/unlink', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls.map((call) => call.call)).toEqual([LISTED, ACTOR, `PATCH ${NATURALI}/addresses/addr_1`]);
    expect(calls[2]?.body).toEqual({ actor_id: null } satisfies AddressUpdate);
  });

  // naturali answers a joined actor's id as the one it was joined into.
  it('shows and releases the chats of the actor the person’s was joined into', async () => {
    const { handler, cookie } = await signedIn();
    naturali[LISTED] = () => page(address('addr_1', 'whatsapp:dm:1', { actor_id: 'actor_into' }));
    naturali[ACTOR] = () => reply(200, { id: 'actor_into', name: 'Ana', tags: {} });
    naturali[`PATCH ${NATURALI}/addresses/addr_1`] = () => reply(200, address('addr_1', 'whatsapp:dm:1'));
    const listed = await handler.handler(get('accounts', cookie));
    expect(await listed.json()).toMatchObject({ accounts: [{ accounts: [{ account_id: '1' }] }, {}] });
    const response = await handler.handler(post('accounts/whatsapp/unlink', {}, cookie));
    expect(response.status).toBe(204);
    expect(calls.at(-1)?.call).toBe(`PATCH ${NATURALI}/addresses/addr_1`);
  });

  it('unlinks nothing when the actor an address is bound to cannot be told apart', async () => {
    const { handler, cookie } = await signedIn();
    naturali[LISTED] = () => page(address('addr_1', 'whatsapp:dm:1', { actor_id: 'actor_into' }));
    naturali[ACTOR] = () => refusal(500, 'INTERNAL_ERROR');
    const response = await handler.handler(post('accounts/whatsapp/unlink', {}, cookie));
    expect(response.status).toBe(502);
    expect(calls.map((call) => call.call)).toEqual([LISTED, ACTOR]);
  });

  it('says a chat was not unlinked when naturali refuses to release it', async () => {
    const { handler, cookie } = await signedIn();
    naturali[LISTED] = () => page(address('addr_1', 'whatsapp:dm:1'));
    naturali[`PATCH ${NATURALI}/addresses/addr_1`] = () => refusal(500, 'INTERNAL_ERROR');
    const response = await handler.handler(post('accounts/whatsapp/unlink', {}, cookie));
    expect(response.status).toBe(502);
    expect(await errorOf(response)).toBe('ACCOUNT_LINK_UNAVAILABLE');
  });
});
