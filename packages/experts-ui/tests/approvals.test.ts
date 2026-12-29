import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExpertsHandler, type ApprovalsConfig } from '../src/server/index.js';
import { isYes } from '../src/server/isYes.js';

const PROJECT_ID = 'proj_test';
const NATURALI = `https://api.naturali.ai/v1/projects/${PROJECT_ID}`;
const ORIGIN = 'https://app.example.com';

type Call = { url: string; method: string; authorization: string | null; body: unknown };

let calls: Call[];
let replies: Response[];
let chosen: string | null;

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });
const refusal = (status: number, code: string) =>
  reply(status, { error: { code, message: `${code} message` } });

const decision = (fields: Record<string, unknown> = {}) => ({
  id: 'dec_1',
  status: 'pending',
  source: { type: 'generation', id: 'gen_1' },
  proposed_action: { tool_id: 'tool_1', action: 'update-project', arguments: { name: 'Blue' } },
  expires_at: new Date(Date.now() + 600_000).toISOString(),
  answers_by_name: null,
  ...fields,
});
const settled = (approved: boolean) =>
  decision({ status: 'completed', answers_by_name: { approval: { approved } } });
const page = (...items: unknown[]) => reply(200, { data: items, next_cursor: null });

beforeEach(() => {
  calls = [];
  replies = [];
  chosen = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const approvals = (own: Partial<ApprovalsConfig> = {}): ApprovalsConfig => ({
  modes: ['read', 'reply', 'click'],
  policyId: 'pol_approvals',
  getMode: async () => chosen,
  setMode: async ({ mode }) => {
    chosen = mode;
  },
  isSensitive: ({ action }) => action.startsWith('delete'),
  ...own,
});

const create = (own?: Partial<ApprovalsConfig> | null) =>
  createExpertsHandler({
    apiKey: 'nat_sk_test',
    projectId: PROJECT_ID,
    sessionSecret: 'a-session-secret-of-at-least-32-characters',
    expertId: 'exp_coach',
    ...(own === null ? {} : { approvals: approvals(own) }),
  });

const request = (path: string, cookie: string, body?: unknown) =>
  new Request(`${ORIGIN}/api/experts/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const signedIn = async (own?: Partial<ApprovalsConfig> | null) => {
  const experts = create(own);
  replies.push(
    reply(200, {
      id: 'exp_coach',
      entry_playbook_id: 'pbk_1',
      playbook_ids: [],
      generated: { agent_id: 'agent_1', actor_policy_id: 'pol_actor' },
    }),
    reply(201, {
      actor_id: 'actor_ana',
      created: false,
      access_token: 'access_1',
      refresh_token: 'asrt_1',
      expires_in: 600,
    }),
  );
  const response = await experts.handler(
    request('sign-in/verify', '', { email: 'ana@example.com', code: '123456' }),
  );
  const cookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
  const verify = calls.at(-1);
  calls.length = 0;
  return { experts, cookie, verify };
};

const answers = () => calls.filter((call) => call.url.endsWith('/answer'));

describe('the approvals option', () => {
  it('refuses a configuration that cannot work', () => {
    expect(() => create({ modes: [] })).toThrow(/modes/);
    expect(() => create({ modes: ['read', 'read'] })).toThrow(/repeats/);
    expect(() => create({ policyId: '' })).toThrow(/policyId/);
    expect(() => create({ modes: ['read', 'reply'] })).toThrow(/default/);
    expect(() => create({ modes: ['read', 'reply'], default: 'reply' })).not.toThrow();
  });

  it('grants a person’s token the approvals policy beside the Expert’s', async () => {
    const { verify } = await signedIn();
    expect(verify?.body).toMatchObject({ policy_ids: ['pol_actor', 'pol_approvals'] });
    const without = await signedIn(null);
    expect(without.verify?.body).toMatchObject({ policy_ids: ['pol_actor'] });
  });

  it('serves no route without the option', async () => {
    const { experts, cookie } = await signedIn(null);
    for (const path of ['approvals', 'approvals/mode', 'approvals/dec_1']) {
      expect((await experts.handler(request(path, cookie))).status).toBe(404);
    }
    await expect(experts.approvalMode('actor_ana')).rejects.toThrow(/approvals/);
  });
});

describe('the mode in force', () => {
  it.each([
    [null, ['read', 'reply', 'click'], 'click'],
    ['read', ['read', 'reply', 'click'], 'read'],
    ['reply', ['read', 'reply', 'click'], 'reply'],
    ['reply', ['read', 'click'], 'click'],
    ['click', ['read', 'reply'], 'read'],
    ['read', ['reply', 'click'], 'read'],
    ['click', ['reply'], 'read'],
    ['anything', ['reply', 'click'], 'read'],
  ] as const)('is, for %s among %j, %s', async (stored, modes, mode) => {
    chosen = stored;
    const fallback = modes.find((item) => item !== 'read') ?? 'read';
    const { experts, cookie } = await signedIn({
      modes: [...modes],
      default: (modes as readonly string[]).includes('click') ? 'click' : fallback,
    });
    const response = await experts.handler(request('approvals/mode', cookie));
    expect(await response.json()).toEqual({ mode, modes });
    expect(await experts.approvalMode('actor_ana')).toBe(mode);
  });

  it('is read by `approvalMode` for the actor it is given', async () => {
    const getMode = vi.fn(async ({ actorId }: { actorId: string }) =>
      actorId === 'actor_bob' ? 'read' : null,
    );
    const experts = create({ getMode });
    expect(await experts.approvalMode('actor_bob')).toBe('read');
    expect(await experts.approvalMode('actor_ana')).toBe('click');
  });

  it('fails in `approvalMode` with getMode, so the change is refused', async () => {
    const experts = create({ getMode: () => Promise.reject(new Error('down')) });
    await expect(experts.approvalMode('actor_ana')).rejects.toThrow('down');
  });

  it('is read and chosen for the session’s actor only', async () => {
    const getMode = vi.fn(async () => chosen);
    const setMode = vi.fn(async () => {});
    const { experts, cookie } = await signedIn({ getMode, setMode, modes: ['read', 'click'] });
    const read = await experts.handler(request('approvals/mode', cookie));
    expect(await read.json()).toEqual({ mode: 'click', modes: ['read', 'click'] });
    const saved = await experts.handler(
      request('approvals/mode', cookie, { mode: 'read', actorId: 'actor_bob' }),
    );
    expect(await saved.json()).toEqual({ mode: 'read', modes: ['read', 'click'] });
    expect(getMode).toHaveBeenCalledWith({ actorId: 'actor_ana' });
    expect(setMode).toHaveBeenCalledWith({ actorId: 'actor_ana', mode: 'read' });
    const loose = await experts.handler(request('approvals/mode', cookie, { mode: 'reply' }));
    expect(loose.status).toBe(400);
    expect(setMode).toHaveBeenCalledTimes(1);
    expect((await experts.handler(request('approvals/mode', ''))).status).toBe(401);
  });

  it('answers 502 when it cannot be read or saved', async () => {
    const down = () => Promise.reject(new Error('down'));
    const { experts, cookie } = await signedIn({ getMode: down, setMode: down });
    for (const body of [undefined, { mode: 'read' }]) {
      const response = await experts.handler(request('approvals/mode', cookie, body));
      expect(response.status).toBe(502);
      expect(await response.json()).toMatchObject({ error: { code: 'APPROVAL_MODE_UNAVAILABLE' } });
    }
  });
});

describe('the requests', () => {
  it('lists the held tool calls that wait, with the person’s token', async () => {
    chosen = 'reply';
    const { experts, cookie } = await signedIn({
      describe: ({ arguments: args }) => `Rename the project to ${String(args.name)}`,
    });
    replies.push(
      page(
        decision(),
        decision({ id: 'dec_2', source: { type: 'playbook_case', id: 'pbk_case_1' } }),
        decision({ id: 'dec_3', expires_at: '2020-01-01T00:00:00.000Z' }),
      ),
    );
    const response = await experts.handler(request('approvals', cookie));
    expect(await response.json()).toEqual({
      approvals: [
        {
          id: 'dec_1',
          status: 'pending',
          description: 'Rename the project to Blue',
          action: 'update-project',
          arguments: { name: 'Blue' },
          sensitive: false,
          can_approve: true,
          accepts_reply: true,
          expires_at: expect.any(String) as unknown,
        },
      ],
    });
    expect(calls[0]?.authorization).toBe('Bearer access_1');
    expect(calls[0]?.url).toContain('status=pending');
    expect(calls[0]?.url).toContain('source_type=generation');
  });

  it('invites a yes only to a lone, not sensitive request in mode reply', async () => {
    const { experts, cookie } = await signedIn();
    const invited = async (mode: string, ...items: unknown[]) => {
      chosen = mode;
      replies.push(page(...items));
      const response = await experts.handler(request('approvals', cookie));
      const body = (await response.json()) as { approvals: { accepts_reply: boolean }[] };
      return body.approvals.map((item) => item.accepts_reply);
    };
    const sensitive = decision({ proposed_action: { action: 'delete-project', arguments: {} } });
    const unnamed = decision({ proposed_action: { arguments: {} } });
    expect(await invited('reply', decision())).toEqual([true]);
    expect(await invited('click', decision())).toEqual([false]);
    expect(await invited('reply', sensitive)).toEqual([false]);
    expect(await invited('reply', unnamed)).toEqual([false]);
    expect(await invited('reply', decision(), decision({ id: 'dec_2' }))).toEqual([false, false]);
  });

  it('takes every action as sensitive without isSensitive, or when it throws', async () => {
    chosen = 'reply';
    const failing = () => {
      throw new Error('broken');
    };
    for (const isSensitive of [undefined, failing]) {
      const { experts, cookie } = await signedIn({ isSensitive, describe: failing });
      replies.push(page(decision()));
      const response = await experts.handler(request('approvals', cookie));
      expect(await response.json()).toMatchObject({
        approvals: [{ sensitive: true, accepts_reply: false, description: null }],
      });
    }
  });

  it('shows one request, and 404 for another person’s or another kind of decision', async () => {
    const { experts, cookie } = await signedIn();
    replies.push(reply(200, settled(false)));
    const read = await experts.handler(request('approvals/dec_1', cookie));
    expect(await read.json()).toMatchObject({ approval: { status: 'rejected', can_approve: false } });
    replies.push(refusal(404, 'RESOURCE_NOT_FOUND'));
    expect((await experts.handler(request('approvals/dec_9', cookie))).status).toBe(404);
    replies.push(reply(200, decision({ source: { type: 'task', id: 'task_1' } })));
    expect((await experts.handler(request('approvals/dec_1', cookie))).status).toBe(404);
  });

  it('approves and rejects with the person’s token', async () => {
    const { experts, cookie } = await signedIn();
    replies.push(reply(200, decision()), reply(200, settled(true)));
    const approved = await experts.handler(
      request('approvals/dec_1/answer', cookie, { decision: 'approve' }),
    );
    expect(await approved.json()).toMatchObject({ approval: { status: 'approved' } });
    expect(answers()[0]).toEqual({
      url: `${NATURALI}/decisions/dec_1/answer`,
      method: 'POST',
      authorization: 'Bearer access_1',
      body: { answers: [{ name: 'approval', approved: true }] },
    });
    for (const [reason, sent] of [
      [' Wrong name ', 'Wrong name'],
      ['', 'The person rejected it and gave no reason.'],
    ]) {
      replies.push(reply(200, decision()), reply(200, settled(false)));
      await experts.handler(
        request('approvals/dec_1/answer', cookie, { decision: 'reject', reason }),
      );
      expect(answers().at(-1)?.body).toEqual({
        answers: [{ name: 'approval', approved: false, reason: sent }],
      });
    }
  });

  it('approves nothing in mode read, or without knowing the mode, but still rejects', async () => {
    chosen = 'read';
    const { experts, cookie } = await signedIn();
    replies.push(reply(200, decision()));
    const refused = await experts.handler(
      request('approvals/dec_1/answer', cookie, { decision: 'approve' }),
    );
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: { code: 'APPROVAL_READ_ONLY' } });
    expect(answers()).toHaveLength(0);

    const down = await signedIn({ getMode: () => Promise.reject(new Error('down')) });
    replies.push(reply(200, decision()));
    const unknown = await down.experts.handler(
      request('approvals/dec_1/answer', down.cookie, { decision: 'approve' }),
    );
    expect(unknown.status).toBe(502);
    expect(answers()).toHaveLength(0);
    replies.push(reply(200, decision()), reply(200, settled(false)));
    const rejected = await down.experts.handler(
      request('approvals/dec_1/answer', down.cookie, { decision: 'reject' }),
    );
    expect(rejected.status).toBe(200);
  });

  it('relays a request already closed, a bad body and a token without the grant', async () => {
    const { experts, cookie } = await signedIn();
    replies.push(reply(200, decision()), refusal(409, 'DECISION_EXPIRED'));
    const expired = await experts.handler(
      request('approvals/dec_1/answer', cookie, { decision: 'approve' }),
    );
    expect(expired.status).toBe(409);
    expect(await expired.json()).toMatchObject({ error: { code: 'DECISION_EXPIRED' } });
    calls.length = 0;
    for (const body of [{}, { decision: 'yes' }, { decision: 'reject', reason: 'x'.repeat(2001) }]) {
      const response = await experts.handler(request('approvals/dec_1/answer', cookie, body));
      expect(response.status).toBe(400);
    }
    expect(calls).toHaveLength(0);
    replies.push(refusal(403, 'FORBIDDEN'));
    const denied = await experts.handler(request('approvals', cookie));
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ error: { code: 'APPROVALS_NOT_GRANTED' } });
  });
});

describe('a yes in the chat', () => {
  it.each(['yes', 'Yes!', ' SIM. ', 'sim, pode fazer', 'pode', 'Go ahead', 'aprovo'])(
    'takes "%s" as a yes',
    (message) => expect(isYes(message)).toBe(true),
  );
  it.each(['yes, but rename it', 'sim, mas muda o nome', 'yes?', 'no', 'não', 'ok then what', 'nao pode', ''])(
    'takes "%s" as an ordinary message',
    (message) => expect(isYes(message)).toBe(false),
  );

  const session = { id: 'sess_1', agent_id: 'agent_1', status: 'open' };
  const turn = () =>
    new Response('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: [DONE]\n\n', {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
  const say = async (
    signed: Awaited<ReturnType<typeof signedIn>>,
    message: string,
    approvalId: string | undefined,
  ) => {
    const response = await signed.experts.handler(
      request('chat/sessions/sess_1/messages', signed.cookie, {
        message,
        ...(approvalId ? { approval_id: approvalId } : {}),
      }),
    );
    return { response, text: await response.text() };
  };
  const generated = () => calls.some((call) => call.url.endsWith('/generate'));

  it('stores the message, approves the request and starts no turn of its own', async () => {
    chosen = 'reply';
    const signed = await signedIn();
    replies.push(reply(200, session), page(decision()), reply(201, {}), reply(200, settled(true)));
    const { response, text } = await say(signed, 'Sim!', 'dec_1');
    expect(response.status).toBe(200);
    expect(text).toBe(
      'event: approved\ndata: {"approval_id":"dec_1"}\n\nevent: done\ndata: {"status":"completed"}\n\n',
    );
    expect(answers()).toHaveLength(1);
    expect(calls.at(-2)?.body).toEqual({ message: 'Sim!' });
    expect(generated()).toBe(false);
  });

  it('answers the same when the yes is sent again', async () => {
    chosen = 'reply';
    const signed = await signedIn();
    replies.push(reply(200, session), page(), reply(200, settled(true)), reply(200, {}));
    const { text } = await say(signed, 'yes', 'dec_1');
    expect(text).toContain('event: approved');
    expect(answers()).toHaveLength(0);
    expect(generated()).toBe(false);
  });

  it.each([
    ['another message', 'reply', 'yes, but rename it', 'dec_1', null],
    ['a yes to no request', 'reply', 'yes', undefined, null],
    ['mode click', 'click', 'yes', 'dec_1', null],
    ['mode read', 'read', 'yes', 'dec_1', null],
    ['two requests', 'reply', 'yes', 'dec_1', [decision(), decision({ id: 'dec_2' })]],
    [
      'a sensitive request',
      'reply',
      'yes',
      'dec_1',
      [decision({ proposed_action: { action: 'delete-project' } })],
    ],
  ])('is an ordinary message with %s', async (_, mode, message, approvalId, pending) => {
    chosen = mode;
    const signed = await signedIn();
    replies.push(
      reply(200, session),
      ...(pending ? [page(...pending)] : []),
      reply(201, {}),
      turn(),
    );
    const { text } = await say(signed, message, approvalId);
    expect(text).toContain('Hello');
    expect(answers()).toHaveLength(0);
    expect(replies).toHaveLength(0);
  });

  it('is an ordinary message once another request took the place of the one shown', async () => {
    chosen = 'reply';
    const signed = await signedIn();
    replies.push(
      reply(200, session),
      page(decision({ id: 'dec_2' })),
      reply(200, decision({ status: 'expired' })),
      reply(201, {}),
      turn(),
    );
    const { text } = await say(signed, 'yes', 'dec_1');
    expect(text).toContain('Hello');
    expect(answers()).toHaveLength(0);
  });

  it('goes on to the assistant when the request closed meanwhile, and fails when nobody knows', async () => {
    chosen = 'reply';
    const signed = await signedIn();
    replies.push(
      reply(200, session),
      page(decision()),
      reply(201, {}),
      refusal(409, 'DECISION_NOT_PENDING'),
      turn(),
    );
    expect((await say(signed, 'yes', 'dec_1')).text).toContain('Hello');
    calls.length = 0;
    replies.push(reply(200, session), page(decision()), reply(201, {}), refusal(500, 'INTERNAL_ERROR'));
    const failed = await say(signed, 'yes', 'dec_1');
    expect(failed.response.status).toBe(500);
    expect(generated()).toBe(false);
  });
});
