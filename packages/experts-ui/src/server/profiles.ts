import type { ProfileView, ProfilesView } from '../shared/profiles.js';
import { errorResponse, json } from './errors.js';
import type { Mint } from './mint.js';
import type { ActorRead, Naturali, Tokens } from './naturali.js';
import type { Outcome, Refusal } from './sdk.js';
import type { SessionActors, SessionResult } from './session.js';
import { resolveSessionActor } from './sessionActor.js';

/** `profiles` on `createExpertsHandler`. */
export type ProfilesConfig = {
  /** How many profiles a person may hold, their own actor included. Default 10. */
  max?: number;
};

export type ProfileCreatedEvent = { actorId: string; personActorId: string };

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;
type Actor = { actorId: string; accessToken: string; personActorId: string };

/**
 * The tag naming the person who owns a profile actor. Only the project key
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
    code: 'PROFILE_UNAVAILABLE',
    message: 'Profiles are unavailable right now.',
  });

const profileNotFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such profile.' });

const logged = (refusal: Refusal, what: string) => {
  console.error(`experts-ui: ${what} (${refusal.status} ${refusal.code})`);
  return unavailable();
};

const readName = (body: Record<string, unknown>): string | null => {
  const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : '';
  return name && name.length <= NAME_MAX ? name : null;
};

export const validateProfiles = (config: ProfilesConfig | undefined): number | null => {
  if (!config) return null;
  const max = config.max ?? DEFAULT_MAX;
  if (!Number.isInteger(max) || max < 1) {
    throw new Error('createExpertsHandler: `profiles.max` must be a positive integer.');
  }
  return max;
};

/**
 * One signed-in person (their own actor P) owns more actors of the project,
 * each tagged `owner_actor_id: P`, and works as one at a time: the session's
 * active profile. Ownership is re-read on every select; the handler mints
 * the profile's actor token with the project key.
 */
export const createProfiles = (args: {
  /** `null` when the app has not turned profiles on. */
  max: number | null;
  naturali: Naturali;
  mint: Mint;
  /** The identity providers whose accounts a profile lists. */
  accountProviders: string[];
  /** Grants an actor its welcome credits, once; runs whenever one starts being used. */
  welcome: (actorId: string) => Promise<void>;
  onProfileCreated: (event: ProfileCreatedEvent) => Promise<void>;
  getSession: (request: Request) => Promise<SessionResult>;
  selectProfile: (request: Request, profile: Tokens | null) => Promise<string | null>;
  withActor: (request: Request, run: (actor: Actor) => Promise<Response>) => Promise<Response>;
  readJson: (request: Request) => Promise<Record<string, unknown> | Response>;
}) => {
  const { naturali } = args;
  const accountProviders = new Set(args.accountProviders);

  /** The actors tagged with any of `ids`, the ids `resolveSessionActor` answers for the person. */
  const owned = async (ids: string[]): Promise<Outcome<ActorRead[]>> => {
    const actors = new Map<string, ActorRead>();
    for (const id of ids) {
      let cursor: string | null = null;
      for (let page = 0; page < OWNED_PAGES_MAX; page += 1) {
        const read = await naturali.listActorsByTag({ key: OWNER_TAG, value: id, cursor });
        if (!read.ok) return read;
        // The filter is naturali's; the tag is checked again here.
        for (const actor of read.value.actors) {
          if (ids.includes(actor.tags[OWNER_TAG] ?? '')) actors.set(actor.id, actor);
        }
        cursor = read.value.nextCursor;
        if (!cursor) break;
      }
    }
    const sorted = [...actors.values()];
    sorted.sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
    return { ok: true, value: sorted };
  };

  type Owned = { actor: ActorRead; primary: boolean };

  /**
   * The actor when the person owns it, `null` when not; a refusal otherwise.
   * The person is read only when neither the actor nor its tag is their id.
   */
  const ownedActor = async (personActorId: string, actorId: string): Promise<Outcome<Owned | null>> => {
    const read = await naturali.getActor(actorId);
    if (!read.ok) return read.refusal.status === 404 ? { ok: true, value: null } : read;
    const actor = read.value;
    if (actorId === personActorId || actor.id === personActorId) {
      return { ok: true, value: { actor, primary: true } };
    }
    const tag = actor.tags[OWNER_TAG];
    if (tag === personActorId) return { ok: true, value: { actor, primary: false } };
    const person = await resolveSessionActor(naturali, personActorId);
    if (!person.ok) return person;
    const primary = person.value.ids.includes(actor.id);
    const mine = primary || person.value.ids.includes(tag ?? '');
    return { ok: true, value: mine ? { actor, primary } : null };
  };

  const view = (actor: ActorRead, primary: boolean): ProfileView => ({
    id: actor.id,
    name: actor.name,
    primary,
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
      const person = await resolveSessionActor(naturali, actor.personActorId);
      if (!person.ok) return logged(person.refusal, 'the person’s actor could not be read');
      const { ids } = person.value;
      const others = await owned(ids);
      if (!others.ok) return logged(others.refusal, 'the profiles could not be listed');
      const body: ProfilesView = {
        profiles: [person.value.actor, ...others.value].map((item) => view(item, ids.includes(item.id))),
        active_id: actor.actorId,
        max: args.max ?? DEFAULT_MAX,
      };
      return json({ status: 200, body });
    });

  const read: Serve = (request, params) =>
    args.withActor(request, async (actor) => {
      const found = await ownedActor(actor.personActorId, params.actorId ?? '');
      if (!found.ok) return logged(found.refusal, 'a profile could not be read');
      if (!found.value) return profileNotFound();
      return json({ status: 200, body: { profile: view(found.value.actor, found.value.primary) } });
    });

  const create: Serve = async (request) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const name = readName(body);
    if (!name) {
      return errorResponse({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: `Name the profile, in ${NAME_MAX} characters at most.`,
      });
    }
    return args.withActor(request, async (actor) => {
      const person = await resolveSessionActor(naturali, actor.personActorId);
      if (!person.ok) return logged(person.refusal, 'the person’s actor could not be read');
      // Tagged with the id naturali answers: a joined actor's id stops signing anyone in.
      const owner = person.value.actor.id;
      const others = await owned(person.value.ids);
      if (!others.ok) return logged(others.refusal, 'the profiles could not be listed');
      if (1 + others.value.length >= (args.max ?? DEFAULT_MAX)) {
        return errorResponse({
          status: 409,
          code: 'PROFILE_LIMIT_REACHED',
          message: 'You hold as many profiles as you may.',
        });
      }
      const created = await naturali.createActor({ name });
      if (!created.ok) return logged(created.refusal, 'a profile actor could not be created');
      const discard = async () => {
        const deleted = await naturali.deleteActor(created.value.id);
        if (!deleted.ok) {
          console.error(
            `experts-ui: an unowned profile actor could not be deleted (${deleted.refusal.status} ${deleted.refusal.code})`,
          );
        }
      };
      const tagged = await naturali.mergeActorTags({
        actorId: created.value.id,
        tags: { [OWNER_TAG]: owner },
      });
      if (!tagged.ok) {
        await discard();
        return logged(tagged.refusal, 'a profile actor could not be tagged');
      }
      await args.welcome(created.value.id);
      try {
        await args.onProfileCreated({
          actorId: created.value.id,
          personActorId: actor.personActorId,
        });
      } catch (error) {
        console.error('experts-ui: onProfileCreated failed', error);
        await discard();
        return unavailable();
      }
      const profile = view({ ...created.value, tags: { ...created.value.tags, [OWNER_TAG]: owner } }, false);
      return json({ status: 201, body: { profile } });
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
        message: `Name the profile, in ${NAME_MAX} characters at most.`,
      });
    }
    return args.withActor(request, async (actor) => {
      const found = await ownedActor(actor.personActorId, params.actorId ?? '');
      if (!found.ok) return logged(found.refusal, 'a profile could not be read');
      if (!found.value) return profileNotFound();
      const renamed = await naturali.renameActor({ actorId: found.value.actor.id, name });
      if (!renamed.ok) {
        if (renamed.refusal.status === 404) return profileNotFound();
        return logged(renamed.refusal, 'a profile could not be renamed');
      }
      const profile = view(
        { ...found.value.actor, name: renamed.value.name ?? name },
        found.value.primary,
      );
      return json({ status: 200, body: { profile } });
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
      if (!found.ok) return logged(found.refusal, 'a profile could not be read');
      if (!found.value) return profileNotFound();
      if (!found.value.primary) {
        const minted = await args.mint({ actorId: found.value.actor.id });
        if (!minted.ok) return logged(minted.refusal, 'a profile token could not be created');
        tokens = minted.value;
        await args.welcome(found.value.actor.id);
      }
    }
    const cookie = await args.selectProfile(request, tokens);
    if (!cookie) return errorResponse({ status: 401, code: 'UNAUTHENTICATED', message: 'Sign in first.' });
    return json({
      status: 200,
      body: { actor: { id: actorId, email: session.email, name: session.name } },
      headers: { 'Set-Cookie': cookie },
    });
  };

  /**
   * Who a sign-in that landed on `tokens` opens the session as: a profile
   * actor signs its owner in with that profile active. `null` refuses it.
   */
  const actorsOf = async (tokens: Tokens): Promise<SessionActors | null> => {
    if (args.max === null) return { person: tokens, profile: null };
    const actor = await naturali.getActor(tokens.actorId);
    if (!actor.ok) {
      console.error(
        `experts-ui: the signed-in actor could not be read (${actor.refusal.status} ${actor.refusal.code})`,
      );
      return null;
    }
    const owner = actor.value.tags[OWNER_TAG];
    if (!owner || owner === tokens.actorId) return { person: tokens, profile: null };
    const person = await args.mint({ actorId: owner });
    if (!person.ok) {
      console.error(
        `experts-ui: a profile owner's token could not be created (${person.refusal.status} ${person.refusal.code})`,
      );
      return null;
    }
    return { person: person.value, profile: tokens };
  };

  /** Lands a sign-in on its actors, each with its welcome credits. */
  const land = async (tokens: Tokens): Promise<SessionActors | null> => {
    const actors = await actorsOf(tokens);
    if (!actors) return null;
    await args.welcome(actors.person.actorId);
    if (actors.profile) await args.welcome(actors.profile.actorId);
    return actors;
  };

  /**
   * An actor token per profile in `ids`, the active one's own and a fresh
   * one for each other the person owns; `null` when one is not theirs.
   */
  const tokensFor = async ({
    actor,
    ids,
  }: {
    actor: Actor;
    ids: string[];
  }): Promise<Outcome<string[] | null>> => {
    const tokens: string[] = [];
    for (const id of ids) {
      if (id === actor.actorId) {
        tokens.push(actor.accessToken);
        continue;
      }
      const found = await ownedActor(actor.personActorId, id);
      if (!found.ok) return found;
      if (!found.value) return { ok: true, value: null };
      const minted = await args.mint({ actorId: found.value.actor.id });
      if (!minted.ok) return minted;
      tokens.push(minted.value.accessToken);
    }
    return { ok: true, value: tokens };
  };

  /** The person's own actor token, whichever profile is active. */
  const personToken = async (actor: Actor): Promise<Outcome<string>> => {
    if (actor.actorId === actor.personActorId) return { ok: true, value: actor.accessToken };
    const minted = await args.mint({ actorId: actor.personActorId });
    return minted.ok ? { ok: true, value: minted.value.accessToken } : minted;
  };

  /** The profile actors the person owns, without their own; `[]` when profiles are off. */
  const ownedIds = async (personActorId: string): Promise<Outcome<string[]>> => {
    if (args.max === null) return { ok: true, value: [] };
    const person = await resolveSessionActor(naturali, personActorId);
    if (!person.ok) return person;
    const read = await owned(person.value.ids);
    return read.ok ? { ok: true, value: read.value.map((actor) => actor.id) } : read;
  };

  return {
    land,
    ownedIds,
    tokensFor: args.max === null ? null : tokensFor,
    personToken,
    routes: (args.max === null
      ? {}
      : {
          profiles: { GET: list, POST: create },
          'profiles/:actorId': { GET: read, PATCH: rename },
          'profiles/:actorId/select': { POST: select },
        }) as Record<string, Partial<Record<string, Serve>>>,
  };
};
