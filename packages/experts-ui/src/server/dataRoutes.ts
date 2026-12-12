import type { PlaybookView } from '../shared/cases.js';
import type { Cases } from './cases.js';
import { caseView, isRecord, type Definition } from './definitions.js';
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

const relay = (refusal: Refusal) =>
  errorResponse({
    status: refusal.status,
    code: refusal.code,
    message: refusal.message,
    ...(refusal.playbookId ? { playbookId: refusal.playbookId } : {}),
  });

const SUBJECT_MAX = 200;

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
      console.error(
        `experts-ui: the Expert's playbooks could not be read (${read.refusal.status} ${read.refusal.code})`,
      );
      return unavailable();
    }
    return read.value.find((playbook) => playbook.id === playbookId) ?? notFound();
  };

  return {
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
          const playbook = await ofExpert(params.playbookId ?? '');
          if (playbook instanceof Response) return playbook;
          const read = await args.cases.get(actor, params.caseId ?? '');
          if (!read.ok) return relay(read.refusal);
          if (read.value.playbookId !== playbook.id) return notFound();
          const layout = await definition(playbook.id, read.value.playbookVersion);
          if (!layout.ok) {
            console.error(
              `experts-ui: a playbook version could not be read (${layout.refusal.status} ${layout.refusal.code})`,
            );
            return unavailable();
          }
          const view = caseView({ data: read.value.data, definition: layout.value });
          if (!view) return unavailable();
          return json({ status: 200, body: { case: view } });
        }),
    },
  };
};
