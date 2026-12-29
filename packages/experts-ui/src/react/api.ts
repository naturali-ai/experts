import type { SendMessageBody } from '../shared/chat.js';
import type { ExpertsHandlerTarget } from './handler.js';

export type ExpertsError = {
  status: number;
  code: string;
  message: string;
  /** The playbook a refusal names, such as the one whose case comes first. */
  playbookId?: string;
  /** Seconds the response's `Retry-After` asks to wait before calling again. */
  retryAfter?: number;
};

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ExpertsError };

const CONNECTION_LOST: ExpertsError = {
  status: 0,
  code: 'NETWORK_ERROR',
  message: 'The connection was lost.',
};

const ABORTED: ExpertsError = { status: 0, code: 'ABORTED', message: 'The call was given up.' };

const GATEWAY_STATUSES = new Set([502, 503, 504]);

/**
 * Whether a call failed on the way, by the network, a gateway or naturali out
 * of the handler's reach, so what it asked for may have happened.
 */
export const isConnectionFailure = (error: ExpertsError): boolean =>
  error.status === 0 ||
  error.code === 'UPSTREAM_UNAVAILABLE' ||
  (error.code === 'UNKNOWN_ERROR' && GATEWAY_STATUSES.has(error.status));

const readRetryAfter = (response: Response): { retryAfter?: number } => {
  const header = response.headers.get('Retry-After');
  const seconds = header === null || header.trim() === '' ? NaN : Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? { retryAfter: seconds } : {};
};

const unauthenticatedListeners = new Set<(basePath: string) => void>();

/**
 * Calls `listener` with the handler's `basePath` each time one of its calls
 * answers `401`; answers the unsubscribe.
 */
export const onUnauthenticated = (listener: (basePath: string) => void): (() => void) => {
  unauthenticatedListeners.add(listener);
  return () => unauthenticatedListeners.delete(listener);
};

const readError = async (basePath: string, response: Response): Promise<ExpertsError> => {
  if (response.status === 401) for (const listener of unauthenticatedListeners) listener(basePath);
  const retry = readRetryAfter(response);
  try {
    const body: unknown = await response.json();
    if (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'object' &&
      body.error !== null &&
      'code' in body.error &&
      typeof body.error.code === 'string'
    ) {
      const message =
        'message' in body.error && typeof body.error.message === 'string'
          ? body.error.message
          : body.error.code;
      const playbookId =
        'playbook_id' in body.error && typeof body.error.playbook_id === 'string'
          ? body.error.playbook_id
          : undefined;
      return {
        status: response.status,
        code: body.error.code,
        message,
        ...(playbookId ? { playbookId } : {}),
        ...retry,
      };
    }
  } catch {
    // Falls through to the generic error below.
  }
  return { status: response.status, code: 'UNKNOWN_ERROR', message: response.statusText, ...retry };
};

export const callExperts = async <T>(args: {
  handler: ExpertsHandlerTarget;
  path: string;
  method: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  signal?: AbortSignal;
}): Promise<ApiResult<T>> => {
  const write = args.method !== 'GET';
  let response: Response;
  try {
    response = await args.handler.fetch(`${args.handler.basePath}/${args.path}`, {
      method: args.method,
      credentials: 'same-origin',
      headers: write ? { 'Content-Type': 'application/json' } : undefined,
      body: write ? JSON.stringify(args.body ?? {}) : undefined,
      ...(args.signal ? { signal: args.signal } : {}),
    });
  } catch {
    if (args.signal?.aborted) return { ok: false, error: ABORTED };
    return {
      ok: false,
      error: { status: 0, code: 'NETWORK_ERROR', message: 'The server could not be reached.' },
    };
  }
  if (!response.ok) return { ok: false, error: await readError(args.handler.basePath, response) };
  if (response.status === 204) return { ok: true, data: undefined as T };
  try {
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return { ok: false, error: args.signal?.aborted ? ABORTED : CONNECTION_LOST };
  }
};

const parseFrame = (frame: string): { event: string; data: unknown } | null => {
  let event = 'message';
  const data: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
  }
  if (!data.length) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) as unknown };
  } catch {
    return null;
  }
};

/**
 * Sends a message and calls `onEvent` for each server-sent event as it arrives.
 * `opened` says whether the stream began, which it does once the turn runs.
 */
export const streamExperts = async (args: {
  handler: ExpertsHandlerTarget;
  path: string;
  body: SendMessageBody;
  onEvent: (event: string, data: unknown) => void;
}): Promise<{ opened: boolean; error: ExpertsError | null }> => {
  let response: Response;
  try {
    response = await args.handler.fetch(`${args.handler.basePath}/${args.path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(args.body),
    });
  } catch {
    return {
      opened: false,
      error: { status: 0, code: 'NETWORK_ERROR', message: 'The server could not be reached.' },
    };
  }
  if (!response.ok || !response.body) return { opened: false, error: await readError(args.handler.basePath, response) };
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let end = buffer.indexOf('\n\n');
      while (end !== -1) {
        const frame = parseFrame(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf('\n\n');
        if (frame) args.onEvent(frame.event, frame.data);
      }
    }
  } catch {
    return { opened: true, error: CONNECTION_LOST };
  }
  return { opened: true, error: null };
};
