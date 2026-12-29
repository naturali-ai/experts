// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpertsApp, type ApprovalView } from '../src/react/index.js';

type Route = { status: number; body?: unknown; stream?: string };

let routes: Record<string, Route[]>;
let requests: { path: string; method: string; body: unknown }[];

const approval = (fields: Partial<ApprovalView> = {}): ApprovalView => ({
  id: 'dec_1',
  status: 'pending',
  description: null,
  action: 'update-project',
  arguments: { name: 'Blue' },
  sensitive: false,
  can_approve: true,
  accepts_reply: false,
  expires_at: '2026-12-30T10:00:00.000Z',
  ...fields,
});
const list = (...approvals: ApprovalView[]) => ({ status: 200, body: { approvals } });
const one = (fields?: Partial<ApprovalView>) => ({ status: 200, body: { approval: approval(fields) } });
const refused = (status: number, code: string) => ({
  status,
  body: { error: { code, message: code } },
});
const modes = (mode: string, offered = ['read', 'reply', 'click']) => ({
  status: 200,
  body: { mode, modes: offered },
});
const history = (...messages: [string, string][]) => ({
  status: 200,
  body: {
    messages: messages.map(([role, content], index) => ({ id: `doc_${index}`, role, content })),
  },
});

beforeEach(() => {
  window.history.replaceState(null, '', '/?session=sess_1');
  requests = [];
  routes = {
    'GET session': [
      { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } },
    ],
    'GET chat/sessions': [
      {
        status: 200,
        body: {
          sessions: [
            { id: 'sess_1', name: 'Project', status: 'open', created_at: null, last_activity_at: null },
          ],
          next_cursor: null,
        },
      },
    ],
  };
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
      if (!route) return new Response('{}', { status: 404 });
      return new Response(route.stream ?? JSON.stringify(route.body), {
        status: route.status,
        headers: { 'Content-Type': route.stream ? 'text/event-stream' : 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (path: string) =>
  requests.filter((item) => item.method === 'POST' && item.path === path).map((item) => item.body);
const MESSAGES = 'chat/sessions/sess_1/messages';

describe('a request in the chat', () => {
  it('says what will be done, and shows the outcome in the conversation once approved', async () => {
    const user = userEvent.setup();
    routes[`GET ${MESSAGES}`] = [
      history(['user', 'Rename it'], ['assistant', 'It waits for you.']),
      history(['user', 'Rename it'], ['assistant', 'It waits for you.'], ['assistant', 'Renamed.']),
    ];
    routes['GET approvals'] = [list(approval()), list()];
    routes['POST approvals/dec_1/answer'] = [one({ status: 'approved', can_approve: false })];
    render(<ExpertsApp />);

    const card = await screen.findByRole('region', { name: 'Your assistant wants to' });
    expect(within(card).getByText('update-project')).toBeTruthy();
    expect(within(card).getByText('Blue')).toBeTruthy();
    expect(within(card).queryByText(/reply “yes”/)).toBeNull();
    await user.click(within(card).getByRole('button', { name: 'Approve' }));

    expect(await screen.findByText('Renamed.')).toBeTruthy();
    expect(sent('approvals/dec_1/answer')).toEqual([{ decision: 'approve' }]);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Your assistant wants to' })).toBeNull(),
    );
  });

  it('rejects with an optional reason', async () => {
    const user = userEvent.setup();
    routes[`GET ${MESSAGES}`] = Array.from({ length: 5 }, () => history(['user', 'Rename it']));
    routes['GET approvals'] = [list(approval({ description: 'Rename the project to Blue' }))];
    routes['POST approvals/dec_1/answer'] = [one({ status: 'rejected', can_approve: false })];
    render(<ExpertsApp />);

    expect(await screen.findByText('Rename the project to Blue')).toBeTruthy();
    expect(screen.queryByText('update-project')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    expect(screen.getByLabelText('Reason (optional)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    expect(await screen.findByText('Rejected. Nothing was changed.')).toBeTruthy();
    expect(sent('approvals/dec_1/answer')).toEqual([{ decision: 'reject' }]);
  });

  it('names the request a yes answers, and waits for the outcome', async () => {
    const user = userEvent.setup();
    routes[`GET ${MESSAGES}`] = [
      history(['assistant', 'It waits for you.']),
      history(['assistant', 'It waits for you.'], ['user', 'yes']),
      history(['assistant', 'It waits for you.'], ['user', 'yes']),
      history(['assistant', 'It waits for you.'], ['user', 'yes'], ['assistant', 'Renamed.']),
    ];
    routes['GET approvals'] = [list(approval({ accepts_reply: true })), list(), list()];
    routes[`POST ${MESSAGES}`] = [
      {
        status: 200,
        stream:
          'event: approved\ndata: {"approval_id":"dec_1"}\n\nevent: done\ndata: {"status":"completed"}\n\n',
      },
    ];
    render(<ExpertsApp />);

    expect(await screen.findByText(/reply “yes” in the chat/)).toBeTruthy();
    await user.type(screen.getByLabelText('Message'), 'yes{Enter}');
    expect(await screen.findByText('Approved. Waiting for the result…')).toBeTruthy();
    expect(await screen.findByText('Renamed.', {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByText('Approved. Waiting for the result…')).toBeNull();
    expect(sent(MESSAGES)).toEqual([
      expect.objectContaining({ message: 'yes', approval_id: 'dec_1' }),
    ]);
  });

  it('sends no request id when a yes is not invited', async () => {
    const user = userEvent.setup();
    routes[`GET ${MESSAGES}`] = [history(['assistant', 'Hi']), history(['assistant', 'Hi'])];
    routes['GET approvals'] = [list(approval()), list(approval())];
    routes[`POST ${MESSAGES}`] = [
      { status: 200, stream: 'event: done\ndata: {"status":"completed"}\n\n' },
    ];
    render(<ExpertsApp />);
    await screen.findByRole('button', { name: 'Approve' });
    await user.type(screen.getByLabelText('Message'), 'yes{Enter}');
    await waitFor(() => expect(sent(MESSAGES)).toHaveLength(1));
    expect(sent(MESSAGES)[0]).not.toHaveProperty('approval_id');
  });

  it('shows how a request stands when it was answered elsewhere', async () => {
    const user = userEvent.setup();
    routes[`GET ${MESSAGES}`] = [history()];
    routes['GET approvals'] = [list(approval())];
    routes['POST approvals/dec_1/answer'] = [refused(409, 'DECISION_NOT_PENDING')];
    routes['GET approvals/dec_1'] = [one({ status: 'rejected', can_approve: false })];
    render(<ExpertsApp />);
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Rejected. Nothing was changed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('asks a handler without approvals once, and shows nothing', async () => {
    const user = userEvent.setup();
    routes[`GET ${MESSAGES}`] = [history(['assistant', 'Hi']), history(['assistant', 'Hi'])];
    routes[`POST ${MESSAGES}`] = [
      { status: 200, stream: 'event: done\ndata: {"status":"completed"}\n\n' },
    ];
    render(<ExpertsApp />);
    await screen.findByText('Hi');
    await user.type(screen.getByLabelText('Message'), 'hello{Enter}');
    await waitFor(() => expect(sent(MESSAGES)).toHaveLength(1));
    expect(requests.filter((item) => item.path === 'approvals')).toHaveLength(1);
    expect(screen.queryByRole('menuitem', { name: 'Approvals', hidden: true })).toBeNull();
  });
});

describe('the approvals page', () => {
  it('shows the request a link names, without the chat', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/approvals/dec_1');
    routes['GET approvals/dec_1'] = [one()];
    routes['POST approvals/dec_1/answer'] = [one({ status: 'approved', can_approve: false })];
    render(<ExpertsApp />);
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/^Approved\./)).toBeTruthy();
    expect(screen.queryByLabelText('Message')).toBeNull();
  });

  it('tells a person the request is not theirs', async () => {
    window.history.replaceState(null, '', '/approvals/dec_9');
    render(<ExpertsApp />);
    expect(await screen.findByText(/no such request for this account/)).toBeTruthy();
  });

  it('only rejects while the mode is read', async () => {
    window.history.replaceState(null, '', '/approvals/dec_1');
    routes['GET approvals/dec_1'] = [one({ can_approve: false })];
    render(<ExpertsApp />);
    expect(await screen.findByText(/can only be rejected/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy();
  });

  it('chooses the mode outside the chat', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/approvals');
    routes['GET approvals'] = [list()];
    routes['GET approvals/mode'] = [modes('click'), modes('click')];
    routes['POST approvals/mode'] = [modes('read')];
    render(<ExpertsApp />);
    const read = await screen.findByRole<HTMLInputElement>('radio', { name: /Read only/ });
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /I click/ }).checked).toBe(true);
    await user.click(read);
    await waitFor(() => expect(read.checked).toBe(true));
    expect(sent('approvals/mode')).toEqual([{ mode: 'read' }]);
    expect(await screen.findByText('Nothing is waiting for you.')).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Approvals', hidden: true })).toBeTruthy();
  });

  it('keeps the previous mode when the choice was not saved', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/approvals');
    routes['GET approvals'] = [list()];
    routes['GET approvals/mode'] = [modes('click'), modes('click')];
    routes['POST approvals/mode'] = [refused(502, 'APPROVAL_MODE_UNAVAILABLE')];
    render(<ExpertsApp />);
    await user.click(await screen.findByRole('radio', { name: /Read only/ }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /I click/ }).checked).toBe(true);
  });

  it('offers no choice between one mode, and asks again when the person’s is gone', async () => {
    window.history.replaceState(null, '', '/approvals');
    routes['GET approvals'] = [list()];
    routes['GET approvals/mode'] = [modes('click', ['click']), modes('click', ['click'])];
    const { unmount } = render(<ExpertsApp />);
    await screen.findByText('Nothing is waiting for you.');
    await waitFor(() =>
      expect(requests.filter((item) => item.path === 'approvals/mode')).toHaveLength(2),
    );
    expect(screen.queryByRole('radio')).toBeNull();
    unmount();

    routes['GET session'] = [
      { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } },
    ];
    routes['GET approvals'] = [list()];
    routes['GET approvals/mode'] = [modes('read', ['reply']), modes('read', ['reply'])];
    render(<ExpertsApp />);
    expect(await screen.findByText(/no longer offered/)).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('radio').checked).toBe(false);
  });

  it('leaves the page out with a null slot', async () => {
    window.history.replaceState(null, '', '/approvals');
    routes['GET approvals'] = [list()];
    routes['GET approvals/mode'] = [modes('click')];
    render(<ExpertsApp components={{ ApprovalPage: null }} />);
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
  });
});
