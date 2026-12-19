// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpertsApp, McpConsent } from '../src/react/index.js';

type Route = { status: number; body?: unknown };

let routes: Record<string, Route[]>;
let requests: { route: string; body: unknown }[];

const actor = (id: string) => ({
  status: 200,
  body: { actor: { id, email: 'ana@example.com', name: null } },
});

const list = (active: string, extra: { id: string; name: string | null }[] = [], max = 10) => ({
  status: 200,
  body: {
    workspaces: [
      { id: 'actor_ana', name: 'Ana', primary: true, accounts: [] },
      { id: 'actor_brand', name: 'Brand', primary: false, accounts: [] },
      ...extra.map((item) => ({ ...item, primary: false, accounts: [] })),
    ],
    active_id: active,
    max,
  },
});

const sent = (route: string) => requests.filter((request) => request.route === route);

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  requests = [];
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = input.replace('/api/experts/', '');
      const route = `${method} ${path}`;
      requests.push({
        route,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      const next = routes[route]?.shift() ?? { status: 404 };
      return new Response(next.body === undefined ? null : JSON.stringify(next.body), {
        status: next.status,
        headers: next.body === undefined ? {} : { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const menu = async () => {
  const group = await screen.findByRole('group', { name: 'Workspaces' }, { timeout: 2000 });
  return within(group);
};

describe('the workspace switch', () => {
  it('is left out when the handler serves no workspaces', async () => {
    routes['GET session'] = [actor('actor_ana')];
    render(<ExpertsApp />);
    await waitFor(() => expect(sent('GET workspaces')).toHaveLength(1));
    expect(screen.queryByRole('group', { name: 'Workspaces' })).toBeNull();
  });

  it('lists the workspaces and marks the active one', async () => {
    routes['GET session'] = [actor('actor_brand')];
    routes['GET workspaces'] = [list('actor_brand', [{ id: 'actor_none', name: null }])];
    render(<ExpertsApp />);
    const group = await menu();
    expect(group.getByRole('menuitemradio', { name: 'Brand' }).getAttribute('aria-checked')).toBe('true');
    expect(group.getByRole('menuitemradio', { name: 'Ana' }).getAttribute('aria-checked')).toBe('false');
    expect(group.getByRole('menuitemradio', { name: 'Untitled workspace' })).toBeTruthy();
  });

  it('selects another workspace and reads the session again', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [actor('actor_ana'), actor('actor_brand')];
    routes['GET workspaces'] = [list('actor_ana'), list('actor_brand')];
    routes['POST workspaces/actor_brand/select'] = [actor('actor_brand')];
    render(<ExpertsApp />);
    await user.click((await menu()).getByRole('menuitemradio', { name: 'Brand' }));
    await waitFor(async () =>
      expect(
        (await menu()).getByRole('menuitemradio', { name: 'Brand' }).getAttribute('aria-checked'),
      ).toBe('true'),
    );
    expect(sent('POST workspaces/actor_brand/select')).toHaveLength(1);
    expect(sent('GET session')).toHaveLength(2);
  });

  it('creates a workspace, then selects it', async () => {
    const user = userEvent.setup();
    const acme = { id: 'actor_acme', name: 'Acme' };
    routes['GET session'] = [actor('actor_ana'), actor('actor_acme')];
    routes['GET workspaces'] = [list('actor_ana'), list('actor_ana', [acme]), list('actor_acme', [acme])];
    routes['POST workspaces'] = [
      { status: 201, body: { workspace: { ...acme, primary: false, accounts: [] } } },
    ];
    routes['POST workspaces/actor_acme/select'] = [actor('actor_acme')];
    render(<ExpertsApp />);
    await user.click((await menu()).getByRole('menuitem', { name: 'New workspace' }));
    await user.type(screen.getByRole('textbox', { name: 'Workspace name' }), 'Acme');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent('POST workspaces/actor_acme/select')).toHaveLength(1));
    expect(sent('POST workspaces')[0]?.body).toEqual({ name: 'Acme' });
  });

  it('renames the active workspace', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [actor('actor_brand')];
    routes['GET workspaces'] = [list('actor_brand'), list('actor_brand')];
    routes['PATCH workspaces/actor_brand'] = [
      { status: 200, body: { workspace: { id: 'actor_brand', name: 'Acme', primary: false, accounts: [] } } },
    ];
    render(<ExpertsApp />);
    await user.click((await menu()).getByRole('menuitem', { name: 'Rename Brand' }));
    const input = screen.getByRole('textbox', { name: 'Workspace name' });
    await user.clear(input);
    await user.type(input, 'Acme');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent('PATCH workspaces/actor_brand')).toHaveLength(1));
    expect(sent('PATCH workspaces/actor_brand')[0]?.body).toEqual({ name: 'Acme' });
  });

  it('says when the limit is reached, and offers no create at it', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [actor('actor_ana')];
    routes['GET workspaces'] = [list('actor_ana', [], 3)];
    routes['POST workspaces'] = [
      { status: 409, body: { error: { code: 'WORKSPACE_LIMIT_REACHED', message: 'limit' } } },
    ];
    render(<ExpertsApp />);
    await user.click((await menu()).getByRole('menuitem', { name: 'New workspace' }));
    await user.type(screen.getByRole('textbox', { name: 'Workspace name' }), 'Third');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('You have as many workspaces as you can.')).toBeTruthy();

    cleanup();
    routes['GET session'] = [actor('actor_ana')];
    routes['GET workspaces'] = [list('actor_ana', [], 2)];
    render(<ExpertsApp />);
    expect((await menu()).queryByRole('menuitem', { name: 'New workspace' })).toBeNull();
  });

  it('takes an app’s own name for workspaces from `messages`', async () => {
    routes['GET session'] = [actor('actor_ana')];
    routes['GET workspaces'] = [list('actor_ana')];
    render(
      <ExpertsApp
        messages={{ en: { 'experts.workspaces.title': 'Projects', 'experts.workspaces.create': 'New project' } }}
      />,
    );
    const group = within(await screen.findByRole('group', { name: 'Projects' }));
    expect(group.getByRole('menuitem', { name: 'New project' })).toBeTruthy();
  });
});

describe('the consent’s workspace', () => {
  const REQUEST_ID = 'req_1';
  const consent = {
    status: 200,
    body: {
      consent: {
        id: REQUEST_ID,
        client_name: 'Claude',
        redirect_host: 'claude.ai',
        actions: [],
        expires_at: '2026-12-12T11:00:00.000Z',
      },
    },
  };

  it('names the workspace the client connects to and lets the person pick another', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', `/app?consent_request=${REQUEST_ID}`);
    routes['GET session'] = [actor('actor_ana'), actor('actor_brand')];
    routes['GET workspaces'] = [list('actor_ana'), list('actor_brand')];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent, consent];
    routes['POST workspaces/actor_brand/select'] = [actor('actor_brand')];
    routes[`POST mcp/consent/${REQUEST_ID}/approve`] = [
      { status: 200, body: { redirect_url: 'https://claude.ai/cb' } },
    ];
    const navigate = vi.fn();
    render(<ExpertsApp components={{ McpConsentPage: () => <McpConsent navigate={navigate} /> }} />);
    const picker = await screen.findByRole('combobox', { name: 'Connect to workspace' });
    expect((picker as HTMLSelectElement).value).toBe('actor_ana');
    await user.selectOptions(picker, 'actor_brand');
    await waitFor(() =>
      expect(
        (screen.getByRole('combobox', { name: 'Connect to workspace' }) as HTMLSelectElement).value,
      ).toBe('actor_brand'),
    );
    await user.click(await screen.findByRole('button', { name: 'Allow' }));
    expect(navigate).toHaveBeenCalledWith('https://claude.ai/cb');
    const order = requests.map((request) => request.route);
    expect(order.indexOf('POST workspaces/actor_brand/select')).toBeLessThan(
      order.indexOf(`POST mcp/consent/${REQUEST_ID}/approve`),
    );
  });

  it('shows no picker without workspaces', async () => {
    window.history.replaceState(null, '', `/app?consent_request=${REQUEST_ID}`);
    routes['GET session'] = [actor('actor_ana')];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    render(<ExpertsApp components={{ McpConsentPage: () => <McpConsent /> }} />);
    await screen.findByRole('button', { name: 'Allow' });
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
