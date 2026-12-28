import type { UseSignIn } from './useSignIn.js';

/**
 * Who the calls act as, for what depends on it: the active actor, and the group
 * it acts in. `null` while nobody is signed in.
 */
export const contextIdOf = (auth: Pick<UseSignIn, 'status' | 'actor'>): string | null => {
  if (auth.status !== 'signed-in' || !auth.actor) return null;
  const { id, group } = auth.actor;
  return group ? `${id}:${group.id}` : id;
};
