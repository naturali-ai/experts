// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ExpertsApp,
  useExperts,
  type ChatMessage,
  type ExpertsPanel,
} from '../src/react/index.js';

let routes: Record<string, { status: number; body?: unknown }[]>;

const session = (id: string, name: string | null) => ({
  id,
  name,
  status: 'open',
  created_at: '2026-12-10T10:00:00.000Z',
  last_activity_at: null,
});

const signedIn = { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } };

const openSession = (messages: { id: string; role: string; content: string }[]) => {
  window.history.replaceState(null, '', '/?session=sess_1');
  routes['GET session'] = [signedIn];
  routes['GET chat/sessions'] = [
    { status: 200, body: { sessions: [session('sess_1', 'Overtime')], next_cursor: null } },
  ];
  routes['GET chat/sessions/sess_1/messages'] = [{ status: 200, body: { messages } }];
};

const chartPanel: ExpertsPanel = {
  id: 'chart',
  title: 'Chart',
  component: ({ data }) => <p>{data ? `Chart of ${String(data)}` : 'No chart yet.'}</p>,
};

const notesPanel: ExpertsPanel = {
  id: 'notes',
  title: 'Notes',
  component: () => <p>Your notes.</p>,
};

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  window.localStorage.clear();
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${input.replace('/api/experts/', '')}`;
      const route = routes[key]?.shift();
      if (!route) throw new Error(`unexpected ${key}`);
      return new Response(route.body === undefined ? null : JSON.stringify(route.body), {
        status: route.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the chat page', () => {
  it('names the open conversation in its header and shows and hides the details', async () => {
    const user = userEvent.setup();
    openSession([{ id: 'doc_1', role: 'user', content: 'Was the notice right?' }]);
    render(<ExpertsApp />);

    expect(await screen.findByText('Was the notice right?')).toBeTruthy();
    const header = document.querySelector<HTMLElement>('.experts-chat__header')!;
    expect(within(header).getByRole('heading', { name: 'Overtime' })).toBeTruthy();
    expect(within(header).getByRole('button', { name: 'New conversation' })).toBeTruthy();
    const details = screen.getByRole('button', { name: 'Details' });
    expect(details.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: 'Details' })).toBeTruthy();

    await user.click(details);
    expect(details.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('region', { name: 'Details' })).toBeNull();

    await user.click(details);
    expect(screen.getByRole('region', { name: 'Details' })).toBeTruthy();
  });

  it('has no side panel without panels', async () => {
    openSession([]);
    render(<ExpertsApp />);
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();
  });

  it('opens the side panel on the list of panels, shows one and closes, hiding the details', async () => {
    const user = userEvent.setup();
    openSession([]);
    render(<ExpertsApp panels={[chartPanel, notesPanel]} />);
    await screen.findByText('Ask anything to start.');

    await user.click(screen.getByRole('button', { name: 'Open a panel' }));
    const list = screen.getByRole('complementary', { name: 'Panels' });
    expect(screen.queryByRole('region', { name: 'Details' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Details' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();

    await user.click(within(list).getByRole('button', { name: 'Notes' }));
    const notes = screen.getByRole('complementary', { name: 'Notes' });
    expect(within(notes).getByText('Your notes.')).toBeTruthy();

    await user.click(within(notes).getByRole('button', { name: 'Open a panel' }));
    expect(screen.getByRole('complementary', { name: 'Panels' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Close the panel' }));
    expect(screen.queryByRole('complementary', { name: 'Panels' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Details' })).toBeTruthy();
  });

  it('lets a message open a panel with its data', async () => {
    const user = userEvent.setup();
    openSession([{ id: 'doc_1', role: 'assistant', content: 'chart:hours' }]);
    const Content = ({ message }: { message: ChatMessage }) => {
      const { openPanel } = useExperts();
      const [kind, data] = message.content.split(':');
      return kind === 'chart' ? (
        <button type="button" onClick={() => openPanel('chart', data)}>
          See the chart
        </button>
      ) : (
        <>{message.content}</>
      );
    };
    render(<ExpertsApp panels={[chartPanel]} components={{ MessageContent: Content }} />);

    await user.click(await screen.findByRole('button', { name: 'See the chart' }));
    const panel = screen.getByRole('complementary', { name: 'Chart' });
    expect(within(panel).getByText('Chart of hours')).toBeTruthy();
  });

  it('resizes the side panel from its edge and keeps the width', async () => {
    const user = userEvent.setup();
    openSession([]);
    render(<ExpertsApp panels={[chartPanel]} />);
    await screen.findByText('Ask anything to start.');

    await user.click(screen.getByRole('button', { name: 'Open a panel' }));
    const edge = screen.getByRole('separator', { name: 'Resize the panel' });
    edge.focus();
    await user.keyboard('{ArrowLeft}');
    const width = Number(edge.getAttribute('aria-valuenow'));
    expect(width).toBeGreaterThan(0);
    expect(screen.getByRole('complementary', { name: 'Panels' }).style.width).toBe(`${width}px`);
    expect(window.localStorage.getItem('experts:side-panel-width')).toBe(String(width));
  });

  it('leaves out the header and the side panel when they are removed', async () => {
    openSession([]);
    render(
      <ExpertsApp panels={[chartPanel]} components={{ ChatHeader: null, SidePanel: null }} />,
    );
    await screen.findByText('Ask anything to start.');
    expect(document.querySelector('.experts-chat__header')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();
  });
});
