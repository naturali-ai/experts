import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExpertsHandler } from '../src/server/index.js';

const SOURCES = new URL('../src/server/', import.meta.url);
const ORIGIN = 'https://app.example.com';
const API_KEY = 'nat_sk_test_project_key';

const sourcesMatching = (pattern: RegExp): string[] =>
  readdirSync(SOURCES, { recursive: true, encoding: 'utf8' }).filter(
    (file) => file.endsWith('.ts') && pattern.test(readFileSync(new URL(file, SOURCES), 'utf8')),
  );

const answers: [RegExp, unknown][] = [
  [
    /\/experts\/exp_1$/,
    {
      entry_playbook_id: 'pbk_1',
      playbook_ids: [],
      credits_ledger_id: 'ldg_1',
      mcp: { actions: ['sessions:CreateSession'] },
      generated: { agent_id: 'agt_1', actor_policy_id: 'pol_1', mcp_server_id: 'mcp_1' },
    },
  ],
  [
    /\/playbooks\/pbk_1$/,
    { id: 'pbk_1', name: 'Month', version: 1, definition: { nodes: [], edges: [] } },
  ],
  [
    /\/actor-auth\/code\/verify$/,
    { actor_id: 'actor_1', access_token: 'access_1', refresh_token: 'asrt_1', expires_in: 600 },
  ],
];

const answer = (url: string): Response => {
  const found = answers.find(([pattern]) => pattern.test(new URL(url).pathname));
  return Response.json(found?.[1] ?? { data: [], next_cursor: null });
};

const make = (fetch?: (request: Request) => Promise<Response>) =>
  createExpertsHandler({
    apiKey: API_KEY,
    projectId: 'proj_1',
    sessionSecret: 's'.repeat(32),
    expertId: 'exp_1',
    ...(fetch ? { fetch } : {}),
  });

type Seen = { client: string; path: string; authorization: string | null };

const visitEveryClient = async (handler: ReturnType<typeof make>, seen: Seen[]) => {
  const request = async (client: string, path: string, body?: unknown, cookie = '') => {
    const before = seen.length;
    const response = await handler.handler(
      new Request(`${ORIGIN}/api/experts/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : null,
      }),
    );
    for (const call of seen.slice(before)) call.client = client;
    return response;
  };
  const signedIn = await request('naturali', 'sign-in/verify', { email: 'a@example.com', code: '1' });
  const cookie = signedIn.headers.get('set-cookie')?.split(';')[0] ?? '';
  await request('chat', 'chat/session', undefined, cookie);
  await request('cases', 'data/playbooks/pbk_1/cases', undefined, cookie);
  await request('consent', 'mcp/consent/creq_1', undefined, cookie);
  await request('credits', 'credits', undefined, cookie);
};

const actorCalls = (seen: Seen[]) =>
  new Set(
    seen.filter((call) => call.authorization === 'Bearer access_1').map((call) => call.client),
  );

describe('the `fetch` option', () => {
  let ambient: Seen[];

  beforeEach(() => {
    ambient = [];
    vi.stubGlobal('fetch', async (request: Request) => {
      ambient.push({
        client: '',
        path: request.url,
        authorization: request.headers.get('authorization'),
      });
      return answer(request.url);
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('carries every call, on the project key and on the person’s token', async () => {
    const seen: Seen[] = [];
    await visitEveryClient(
      make(async (request) => {
        seen.push({
          client: '',
          path: request.url,
          authorization: request.headers.get('authorization'),
        });
        return answer(request.url);
      }),
      seen,
    );
    expect(ambient).toEqual([]);
    expect(seen.some((call) => call.authorization === `Bearer ${API_KEY}`)).toBe(true);
    expect(actorCalls(seen)).toEqual(new Set(['chat', 'cases', 'consent', 'credits']));
  });

  it('without it the global fetch carries them', async () => {
    await visitEveryClient(make(), ambient);
    expect(actorCalls(ambient)).toEqual(new Set(['chat', 'cases', 'consent', 'credits']));
  });

  it('a naturali client is built in one file only', () => {
    expect(sourcesMatching(/@naturali\/sdk/)).toEqual(['client.ts']);
  });

  it('no other file sends a request', () => {
    expect(sourcesMatching(/(?<![.\w])fetch\(|globalThis\.fetch|node:https?|XMLHttpRequest/)).toEqual([
      'client.ts',
    ]);
  });
});
