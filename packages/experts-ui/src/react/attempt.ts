/**
 * One thing the person asked for, a message sent or a conversation opened, held
 * until it succeeds so that doing it again repeats it.
 */
export type Attempt = {
  /** Where it was asked, then where its message is; `null` while no session is open. */
  sessionId: string | null;
  /** The message, or `null` for a conversation opened without one. */
  text: string | null;
  /** Names the session it opens and the message it sends. */
  key: string;
  /** Names the turn that answers; a failed one is run again only under another. */
  turnKey: string;
  /** The messages on screen before it, which are not its own. */
  known: ReadonlySet<string>;
};

/** `crypto.randomUUID` is missing on a page served over plain http; this is not. */
export const newIdempotencyKey = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/** `left` when it is the same thing asked in the same place, else a new attempt. */
export const attemptOf = (
  left: Attempt | null,
  asked: { sessionId: string | null; text: string | null; messages: { id: string }[] },
): Attempt => {
  if (left && left.sessionId === asked.sessionId && left.text === asked.text) return left;
  const key = newIdempotencyKey();
  const known = new Set(asked.messages.map((item) => item.id));
  return { sessionId: asked.sessionId, text: asked.text, key, turnKey: key, known };
};

/** Where `messages` hold the attempt's own message, or -1. */
export const saidAt = (
  messages: { id: string; role: string; content: string }[],
  attempt: Attempt,
): number =>
  messages.findIndex(
    (item) => item.role === 'user' && item.content === attempt.text && !attempt.known.has(item.id),
  );
