// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpertsApp } from '../src/react/index.js';

type Route = { status: number; body?: unknown };

let routes: Record<string, Route[]>;
let requests: { call: string; body: unknown }[];

const signedIn = { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } };
const noSessions = { status: 200, body: { sessions: [], next_cursor: null } };

const services = (connected: boolean) => ({
  status: 200,
  body: {
    services: [
      {
        id: 'calendar',
        name: 'Calendar',
        description: 'Your meetings',
        connected,
        connected_at: connected ? '2026-12-18T10:00:00.000Z' : null,
      },
    ],
  },
});

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  requests = [];
  routes = { 'GET session': [signedIn], 'GET chat/sessions': [noSessions] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = input.replace('/api/experts/', '');
      requests.push({
        call: `${method} ${path}`,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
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

describe('connected services', () => {
  it('leaves the menu item out when the handler offers no service', async () => {
    render(<ExpertsApp />);
    await screen.findByText('Ask anything to start.');
    await waitFor(() => expect(requests.map((r) => r.call)).toContain('GET services'));
    expect(screen.queryByRole('menuitem', { name: 'Connections' })).toBeNull();
  });

  it('opens the page from the account menu and starts a connection at the service', async () => {
    const user = userEvent.setup();
    routes['GET services'] = [services(false)];
    routes['POST services/calendar/connect'] = [
      { status: 200, body: { authorize_url: 'https://calendar.example.com/oauth/authorize?state=abc' } },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('menuitem', { name: 'Connections' }));
    expect(window.location.pathname).toBe('/services');
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeTruthy();
    expect(screen.getByText('Your meetings')).toBeTruthy();
    expect(screen.getByText('Not connected')).toBeTruthy();

    // jsdom cannot leave the page; the service's URL is all there is to check.
    const assign = vi.fn();
    vi.stubGlobal('location', { href: window.location.href, assign });
    await user.click(screen.getByRole('button', { name: 'Connect Calendar' }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('https://calendar.example.com/oauth/authorize?state=abc'),
    );
    expect(requests.find((r) => r.call === 'POST services/calendar/connect')?.body).toEqual({
      next: '/services',
    });
  });

  it('shows a connected service, disconnects it and reads the list again', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/services');
    routes['GET services'] = [services(true)];
    routes['POST services/calendar/disconnect'] = [{ status: 204 }];
    render(<ExpertsApp />);

    expect(await screen.findByText('Connected on Dec 18, 2026')).toBeTruthy();
    routes['GET services'] = [services(false)];
    await user.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('button', { name: 'Connect Calendar' })).toBeTruthy();
  });

  it('says when a disconnection failed', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/services');
    routes['GET services'] = [services(true)];
    routes['POST services/calendar/disconnect'] = [
      { status: 502, body: { error: { code: 'SERVICE_CONNECT_UNAVAILABLE', message: 'm' } } },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('The service could not be disconnected. Try again.')).toBeTruthy();
  });

  it('shows how the connection ended once, and takes it off the URL', async () => {
    window.history.replaceState(null, '', '/services?service_connected=calendar');
    routes['GET services'] = [services(true)];
    render(<ExpertsApp />);
    expect(await screen.findByText('Calendar is connected.')).toBeTruthy();
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('shows a denied connection as its error, in pt-BR', async () => {
    window.history.replaceState(null, '', '/services?service_error=SERVICE_CONNECT_DENIED');
    routes['GET services'] = [services(false)];
    render(<ExpertsApp locale="pt-BR" />);
    expect(
      await screen.findByText('O serviço não foi conectado: o acesso não foi permitido.'),
    ).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Conectar Calendar' })).toBeTruthy();
  });

  it('puts the services beside the accounts, each tab at its path', async () => {
    const user = userEvent.setup();
    routes['GET services'] = [services(false)];
    routes['GET accounts'] = [
      { status: 200, body: { accounts: [{ id: 'discord', name: 'Discord', accounts: [] }] } },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('menuitem', { name: 'Connections' }));
    expect(window.location.pathname).toBe('/accounts');
    await screen.findByRole('tab', { name: 'Services' });
    expect(screen.getByRole('tab', { name: 'Accounts' }).getAttribute('aria-selected')).toBe('true');

    await user.click(screen.getByRole('tab', { name: 'Services' }));
    expect(window.location.pathname).toBe('/services');
    expect(screen.getByRole('tab', { name: 'Services' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel', { name: 'Services' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Connect Calendar' })).toBeTruthy();
  });

  it('names the tab in pt-BR', async () => {
    window.history.replaceState(null, '', '/services');
    routes['GET services'] = [services(false)];
    routes['GET mcp'] = [
      {
        status: 200,
        body: {
          mcp: { url: 'https://mcp.naturali.ai/servers/mcps_coach', title: 'Coach', actions: [], clients: [] },
        },
      },
    ];
    render(<ExpertsApp locale="pt-BR" />);
    const tab = await screen.findByRole('tab', { name: 'Serviços' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
  });

  it('moves the page with paths.services, and leaves the tab out with null', async () => {
    window.history.replaceState(null, '', '/app/services');
    routes['GET services'] = [services(false)];
    const { unmount } = render(<ExpertsApp paths={{ services: '/app/services' }} />);
    expect(await screen.findByRole('button', { name: 'Connect Calendar' })).toBeTruthy();
    unmount();

    render(<ExpertsApp paths={{ services: '/app/services' }} components={{ ConnectedServices: null }} />);
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect Calendar' })).toBeNull();
  });
});
