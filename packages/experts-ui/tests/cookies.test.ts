import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createExpertsHandler, type ExpertsConfig } from '../src/server/index.js';

const ORIGIN = 'https://app.example.com';
const BASE = `${ORIGIN}/api/experts`;
const AUTHORIZE_URL = 'https://provider.example/authorize';

const TOKENS = {
  actor_id: 'actor_ana',
  created: false,
  access_token: 'access_1',
  refresh_token: 'asrt_refresh_1',
  expires_in: 600,
};

const EXPERT = {
  id: 'exp_coach',
  name: 'coach',
  status: 'deployed',
  entry_playbook_id: 'pbk_entry',
  playbook_ids: ['pbk_entry'],
  credits_ledger_id: null,
  generated: {
    agent_id: 'agent_expert',
    case_tool_id: 'tool_case',
    policy_id: 'pol_expert',
    actor_policy_id: 'pol_expert_actor',
  },
};

/** A handler with every sign-in method and flow, over a naturali that agrees to all of it. */
const experts = (overrides: Partial<ExpertsConfig>) => {
  let returnUrl = '';
  const answer = async (request: Request): Promise<unknown> => {
    const { pathname } = new URL(request.url);
    if (pathname.endsWith('/experts/exp_coach')) return EXPERT;
    if (pathname.endsWith('/sign-in/verify')) return { ...TOKENS, profile: { id: '42', name: 'Ana' } };
    if (pathname.endsWith('/actor-auth/code/verify')) return TOKENS;
    if (pathname.endsWith('/oauth-connections')) {
      returnUrl = ((await request.json()) as { return_url: string }).return_url;
      return { id: 'oauthc_1', status: 'pending', authorize_url: AUTHORIZE_URL };
    }
    throw new Error(`unexpected naturali call: ${request.method} ${request.url}`);
  };
  const { handler } = createExpertsHandler({
    apiKey: 'nat_sk_test_project_key',
    projectId: 'proj_test',
    sessionSecret: 'a-session-secret-of-at-least-32-characters',
    expertId: 'exp_coach',
    signIn: { providers: [{ id: 'x', name: 'X', oauthClientId: 'oac_x' }] },
    accounts: [{ id: 'discord', name: 'Discord', oauthClientId: 'oac_discord' }],
    services: [{ id: 'calendar', name: 'Calendar', oauthClientId: 'oac_calendar' }],
    fetch: async (request) => Response.json(await answer(request)),
    ...overrides,
  });
  return {
    handler,
    /** Where naturali returns the browser to, as `status`. */
    callback: (params: Record<string, string>) => {
      const url = new URL(returnUrl);
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
      return url.toString();
    },
  };
};

/** Keeps and sends cookies as a browser does, prefixes included. */
const browser = (handler: (request: Request) => Promise<Response>) => {
  const jar = new Map<string, { name: string; value: string; path: string }>();
  const set: string[] = [];
  const store = (header: string) => {
    set.push(header);
    const [pair = '', ...rest] = header.split('; ');
    const name = pair.slice(0, pair.indexOf('='));
    const attributes = new Map(
      rest.map((part): [string, string] => {
        const [key = '', content = ''] = part.split('=');
        return [key, content];
      }),
    );
    const path = attributes.get('Path') ?? '';
    const prefix = name.toLowerCase();
    if (/^__(host|secure)-/.test(prefix) && !attributes.has('Secure')) return;
    if (prefix.startsWith('__host-') && (path !== '/' || attributes.has('Domain'))) return;
    const key = `${name};${path}`;
    if (attributes.get('Max-Age') === '0') jar.delete(key);
    else jar.set(key, { name, value: pair.slice(name.length + 1), path });
  };
  return {
    set,
    names: () => [...jar.values()].map((cookie) => cookie.name),
    send: async (url: string, body?: unknown): Promise<Response> => {
      const { pathname } = new URL(url);
      const sent = [...jar.values()].filter(
        ({ path }) => path === '/' || pathname === path || pathname.startsWith(`${path}/`),
      );
      const response = await handler(
        new Request(url, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: sent.map(({ name, value }) => `${name}=${value}`).join('; '),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
      response.headers.getSetCookie().forEach(store);
      return response;
    },
  };
};

const NAMES = ['experts_session', '__Host-experts_session', '__host-experts_session', '__Secure-experts_session'];

describe('cookies', () => {
  it.each(NAMES)('named after %s are stored, sent back and cleared', async (cookieName) => {
    const { handler, callback } = experts({ cookieName });
    const { send, names, set } = browser(handler);

    await send(`${BASE}/sign-in/oauth/x?next=%2Fapp`);
    expect(names()).toEqual([`${cookieName}_oauth`]);
    const signedIn = await send(callback({ status: 'connected', sign_in_code: 'sic_1' }));
    expect(signedIn.headers.get('location')).toBe('/app');
    expect(names()).toEqual([cookieName]);

    await send(`${BASE}/accounts/discord/link`, { next: '/accounts' });
    expect(names()).toEqual([cookieName, `${cookieName}_link`]);
    const linked = await send(callback({ status: 'failed', error: 'IDENTITY_ALREADY_LINKED' }));
    expect(linked.headers.get('location')).toBe('/accounts?account_error=ACCOUNT_IN_USE');
    expect(names()).toEqual([cookieName]);

    await send(`${BASE}/services/calendar/connect`, { next: '/services' });
    expect(names()).toEqual([cookieName, `${cookieName}_service`]);
    const connected = await send(callback({ status: 'connected' }));
    expect(connected.headers.get('location')).toBe('/services?service_connected=calendar');
    expect(names()).toEqual([cookieName]);

    await send(`${BASE}/sign-out`, {});
    expect(names()).toEqual([]);

    await send(`${BASE}/sign-in/verify`, { email: 'ana@example.com', code: '482913' });
    expect(names()).toEqual([cookieName]);
    expect(set).toHaveLength(9);
  });

  it.each(['experts_session', '__Secure-experts_session'])(
    'keep a flow named after %s to its own path',
    async (cookieName) => {
      const { send, set } = browser(experts({ cookieName }).handler);
      await send(`${BASE}/sign-in/oauth/x`);
      expect(set[0]).toContain('; Path=/api/experts/sign-in/oauth;');
    },
  );

  it.each(['__Host-experts_session', '__HOST-experts_session', '__Secure-experts_session'])(
    'named %s refuse `secureCookie: false`',
    (cookieName) => {
      expect(() => experts({ cookieName, secureCookie: false })).toThrow(/secureCookie/);
    },
  );

  it('may leave out Secure under a plain name', async () => {
    const { send, set } = browser(experts({ secureCookie: false }).handler);
    await send(`${BASE}/sign-in/verify`, { email: 'ana@example.com', code: '482913' });
    expect(set[0]).not.toContain('Secure');
  });

  it('are written only by serializeCookie', () => {
    const server = new URL('../src/server/', import.meta.url);
    const writers = readdirSync(server).filter((file) =>
      /Max-Age=|HttpOnly/.test(readFileSync(new URL(file, server), 'utf8')),
    );
    expect(writers).toEqual(['cookie.ts']);
  });
});
