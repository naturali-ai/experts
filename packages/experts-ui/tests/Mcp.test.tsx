// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpertsApp } from '../src/react/index.js';

type Route = { status: number; body?: unknown };

let routes: Record<string, Route[]>;
let requests: string[];

const signedIn = { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } };
const noSessions = { status: 200, body: { sessions: [], next_cursor: null } };

const mcp = (clients: unknown[]) => ({
  status: 200,
  body: {
    mcp: {
      url: 'https://mcp.naturali.ai/servers/mcps_coach',
      title: 'Coach',
      actions: ['create-session', 'add-session-message', 'custom-thing'],
      tools: [{ name: 'list-posts', description: 'The latest posts.' }],
      clients,
    },
  },
});

const client = {
  id: 'mcpag_one',
  name: 'Claude',
  connected_at: '2026-12-02T14:10:00.000Z',
  last_used_at: null,
};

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
      // The last response repeats: several parts read the same route.
      const queue = routes[`${method} ${path}`];
      const route = (queue && queue.length > 1 ? queue.shift() : queue?.[0]) ?? { status: 404 };
      return new Response(route.body === undefined ? null : JSON.stringify(route.body), {
        status: route.status,
        headers: route.body === undefined ? {} : { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('connecting an AI client', () => {
  it('leaves the menu item out when the Expert serves no MCP server', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['GET mcp'] = [{ status: 200, body: { mcp: null } }];
    render(<ExpertsApp />);
    await screen.findByText('Ask anything to start.');
    await waitFor(() => expect(requests).toContain('GET mcp'));
    expect(screen.queryByRole('menuitem', { name: 'Connections' })).toBeNull();
  });

  it('opens the page from the account menu, with the address, the actions and the clients', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['GET mcp'] = [mcp([client]), mcp([client])];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('menuitem', { name: 'Connections' }));
    expect(window.location.pathname).toBe('/mcp');
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeTruthy();
    // Without linked accounts there is one tab, so no tab bar.
    expect(screen.queryByRole('tab', { name: 'AI assistants' })).toBeNull();
    expect((screen.getByLabelText('Address') as HTMLInputElement).value).toBe(
      'https://mcp.naturali.ai/servers/mcps_coach',
    );
    expect(screen.getByText('Start conversations with the expert')).toBeTruthy();
    expect(screen.getByText('Custom thing')).toBeTruthy();
    expect(screen.getByText('List posts').getAttribute('title')).toBe('The latest posts.');
    expect(screen.getByText('Claude', { selector: '.experts-mcp__client-name' })).toBeTruthy();
    expect(screen.queryByText('Ask anything to start.')).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Claude Code' }));
    expect(
      screen.getByText('claude mcp add --transport http expert https://mcp.naturali.ai/servers/mcps_coach'),
    ).toBeTruthy();
  });

  it('disconnects a client and reads the list again', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/mcp');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['GET mcp'] = [mcp([client])];
    routes['POST mcp/clients/mcpag_one/disconnect'] = [{ status: 204 }];
    render(<ExpertsApp />);

    const item = (await screen.findByText('Claude', { selector: '.experts-mcp__client-name' })).closest('li');
    routes['GET mcp'] = [mcp([])];
    await user.click(within(item as HTMLElement).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('No AI assistant is connected yet.')).toBeTruthy();
    expect(requests).toContain('POST mcp/clients/mcpag_one/disconnect');
  });

  it('says so when the Expert serves no MCP server and the page is opened directly', async () => {
    window.history.replaceState(null, '', '/mcp');
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['GET mcp'] = [{ status: 200, body: { mcp: null } }, { status: 200, body: { mcp: null } }];
    render(<ExpertsApp />);
    expect(await screen.findByText('This expert cannot be connected to an AI assistant.')).toBeTruthy();
  });
});
