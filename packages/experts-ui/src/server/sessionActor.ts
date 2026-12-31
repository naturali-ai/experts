import type { ClientFor } from './client.js';
import { readActor, type ActorRead } from './naturali.js';
import { call, type Outcome } from './sdk.js';

/** An actor a session holds, with the access token naturali issued it. */
export type HeldActor = { actorId: string; accessToken: string };

/**
 * Reads a held actor with its own access token, never the app's credential.
 * naturali refuses a joined actor's token with `401`.
 */
export type ReadOwnActor = (held: HeldActor) => Promise<Outcome<ActorRead>>;

export const createReadOwnActor =
  (args: { clientFor: ClientFor; projectId: string }): ReadOwnActor =>
  (held) =>
    call({
      run: () =>
        args.clientFor(held.accessToken).actors.getActor({
          path: { project_id: args.projectId, actor_id: held.actorId },
        }),
      read: readActor,
    });

/**
 * The actor a session holds, as naturali answers it, and every id naming it:
 * its id and, once it was joined into another actor, that one's id, which
 * naturali answers in its place.
 */
export const resolveSessionActor = async (
  readOwn: ReadOwnActor,
  held: HeldActor,
): Promise<Outcome<{ actor: ActorRead; ids: string[] }>> => {
  const read = await readOwn(held);
  if (!read.ok) return read;
  const ids = read.value.id === held.actorId ? [held.actorId] : [held.actorId, read.value.id];
  return { ok: true, value: { actor: read.value, ids } };
};

/**
 * Whether one of `answered`, ids naturali answers, names the actor a session
 * holds. Reads naturali only when none is the held id itself.
 */
export const namesSessionActor = async (
  readOwn: ReadOwnActor,
  args: { answered: (string | null | undefined)[]; held: HeldActor },
): Promise<Outcome<boolean>> => {
  const answered = args.answered.filter((id): id is string => typeof id === 'string');
  if (!answered.length) return { ok: true, value: false };
  if (answered.includes(args.held.actorId)) return { ok: true, value: true };
  const resolved = await resolveSessionActor(readOwn, args.held);
  if (!resolved.ok) return resolved;
  return { ok: true, value: answered.some((id) => resolved.value.ids.includes(id)) };
};

/**
 * A session's active actor with its own token: the person's, outside any
 * group, when the active actor is theirs.
 */
export const activeActorOf = (session: {
  actorId: string;
  accessToken: string;
  personActorId: string;
  personAccessToken: string;
}): HeldActor => ({
  actorId: session.actorId,
  accessToken: session.actorId === session.personActorId ? session.personAccessToken : session.accessToken,
});
