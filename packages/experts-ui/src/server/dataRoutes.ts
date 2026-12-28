import type {
  CasePause,
  CaseSummary,
  InputWrite,
  PlaybookView,
  SessionCaseTarget,
} from '../shared/cases.js';
import type { CaseRead as StoredCase, Cases } from './cases.js';
import type { ChatSession } from './chat.js';
import {
  caseView,
  isDecision,
  isEditable,
  isRecord,
  pendingDecision,
  type Definition,
} from './definitions.js';
import { errorResponse, json } from './errors.js';
import type { ExpertIds, Naturali } from './naturali.js';
import type { Outcome, Refusal } from './sdk.js';

type Actor = { actorId: string; accessToken: string };
type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;

const PLAYBOOKS_TTL_MS = 60_000;
const DEFINITIONS_MAX = 200;
const CURSOR_MAX = 512;

const unavailable = () =>
  errorResponse({
    status: 502,
    code: 'EXPERT_UNAVAILABLE',
    message: 'The Expert is unavailable right now.',
  });

const notFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such case.' });

const unread = (what: string, refusal: Refusal) => {
  console.error(`experts-ui: ${what} (${refusal.status} ${refusal.code})`);
  return unavailable();
};

const relay = (refusal: Refusal) =>
  errorResponse({
    status: refusal.status,
    code: refusal.code,
    message: refusal.message,
    ...(refusal.playbookId ? { playbookId: refusal.playbookId } : {}),
  });

const SUBJECT_MAX = 200;
const REASON_MAX = 2000;
const WRITES_MAX = 50;
const ID_MAX = 128;

const id = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= ID_MAX;

const revision = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0);

const readWrites = (value: unknown): InputWrite[] | null => {
  if (!Array.isArray(value) || !value.length || value.length > WRITES_MAX) return null;
  const writes: InputWrite[] = [];
  for (const item of value) {
    if (!isRecord(item) || !id(item.node_id) || !id(item.name)) return null;
    if (!('value' in item) || !revision(item.expected_revision)) return null;
    writes.push({
      node_id: item.node_id,
      name: item.name,
      value: item.value,
      expected_revision: item.expected_revision,
    });
  }
  return writes;
};

const invalid = (message: string) =>
  errorResponse({ status: 400, code: 'VALIDATION_FAILED', message });

const readBody = async (request: Request): Promise<Record<string, unknown> | Response> => {
  try {
    const body: unknown = await request.json();
    if (isRecord(body)) return body;
  } catch {
    // Answered below.
  }
  return invalid('The body must be a JSON object.');
};

/**
 * The person's data in the Expert's playbooks. Definitions are read with the
 * project key, since an actor token reaches no playbook; cases with the
 * person's token, which naturali keeps to their own.
 */
export const createDataRoutes = (args: {
  naturali: Naturali;
  cases: Cases;
  expert: () => Promise<ExpertIds | null>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
  /** Runs with the person's session `sessionId` of the Expert's chat. */
  withSession: (
    request: Request,
    sessionId: string,
    run: (session: ChatSession, actor: Actor) => Promise<Response>,
  ) => Promise<Response>;
}): Record<string, Partial<Record<string, Serve>>> => {
  let playbooks: { at: number; value: Promise<Outcome<PlaybookView[]> | null> } | null = null;
  const definitions = new Map<string, Promise<Outcome<Definition>>>();

  const readPlaybooks = async (): Promise<Outcome<PlaybookView[]> | null> => {
    const ids = await args.expert();
    if (!ids) return null;
    const reads = await Promise.all(ids.playbookIds.map((id) => args.naturali.getPlaybook(id)));
    const views: PlaybookView[] = [];
    for (const [index, read] of reads.entries()) {
      if (!read.ok) return read;
      const playbook = read.value;
      views.push({
        id: playbook.id,
        name: playbook.name,
        description: playbook.description,
        entry: index === 0,
        per_actor: playbook.per_actor,
        subject: playbook.subject,
      });
    }
    return { ok: true, value: views };
  };

  // A failed read is not kept, so the next request retries.
  const expertPlaybooks = async (): Promise<Outcome<PlaybookView[]> | null> => {
    if (!playbooks || Date.now() - playbooks.at > PLAYBOOKS_TTL_MS) {
      playbooks = { at: Date.now(), value: readPlaybooks() };
    }
    const current = playbooks;
    const value = await current.value;
    if ((!value || !value.ok) && playbooks === current) playbooks = null;
    return value;
  };

  // A version's definition never changes, so it is read once.
  const definition = async (playbookId: string, version: number) => {
    const key = `${playbookId}@${version}`;
    let read = definitions.get(key);
    if (!read) {
      if (definitions.size >= DEFINITIONS_MAX) definitions.clear();
      read = args.naturali.getDefinition(playbookId, version);
      definitions.set(key, read);
    }
    const value = await read;
    if (!value.ok) definitions.delete(key);
    return value;
  };

  const ofExpert = async (playbookId: string): Promise<PlaybookView | Response> => {
    const read = await expertPlaybooks();
    if (!read) return unavailable();
    if (!read.ok) {
      return unread("the Expert's playbooks could not be read", read.refusal);
    }
    return read.value.find((playbook) => playbook.id === playbookId) ?? notFound();
  };

  type CaseRead = { id: string; stored: StoredCase; definition: Definition };

  // The case, read with the person's token, of the Expert's playbook the path names.
  const readCase = async (
    actor: Actor,
    params: Record<string, string>,
  ): Promise<CaseRead | Response> => {
    const playbook = await ofExpert(params.playbookId ?? '');
    if (playbook instanceof Response) return playbook;
    const read = await args.cases.get(actor, params.caseId ?? '');
    if (!read.ok) return relay(read.refusal);
    if (read.value.playbookId !== playbook.id) return notFound();
    const layout = await definition(playbook.id, read.value.playbookVersion);
    if (!layout.ok) {
      return unread('a playbook version could not be read', layout.refusal);
    }
    return { id: params.caseId ?? '', stored: read.value, definition: layout.value };
  };

  const caseOf = (actor: Actor, read: CaseRead) => ({
    caseId: read.id,
    actorId: actor.actorId,
    playbookId: read.stored.playbookId,
  });

  // The person's token reaches neither a case's runs nor its resume.
  const pauseOf = async (actor: Actor, read: CaseRead): Promise<Outcome<CasePause | null>> => {
    const { pausedBy } = read.stored;
    if (pausedBy !== 'case') return { ok: true, value: pausedBy && 'other' };
    const runs = await args.naturali.isCaseUnpaid(caseOf(actor, read));
    if (!runs.ok) return runs;
    return { ok: true, value: runs.value.unpaid ? 'credits' : 'other' };
  };

  const viewResponse = (read: CaseRead, paused: CasePause | null) => {
    const view = caseView({ data: read.stored.data, definition: read.definition, paused });
    if (!view) return unavailable();
    return json({ status: 200, body: { case: view } });
  };

  const caseResponse = async (actor: Actor, read: CaseRead) => {
    const pause = await pauseOf(actor, read);
    // The case is still the person's to read when only its pause's reason is not.
    if (!pause.ok) unread("a paused case's runs could not be read", pause.refusal);
    return viewResponse(read, pause.ok ? pause.value : 'other');
  };

  // A write keeps the case on its version, so its definition is the one read.
  const reread = async (actor: Actor, { id, definition }: CaseRead) => {
    const read = await args.cases.get(actor, id);
    if (!read.ok) return relay(read.refusal);
    return caseResponse(actor, { id, stored: read.value, definition });
  };

  const movedAt = (item: CaseSummary) => Date.parse(item.updated_at ?? '');
  const movedIn = (session: ChatSession, item: CaseSummary) =>
    movedAt(item) >= Date.parse(session.createdAt ?? '');

  // The newest page of the person's cases in each playbook.
  const recentCases = async (
    actor: Actor,
    playbooks: PlaybookView[],
  ): Promise<Outcome<CaseSummary[]>> => {
    const pages = await Promise.all(
      playbooks.map((playbook) => args.cases.list(actor, playbook.id, null)),
    );
    const cases: CaseSummary[] = [];
    for (const page of pages) {
      if (!page.ok) return page;
      cases.push(...page.value.items);
    }
    return { ok: true, value: cases };
  };

  // The cases the person can go back to: those changed since the conversation
  // started and the one it is working on, in the order they were opened.
  const sessionCases = async (
    actor: Actor,
    session: ChatSession,
  ): Promise<CaseSummary[] | Response> => {
    const read = await expertPlaybooks();
    if (!read || !read.ok) return unavailable();
    const cases = await recentCases(actor, read.value);
    if (!cases.ok) return relay(cases.refusal);
    const opened = (item: CaseSummary) => Date.parse(item.created_at ?? '') || 0;
    return cases.value
      .filter((item) => item.id === session.caseId || movedIn(session, item))
      .sort((a, b) => opened(a) - opened(b));
  };

  const sessionCase = async (
    actor: Actor,
    session: ChatSession,
  ): Promise<SessionCaseTarget | null | Response> => {
    if (session.caseId === null) return null;
    const read = await expertPlaybooks();
    if (!read || !read.ok) return unavailable();
    const found = await args.cases.get(actor, session.caseId);
    if (!found.ok) return found.refusal.status === 404 ? null : relay(found.refusal);
    const { playbookId } = found.value;
    return read.value.some((playbook) => playbook.id === playbookId)
      ? { playbook_id: playbookId, case_id: session.caseId }
      : null;
  };

  return {
    'chat/sessions/:sessionId/case': {
      GET: (request, params) =>
        args.withSession(request, params.sessionId ?? '', async (session, actor) => {
          const found = await sessionCase(actor, session);
          return found instanceof Response ? found : json({ status: 200, body: { case: found } });
        }),
    },
    'chat/sessions/:sessionId/cases': {
      GET: (request, params) =>
        args.withSession(request, params.sessionId ?? '', async (session, actor) => {
          const found = await sessionCases(actor, session);
          return found instanceof Response ? found : json({ status: 200, body: { cases: found } });
        }),
    },
    'data/playbooks': {
      GET: (request) =>
        args.withActor(request, async () => {
          const read = await expertPlaybooks();
          if (!read || !read.ok) return unavailable();
          return json({ status: 200, body: { playbooks: read.value } });
        }),
    },
    'data/playbooks/:playbookId/cases': {
      GET: async (request, params) => {
        const cursor = new URL(request.url).searchParams.get('cursor') || null;
        if (cursor && cursor.length > CURSOR_MAX) {
          return errorResponse({
            status: 400,
            code: 'VALIDATION_FAILED',
            message: 'The cursor is not valid.',
          });
        }
        return args.withActor(request, async (actor) => {
          const playbook = await ofExpert(params.playbookId ?? '');
          if (playbook instanceof Response) return playbook;
          const page = await args.cases.list(actor, playbook.id, cursor);
          if (!page.ok) return relay(page.refusal);
          return json({
            status: 200,
            body: { cases: page.value.items, next_cursor: page.value.nextCursor },
          });
        });
      },
      // A playbook with one case per person opens it on the person.
      POST: async (request, params) => {
        const body = await readBody(request);
        if (body instanceof Response) return body;
        const given = body.subject;
        if (given !== undefined && typeof given !== 'string') return invalid('The subject must be text.');
        const subject = (given ?? '').trim();
        if (subject.length > SUBJECT_MAX) return invalid('The subject is too long.');
        return args.withActor(request, async (actor) => {
          const playbook = await ofExpert(params.playbookId ?? '');
          if (playbook instanceof Response) return playbook;
          if (!playbook.per_actor && !subject) return invalid('Name the case’s subject.');
          const opened = await args.cases.create(
            actor,
            playbook.id,
            playbook.per_actor ? actor.actorId : subject,
          );
          if (!opened.ok) return relay(opened.refusal);
          return json({ status: opened.value.created ? 201 : 200, body: { case: opened.value.summary } });
        });
      },
    },
    'data/playbooks/:playbookId/cases/:caseId': {
      GET: (request, params) =>
        args.withActor(request, async (actor) => {
          const read = await readCase(actor, params);
          if (read instanceof Response) return read;
          return caseResponse(actor, read);
        }),
    },
    // Continues only a case stopped for lack of credits; any other is answered as it is.
    'data/playbooks/:playbookId/cases/:caseId/resume': {
      POST: (request, params) =>
        args.withActor(request, async (actor) => {
          const read = await readCase(actor, params);
          if (read instanceof Response) return read;
          const pause = await pauseOf(actor, read);
          if (!pause.ok) return unread("a paused case's runs could not be read", pause.refusal);
          if (pause.value !== 'credits') return viewResponse(read, pause.value);
          const resumed = await args.naturali.resumeCase(caseOf(actor, read));
          // Another tab may have continued it since it was read.
          if (!resumed.ok && resumed.refusal.code !== 'PLAYBOOK_CASE_NOT_PAUSED') {
            return resumed.refusal.status === 404 || resumed.refusal.status === 409
              ? relay(resumed.refusal)
              : unread('a case could not be resumed', resumed.refusal);
          }
          return reread(actor, read);
        }),
    },
    'data/playbooks/:playbookId/cases/:caseId/inputs': {
      POST: async (request, params) => {
        const body = await readBody(request);
        if (body instanceof Response) return body;
        const inputs = readWrites(body.inputs);
        if (!inputs) return invalid('List the answers to write, each on the revision read.');
        return args.withActor(request, async (actor) => {
          const read = await readCase(actor, params);
          if (read instanceof Response) return read;
          if (!inputs.every((input) => isEditable(read.definition, input.node_id, input.name))) {
            return invalid('Only the person’s own answers are written here.');
          }
          const written = await args.cases.write(actor, read.id, inputs);
          if (!written.ok) return relay(written.refusal);
          return reread(actor, read);
        });
      },
    },
    // Answers the node's pending decision; the one the person read, so a value changed since is not approved.
    'data/playbooks/:playbookId/cases/:caseId/nodes/:nodeId/confirmation': {
      POST: async (request, params) => {
        const body = await readBody(request);
        if (body instanceof Response) return body;
        const decision = body.decision;
        if (decision !== 'approve' && decision !== 'reject') {
          return invalid('Approve or reject the node.');
        }
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
        if (decision === 'reject' && !reason) return invalid('Say why it is rejected.');
        if (reason.length > REASON_MAX) return invalid('The reason is too long.');
        const decisionId = body.decision_id;
        if (!id(decisionId)) return invalid('Name the decision read.');
        return args.withActor(request, async (actor) => {
          const read = await readCase(actor, params);
          if (read instanceof Response) return read;
          const nodeId = params.nodeId ?? '';
          if (!isDecision(read.definition, nodeId)) return invalid('Only a decision node is confirmed.');
          if (pendingDecision(read.stored.data, nodeId) !== decisionId) {
            return errorResponse({
              status: 409,
              code: 'DECISION_NOT_PENDING',
              message: 'This decision is no longer pending.',
            });
          }
          const answered = await args.cases.answer(actor, {
            decisionId,
            approved: decision === 'approve',
            reason: decision === 'reject' ? reason : null,
          });
          if (!answered.ok) return relay(answered.refusal);
          return reread(actor, read);
        });
      },
    },
  };
};
