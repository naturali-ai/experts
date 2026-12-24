// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, type ChatMessage } from '../src/react/index.js';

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

const history = (messages: { id: string; role: string; content: string }[]) => ({
  status: 200,
  body: { messages },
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
    expect(requests[2]?.body).toEqual({ message: 'What next?' });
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
