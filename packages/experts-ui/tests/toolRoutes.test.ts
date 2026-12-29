import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deriveKey, seal } from '../src/server/crypto.js';
import { createExpertsHandler, type ExpertsConfig } from '../src/server/index.js';

const API_KEY = 'nat_sk_test_project_key';
const PROJECT_ID = 'proj_test';
const SECRET = 'a-session-secret-of-at-least-32-characters';
const ORIGIN = 'https://app.example.com';
const NATURALI = `https://api.naturali.ai/v1/projects/${PROJECT_ID}`;
const PERSON = 'actor_ana';
const BRAND = 'actor_brand';
const COOKIE = 'experts_session';
const CALL_URL = `${NATURALI}/tools/tool_quote/call`;

type Call = {
  url: string;
  method: string;
  authorization: string | null;
  body: unknown;
  signal: AbortSignal;
};

let calls: Call[];
let answer: () => Response | Promise<Response>;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  calls = [];
  answer = () => {
    throw new Error('unexpected naturali call');
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const text = await request.text();
      calls.push({
        url: request.url,
        method: request.method,
        authorization: request.headers.get('authorization'),
        body: text ? (JSON.parse(text) as unknown) : undefined,
        signal: request.signal,
      });
      return answer();
    }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const config: ExpertsConfig = {
  apiKey: API_KEY,
  projectId: PROJECT_ID,
  sessionSecret: SECRET,
  expertId: 'exp_coach',
  tools: [
    { name: 'quote', toolId: 'tool_quote' },
    { name: 'list-notes', toolId: 'tool_notes', action: 'list-notes' },
  ],
};

const experts = (overrides: Partial<ExpertsConfig> = {}) =>
  createExpertsHandler({ ...config, ...overrides });

const tokensOf = (actorId: string) => ({
  actorId,
  accessToken: `access_${actorId}`,
  accessExpiresAt: Date.now() + 600_000,
  refreshToken: `asrt_${actorId}`,
  refreshExpiresAt: Date.now() + 86_400_000,
});

const signedIn = async (activeProfile?: string) => {
  const session = {
    v: 1,
    ...tokensOf(PERSON),
    email: 'ana@example.com',
    ...(activeProfile ? { profile: tokensOf(activeProfile) } : {}),
  };
  const key = await deriveKey({ secret: SECRET });
  return `${COOKIE}=${await seal({ key, value: session, context: COOKIE })}`;
};

const post = (
  path: string,
  options: { cookie?: string; body?: string; type?: string; signal?: AbortSignal } = {},
) =>
  new Request(`${ORIGIN}/api/experts/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': options.type ?? 'application/json',
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    body: options.body ?? '{}',
    ...(options.signal ? { signal: options.signal } : {}),
  });

const callQuote = async (body: unknown = {}, handler = experts()) =>
  handler.handler(
    post('tools/quote/call', { cookie: await signedIn(), body: JSON.stringify(body) }),
  );

const errorOf = async (response: Response) =>
  ((await response.json()) as { error: { code: string; message: string } }).error;

describe('the tools option', () => {
  it.each([
    [[{ name: 'Quote', toolId: 'tool_1' }]],
    [[{ name: 'a/b', toolId: 'tool_1' }]],
    [[{ name: '', toolId: 'tool_1' }]],
    [[{ name: 'quote', toolId: '' }]],
    [[{ name: 'quote', toolId: 'tool_1' }, { name: 'quote', toolId: 'tool_2' }]],
  ])('refuses %j', (tools) => {
    expect(() => experts({ tools })).toThrow(/createExpertsHandler: tool/);
  });
});

describe('POST tools/{name}/call', () => {
  it('calls the listed tool with the project key, for the signed-in person', async () => {
    answer = () => reply(200, { price: 12 });
    const response = await callQuote({ input: { sku: 'A1' } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ output: { price: 12 } });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: CALL_URL,
      method: 'POST',
      authorization: `Bearer ${API_KEY}`,
      body: { input: { sku: 'A1' }, actor_id: PERSON },
    });
  });

  it.each([null, 'text', 0, false, []])('answers the output %j as it is', async (output) => {
    answer = () => reply(200, output);
    const response = await callQuote();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ output });
  });

  it('acts as the active profile', async () => {
    answer = () => reply(200, {});
    const handler = experts({ profiles: {} });
    const cookie = await signedIn(BRAND);
    const response = await handler.handler(post('tools/quote/call', { cookie }));
    expect(response.status).toBe(200);
    expect(calls.at(-1)?.body).toEqual({ input: {}, actor_id: BRAND });
  });

  it('takes nothing but the input from the browser', async () => {
    answer = () => reply(200, {});
    await callQuote({
      input: { sku: 'A1', actor_id: 'actor_mallory' },
      actor_id: 'actor_mallory',
      action: 'delete-everything',
      tool_id: 'tool_other',
      tool_context: { actor_id: 'actor_mallory' },
    });
    expect(calls[0]?.url).toBe(CALL_URL);
    expect(calls[0]?.body).toEqual({ input: { sku: 'A1', actor_id: PERSON }, actor_id: PERSON });
  });

  it('pins the action the app lists', async () => {
    answer = () => reply(200, {});
    const response = await experts().handler(
      post('tools/list-notes/call', {
        cookie: await signedIn(),
        body: JSON.stringify({ action: 'delete-note', input: { action: 'delete-note' } }),
      }),
    );
    expect(response.status).toBe(200);
    expect(calls[0]?.body).toEqual({
      action: 'list-notes',
      input: { action: 'delete-note' },
      actor_id: PERSON,
    });
  });

  it('answers 401 signed out, whatever the tool, without asking naturali', async () => {
    for (const name of ['quote', 'unlisted']) {
      const response = await experts().handler(post(`tools/${name}/call`));
      expect(response.status).toBe(401);
      expect((await errorOf(response)).code).toBe('UNAUTHENTICATED');
    }
    expect(calls).toHaveLength(0);
  });

  it('answers a tool the app does not list as one that is gone, without asking naturali', async () => {
    const cookie = await signedIn();
    const unlisted = await experts().handler(post('tools/tool_quote/call', { cookie }));
    const none = await experts({ tools: undefined }).handler(post('tools/quote/call', { cookie }));
    expect(calls).toHaveLength(0);
    answer = () => reply(404, { error: { code: 'RESOURCE_NOT_FOUND', message: "Tool 'tool_quote' not found." } });
    const deleted = await callQuote();
    const bodies = [];
    for (const response of [unlisted, none, deleted]) {
      expect(response.status).toBe(404);
      bodies.push(await response.text());
    }
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0]).toContain('RESOURCE_NOT_FOUND');
  });

  it('refuses a form post and any other method', async () => {
    const cookie = await signedIn();
    const form = await experts().handler(
      post('tools/quote/call', { cookie, type: 'text/plain', body: '{}' }),
    );
    expect(form.status).toBe(415);
    const read = await experts().handler(
      new Request(`${ORIGIN}/api/experts/tools/quote/call`, { headers: { Cookie: cookie } }),
    );
    expect(read.status).toBe(405);
    expect(calls).toHaveLength(0);
  });

  it.each(['[]', 'nope', '{"input":[]}', '{"input":"x"}', '{"input":null}'])(
    'refuses the body %s',
    async (body) => {
      const response = await experts().handler(
        post('tools/quote/call', { cookie: await signedIn(), body }),
      );
      expect(response.status).toBe(400);
      expect((await errorOf(response)).code).toBe('VALIDATION_FAILED');
      expect(calls).toHaveLength(0);
    },
  );

  it('refuses a body past the limit, counted in bytes', async () => {
    const body = JSON.stringify({ input: { note: 'é'.repeat(140_000) } });
    const response = await experts().handler(
      post('tools/quote/call', { cookie: await signedIn(), body }),
    );
    expect(response.status).toBe(413);
    expect((await errorOf(response)).code).toBe('PAYLOAD_TOO_LARGE');
    expect(calls).toHaveLength(0);
  });

  it('refuses an output past the limit', async () => {
    let read = 0;
    answer = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull: (controller) => {
            read += 1;
            controller.enqueue(new Uint8Array(256 * 1024).fill(0x20));
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    const response = await callQuote();
    expect(response.status).toBe(502);
    expect((await errorOf(response)).code).toBe('TOOL_RESPONSE_TOO_LARGE');
    expect(read).toBeLessThan(10);
  });

  it.each([
    [400, 'VALIDATION_FAILED'],
    [402, 'ACTOR_SPEND_UNPAYABLE'],
    [402, 'SPEND_UNPAYABLE'],
    [403, 'PLAN_LIMIT_REACHED'],
    [409, 'OAUTH_CONNECTION_REQUIRED'],
    [409, 'PROJECT_PAUSED'],
    [429, 'QUOTA_EXCEEDED'],
    [429, 'SPEND_LIMIT_REACHED'],
  ])('relays the refusal %s %s', async (status, code) => {
    answer = () => reply(status, { error: { code, message: 'Said by naturali.', meta: { secret: 1 } } });
    const response = await callQuote();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code, message: 'Said by naturali.' } });
  });

  it('keeps the Retry-After of a relayed 429', async () => {
    answer = () =>
      new Response(JSON.stringify({ error: { code: 'QUOTA_EXCEEDED', message: 'Slow down.' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '12' },
      });
    const response = await callQuote();
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('12');
  });

  it.each([
    [422, 'TOOL_CALL_NOT_SUPPORTED', /conversation/],
    [422, 'TOOL_DISPATCH_FAILED', /approval/],
  ])('says why a screen may not run it: %s %s', async (status, code, message) => {
    answer = () => reply(status, { error: { code, message: 'Guardrail grd_1 blocked it.' } });
    const response = await callQuote();
    expect(response.status).toBe(422);
    const error = await errorOf(response);
    expect(error.code).toBe(code);
    expect(error.message).toMatch(message);
    expect(error.message).not.toContain('grd_1');
  });

  it.each(['TOOL_HTTP_ERROR', 'MCP_TOOL_ERROR', 'TOOL_UNREACHABLE', 'TOOL_RESPONSE_TOO_LARGE'])(
    'keeps what the target said on the server: %s',
    async (code) => {
      answer = () => reply(502, { error: { code, message: 'https://internal.example said boom' } });
      const response = await callQuote();
      expect(response.status).toBe(502);
      const error = await errorOf(response);
      expect(error.code).toBe(code);
      expect(error.message).not.toContain('internal.example');
    },
  );

  it.each([
    [401, 'INVALID_TOKEN'],
    [403, 'FORBIDDEN'],
    [400, 'MISSING_TOOL_CONTEXT_KEY'],
    [418, 'SOMETHING_NEW'],
  ])("answers a refusal of the app's setup as 502 and logs it: %s %s", async (status, code) => {
    answer = () => reply(status, { error: { code, message: 'nat_sk_ key lacks tools:CallTool' } });
    const response = await callQuote();
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(text).toContain('TOOL_UNAVAILABLE');
    expect(text).not.toContain('nat_sk_');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(code));
  });

  it('answers 502 when naturali cannot be reached', async () => {
    answer = () => Promise.reject(new TypeError('fetch failed'));
    const response = await callQuote();
    expect(response.status).toBe(502);
    expect((await errorOf(response)).code).toBe('TOOL_UNAVAILABLE');
  });

  it('never answers a token', async () => {
    answer = () => reply(200, { ok: true });
    const response = await callQuote();
    const seen = `${await response.text()} ${JSON.stringify([...response.headers])}`;
    expect(seen).not.toContain(API_KEY);
    expect(seen).not.toContain(`access_${PERSON}`);
  });

  it("aborts naturali's call when the browser gives up", async () => {
    const controller = new AbortController();
    answer = () => new Promise<Response>((resolve) => setTimeout(() => resolve(reply(200, {})), 20));
    const pending = experts().handler(
      post('tools/quote/call', { cookie: await signedIn(), signal: controller.signal }),
    );
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    controller.abort();
    await vi.waitFor(() => expect(calls[0]?.signal.aborted).toBe(true));
    await pending;
  });
});
