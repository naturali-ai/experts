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

const accounts = (
  linked: { account_id: string; linked_at: string | null }[],
  missing: string[] = [],
) => ({
  status: 200,
  body: { accounts: [{ id: 'discord', name: 'Discord', accounts: linked, missing_scopes: missing }] },
});

const discordAccount = { account_id: '1290', linked_at: '2026-12-18T10:00:00.000Z' };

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

describe('linked accounts', () => {
  it('leaves the menu item out when the handler offers no provider', async () => {
    render(<ExpertsApp />);
    await screen.findByText('Ask anything to start.');
    await waitFor(() => expect(requests.map((r) => r.call)).toContain('GET accounts'));
    expect(screen.queryByRole('menuitem', { name: 'Connections' })).toBeNull();
  });

  it('opens the page from the account menu and starts a link at the provider', async () => {
    const user = userEvent.setup();
    routes['GET accounts'] = [accounts([]), accounts([])];
    routes['POST accounts/discord/link'] = [
      { status: 200, body: { authorize_url: 'https://discord.com/oauth2/authorize?state=abc' } },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('menuitem', { name: 'Connections' }));
    expect(window.location.pathname).toBe('/accounts');
    expect(await screen.findByRole('heading', { name: 'Connections' })).toBeTruthy();
    expect(screen.getByText('Not linked')).toBeTruthy();

    // jsdom cannot leave the page; the provider's URL is all there is to check.
    const assign = vi.fn();
    vi.stubGlobal('location', { href: window.location.href, assign });
    await user.click(screen.getByRole('button', { name: 'Link Discord' }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('https://discord.com/oauth2/authorize?state=abc'),
    );
    expect(requests.find((r) => r.call === 'POST accounts/discord/link')?.body).toEqual({
      next: '/accounts',
    });
  });

  it('shows a linked account, unlinks it and reads the list again', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/accounts');
    routes['GET accounts'] = [accounts([discordAccount])];
    routes['POST accounts/discord/unlink'] = [{ status: 204 }];
    render(<ExpertsApp />);

    expect(await screen.findByText('Linked on Dec 18, 2026')).toBeTruthy();
    routes['GET accounts'] = [accounts([])];
    await user.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(await screen.findByRole('button', { name: 'Link Discord' })).toBeTruthy();
  });

  it('says why an unlink was refused for the account the person signs in with', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/accounts');
    routes['GET accounts'] = [accounts([discordAccount]), accounts([discordAccount])];
    routes['POST accounts/discord/unlink'] = [
      { status: 409, body: { error: { code: 'ACCOUNT_SIGN_IN_ONLY', message: 'm' } } },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('button', { name: 'Unlink' }));
    expect(
      await screen.findByText('You sign in with this account, so it cannot be unlinked.'),
    ).toBeTruthy();
  });

  it('offers to reconnect a linked account missing scopes, keeping Unlink', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/accounts');
    routes['GET accounts'] = [accounts([discordAccount], ['guilds'])];
    routes['POST accounts/discord/link'] = [
      { status: 200, body: { authorize_url: 'https://discord.com/oauth2/authorize?state=again' } },
    ];
    render(<ExpertsApp />);

    expect(
      await screen.findByText('Discord asks for new permissions. Reconnect to grant them.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Unlink' })).toBeTruthy();
    const assign = vi.fn();
    vi.stubGlobal('location', { href: window.location.href, assign });
    await user.click(screen.getByRole('button', { name: 'Reconnect' }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('https://discord.com/oauth2/authorize?state=again'),
    );
    expect(requests.find((r) => r.call === 'POST accounts/discord/link')?.body).toEqual({
      next: '/accounts',
    });
  });

  it('offers no reconnect for a linked account holding its scopes', async () => {
    window.history.replaceState(null, '', '/accounts');
    routes['GET accounts'] = [accounts([discordAccount])];
    render(<ExpertsApp />);
    expect(await screen.findByRole('button', { name: 'Unlink' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reconnect' })).toBeNull();
  });

  it('shows how the link ended once, and takes it off the URL', async () => {
    window.history.replaceState(null, '', '/accounts?account_linked=discord');
    routes['GET accounts'] = [accounts([discordAccount]), accounts([discordAccount])];
    render(<ExpertsApp />);
    expect(await screen.findByText('Your Discord account is linked.')).toBeTruthy();
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('shows a link another person holds as its error', async () => {
    window.history.replaceState(null, '', '/accounts?account_error=ACCOUNT_IN_USE');
    routes['GET accounts'] = [accounts([]), accounts([])];
    render(<ExpertsApp locale="pt-BR" />);
    expect(await screen.findByText('Essa conta já está conectada a outra pessoa.')).toBeTruthy();
  });

  it('puts the AI assistants and the accounts in tabs of one page, each at its path', async () => {
    const user = userEvent.setup();
    routes['GET accounts'] = [accounts([])];
    routes['GET mcp'] = [
      {
        status: 200,
        body: {
          mcp: { url: 'https://mcp.naturali.ai/servers/mcps_coach', title: 'Coach', actions: [], tools: [], clients: [] },
        },
      },
    ];
    render(<ExpertsApp />);

    await user.click(await screen.findByRole('menuitem', { name: 'Connections' }));
    expect(window.location.pathname).toBe('/mcp');
    const ai = await screen.findByRole('tab', { name: 'AI assistants' });
    expect(ai.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel', { name: 'AI assistants' })).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: 'Accounts' }));
    expect(window.location.pathname).toBe('/accounts');
    expect(screen.getByRole('tab', { name: 'Accounts' }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByRole('button', { name: 'Link Discord' })).toBeTruthy();
  });

  it("shows an Mcp of the app's own as a tab when the Expert serves no MCP server", async () => {
    const user = userEvent.setup();
    routes['GET accounts'] = [accounts([])];
    routes['GET mcp'] = [{ status: 200, body: { mcp: null } }];
    window.history.replaceState(null, '', '/mcp');
    const OwnMcp = (props: { label?: string }) => (
      <div role="tabpanel" aria-label={props.label}>
        Our own server
      </div>
    );
    render(<ExpertsApp components={{ Mcp: OwnMcp }} />);

    expect(await screen.findByRole('tabpanel', { name: 'AI assistants' })).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Accounts' }));
    expect(window.location.pathname).toBe('/accounts');
    expect(await screen.findByRole('button', { name: 'Link Discord' })).toBeTruthy();
  });
});
