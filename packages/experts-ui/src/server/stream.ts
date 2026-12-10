/** What the browser receives while a turn runs, one SSE frame each. */
export type ChatStreamEvent =
  | { event: 'text'; data: { text: string } }
  | { event: 'done'; data: { status: string } }
  | { event: 'error'; data: { error: { code: string; message: string } } };

const SETTLE_TYPES: Record<string, string> = {
  'generations.completed': 'completed',
  'generations.failed': 'failed',
  'generations.requires_action': 'requires_action',
};

const INTERRUPTED: ChatStreamEvent = {
  event: 'error',
  data: {
    error: { code: 'STREAM_INTERRUPTED', message: 'The answer stopped before it finished.' },
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

const parseFrame = (frame: string): { event: string | null; data: string | null } => {
  let event: string | null = null;
  const data: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith(':')) continue;
    const index = line.indexOf(':');
    const field = index === -1 ? line : line.slice(0, index);
    const value = index === -1 ? '' : line.slice(index + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    if (field === 'data') data.push(value);
  }
  return { event, data: data.length ? data.join('\n') : null };
};

/**
 * Reads naturali's turn stream (an `accepted` frame, `progress` rows, then
 * `[DONE]`, an `end` frame or a terminal error) and yields the browser's
 * events: each ended step's text, then how the turn ended.
 */
export async function* relayTurn(
  upstream: ReadableStream<Uint8Array>,
): AsyncGenerator<ChatStreamEvent> {
  const reader = upstream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let status = 'completed';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, '\n');
      let end = buffer.indexOf('\n\n');
      while (end !== -1) {
        const frame = parseFrame(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf('\n\n');
        if (frame.data === null) continue;
        if (frame.data === '[DONE]') {
          yield { event: 'done', data: { status } };
          return;
        }
        const data = parseJson(frame.data);
        if (frame.event === 'end') {
          yield { event: 'done', data: { status: 'running' } };
          return;
        }
        if (frame.event === 'progress' && isRecord(data) && typeof data.type === 'string') {
          status = SETTLE_TYPES[data.type] ?? status;
          const step = data.step;
          if (isRecord(step) && typeof step.text === 'string' && step.text) {
            yield { event: 'text', data: { text: step.text } };
          }
          continue;
        }
        if (frame.event === null && isRecord(data) && isRecord(data.error)) {
          const code = typeof data.error.code === 'string' ? data.error.code : 'GENERATION_FAILED';
          const message =
            typeof data.error.message === 'string' ? data.error.message : 'The answer failed.';
          yield { event: 'error', data: { error: { code, message } } };
          return;
        }
      }
    }
  } catch {
    // A dropped connection reads as an interrupted answer below.
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  yield INTERRUPTED;
}

export const eventStream = (events: AsyncIterable<ChatStreamEvent>): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();
  const iterator = events[Symbol.asyncIterator]();
  return new ReadableStream({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done) {
        controller.close();
        return;
      }
      controller.enqueue(
        encoder.encode(`event: ${next.value.event}\ndata: ${JSON.stringify(next.value.data)}\n\n`),
      );
    },
    async cancel() {
      await iterator.return?.();
    },
  });
};
