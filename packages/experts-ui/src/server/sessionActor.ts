import type { ClientFor } from './client.js';
import { readActor, type ActorRead, type Naturali } from './naturali.js';
import { call, type Outcome } from './sdk.js';

type Reads = Pick<Naturali, 'getActor'>;

/**
 * The actor a session holds as `heldId`, as naturali answers it, and every id
 * naming it: `heldId` and, once it was joined into another actor, that one's
 * id, which naturali answers in its place.
 */
export const resolveSessionActor = async (
  naturali: Reads,
  heldId: string,
): Promise<Outcome<{ actor: ActorRead; ids: string[] }>> => {
  const read = await naturali.getActor(heldId);
  if (!read.ok) return read;
  const ids = read.value.id === heldId ? [heldId] : [heldId, read.value.id];
  return { ok: true, value: { actor: read.value, ids } };
};

/**
 * Whether one of `answered`, ids naturali answers, names the actor a session
 * holds as `heldId`. Reads naturali only when none is `heldId` itself.
 */
export const namesSessionActor = async (
  naturali: Reads,
  args: { answered: (string | null | undefined)[]; heldId: string },
): Promise<Outcome<boolean>> => {
  const answered = args.answered.filter((id): id is string => typeof id === 'string');
  if (!answered.length) return { ok: true, value: false };
  if (answered.includes(args.heldId)) return { ok: true, value: true };
  const resolved = await resolveSessionActor(naturali, args.heldId);
  if (!resolved.ok) return resolved;
  return { ok: true, value: answered.some((id) => resolved.value.ids.includes(id)) };
};

/**
 * The session's own actor, read with its access token, never the app's
 * credential. naturali refuses a joined actor's token with `401`.
 */
export const readOwnActor = (args: {
  clientFor: ClientFor;
  projectId: string;
  actor: { actorId: string; accessToken: string };
}): Promise<Outcome<ActorRead>> =>
  call({
    run: () =>
      args.clientFor(args.actor.accessToken).actors.getActor({
        path: { project_id: args.projectId, actor_id: args.actor.actorId },
      }),
    read: readActor,
  });
