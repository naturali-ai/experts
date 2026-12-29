import type { ApiResult, ExpertsError } from './api.js';

const DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 10_000];
const GIVE_UP_MS = 10 * 60_000;
// Reads spent on a turn nothing showed to have started: the request may never
// have reached the handler, or be on its way to naturali.
const UNSTARTED_READS = 5;

const PASSING_STATUSES = new Set([408, 429]);

const isRefusal = ({ status }: ExpertsError): boolean =>
  status >= 400 && status < 500 && !PASSING_STATUSES.has(status);

const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });

/**
 * Reads the stored conversation until it holds the answer of a turn whose
 * stream was cut or never followed. Ends without one when naturali says no turn is running, on a
 * refusal (`error`), on `signal`, or after ten minutes.
 */
export const recoverAnswer = async <T extends { generating?: boolean }>(args: {
  read: () => Promise<ApiResult<T>>;
  answered: (body: T) => boolean;
  /** Whether the turn is known to have started. */
  started: boolean;
  signal: AbortSignal;
  /** Reads to spend on a turn not known to have started. Default 5. */
  unstartedReads?: number;
  /** A read the caller just made, so the next one comes after a pause. */
  first?: T;
}): Promise<{ answered: boolean; last: T | null; error: ExpertsError | null }> => {
  let { started } = args;
  const unstartedReads = args.unstartedReads ?? UNSTARTED_READS;
  let last: T | null = null;
  let waited = 0;
  for (let attempt = 0; !args.signal.aborted; attempt += 1) {
    const read: ApiResult<T> =
      attempt === 0 && args.first ? { ok: true, data: args.first } : await args.read();
    if (args.signal.aborted) break;
    if (read.ok) {
      last = read.data;
      if (args.answered(last)) return { answered: true, last, error: null };
      if (last.generating) started = true;
      else if (started) break;
    } else if (isRefusal(read.error)) {
      return { answered: false, last, error: read.error };
    }
    if (waited >= GIVE_UP_MS || (!started && attempt + 1 >= unstartedReads)) break;
    const delay = DELAYS_MS[Math.min(attempt, DELAYS_MS.length - 1)] ?? 0;
    waited += delay;
    await pause(delay, args.signal);
  }
  return { answered: false, last, error: null };
};
