// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chat, Credits, ExpertsApp, ExpertsProvider } from '../src/react/index.js';

type Route = { status: number; body?: unknown } | (() => Response);

let routes: Record<string, Route[]>;
let requests: string[];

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

const signedIn = { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } };
const noSessions = { status: 200, body: { sessions: [], next_cursor: null } };
const credits = (balance: string, min = '0.00') => ({
  status: 200,
  body: { credits: { balance, min_balance: min, frozen: false } },
});
const unpayable = {
  status: 402,
  body: { error: { code: 'ACTOR_SPEND_UNPAYABLE', message: 'The actor cannot pay.' } },
};
const BUY = 'https://app.example.com/billing';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  requests = [];
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = input.replace('/api/experts/', '');
      requests.push(`${method} ${path}`);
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

describe('<Credits/>', () => {
  it('shows the active actor’s balance in the locale and the app’s buy link', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['GET credits'] = [credits('1234.50')];
    render(<ExpertsApp buyCreditsUrl={BUY} />);

    expect(await screen.findByText('1,234.50 credits')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Buy credits' }).getAttribute('href')).toBe(BUY);
  });

  it('shows nothing when the handler serves no credits', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['GET credits'] = [
      { status: 404, body: { error: { code: 'NOT_FOUND', message: 'No such route.' } } },
    ];
    const { container } = render(<ExpertsApp buyCreditsUrl={BUY} />);

    await screen.findByText('No conversations yet.');
    await waitFor(() => expect(requests).toContain('GET credits'));
    expect(container.querySelector('.experts-credits')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Buy credits' })).toBeNull();
  });

  it('says the actor has no credits when it reaches no account', async () => {
    routes['GET session'] = [signedIn];
    routes['GET credits'] = [{ status: 200, body: { credits: null } }];
    render(
      <ExpertsProvider>
        <Credits buyUrl={BUY} />
      </ExpertsProvider>,
    );

    expect(await screen.findByText('No credits')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Buy credits' }).getAttribute('href')).toBe(BUY);
  });

  it('reads the balance again after each turn', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET credits'] = [credits('10.00'), credits('8.80')];
    routes['GET chat/sessions'] = [noSessions];
    routes['POST chat/sessions'] = [
      { status: 201, body: { session: { id: 'sess_ana', name: 'Hi', status: 'open' } } },
    ];
    routes['POST chat/sessions/sess_ana/messages'] = [
      streamed(['text', { text: 'Hello.' }], ['done', { status: 'completed' }]),
    ];
    routes['GET chat/sessions/sess_ana/messages'] = [
      { status: 200, body: { messages: [{ id: 'doc_1', role: 'assistant', content: 'Hello.' }] } },
    ];
    render(
      <ExpertsProvider sessionId={null} onSelectSession={() => undefined}>
        <Credits />
        <Chat />
      </ExpertsProvider>,
    );

    expect(await screen.findByText('10.00 credits')).toBeTruthy();
    await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
    expect(await screen.findByText('8.80 credits')).toBeTruthy();
  });

  it('takes its texts from the catalog and its props', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['GET credits'] = [credits('3.00')];
    render(
      <ExpertsApp
        initialLocale="pt-BR"
        messages={{ 'pt-BR': { 'experts.credits.buy': 'Recarregar' } }}
        buyCreditsUrl={BUY}
      />,
    );

    expect(await screen.findByText('3,00 créditos')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Recarregar' })).toBeTruthy();
  });
});

describe('the out-of-credits refusal', () => {
  it('says the person is out of credits, with the buy link the chat is given', async () => {
    const user = userEvent.setup();
    routes['GET chat/session'] = [{ status: 200, body: { session: { id: 'sess_ana', status: 'open' } } }];
    routes['GET chat/sessions/sess_ana/messages'] = [
      { status: 200, body: { messages: [] } },
      { status: 200, body: { messages: [] } },
    ];
    routes['POST chat/sessions/sess_ana/messages'] = [unpayable];
    render(<Chat buyCreditsUrl={BUY} />);

    await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('You are out of credits.');
    expect(screen.getByRole('link', { name: 'Buy credits' }).getAttribute('href')).toBe(BUY);
  });

  it('says it without a link when the app gives none', async () => {
    const user = userEvent.setup();
    routes['GET chat/session'] = [{ status: 200, body: { session: { id: 'sess_ana', status: 'open' } } }];
    routes['GET chat/sessions/sess_ana/messages'] = [
      { status: 200, body: { messages: [] } },
      { status: 200, body: { messages: [] } },
    ];
    routes['POST chat/sessions/sess_ana/messages'] = [unpayable];
    render(<Chat />);

    await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe('You are out of credits.');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('takes the buy link from <ExpertsApp/> inside the app', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/?session=sess_ana');
    routes['GET session'] = [signedIn];
    routes['GET credits'] = [credits('0.00'), credits('0.00')];
    routes['GET chat/sessions'] = [
      {
        status: 200,
        body: {
          sessions: [{ id: 'sess_ana', name: 'Hi', status: 'open', created_at: null, last_activity_at: null }],
          next_cursor: null,
        },
      },
    ];
    routes['GET chat/sessions/sess_ana/messages'] = [
      { status: 200, body: { messages: [] } },
      { status: 200, body: { messages: [] } },
    ];
    routes['POST chat/sessions/sess_ana/messages'] = [unpayable];
    render(<ExpertsApp buyCreditsUrl={BUY} />);

    await user.type(await screen.findByLabelText('Message'), 'Hi{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('You are out of credits.');
    expect(alert.querySelector('a')?.getAttribute('href')).toBe(BUY);
  });
});
