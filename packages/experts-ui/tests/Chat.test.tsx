// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor, fireEvent } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, useChat, type ChatMessage } from '../src/react/index.js';

type Route = { status: number; body?: unknown } | (() => Response);

let routes: Record<string, Route[]>;
let requests: { path: string; method: string; body: unknown }[];

const respond = (route: Route) =>
  typeof route === 'function'
    ? route()
    : new Response(route.body === undefined ? null : JSON.stringify(route.body), {
        status: route.status,
        headers: route.body === undefined ? {} : { 'Content-Type': 'application/json' },
      });

const frame = (event: string, data: unknown) =>
  new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

const finished = (...frames: Uint8Array[]) => () =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of frames) controller.enqueue(chunk);
        controller.close();
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
  );

const controlledStream = () => {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    route: () =>
      new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    send: (event: string, data: unknown) => controller?.enqueue(frame(event, data)),
    close: () => controller?.close(),
    cut: () => controller?.error(new TypeError('network error')),
  };
};

beforeEach(() => {
  requests = [];
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = input.replace('/api/experts/', '');
      requests.push({
        path,
        method,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      const route = routes[`${method} ${path}`]?.shift();
      if (!route) throw new Error(`unexpected ${method} ${path}`);
      return respond(route);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const history = (
  messages: { id: string; role: string; content: string }[],
  generating = false,
) => ({
  status: 200,
  body: { messages, generating },
});

describe('<Chat/>', () => {
  it('opens the person’s session and streams the answer into the screen', async () => {
    const user = userEvent.setup();
    const turn = controlledStream();
    routes['GET chat/session'] = [{ status: 200, body: { session: null } }];
    routes['POST chat/sessions'] = [{ status: 201, body: { session: { id: 'sess_ana' } } }];
    routes['POST chat/sessions/sess_ana/messages'] = [turn.route];
    routes['GET chat/sessions/sess_ana/messages'] = [
      history([
        { id: 'doc_1', role: 'user', content: 'What next?' },
        { id: 'doc_2', role: 'assistant', content: 'Open your case. Then upload the form.' },
      ]),
    ];
    render(<Chat />);

    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
    await user.type(screen.getByLabelText('Message'), 'What next?{Enter}');

    expect(await screen.findByText('What next?')).toBeTruthy();
    turn.send('text', { text: 'Open your ca' });
    turn.send('text', { text: 'se.' });
    expect(await screen.findByText('Open your case.')).toBeTruthy();
    turn.send('text', { text: ' Then upload the form.' });
    expect(await screen.findByText('Open your case. Then upload the form.')).toBeTruthy();
    turn.send('done', { status: 'completed' });
    turn.close();

    expect(await screen.findByText('Open your case. Then upload the form.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET chat/session',
      'POST chat/sessions',
      'POST chat/sessions/sess_ana/messages',
      'GET chat/sessions/sess_ana/messages',
    ]);
    expect(requests[2]?.body).toMatchObject({ message: 'What next?' });
  });

  it('keeps the answer on screen while the stored history does not hold it yet', async () => {
    const user = userEvent.setup();
    routes['GET chat/session'] = [{ status: 200, body: { session: { id: 'sess_ana' } } }];
    routes['GET chat/sessions/sess_ana/messages'] = [
      history([]),
      history([{ id: 'doc_1', role: 'user', content: 'What next?' }]),
    ];
    routes['POST chat/sessions/sess_ana/messages'] = [
      finished(frame('text', { text: 'Open your case.' }), frame('done', { status: 'completed' })),
    ];
    const Content = (props: { message: ChatMessage; streaming?: boolean }) => (
      <span>{`${props.message.content}${props.streaming ? ' (streaming)' : ''}`}</span>
    );
    render(<Chat MessageContent={Content} />);

    await screen.findByText('Ask anything to start.');
    await user.type(screen.getByLabelText('Message'), 'What next?{Enter}');

    expect(await screen.findByText('Open your case.')).toBeTruthy();
    expect(screen.getByText('What next?')).toBeTruthy();
  });

  it('tells MessageContent the answer is streaming until the turn ends', async () => {
    const user = userEvent.setup();
    const turn = controlledStream();
    routes['GET chat/session'] = [{ status: 200, body: { session: null } }];
    routes['POST chat/sessions'] = [{ status: 201, body: { session: { id: 'sess_ana' } } }];
    routes['POST chat/sessions/sess_ana/messages'] = [turn.route];
    routes['GET chat/sessions/sess_ana/messages'] = [
      history([
        { id: 'doc_1', role: 'user', content: 'What next?' },
        { id: 'doc_2', role: 'assistant', content: 'Done.' },
      ]),
    ];
    const Content = (props: { message: ChatMessage; streaming?: boolean }) => (
      <span>{`${props.message.content}${props.streaming ? ' (streaming)' : ''}`}</span>
    );
    render(<Chat MessageContent={Content} />);
    await screen.findByText('Ask anything to start.');
    await user.type(screen.getByLabelText('Message'), 'What next?{Enter}');
    expect(await screen.findByText('What next?')).toBeTruthy();
    turn.send('text', { text: 'Done.' });
    expect(await screen.findByText('Done. (streaming)')).toBeTruthy();
    turn.send('done', { status: 'completed' });
    turn.close();
    expect(await screen.findByText('Done.')).toBeTruthy();
    expect(screen.queryByText('Done. (streaming)')).toBeNull();
  });

  it('resumes the open session with its history', async () => {
    routes['GET chat/session'] = [{ status: 200, body: { session: { id: 'sess_ana' } } }];
    routes['GET chat/sessions/sess_ana/messages'] = [
      history([
        { id: 'doc_1', role: 'user', content: 'Hi' },
        { id: 'doc_2', role: 'assistant', content: 'Hello, Ana.' },
      ]),
    ];
    render(<Chat />);
    expect(await screen.findByText('Hello, Ana.')).toBeTruthy();
    expect(screen.getByText('Hi')).toBeTruthy();
  });

  it('opens a new session for a new conversation', async () => {
    const user = userEvent.setup();
    routes['GET chat/session'] = [{ status: 200, body: { session: { id: 'sess_ana' } } }];
    routes['GET chat/sessions/sess_ana/messages'] = [
      history([{ id: 'doc_1', role: 'user', content: 'Hi' }]),
    ];
    routes['POST chat/sessions'] = [{ status: 201, body: { session: { id: 'sess_new' } } }];
    routes['POST chat/sessions/sess_new/messages'] = [
      finished(frame('done', { status: 'completed' })),
    ];
    routes['GET chat/sessions/sess_new/messages'] = [
      history([{ id: 'doc_9', role: 'user', content: 'Fresh start' }]),
    ];
    render(<Chat />);
    expect(await screen.findByText('Hi')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
    await user.type(screen.getByLabelText('Message'), 'Fresh start');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Fresh start')).toBeTruthy();
    expect(requests.map((r) => `${r.method} ${r.path}`)).toContain(
      'POST chat/sessions/sess_new/messages',
    );
  });

  it('shows the error that ended a turn', async () => {
    const user = userEvent.setup();
    routes['GET chat/session'] = [{ status: 200, body: { session: { id: 'sess_ana' } } }];
    routes['GET chat/sessions/sess_ana/messages'] = [
      history([]),
      history([{ id: 'doc_1', role: 'user', content: 'Hi' }]),
    ];
    routes['POST chat/sessions/sess_ana/messages'] = [
      finished(frame('error', { error: { code: 'STREAM_INTERRUPTED', message: 'stopped' } })),
    ];
    render(<Chat />);
    await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The answer stopped before it finished. Try again.',
    );
  });

  it('asks a person who is not signed in to sign in', async () => {
    routes['GET chat/session'] = [
      { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Sign in first.' } } },
    ];
    render(<Chat />);
    expect((await screen.findByRole('alert')).textContent).toBe('Sign in to chat.');
  });

  it('says a session that is not the person’s is not available', async () => {
    const user = userEvent.setup();
    routes['GET chat/session'] = [{ status: 200, body: { session: { id: 'sess_ana' } } }];
    routes['GET chat/sessions/sess_ana/messages'] = [history([]), history([])];
    routes['POST chat/sessions/sess_ana/messages'] = [
      { status: 404, body: { error: { code: 'RESOURCE_NOT_FOUND', message: 'Not found.' } } },
    ];
    render(<Chat />);
    await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This conversation is not available. Start a new one.',
    );
    await waitFor(() => expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Hi'));
  });
});

describe('after the stream of a turn is cut', () => {
  const HISTORY = 'GET chat/sessions/sess_ana/messages';
  const SEND = 'POST chat/sessions/sess_ana/messages';
  const asked = { id: 'doc_1', role: 'user', content: 'What next?' };
  const answer = { id: 'doc_2', role: 'assistant', content: 'Open your case. Then rest.' };
  const lost = (): Response => {
    throw new TypeError('Failed to fetch');
  };
  const times = <T,>(count: number, item: T): T[] => Array.from({ length: count }, () => item);
  const reads = () => requests.filter((r) => `${r.method} ${r.path}` === HISTORY).length;
  const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    routes['GET chat/session'] = [{ status: 200, body: { session: { id: 'sess_ana' } } }];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const ask = async () => {
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTimeAsync(ms) });
    const view = render(<Chat />);
    await user.type(await screen.findByLabelText('Message'), 'What next?{Enter}');
    return view;
  };

  it('shows the stored answer once naturali has it', async () => {
    const turn = controlledStream();
    routes[SEND] = [turn.route];
    routes[HISTORY] = [
      history([]),
      history([asked], true),
      history([asked], true),
      history([asked, answer]),
    ];
    await ask();
    turn.send('text', { text: 'Open your ca' });
    expect(await screen.findByText('Open your ca')).toBeTruthy();
    turn.cut();
    await later(500);
    expect(screen.getByText('Open your ca')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await later(10_000);

    expect(screen.getByText('Open your case. Then rest.')).toBeTruthy();
    expect(screen.queryByText('Open your ca')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('');
    await later(60_000);
    expect(reads()).toBe(4);
  });

  it.each<[string, Route]>([
    [
      'the handler lost naturali',
      finished(
        frame('text', { text: 'Open' }),
        frame('error', { error: { code: 'STREAM_INTERRUPTED', message: 'stopped' } }),
      ),
    ],
    [
      'naturali closed a stream whose turn still runs',
      finished(frame('text', { text: 'Open' }), frame('done', { status: 'running' })),
    ],
    ['a proxy closed the body', finished(frame('text', { text: 'Open' }))],
    ['the connection dropped before the response', lost],
    ['a gateway timed out', { status: 504 }],
    [
      'the handler could not reach naturali',
      { status: 502, body: { error: { code: 'UPSTREAM_UNAVAILABLE', message: 'unreachable' } } },
    ],
  ])('shows the stored answer when %s', async (_, route) => {
    routes[SEND] = [route];
    routes[HISTORY] = [history([]), history([asked], true), history([asked, answer])];
    await ask();
    await later(5_000);
    expect(screen.getByText('Open your case. Then rest.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps reading while the connection is still down', async () => {
    const turn = controlledStream();
    routes[SEND] = [turn.route];
    routes[HISTORY] = [history([]), ...times(6, lost), history([asked, answer])];
    await ask();
    turn.send('text', { text: 'Open' });
    await screen.findByText('Open');
    turn.cut();
    await later(60_000);
    expect(screen.getByText('Open your case. Then rest.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the error once naturali runs no turn and holds no answer', async () => {
    const turn = controlledStream();
    routes[SEND] = [turn.route];
    routes[HISTORY] = [history([]), history([asked], true), history([asked])];
    await ask();
    turn.send('text', { text: 'Open' });
    await screen.findByText('Open');
    turn.cut();
    await later(5_000);
    expect(screen.getByRole('alert').textContent).toBe(
      'The answer stopped before it finished. Try again.',
    );
    expect(reads()).toBe(3);
  });

  it('shows at once the error naturali ended the turn with', async () => {
    routes[SEND] = [
      finished(frame('error', { error: { code: 'GENERATION_FAILED', message: 'failed' } })),
    ];
    routes[HISTORY] = [history([]), history([asked])];
    await ask();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The expert could not answer. Try again.',
    );
    expect(reads()).toBe(2);
  });

  it('does not take an earlier answer for this one', async () => {
    const earlier = [
      { id: 'doc_a', role: 'user', content: 'What next?' },
      { id: 'doc_b', role: 'assistant', content: 'Wait.' },
    ];
    routes[SEND] = [lost];
    routes[HISTORY] = times(20, history(earlier));
    await ask();
    await later(30_000);
    expect(screen.getByRole('alert').textContent).toContain('could not reach the server');
    expect(reads()).toBeLessThan(8);
  });

  it('stops reading at a refusal', async () => {
    const turn = controlledStream();
    routes[SEND] = [turn.route];
    routes[HISTORY] = [
      history([]),
      { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Sign in first.' } } },
    ];
    await ask();
    turn.cut();
    await later(30_000);
    expect(screen.getByRole('alert').textContent).toBe('Sign in to chat.');
    expect(reads()).toBe(2);
  });

  it('gives up on a turn that never ends', async () => {
    const turn = controlledStream();
    routes[SEND] = [turn.route];
    routes[HISTORY] = [history([]), ...times(200, history([asked], true))];
    await ask();
    turn.cut();
    await later(15 * 60_000);
    expect(screen.getByRole('alert')).toBeTruthy();
    const read = reads();
    expect(read).toBeLessThan(80);
    await later(5 * 60_000);
    expect(reads()).toBe(read);
  });

  it('stops reading when the chat unmounts', async () => {
    const turn = controlledStream();
    routes[SEND] = [turn.route];
    routes[HISTORY] = [history([]), ...times(50, history([asked], true))];
    const { unmount } = await ask();
    turn.cut();
    await later(2_000);
    const read = reads();
    expect(read).toBeGreaterThan(1);
    unmount();
    await later(60_000);
    expect(reads()).toBe(read);
  });

  it('reads nothing when the stream is cut after the chat unmounted', async () => {
    const turn = controlledStream();
    routes[SEND] = [turn.route];
    routes[HISTORY] = [history([])];
    const { unmount } = await ask();
    unmount();
    turn.cut();
    await later(30_000);
    expect(reads()).toBe(1);
  });

  it('stops reading when the view moves to another session', async () => {
    const turn = controlledStream();
    routes[HISTORY] = [history([]), ...times(50, history([asked], true))];
    routes['GET chat/sessions/sess_2/messages'] = [history([])];
    routes[SEND] = [turn.route];
    const ended = vi.fn();
    const { result, rerender } = renderHook(
      (props: { sessionId: string }) => useChat({ ...props, onTurnEnded: ended }),
      { initialProps: { sessionId: 'sess_ana' } },
    );
    await later(10);
    let sent: Promise<boolean> | undefined;
    act(() => {
      sent = result.current.send('What next?');
    });
    await later(10);
    turn.cut();
    await later(2_000);
    expect(result.current.pending).toBe(true);
    rerender({ sessionId: 'sess_2' });
    await later(10);
    const made = requests.length;
    await later(60_000);
    expect(requests).toHaveLength(made);
    expect(result.current).toMatchObject({
      sessionId: 'sess_2',
      messages: [],
      pending: false,
      error: null,
    });
    expect(ended).toHaveBeenCalledWith('sess_ana');
    expect(await sent).toBe(true);
  });

  it('leaves alone a new conversation opened meanwhile', async () => {
    const turn = controlledStream();
    routes[HISTORY] = [history([]), ...times(50, history([asked], true))];
    routes[SEND] = [turn.route];
    routes['POST chat/sessions'] = [{ status: 201, body: { session: { id: 'sess_2' } } }];
    const { result } = renderHook(() => useChat());
    await later(10);
    act(() => void result.current.send('What next?'));
    await later(10);
    turn.send('text', { text: 'Open' });
    await later(10);
    turn.cut();
    await later(2_000);
    act(() => void result.current.newConversation());
    await later(10);
    const made = requests.length;
    await later(60_000);
    expect(requests).toHaveLength(made);
    expect(result.current).toMatchObject({
      sessionId: 'sess_2',
      messages: [],
      reply: null,
      error: null,
    });
  });
});

describe('a conversation opened while a turn runs', () => {
  const HISTORY = 'GET chat/sessions/sess_ana/messages';
  const before = [
    { id: 'doc_a', role: 'user', content: 'Hi' },
    { id: 'doc_b', role: 'assistant', content: 'Hello, Ana.' },
  ];
  const asked = [...before, { id: 'doc_1', role: 'user', content: 'What next?' }];
  const answered = [...asked, { id: 'doc_2', role: 'assistant', content: 'Open your case.' }];
  const running = () => Array.from({ length: 200 }, () => history(asked, true));
  const reads = () => requests.filter((r) => `${r.method} ${r.path}` === HISTORY).length;
  const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    routes['GET chat/session'] = [
      { status: 200, body: { session: { id: 'sess_ana' } } },
      { status: 200, body: { session: { id: 'sess_ana' } } },
    ];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const openChat = (sessionId?: string) => {
    const calls: string[] = [];
    const view = renderHook(
      (props: { sessionId?: string }) =>
        useChat({
          ...props,
          onTurnStarted: (id) => calls.push(`started ${id}`),
          onTurnResumed: (id) => calls.push(`resumed ${id}`),
          onTurnEnded: (id) => calls.push(`ended ${id}`),
        }),
      { initialProps: sessionId ? { sessionId } : {} },
    );
    return { ...view, calls };
  };

  it.each([
    ['the latest session', undefined],
    ['a given session', 'sess_ana'],
  ])('waits for the answer in %s, not for an earlier one', async (_, sessionId) => {
    routes[HISTORY] = [history(asked, true), history(asked, true), history(answered)];
    const { result, calls } = openChat(sessionId);
    await later(10);
    expect(result.current).toMatchObject({
      status: 'ready',
      pending: true,
      reply: '',
      messages: asked,
      error: null,
    });
    expect(calls).toEqual(['resumed sess_ana']);
    await later(5_000);
    expect(result.current).toMatchObject({
      pending: false,
      reply: null,
      messages: answered,
      error: null,
    });
    expect(calls).toEqual(['resumed sess_ana', 'ended sess_ana']);
    await later(60_000);
    expect(reads()).toBe(3);
  });

  it('shows the turn as running on the screen', async () => {
    routes[HISTORY] = [history(asked, true), history(answered)];
    render(<Chat />);
    expect(await screen.findByText('Thinking…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sending…' })).toHaveProperty('disabled', true);
    await later(5_000);
    expect(screen.getByText('Open your case.')).toBeTruthy();
    expect(screen.queryByText('Thinking…')).toBeNull();
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: ' ' } });
    expect(send).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Hi' } });
    expect(send).toHaveProperty('disabled', false);
  });

  it('ends with an error when the turn leaves no answer', async () => {
    routes[HISTORY] = [history(asked, true), history(asked)];
    const { result, calls } = openChat();
    await later(5_000);
    expect(result.current).toMatchObject({
      pending: false,
      reply: null,
      messages: asked,
      error: { code: 'STREAM_INTERRUPTED' },
    });
    expect(calls).toEqual(['resumed sess_ana', 'ended sess_ana']);
  });

  it('shows no error when the history it opened with already held the answer', async () => {
    routes[HISTORY] = [history(answered, true), history(answered)];
    const { result } = openChat();
    await later(5_000);
    expect(result.current).toMatchObject({ pending: false, messages: answered, error: null });
  });

  it('ends at a refusal, with its error', async () => {
    routes[HISTORY] = [
      history(asked, true),
      { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Sign in first.' } } },
    ];
    const { result } = openChat();
    await later(60_000);
    expect(result.current).toMatchObject({ pending: false, error: { code: 'UNAUTHENTICATED' } });
    expect(reads()).toBe(2);
  });

  it('reads once when the handler says nothing of a turn', async () => {
    routes[HISTORY] = [{ status: 200, body: { messages: asked } }];
    const { result, calls } = openChat();
    await later(60_000);
    expect(result.current).toMatchObject({ pending: false, reply: null, error: null });
    expect(reads()).toBe(1);
    expect(calls).toEqual([]);
  });

  it('sends nothing meanwhile', async () => {
    routes[HISTORY] = running();
    const { result } = openChat();
    await later(10);
    expect(await result.current.send('And then?')).toBe(false);
    expect(requests.some((r) => r.method === 'POST')).toBe(false);
    expect(result.current.pending).toBe(true);
  });

  it('stops reading when the view moves to another session', async () => {
    routes[HISTORY] = running();
    routes['GET chat/sessions/sess_2/messages'] = [history([])];
    const { result, rerender, calls } = openChat('sess_ana');
    await later(2_000);
    expect(result.current.pending).toBe(true);
    rerender({ sessionId: 'sess_2' });
    await later(10);
    const read = reads();
    await later(60_000);
    expect(reads()).toBe(read);
    expect(result.current).toMatchObject({ pending: false, messages: [], error: null });
    expect(calls).toEqual(['resumed sess_ana', 'ended sess_ana']);
  });

  it('stops reading when it unmounts', async () => {
    routes[HISTORY] = running();
    const { result, unmount } = openChat();
    await later(2_000);
    expect(result.current.pending).toBe(true);
    unmount();
    const read = reads();
    await later(60_000);
    expect(reads()).toBe(read);
  });

  it('waits once under StrictMode', async () => {
    routes[HISTORY] = [history(asked, true), history(asked, true), history(answered)];
    const { result } = renderHook(() => useChat({ sessionId: 'sess_ana' }), {
      wrapper: StrictMode,
    });
    await later(10);
    expect(result.current.pending).toBe(true);
    await later(5_000);
    expect(result.current).toMatchObject({ pending: false, messages: answered, error: null });
    expect(reads()).toBe(3);
  });

  it('keeps waiting when a send left behind loses its stream', async () => {
    const turn = controlledStream();
    routes[HISTORY] = [history(before), history(asked, true), history(asked, true), history(answered)];
    routes['GET chat/sessions/sess_2/messages'] = [history([])];
    routes['POST chat/sessions/sess_ana/messages'] = [turn.route];
    const { result, rerender } = openChat('sess_ana');
    await later(10);
    act(() => void result.current.send('What next?'));
    await later(10);
    rerender({ sessionId: 'sess_2' });
    await later(10);
    rerender({ sessionId: 'sess_ana' });
    await later(10);
    expect(result.current.pending).toBe(true);
    turn.cut();
    await later(100);
    expect(result.current.pending).toBe(true);
    await later(5_000);
    expect(result.current).toMatchObject({ pending: false, messages: answered, error: null });
  });
});
