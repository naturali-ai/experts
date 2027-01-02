// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Chat,
  ExpertsApp,
  ExpertsProvider,
  SessionList,
  useExperts,
  type ExpertsView,
  type ViewParams,
} from '../src/react/index.js';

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

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    await user.type(screen.getByLabelText('Email'), 'ana@example.com{Enter}');
    await user.type(await screen.findByLabelText('Code'), '482913{Enter}');

    expect(await screen.findByRole('button', { name: /Overtime/ })).toBeTruthy();
    expect(screen.getByText('Ask anything to start.')).toBeTruthy();
    expect(screen.getAllByText('ana@example.com').length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
  });

  it('shows sign-in, with no reload, once a call answers 401 and the session is gone', async () => {
    const onSignedOut = vi.fn();
    routes['GET session'] = [signedIn, { status: 200, body: { actor: null } }];
    routes['GET chat/sessions'] = [
      { status: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Sign in first.' } } },
    ];
    render(<ExpertsApp onSignedOut={onSignedOut} />);

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(called().filter((call) => call === 'GET session')).toHaveLength(2);
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });

  it('stays signed in when a 401 leaves the session in place', async () => {
    routes['GET session'] = [signedIn, signedIn];
    routes['GET chat/sessions'] = [
      { status: 401, body: { error: { code: 'ACTOR_TOKEN_INVALID', message: 'Refused.' } } },
      { status: 200, body: { sessions: [], next_cursor: null } },
    ];
    render(<ExpertsApp />);

    await waitFor(() => expect(called()).toContain('GET session'));
    await waitFor(() => expect(called().filter((call) => call === 'GET session')).toHaveLength(2));
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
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
    const tools = screen.getByRole('region', { name: 'Details' });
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
    expect(requests.find((r) => r.path === 'chat/sessions' && r.method === 'POST')?.body).toMatchObject({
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
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
  });

  it('takes messages by locale and id and replaces or removes parts', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    const Ficha = () => <aside aria-label="Ficha">{useExperts().sessionId ?? 'nenhum'}</aside>;
    const { unmount } = render(
      <ExpertsApp
        messages={{
          en: {
            'experts.shell.newSession': 'Novo caso',
            'experts.shell.brand': 'Labrora',
            'experts.chat.empty': 'Conte o caso.',
          },
        }}
        components={{ SessionDetails: Ficha }}
      />,
    );
    expect(await screen.findByText('Conte o caso.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Novo caso' })).toBeTruthy();
    expect(screen.getAllByText('Labrora').length).toBeGreaterThan(0);
    expect(screen.getByRole('complementary', { name: 'Ficha' }).textContent).toBe('nenhum');
    unmount();

    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    const { container } = render(<ExpertsApp components={{ SessionDetails: null }} />);
    await screen.findByText('Ask anything to start.');
    expect(container.querySelector('.experts-chat-page__details')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();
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

const playbooks = {
  status: 200,
  body: {
    playbooks: [
      {
        id: 'pbk_entry',
        name: 'onboarding',
        description: 'You and your business.',
        entry: true,
        per_actor: true,
        subject: null,
      },
      {
        id: 'pbk_month',
        name: 'monthly_result',
        description: 'One case per month.',
        entry: false,
        per_actor: false,
        subject: 'The month',
      },
    ],
  },
};

const caseSummary = (id: string, playbookId: string, subject: string) => ({
  id,
  playbook_id: playbookId,
  subject,
  created_at: '2026-12-10T10:00:00.000Z',
  updated_at: '2026-12-10T10:05:00.000Z',
});

const october = {
  id: 'pbk_case_oct',
  playbook_id: 'pbk_month',
  subject: '2026-10',
  created_at: '2026-12-10T10:00:00.000Z',
  updated_at: '2026-12-10T10:05:00.000Z',
  nodes: [
    {
      id: 'sales',
      title: 'Sales',
      kind: 'collect',
      state: 'done',
      final: false,
      missing: [],
      fields: [
        { name: 'revenue', title: 'Revenue', description: null, type: 'number', options: null, value: 30000 },
        {
          name: 'tax_regime',
          title: null,
          description: null,
          type: 'string',
          options: { simples_nacional: null, lucro_real: null },
          value: 'simples_nacional',
        },
        {
          name: 'channels',
          title: null,
          description: null,
          type: 'array',
          options: { store: 'Physical store', online: null },
          value: ['store', 'online'],
        },
        { name: 'brand', title: null, description: null, type: 'string', options: null, value: 'acme_store' },
        { name: 'has_system', title: null, description: null, type: 'boolean', options: null, value: false },
      ],
      output: null,
      presentation: null,
      upstream: null,
    },
    {
      id: 'costs',
      title: 'Costs',
      kind: 'collect',
      state: 'blocked',
      final: false,
      missing: ['freight'],
      fields: [
        { name: 'freight', title: 'Freight', description: null, type: 'number', options: null, value: null },
      ],
      output: null,
      presentation: null,
      upstream: null,
    },
    {
      id: 'result',
      title: 'Result',
      kind: 'execute',
      state: 'done',
      final: true,
      missing: [],
      fields: [],
      output: {},
      presentation: {
        summary: { label: 'Net', value: 3800, format: 'currency', currency: 'USD' },
        rows: [{ label: 'Revenue', value: 30000, format: 'currency', currency: 'USD', emphasis: true, deduction: false }],
        indicators: [{ label: 'Margin', value: 12.5, format: 'percent' }],
      },
      upstream: null,
    },
  ],
};

const field = (overrides: Record<string, unknown>) => ({
  name: 'revenue',
  title: 'Revenue',
  description: null,
  type: 'number',
  options: null,
  minimum: 0,
  maximum: null,
  pattern: null,
  editable: true,
  value: 30000,
  revision: 1,
  ...overrides,
});

const answerable = (nodes: Record<string, unknown>[]) => ({ ...october, nodes });

const salesNode = (fields: Record<string, unknown>[]) => ({
  id: 'sales',
  title: 'Sales',
  kind: 'collect',
  state: 'done',
  final: false,
  missing: [],
  fields,
  output: null,
  presentation: null,
  upstream: null,
});

describe('answering on the data page', () => {
  const openCase = (view: unknown) => {
    window.history.replaceState(null, '', '/data?playbook=pbk_month&case=pbk_case_oct');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    routes['GET data/playbooks'] = [playbooks];
    routes['GET data/playbooks/pbk_month/cases/pbk_case_oct'] = [{ status: 200, body: { case: view } }];
  };
  const posted = () => requests.filter((r) => r.method === 'POST').map((r) => ({ path: r.path, body: r.body }));

  it('edits an answer on the revision read and shows the case naturali answers', async () => {
    const user = userEvent.setup();
    openCase(answerable([salesNode([field({}), field({ name: 'month', title: 'Month', type: 'string', editable: false, value: '2026-10' })])]));
    routes['POST data/playbooks/pbk_month/cases/pbk_case_oct/inputs'] = [
      { status: 200, body: { case: answerable([salesNode([field({ value: 31000, revision: 5 })])]) } },
    ];
    render(<ExpertsApp />);

    expect(screen.queryByRole('button', { name: 'Edit Month' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Edit Revenue' }));
    const input = screen.getByLabelText('Revenue');
    await user.clear(input);
    await user.type(input, '31000{Enter}');

    expect(await screen.findByText('31,000')).toBeTruthy();
    expect(screen.queryByLabelText('Revenue')).toBeNull();
    expect(posted()).toEqual([
      {
        path: 'data/playbooks/pbk_month/cases/pbk_case_oct/inputs',
        body: { inputs: [{ node_id: 'sales', name: 'revenue', value: 31000, expected_revision: 1 }] },
      },
    ]);
  });

  it('reads the case again when the answer changed in a conversation', async () => {
    const user = userEvent.setup();
    openCase(answerable([salesNode([field({})])]));
    routes['GET data/playbooks/pbk_month/cases/pbk_case_oct']?.push({
      status: 200,
      body: { case: answerable([salesNode([field({ value: 32000, revision: 2 })])]) },
    });
    routes['POST data/playbooks/pbk_month/cases/pbk_case_oct/inputs'] = [
      { status: 409, body: { error: { code: 'PLAYBOOK_INPUT_CONFLICT', message: 'moved' } } },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: 'Edit Revenue' }));
    await user.clear(screen.getByLabelText('Revenue'));
    await user.type(screen.getByLabelText('Revenue'), '31000{Enter}');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'This answer changed in a conversation. Here is the one saved now.',
    );
    expect(await screen.findByText('32,000')).toBeTruthy();
  });

  it('answers a choice, several choices and a yes or no', async () => {
    const user = userEvent.setup();
    const view = answerable([
      salesNode([
        field({ name: 'regime', title: 'Regime', type: 'string', options: { simple: 'Simple', real: null }, value: null, revision: null, minimum: null }),
        field({ name: 'channels', title: 'Channels', type: 'array', options: { store: 'Physical store', online: null }, value: ['store'], revision: 2, minimum: null }),
        field({ name: 'has_system', title: 'Has a system', type: 'boolean', value: false, revision: 3, minimum: null }),
      ]),
    ]);
    openCase(view);
    const same = { status: 200, body: { case: view } };
    routes['POST data/playbooks/pbk_month/cases/pbk_case_oct/inputs'] = [same, same, same];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: 'Edit Regime' }));
    await user.selectOptions(screen.getByLabelText('Regime'), 'Real');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Edit Channels' }));
    await user.click(screen.getByRole('checkbox', { name: 'Online' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Edit Has a system' }));
    await user.click(screen.getByRole('radio', { name: 'Yes' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posted()).toHaveLength(3));

    expect(posted().map((write) => (write.body as { inputs: unknown[] }).inputs[0])).toEqual([
      { node_id: 'sales', name: 'regime', value: 'real', expected_revision: null },
      { node_id: 'sales', name: 'channels', value: ['store', 'online'], expected_revision: 2 },
      { node_id: 'sales', name: 'has_system', value: true, expected_revision: 3 },
    ]);
  });

  const review = {
    id: 'review',
    title: 'Review',
    kind: 'decision',
    state: 'ready',
    final: false,
    missing: [],
    fields: [field({ editable: false, revision: 3 })],
    output: null,
    presentation: null,
    upstream: null,
    decision_id: 'dcs_1',
    decision_expired: false,
  };
  const confirmPath = 'POST data/playbooks/pbk_month/cases/pbk_case_oct/nodes/review/confirmation';

  it('approves a decision node by its pending decision, and rejects one with a reason', async () => {
    const user = userEvent.setup();
    openCase(answerable([{ ...review, state: 'stale' }]));
    routes[confirmPath] = [
      { status: 409, body: { error: { code: 'DECISION_NOT_PENDING', message: 'no' } } },
      { status: 200, body: { case: answerable([{ ...review, state: 'rejected', decision_id: null }]) } },
    ];
    render(<ExpertsApp />);

    expect(await screen.findByText('Waiting for your approval')).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This approval is no longer open. Reload the page to see the step as it stands.',
    );
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await user.type(screen.getByLabelText('What is wrong?'), 'Revenue is wrong');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Rejected')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(posted().map((write) => write.body)).toEqual([
      { decision: 'approve', decision_id: 'dcs_1' },
      { decision: 'reject', reason: 'Revenue is wrong', decision_id: 'dcs_1' },
    ]);
  });

  it('tells the person to reload when the decision expired', async () => {
    const user = userEvent.setup();
    openCase(answerable([review]));
    routes[confirmPath] = [{ status: 409, body: { error: { code: 'DECISION_EXPIRED', message: 'no' } } }];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'This approval is no longer open. Reload the page to see the step as it stands.',
    );
  });

  it('offers no approval without a pending decision, and says when it expired', async () => {
    openCase(
      answerable([
        { ...review, id: 'expired', title: 'Expired', decision_id: null, decision_expired: true },
        { ...review, id: 'rejected', title: 'Rejected step', state: 'rejected', decision_id: 'dcs_2' },
      ]),
    );
    render(<ExpertsApp />);

    expect(
      await screen.findByText('This approval expired. Change a value to ask for a new one.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByText('Waiting for your approval')).toBeNull();
  });
});

describe('the data page', () => {
  it('lists each playbook’s cases and opens one, laid out node by node', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    routes['GET data/playbooks'] = [playbooks, playbooks];
    routes['GET data/playbooks/pbk_entry/cases'] = [
      { status: 200, body: { cases: [caseSummary('pbk_case_me', 'pbk_entry', 'actor_ana')], next_cursor: null } },
    ];
    routes['GET data/playbooks/pbk_month/cases'] = [
      {
        status: 200,
        body: {
          cases: [caseSummary('pbk_case_oct', 'pbk_month', '2026-10'), caseSummary('pbk_case_sep', 'pbk_month', '2026-09')],
          next_cursor: null,
        },
      },
    ];
    routes['GET data/playbooks/pbk_month/cases/pbk_case_oct'] = [{ status: 200, body: { case: october } }];
    render(
      <ExpertsApp messages={{ en: { 'experts.data.playbookTitles.onboarding': 'Your business' } }} />,
    );

    await user.click(await screen.findByRole('button', { name: 'Your data' }));
    expect(`${window.location.pathname}${window.location.search}`).toBe('/data');
    expect(await screen.findByRole('heading', { name: 'Your business' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Monthly result' })).toBeTruthy();
    expect(screen.queryByText('actor_ana')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Session' })).toBeNull();

    await user.click(await screen.findByRole('button', { name: /2026-10/ }));
    expect(`${window.location.pathname}${window.location.search}`).toBe('/data?playbook=pbk_month&case=pbk_case_oct');
    expect(await screen.findByRole('heading', { name: '2026-10' })).toBeTruthy();
    expect(screen.getByText('Revenue', { selector: 'dt' }).nextSibling?.textContent).toBe('30,000');
    expect(screen.getByText('Simples nacional')).toBeTruthy();
    expect(screen.getByText('Physical store, Online')).toBeTruthy();
    expect(screen.getByText('acme_store')).toBeTruthy();
    expect(screen.getByText('No')).toBeTruthy();
    expect(screen.getByText('Not answered yet')).toBeTruthy();
    expect(screen.getByText('Still needed: Freight')).toBeTruthy();
    expect(screen.getByText('$3,800.00')).toBeTruthy();
    expect(screen.getByText('12.5%')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(`${window.location.pathname}${window.location.search}`).toBe('/');
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
  });

  it('puts each page on the path the app gives it', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/app/my-data/?utm=mail');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      { status: 200, body: { sessions: [session('sess_1', 'Overtime')], next_cursor: null } },
    ];
    routes['GET data/playbooks'] = [playbooks];
    routes['GET chat/sessions/sess_1/messages'] = [history([])];
    render(<ExpertsApp paths={{ chat: '/app', data: '/app/my-data' }} />);

    expect(await screen.findByRole('heading', { name: 'Monthly result' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Your data' }).getAttribute('aria-current'),
    ).toBe('page');

    await user.click(screen.getByRole('button', { name: /Overtime/ }));
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      '/app?utm=mail&session=sess_1',
    );

    await user.click(screen.getByRole('button', { name: 'Your data' }));
    expect(`${window.location.pathname}${window.location.search}`).toBe('/app/my-data?utm=mail');
  });

  it('names where a case is, and goes back to all the data from it', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/data?playbook=pbk_month&case=pbk_case_oct');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    routes['GET data/playbooks'] = [playbooks, playbooks];
    routes['GET data/playbooks/pbk_month/cases/pbk_case_oct'] = [{ status: 200, body: { case: october } }];
    routes['GET data/playbooks/pbk_entry/cases'] = [{ status: 200, body: { cases: [], next_cursor: null } }];
    routes['GET data/playbooks/pbk_month/cases'] = [{ status: 200, body: { cases: [], next_cursor: null } }];
    render(<ExpertsApp />);

    expect(await screen.findByRole('heading', { level: 1, name: '2026-10' })).toBeTruthy();
    const trail = screen.getByRole('navigation', { name: 'Breadcrumbs' });
    expect(within(trail).getByText('2026-10').getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('Monthly result', { selector: '.experts-label' })).toBeTruthy();

    await user.click(within(trail).getByRole('button', { name: 'Your data' }));
    expect(`${window.location.pathname}${window.location.search}`).toBe('/data');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your data' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Breadcrumbs' })).toBeNull();
  });

  it('opens the case the URL names and says when the data cannot be read', async () => {
    window.history.replaceState(null, '', '/data?playbook=pbk_month&case=pbk_case_x');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    routes['GET data/playbooks'] = [playbooks];
    routes['GET data/playbooks/pbk_month/cases/pbk_case_x'] = [
      { status: 404, body: { error: { code: 'RESOURCE_NOT_FOUND', message: 'No such case.' } } },
    ];
    render(<ExpertsApp />);
    expect((await screen.findByRole('alert')).textContent).toBe('Your data could not be loaded.');
    expect(called()).toContain('GET data/playbooks/pbk_month/cases/pbk_case_x');
  });

  it('opens a case on the subject the person names and shows it', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/data');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    routes['GET data/playbooks'] = [playbooks, playbooks];
    routes['GET data/playbooks/pbk_entry/cases'] = [{ status: 200, body: { cases: [], next_cursor: null } }];
    routes['GET data/playbooks/pbk_month/cases'] = [{ status: 200, body: { cases: [], next_cursor: null } }];
    routes['POST data/playbooks/pbk_month/cases'] = [
      {
        status: 400,
        body: {
          error: { code: 'PLAYBOOK_CASE_UPSTREAM_INVALID', message: 'x', playbook_id: 'pbk_entry' },
        },
      },
      { status: 201, body: { case: caseSummary('pbk_case_oct', 'pbk_month', '2026-10') } },
    ];
    routes['GET data/playbooks/pbk_month/cases/pbk_case_oct'] = [{ status: 200, body: { case: october } }];
    render(<ExpertsApp messages={{ en: { 'experts.data.playbookTitles.onboarding': 'Your business' } }} />);

    const month = (await screen.findByRole('heading', { name: 'Monthly result' })).closest('section');
    if (!month) throw new Error('no section');
    await user.click(await within(month).findByRole('button', { name: 'New' }));
    await user.type(within(month).getByLabelText('The month'), ' 2026-10 {Enter}');
    expect((await within(month).findByRole('alert')).textContent).toBe('Start Your business first.');
    await user.click(within(month).getByRole('button', { name: 'Open' }));

    expect(await screen.findByRole('heading', { name: '2026-10' })).toBeTruthy();
    expect(`${window.location.pathname}${window.location.search}`).toBe('/data?playbook=pbk_month&case=pbk_case_oct');
    expect(requests.filter((r) => r.method === 'POST').map((r) => r.body)).toEqual([
      { subject: '2026-10' },
      { subject: '2026-10' },
    ]);
  });

  it('starts the case of a playbook with one case per person', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/data');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    routes['GET data/playbooks'] = [playbooks, playbooks];
    routes['GET data/playbooks/pbk_entry/cases'] = [{ status: 200, body: { cases: [], next_cursor: null } }];
    routes['GET data/playbooks/pbk_month/cases'] = [{ status: 200, body: { cases: [], next_cursor: null } }];
    routes['POST data/playbooks/pbk_entry/cases'] = [
      { status: 201, body: { case: caseSummary('pbk_case_me', 'pbk_entry', 'actor_ana') } },
    ];
    routes['GET data/playbooks/pbk_entry/cases/pbk_case_me'] = [
      { status: 200, body: { case: { ...october, id: 'pbk_case_me', playbook_id: 'pbk_entry', subject: 'actor_ana' } } },
    ];
    render(<ExpertsApp />);

    const entry = (await screen.findByRole('heading', { name: 'Onboarding' })).closest('section');
    if (!entry) throw new Error('no section');
    await user.click(await within(entry).findByRole('button', { name: 'Start' }));
    expect(within(entry).queryByRole('button', { name: 'New' })).toBeNull();
    expect(`${window.location.pathname}${window.location.search}`).toBe('/data?playbook=pbk_entry&case=pbk_case_me');
    expect(requests.find((r) => r.method === 'POST')?.body).toEqual({});
  });

  it('continues a case in a new conversation that asks about it', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/data?playbook=pbk_month&case=pbk_case_oct');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [
      { status: 200, body: { sessions: [], next_cursor: null } },
      { status: 200, body: { sessions: [session('sess_new', 'Monthly result')], next_cursor: null } },
    ];
    routes['GET data/playbooks'] = [playbooks];
    routes['GET data/playbooks/pbk_month/cases/pbk_case_oct'] = [{ status: 200, body: { case: october } }];
    routes['POST chat/sessions'] = [{ status: 201, body: { session: session('sess_new', 'Monthly result') } }];
    routes['POST chat/sessions/sess_new/messages'] = [
      streamed(['text', { text: 'What was the freight?' }], ['done', { status: 'completed' }]),
    ];
    routes['GET chat/sessions/sess_new/messages'] = [
      history([
        { id: 'doc_1', role: 'user', content: 'Let’s continue my Monthly result: 2026-10.' },
        { id: 'doc_2', role: 'assistant', content: 'What was the freight?' },
      ]),
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: 'Continue in the conversation' }));
    expect(await screen.findByText('What was the freight?')).toBeTruthy();
    expect(window.location.search).toBe('?session=sess_new');
    const sent = requests.filter((r) => r.path === 'chat/sessions/sess_new/messages' && r.method === 'POST');
    expect(sent.map((r) => r.body)).toMatchObject([{ message: 'Let’s continue my Monthly result: 2026-10.' }]);
  });

  it('leaves the data page out when its link is removed', async () => {
    window.history.replaceState(null, '', '/data');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [{ status: 200, body: { sessions: [], next_cursor: null } }];
    render(<ExpertsApp components={{ DataLink: null }} />);
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Your data' })).toBeNull();
  });
});

describe('deleting the account', () => {
  const noSessions = { status: 200, body: { sessions: [], next_cursor: null } };

  it('opens a confirm page from the account menu, and cancelling goes back to the chat', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    render(<ExpertsApp />);
    await screen.findByText('No conversations yet.');

    await user.click(screen.getByRole('menuitem', { name: 'Delete account', hidden: true }));
    expect(window.location.pathname).toBe('/delete-account');
    expect(await screen.findByRole('heading', { name: 'Delete your account' })).toBeTruthy();
    expect(called()).not.toContain('POST account/delete');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(window.location.pathname).toBe('/');
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
  });

  it('deletes the account on confirming and signs the person out', async () => {
    const user = userEvent.setup();
    const onSignedOut = vi.fn();
    window.history.replaceState(null, '', '/delete-account');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['POST account/delete'] = [{ status: 204 }];
    render(<ExpertsApp onSignedOut={onSignedOut} />);

    await user.click(await screen.findByRole('button', { name: 'Delete my account' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(called()).toContain('POST account/delete');
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/');
  });

  it('says when the account could not be deleted and keeps the person signed in', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/delete-account');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['POST account/delete'] = [
      {
        status: 502,
        body: { error: { code: 'ACCOUNT_DELETION_UNAVAILABLE', message: 'unavailable' } },
      },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: 'Delete my account' }));
    expect(
      await screen.findByText('Your account could not be deleted. Try again later.'),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
  });

  it('asks the person to cancel a plan that still renews, keeping them signed in', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/delete-account');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['POST account/delete'] = [
      { status: 409, body: { error: { code: 'SUBSCRIPTION_ACTIVE', message: 'cancel first' } } },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: 'Delete my account' }));
    expect(
      await screen.findByText('Your plan still renews. Cancel it first, then delete your account.'),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
  });

  it('puts the confirm page on the path the app gives it, and leaves it out with its link', async () => {
    window.history.replaceState(null, '', '/app/bye');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    const { unmount } = render(<ExpertsApp paths={{ chat: '/app', deleteAccount: '/app/bye' }} />);
    expect(await screen.findByRole('heading', { name: 'Delete your account' })).toBeTruthy();
    unmount();

    window.history.replaceState(null, '', '/delete-account');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    render(<ExpertsApp components={{ DeleteAccountLink: null }} />);
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Delete account', hidden: true })).toBeNull();
  });
});

describe('view pages', () => {
  const noRuns = { status: 200, body: { sessions: [], next_cursor: null } };

  const RunsPage = ({ params }: { params: ViewParams }) => {
    const { openView, openData, selectSession } = useExperts();
    return (
      <div>
        <p>Runs of {params.project}</p>
        <p>Status {params.status ?? 'any'}</p>
        <button type="button" onClick={() => openView('report', { year: '2026' })}>
          Report
        </button>
        <button type="button" onClick={() => openData()}>
          Data
        </button>
        <button type="button" onClick={() => selectSession(null)}>
          Chat
        </button>
      </div>
    );
  };
  const ReportPage = ({ params }: { params: ViewParams }) => <p>Report of {params.year}</p>;

  const views: ExpertsView[] = [
    {
      id: 'runs',
      title: 'Runs',
      path: '/projects/:project/runs',
      page: RunsPage,
      parse: (params) => (/^p_\w+$/.test(params.project ?? '') ? params : null),
    },
    { id: 'report', title: 'Report', path: '/reports/:year', page: ReportPage },
  ];

  const where = () => `${window.location.pathname}${window.location.search}`;

  it('shows a view\'s page with its params, titled with the view', async () => {
    window.history.replaceState(null, '', '/projects/p_1/runs/?status=failed&session=s_9');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noRuns];
    render(<ExpertsApp views={views} />);

    expect(await screen.findByRole('heading', { name: 'Runs', level: 1 })).toBeTruthy();
    expect(screen.getByText('Runs of p_1')).toBeTruthy();
    expect(screen.getByText('Status failed')).toBeTruthy();
    expect(screen.queryByText('Ask anything to start.')).toBeNull();
  });

  it('shows not found on a path no page has, and on params parse rejects, with a way back', async () => {
    const user = userEvent.setup();
    for (const path of ['/nowhere?utm=mail', '/projects/x/runs']) {
      window.history.replaceState(null, '', path);
      routes['GET session'] = [signedIn];
      routes['GET chat/sessions'] = [noRuns];
      const { unmount } = render(<ExpertsApp views={views} />);
      expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
      expect(screen.queryByText('Ask anything to start.')).toBeNull();
      unmount();
    }

    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noRuns];
    render(<ExpertsApp views={views} />);
    await user.click(await screen.findByRole('link', { name: 'Back to the chat' }));
    expect(where()).toBe('/');
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
  });

  it('shows the chat only at its own path', async () => {
    window.history.replaceState(null, '', '/app/elsewhere');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noRuns];
    render(<ExpertsApp paths={{ chat: '/app' }} />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  it('leaves no view\'s params in the next view or the chat', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/projects/p_1/runs?status=failed&utm=mail');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noRuns];
    render(<ExpertsApp views={views} />);

    await user.click(await screen.findByRole('button', { name: 'Report' }));
    expect(where()).toBe('/reports/2026');
    expect(await screen.findByText('Report of 2026')).toBeTruthy();

    window.history.pushState(null, '', '/projects/p_1/runs?status=failed&utm=mail');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await user.click(await screen.findByRole('button', { name: 'Chat' }));
    expect(where()).toBe('/');

    window.history.pushState(null, '', '/projects/p_1/runs?status=failed');
    window.dispatchEvent(new PopStateEvent('popstate'));
    routes['GET data/playbooks'] = [playbooks];
    await user.click(await screen.findByRole('button', { name: 'Data' }));
    expect(where()).toBe('/data');
  });

  it('comes back to the view\'s page after signing in by email', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/projects/p_1/runs?status=failed');
    routes['GET session'] = [{ status: 200, body: { actor: null } }];
    routes['POST sign-in/code'] = [{ status: 204 }];
    routes['POST sign-in/verify'] = [signedIn];
    routes['GET chat/sessions'] = [noRuns];
    render(<ExpertsApp views={views} />);

    await user.type(await screen.findByLabelText('Email'), 'ana@example.com{Enter}');
    await user.type(await screen.findByLabelText('Code'), '482913{Enter}');
    expect(await screen.findByText('Runs of p_1')).toBeTruthy();
    expect(where()).toBe('/projects/p_1/runs?status=failed');
  });

  it('sends a view\'s path and query as next to a provider\'s sign-in', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', {
      href: 'http://localhost/projects/p%201/runs?status=failed&after=2026-12-01',
      pathname: '/projects/p%201/runs',
      search: '?status=failed&after=2026-12-01',
      assign,
    });
    routes['GET session'] = [
      {
        status: 200,
        body: { actor: null, sign_in: { email: false, providers: [{ id: 'x', name: 'X' }] } },
      },
    ];
    render(<ExpertsApp views={views} />);
    await user.click(await screen.findByRole('button', { name: 'Continue with X' }));
    expect(assign).toHaveBeenCalledWith(
      `/api/experts/sign-in/oauth/x?next=${encodeURIComponent('/projects/p%201/runs?status=failed&after=2026-12-01')}`,
    );
  });
});
