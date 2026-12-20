import type { WorkspaceView, WorkspacesView } from '../shared/workspaces.js';
import { errorResponse, json } from './errors.js';
import type { ActorRead, ExpertIds, Naturali, Tokens } from './naturali.js';
import type { Outcome, Refusal } from './sdk.js';
import type { SessionActors, SessionResult } from './session.js';

/** `workspaces` on `createExpertsHandler`. */
export type WorkspacesConfig = {
  /** How many workspaces a person may hold, their own actor included. Default 10. */
  max?: number;
};

export type WorkspaceCreatedEvent = { actorId: string; personActorId: string };

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;
type Actor = { actorId: string; accessToken: string; personActorId: string };

/**
 * The tag naming the person who owns a workspace actor. Only the project key
 * writes it; the Expert's actor policy must not let an actor token write tags.
 */
export const OWNER_TAG = 'owner_actor_id';
const DEFAULT_MAX = 10;
const NAME_MAX = 80;
// Past this many pages of owned actors the list is cut.
const OWNED_PAGES_MAX = 5;

const unavailable = () =>
  errorResponse({
    status: 502,
    code: 'WORKSPACE_UNAVAILABLE',
    message: 'Workspaces are unavailable right now.',
  });

const workspaceNotFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such workspace.' });

const logged = (refusal: Refusal, what: string) => {
  console.error(`experts-ui: ${what} (${refusal.status} ${refusal.code})`);
  return unavailable();
};

const readName = (body: Record<string, unknown>): string | null => {
  const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : '';
  return name && name.length <= NAME_MAX ? name : null;
};

export const validateWorkspaces = (config: WorkspacesConfig | undefined): number | null => {
  if (!config) return null;
  const max = config.max ?? DEFAULT_MAX;
  if (!Number.isInteger(max) || max < 1) {
    throw new Error('createExpertsHandler: `workspaces.max` must be a positive integer.');
  }
  return max;
};

/**
 * One signed-in person (their own actor P) owns more actors of the project,
 * each tagged `owner_actor_id: P`, and works as one at a time: the session's
 * active workspace. Ownership is re-read on every select; the handler mints
 * the workspace's actor token with the project key.
 */
export const createWorkspaces = (args: {
  /** `null` when the app has not turned workspaces on. */
  max: number | null;
  naturali: Naturali;
  expert: () => Promise<ExpertIds | null>;
  audience: string;
  /** The identity providers whose accounts a workspace lists. */
  accountProviders: string[];
  onWorkspaceCreated: (event: WorkspaceCreatedEvent) => Promise<void>;
  getSession: (request: Request) => Promise<SessionResult>;
  selectWorkspace: (request: Request, workspace: Tokens | null) => Promise<string | null>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
  readJson: (request: Request) => Promise<Record<string, unknown> | Response>;
}) => {
  const { naturali } = args;
  const accountProviders = new Set(args.accountProviders);

  const mint = async (actorId: string): Promise<Outcome<Tokens>> => {
    const ids = await args.expert();
    if (!ids) {
      return {
        ok: false,
        refusal: { status: 502, code: 'EXPERT_UNAVAILABLE', message: 'The Expert could not be read.' },
      };
    }
    return naturali.createActorToken({
      actorId,
      audience: args.audience,
      policyIds: [ids.actorPolicyId],
    });
  };

  const owned = async (personActorId: string): Promise<Outcome<ActorRead[]>> => {
    const actors: ActorRead[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < OWNED_PAGES_MAX; page += 1) {
      const read = await naturali.listActorsByTag({ key: OWNER_TAG, value: personActorId, cursor });
      if (!read.ok) return read;
      // The filter is naturali's; the tag is checked again here.
      actors.push(...read.value.actors.filter((actor) => actor.tags[OWNER_TAG] === personActorId));
      cursor = read.value.nextCursor;
      if (!cursor) break;
    }
    actors.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
    return { ok: true, value: actors };
  };

  /** The actor when the person owns it, `null` when not; a refusal otherwise. */
  const ownedActor = async (
    personActorId: string,
    actorId: string,
  ): Promise<Outcome<ActorRead | null>> => {
    const read = await naturali.getActor(actorId);
    if (!read.ok) return read.refusal.status === 404 ? { ok: true, value: null } : read;
    const mine = actorId === personActorId || read.value.tags[OWNER_TAG] === personActorId;
    return { ok: true, value: mine ? read.value : null };
  };

  const view = (actor: ActorRead, personActorId: string): WorkspaceView => ({
    id: actor.id,
    name: actor.name,
    primary: actor.id === personActorId,
    accounts: actor.identities.flatMap((identity) => {
      const at = identity.indexOf(':');
      const provider = identity.slice(0, at);
      return at > 0 && accountProviders.has(provider)
        ? [{ provider, account_id: identity.slice(at + 1) }]
        : [];
    }),
  });

  const list: Serve = (request) =>
    args.withActor(request, async (actor) => {
      const [person, others] = await Promise.all([
        naturali.getActor(actor.personActorId),
        owned(actor.personActorId),
      ]);
      if (!person.ok) return logged(person.refusal, 'the person’s actor could not be read');
      if (!others.ok) return logged(others.refusal, 'the workspaces could not be listed');
      const body: WorkspacesView = {
        workspaces: [person.value, ...others.value].map((item) => view(item, actor.personActorId)),
        active_id: actor.actorId,
        max: args.max ?? DEFAULT_MAX,
      };
      return json({ status: 200, body });
    });

  const read: Serve = (request, params) =>
    args.withActor(request, async (actor) => {
      const found = await ownedActor(actor.personActorId, params.actorId ?? '');
      if (!found.ok) return logged(found.refusal, 'a workspace could not be read');
      if (!found.value) return workspaceNotFound();
      return json({ status: 200, body: { workspace: view(found.value, actor.personActorId) } });
    });

  const create: Serve = async (request) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const name = readName(body);
    if (!name) {
      return errorResponse({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: `Name the workspace, in ${NAME_MAX} characters at most.`,
      });
    }
    return args.withActor(request, async (actor) => {
      const others = await owned(actor.personActorId);
      if (!others.ok) return logged(others.refusal, 'the workspaces could not be listed');
      if (1 + others.value.length >= (args.max ?? DEFAULT_MAX)) {
        return errorResponse({
          status: 409,
          code: 'WORKSPACE_LIMIT_REACHED',
          message: 'You hold as many workspaces as you may.',
        });
      }
      const created = await naturali.createActor({ name });
      if (!created.ok) return logged(created.refusal, 'a workspace actor could not be created');
      const discard = async () => {
        const deleted = await naturali.deleteActor(created.value.id);
        if (!deleted.ok) {
          console.error(
            `experts-ui: an unowned workspace actor could not be deleted (${deleted.refusal.status} ${deleted.refusal.code})`,
          );
        }
      };
      const tagged = await naturali.mergeActorTags({
        actorId: created.value.id,
        tags: { [OWNER_TAG]: actor.personActorId },
      });
      if (!tagged.ok) {
        await discard();
        return logged(tagged.refusal, 'a workspace actor could not be tagged');
      }
      try {
        await args.onWorkspaceCreated({
          actorId: created.value.id,
          personActorId: actor.personActorId,
        });
      } catch (error) {
        console.error('experts-ui: onWorkspaceCreated failed', error);
        await discard();
        return unavailable();
      }
      const workspace = view(
        { ...created.value, tags: { ...created.value.tags, [OWNER_TAG]: actor.personActorId } },
        actor.personActorId,
      );
      return json({ status: 201, body: { workspace } });
    });
  };

  const rename: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const name = readName(body);
    if (!name) {
      return errorResponse({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: `Name the workspace, in ${NAME_MAX} characters at most.`,
      });
    }
    return args.withActor(request, async (actor) => {
      const found = await ownedActor(actor.personActorId, params.actorId ?? '');
      if (!found.ok) return logged(found.refusal, 'a workspace could not be read');
      if (!found.value) return workspaceNotFound();
      const renamed = await naturali.renameActor({ actorId: found.value.id, name });
      if (!renamed.ok) {
        if (renamed.refusal.status === 404) return workspaceNotFound();
        return logged(renamed.refusal, 'a workspace could not be renamed');
      }
      const workspace = view({ ...found.value, name: renamed.value.name ?? name }, actor.personActorId);
      return json({ status: 200, body: { workspace } });
    });
  };

  // Answers its own cookie only: a refreshed one from `withActor` would follow
  // it and undo the selection.
  const select: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const session = await args.getSession(request);
    if (!session.signedIn) {
      const response = errorResponse({ status: 401, code: 'UNAUTHENTICATED', message: 'Sign in first.' });
      if (session.setCookie) response.headers.append('Set-Cookie', session.setCookie);
      return response;
    }
    const actorId = params.actorId ?? '';
    let tokens: Tokens | null = null;
    if (actorId !== session.personActorId) {
      const found = await ownedActor(session.personActorId, actorId);
      if (!found.ok) return logged(found.refusal, 'a workspace could not be read');
      if (!found.value) return workspaceNotFound();
      const minted = await mint(found.value.id);
      if (!minted.ok) return logged(minted.refusal, 'a workspace token could not be created');
      tokens = minted.value;
    }
    const cookie = await args.selectWorkspace(request, tokens);
    if (!cookie) return errorResponse({ status: 401, code: 'UNAUTHENTICATED', message: 'Sign in first.' });
    return json({
      status: 200,
      body: { actor: { id: actorId, email: session.email, name: session.name } },
      headers: { 'Set-Cookie': cookie },
    });
  };

  /**
   * Who a sign-in that landed on `tokens` opens the session as: a workspace
   * actor signs its owner in with that workspace active. `null` refuses it.
   */
  const land = async (tokens: Tokens): Promise<SessionActors | null> => {
    if (args.max === null) return { person: tokens, workspace: null };
    const actor = await naturali.getActor(tokens.actorId);
    if (!actor.ok) {
      console.error(
        `experts-ui: the signed-in actor could not be read (${actor.refusal.status} ${actor.refusal.code})`,
      );
      return null;
    }
    const owner = actor.value.tags[OWNER_TAG];
    if (!owner || owner === tokens.actorId) return { person: tokens, workspace: null };
    const person = await mint(owner);
    if (!person.ok) {
      console.error(
        `experts-ui: a workspace owner's token could not be created (${person.refusal.status} ${person.refusal.code})`,
      );
      return null;
    }
    return { person: person.value, workspace: tokens };
  };

  /**
   * An actor token per workspace in `ids`, the active one's own and a fresh
   * one for each other the person owns; `null` when one is not theirs.
   */
  const tokensFor = async (args: {
    actor: Actor;
    ids: string[];
  }): Promise<Outcome<string[] | null>> => {
    const tokens: string[] = [];
    for (const id of args.ids) {
      if (id === args.actor.actorId) {
        tokens.push(args.actor.accessToken);
        continue;
      }
      const found = await ownedActor(args.actor.personActorId, id);
      if (!found.ok) return found;
      if (!found.value) return { ok: true, value: null };
      const minted = await mint(found.value.id);
      if (!minted.ok) return minted;
      tokens.push(minted.value.accessToken);
    }
    return { ok: true, value: tokens };
  };

  /** The workspace actors the person owns, without their own; `[]` when workspaces are off. */
  const ownedIds = async (personActorId: string): Promise<Outcome<string[]>> => {
    if (args.max === null) return { ok: true, value: [] };
    const read = await owned(personActorId);
    return read.ok ? { ok: true, value: read.value.map((actor) => actor.id) } : read;
  };

  return {
    land,
    ownedIds,
    tokensFor: args.max === null ? null : tokensFor,
    routes: (args.max === null
      ? {}
      : {
          workspaces: { GET: list, POST: create },
          'workspaces/:actorId': { GET: read, PATCH: rename },
          'workspaces/:actorId/select': { POST: select },
        }) as Record<string, Partial<Record<string, Serve>>>,
  };
};
