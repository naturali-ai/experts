/** What a person answered beside a conversation, for the Expert's next turn: labels, never values. */
export type Answered = { sessionId: string; labels: Readonly<Record<string, string>> };

const KEY = 'experts:answered';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What `actorId` answered in this tab before the page was reloaded. */
export const readAnswered = (actorId: string): Answered | null => {
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null');
    if (!isRecord(kept) || kept.actorId !== actorId) return null;
    const { sessionId, labels } = kept;
    if (typeof sessionId !== 'string' || !isRecord(labels)) return null;
    const entries = Object.entries(labels).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    );
    return entries.length ? { sessionId, labels: Object.fromEntries(entries) } : null;
  } catch {
    return null;
  }
};

export const storeAnswered = (actorId: string | null, answered: Answered | null) => {
  try {
    if (actorId && answered) {
      window.sessionStorage.setItem(KEY, JSON.stringify({ actorId, ...answered }));
    } else window.sessionStorage.removeItem(KEY);
  } catch {
    // A browser that keeps nothing forgets them on a reload.
  }
};
