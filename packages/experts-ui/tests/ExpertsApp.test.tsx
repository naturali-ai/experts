// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, ExpertsApp, SessionList } from '../src/components/index.js';
import { ExpertsProvider, useExperts } from '../src/react/index.js';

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

const streamed = (...frames: [string, unknown][]) => () =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const [event, data] of frames) {
          controller.enqueue(
            new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        }
        controller.close();
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
  );

const session = (id: string, name: string | null) => ({
  id,
  name,
  status: 'open',
  created_at: '2026-12-10T10:00:00.000Z',
  last_activity_at: null,
});

const history = (messages: { id: string; role: string; content: string }[]) => ({
  status: 200,
  body: { messages },
});

const signedIn = { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } };

beforeEach(() => {
  window.history.replaceState(null, '', '/');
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

const called = () => requests.map((request) => `${request.method} ${request.path}`);

describe('<ExpertsApp/>', () => {
  it('signs a person in on its own page, then shows their sessions', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [{ status: 200, body: { actor: null } }];
    routes['POST sign-in/code'] = [{ status: 204 }];
    routes['POST sign-in/verify'] = [signedIn];
    routes['GET chat/sessions'] = [
      { status: 200, body: { sessions: [session('sess_1', 'Overtime')], next_cursor: null } },
    ];
    render(<ExpertsApp />);

    expect(await screen.findByText('Talk to the expert.')).toBeTruthy();
    await user.type(screen.getByLabelText('Email'), 'ana@example.com{Enter}');
    await user.type(await screen.findByLabelText('Code'), '482913{Enter}');

    expect(await screen.findByRole('button', { name: /Overtime/ })).toBeTruthy();
    expect(screen.getByText('Ask anything to start.')).toBeTruthy();
    expect(screen.getAllByText('ana@example.com').length).toBeGreaterThan(0);
    expect(screen.queryByText('Talk to the expert.')).toBeNull();
  });

  it('opens a session from the list, keeps it in the URL and shows its details', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      {
        status: 200,
        body: { sessions: [session('sess_1', 'Overtime'), session('sess_2', null)], next_cursor: null },
      },
    ];
    routes['GET chat/sessions/sess_1/messages'] = [
      history([{ id: 'doc_1', role: 'assistant', content: 'Your **overtime** case.' }]),
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: /Overtime/ }));
    expect(await screen.findByText('overtime')).toBeTruthy();
    expect(screen.getByText('overtime').tagName).toBe('STRONG');
    expect(window.location.search).toBe('?session=sess_1');
    expect(screen.getByRole('button', { name: /Overtime/ }).getAttribute('aria-current')).toBe(
      'page',
    );
    const tools = screen.getByRole('region', { name: 'Session' });
    expect(within(tools).getByText('Overtime')).toBeTruthy();
    expect(within(tools).getByText('Open')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Conversation of/ })).toBeTruthy();
  });

  it('resumes the session the URL names', async () => {
    window.history.replaceState(null, '', '/?session=sess_2');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      { status: 200, body: { sessions: [session('sess_2', 'Notice')], next_cursor: null } },
    ];
    routes['GET chat/sessions/sess_2/messages'] = [
      history([{ id: 'doc_1', role: 'user', content: 'Was the notice right?' }]),
    ];
    render(<ExpertsApp />);
    expect(await screen.findByText('Was the notice right?')).toBeTruthy();
    // The chat's title and the session panel's.
    expect(screen.getAllByRole('heading', { name: 'Notice' })).toHaveLength(2);
  });

  it('opens a session named by the first message and selects it without reloading it', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      { status: 200, body: { sessions: [], next_cursor: null } },
      {
        status: 200,
        body: { sessions: [session('sess_new', 'My client quit')], next_cursor: null },
      },
    ];
    routes['POST chat/sessions'] = [
      { status: 201, body: { session: session('sess_new', 'My client quit') } },
    ];
    routes['POST chat/sessions/sess_new/messages'] = [
      streamed(['text', { text: 'Since when?' }], ['done', { status: 'completed' }]),
    ];
    routes['GET chat/sessions/sess_new/messages'] = [
      history([
        { id: 'doc_1', role: 'user', content: 'My client quit' },
        { id: 'doc_2', role: 'assistant', content: 'Since when?' },
      ]),
    ];
    render(<ExpertsApp />);

    expect(await screen.findByText('No conversations yet.')).toBeTruthy();
    await user.type(screen.getByLabelText('Message'), 'My client quit{Enter}');

    expect(await screen.findByText('Since when?')).toBeTruthy();
    expect(await screen.findByRole('button', { name: /My client quit/ })).toBeTruthy();
    expect(window.location.search).toBe('?session=sess_new');
    await waitFor(() => expect(routes['GET chat/sessions']).toHaveLength(0));
    expect(requests.find((r) => r.path === 'chat/sessions' && r.method === 'POST')?.body).toEqual({
      name: 'My client quit',
    });
    expect(called().filter((call) => call === 'GET chat/sessions/sess_new/messages')).toHaveLength(1);
  });

  it('starts a new conversation from the sidebar', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/?session=sess_1');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      { status: 200, body: { sessions: [session('sess_1', 'Overtime')], next_cursor: null } },
    ];
    routes['GET chat/sessions/sess_1/messages'] = [
      history([{ id: 'doc_1', role: 'user', content: 'Hi' }]),
    ];
    render(<ExpertsApp />);
    expect(await screen.findByText('Hi')).toBeTruthy();

    await user.click(screen.getAllByRole('button', { name: 'New conversation' })[0]!);
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('filters the sessions by the search', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      {
        status: 200,
        body: {
          sessions: [session('sess_1', 'Overtime'), session('sess_2', 'Notice period')],
          next_cursor: null,
        },
      },
    ];
    render(<ExpertsApp />);
    await screen.findByRole('button', { name: /Overtime/ });

    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'notice');
    expect(screen.queryByRole('button', { name: /Overtime/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Notice period/ })).toBeTruthy();

    await user.type(screen.getByRole('searchbox', { name: 'Search' }), ' x');
    expect(screen.getByText('No conversation matches.')).toBeTruthy();
  });

  it('loads more sessions page by page', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      { status: 200, body: { sessions: [session('sess_1', 'First')], next_cursor: 'cur_2' } },
    ];
    routes['GET chat/sessions?cursor=cur_2'] = [
      { status: 200, body: { sessions: [session('sess_2', 'Second')], next_cursor: null } },
    ];
    render(<ExpertsApp />);
    await user.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByRole('button', { name: /Second/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /First/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('signs out from the account menu', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    routes['POST sign-out'] = [{ status: 204 }];
    render(<ExpertsApp />);
    await screen.findByText('No conversations yet.');

    await user.click(screen.getByRole('menuitem', { name: 'Sign out', hidden: true }));
    expect(await screen.findByText('Talk to the expert.')).toBeTruthy();
  });

  it('takes strings by part and replaces or removes parts', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    const Ficha = () => <aside aria-label="Ficha">{useExperts().sessionId ?? 'nenhum'}</aside>;
    const { unmount } = render(
      <ExpertsApp
        messages={{ shell: { newSession: 'Novo caso', brand: 'Labrora' }, chat: { empty: 'Conte o caso.' } }}
        components={{ SessionTools: Ficha }}
      />,
    );
    expect(await screen.findByText('Conte o caso.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Novo caso' })).toBeTruthy();
    expect(screen.getAllByText('Labrora').length).toBeGreaterThan(0);
    expect(screen.getByRole('complementary', { name: 'Ficha' }).textContent).toBe('nenhum');
    unmount();

    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    const { container } = render(<ExpertsApp components={{ SessionTools: null }} />);
    await screen.findByText('Ask anything to start.');
    expect(container.querySelector('.experts-shell__right')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open the session panel' })).toBeNull();
  });
});

describe('<ExpertsProvider/> with its own routing', () => {
  it('asks the app to select the session the chat opened, and shows the one it is given', async () => {
    const user = userEvent.setup();
    const selected: (string | null)[] = [];
    const Page = () => {
      const [sessionId, setSessionId] = useState<string | null>(null);
      return (
        <ExpertsProvider
          sessionId={sessionId}
          onSelectSession={(id) => {
            selected.push(id);
            setSessionId(id);
          }}
        >
          <SessionList />
          <Chat />
        </ExpertsProvider>
      );
    };
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      { status: 200, body: { sessions: [], next_cursor: null } },
      { status: 200, body: { sessions: [session('sess_new', 'Hi')], next_cursor: null } },
    ];
    routes['POST chat/sessions'] = [{ status: 201, body: { session: session('sess_new', 'Hi') } }];
    routes['POST chat/sessions/sess_new/messages'] = [
      streamed(['text', { text: 'Hello.' }], ['done', { status: 'completed' }]),
    ];
    routes['GET chat/sessions/sess_new/messages'] = [
      history([
        { id: 'doc_1', role: 'user', content: 'Hi' },
        { id: 'doc_2', role: 'assistant', content: 'Hello.' },
      ]),
    ];
    render(<Page />);

    await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
    expect(await screen.findByText('Hello.')).toBeTruthy();
    expect(selected).toEqual(['sess_new']);
    expect(window.location.search).toBe('');
  });
});
