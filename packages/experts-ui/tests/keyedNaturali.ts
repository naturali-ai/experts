type Outcome = 'completed' | 'failed' | 'unpayable';
type Message = { key?: string; document_id: string; role: 'user' | 'assistant'; content: string };
type Turn = { key?: string; outcome: Outcome; answer: string };
type Session = { key?: string; id: string; request: string; messages: Message[]; turns: Turn[] };

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: code } }, { status });

const row = (type: string) =>
  `event: progress\ndata: ${JSON.stringify({ seq: 1, step: null, type })}\n\n`;

const frames = (turn: Turn): string =>
  turn.outcome === 'failed'
    ? `${row('generations.started')}${row('generations.failed')}data: [DONE]\n\n`
    : `${row('generations.started')}data: ${JSON.stringify({
        choices: [{ delta: { content: turn.answer } }],
      })}\n\n${row('generations.completed')}data: [DONE]\n\n`;

/**
 * naturali's sessions with its idempotency keys: a session's belong to the
 * caller, a message's and a turn's to the session, each kind apart.
 */
export const createKeyedNaturali = () => {
  const sessions: Session[] = [];
  /** How the next turns go; `completed` once it runs out. */
  const outcomes: Outcome[] = [];

  const record = (session: Session) => ({
    id: session.id,
    agent_id: 'agt_1',
    status: 'open',
    name: null,
    created_at: '2026-12-10T10:00:00.000Z',
    last_activity_at: '2026-12-10T10:00:00.000Z',
  });

  const open = (body: Record<string, unknown>) => {
    const { idempotency_key: sent, ...fields } = body;
    const key = typeof sent === 'string' ? sent : undefined;
    const request = JSON.stringify(fields);
    const held = key && sessions.find((session) => session.key === key);
    if (held) {
      return held.request === request
        ? Response.json(record(held))
        : refuse(409, 'IDEMPOTENCY_KEY_REUSED');
    }
    const session = { key, id: `sess_${sessions.length + 1}`, request, messages: [], turns: [] };
    sessions.push(session);
    return Response.json(record(session), { status: 201 });
  };

  const add = (session: Session, body: Record<string, unknown>) => {
    const key = typeof body.idempotency_key === 'string' ? body.idempotency_key : undefined;
    const held = key && session.messages.find((message) => message.key === key);
    if (held) {
      return held.content === body.message
        ? Response.json(held)
        : refuse(409, 'IDEMPOTENCY_KEY_REUSED');
    }
    const document_id = `doc_${session.id}_${session.messages.length + 1}`;
    const message: Message = { key, document_id, role: 'user', content: String(body.message) };
    session.messages.push(message);
    return Response.json(message, { status: 201 });
  };

  const generate = (session: Session, body: Record<string, unknown>) => {
    const key = typeof body.idempotency_key === 'string' ? body.idempotency_key : undefined;
    let turn = key ? session.turns.find((item) => item.key === key) : undefined;
    if (!turn) {
      const outcome = outcomes.shift() ?? 'completed';
      if (outcome === 'unpayable') return refuse(402, 'ACTOR_SPEND_UNPAYABLE');
      turn = { key, outcome, answer: `Answer ${session.turns.length + 1}.` };
      session.turns.push(turn);
      if (outcome === 'completed') {
        const document_id = `doc_${session.id}_${session.messages.length + 1}`;
        session.messages.push({ document_id, role: 'assistant', content: turn.answer });
      }
    }
    return new Response(frames(turn), { headers: { 'Content-Type': 'text/event-stream' } });
  };

  const fetch = async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    const text = await request.text();
    const body = (text ? JSON.parse(text) : {}) as Record<string, unknown>;
    if (/\/experts\/[^/]+$/.test(pathname)) {
      return Response.json({
        id: 'exp_1',
        entry_playbook_id: 'pbk_1',
        playbook_ids: [],
        generated: { agent_id: 'agt_1', actor_policy_id: 'pol_1' },
      });
    }
    if (pathname.endsWith('/actor-auth/code/verify')) {
      return Response.json({
        actor_id: 'actor_1',
        access_token: 'access_1',
        refresh_token: 'asrt_1',
        expires_in: 600,
      });
    }
    const [, id, action] = /\/sessions(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(pathname) ?? [];
    if (!id) {
      return request.method === 'POST'
        ? open(body)
        : Response.json({ data: sessions.slice(-1).map(record), next_cursor: null });
    }
    const session = sessions.find((item) => item.id === id);
    if (!session) return refuse(404, 'RESOURCE_NOT_FOUND');
    if (!action) return Response.json(record(session));
    if (action === 'generate') return generate(session, body);
    return request.method === 'POST'
      ? add(session, body)
      : Response.json({ data: session.messages, next_cursor: null });
  };

  return { sessions, outcomes, fetch };
};
