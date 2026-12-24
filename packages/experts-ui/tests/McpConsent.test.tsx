// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN } from '../src/react/components/catalog/en.js';
import { PT_BR } from '../src/react/components/catalog/pt-BR.js';
import { ExpertsApp, McpConsent } from '../src/react/index.js';

type Route = { status: number; body?: unknown };

let routes: Record<string, Route[]>;
let requests: string[];
let bodies: Record<string, unknown>;

const REQUEST_ID = 'req_1';
const signedIn = { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } };
const consent = {
  status: 200,
  body: {
    consent: {
      id: REQUEST_ID,
      client_name: 'Claude',
      redirect_host: 'claude.ai',
      actions: ['create-session', 'custom-thing'],
      tools: [{ name: 'get-profile', description: null }],
      all_profiles: false,
      expires_at: '2026-12-12T11:00:00.000Z',
    },
  },
};

const renderConsent = (navigate = vi.fn()) => {
  render(
    <ExpertsApp
      components={{ McpConsentPage: () => <McpConsent navigate={navigate} /> }}
    />,
  );
  return navigate;
};

beforeEach(() => {
  window.history.replaceState(null, '', `/app?consent_request=${REQUEST_ID}`);
  requests = [];
  bodies = {};
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = input.replace('/api/experts/', '');
      requests.push(`${method} ${path}`);
      if (typeof init?.body === 'string') bodies[`${method} ${path}`] = JSON.parse(init.body);
      const route = routes[`${method} ${path}`]?.shift() ?? { status: 404 };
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

describe('allowing an AI client', () => {
  it('shows the client, the person, the actions and where the answer goes', async () => {
    routes['GET session'] = [signedIn];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    renderConsent();
    expect(await screen.findByRole('heading', { name: 'Allow Claude' })).toBeTruthy();
    expect(
      screen.getByText('Claude wants to use the expert on your behalf, as ana@example.com.'),
    ).toBeTruthy();
    expect(screen.getByText('Start conversations with the expert')).toBeTruthy();
    expect(screen.getByText('Custom thing')).toBeTruthy();
    expect(screen.getByText('Get profile')).toBeTruthy();
    expect(screen.getByText(/you go back to claude\.ai\./)).toBeTruthy();
    expect(screen.queryByText('Ask anything to start.')).toBeNull();
  });

  it('approves and sends the browser to the URL the handler answers', async () => {
    const user = userEvent.setup();
    const resume = 'https://mcp.naturali.ai/servers/mcps_coach/authorize?approval=x';
    routes['GET session'] = [signedIn];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    routes[`POST mcp/consent/${REQUEST_ID}/approve`] = [
      { status: 200, body: { redirect_url: resume } },
    ];
    const navigate = renderConsent();
    await user.click(await screen.findByRole('button', { name: 'Allow' }));
    expect(navigate).toHaveBeenCalledWith(resume);
  });

  it('cancels and sends the browser back to the client', async () => {
    const user = userEvent.setup();
    const back = 'https://claude.ai/api/mcp/auth_callback?error=access_denied';
    routes['GET session'] = [signedIn];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    routes[`POST mcp/consent/${REQUEST_ID}/deny`] = [{ status: 200, body: { redirect_url: back } }];
    const navigate = renderConsent();
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(navigate).toHaveBeenCalledWith(back);
  });

  it('says so when the request expired or was answered', async () => {
    routes['GET session'] = [signedIn];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [
      { status: 404, body: { error: { code: 'CONSENT_NOT_FOUND', message: 'gone' } } },
    ];
    renderConsent();
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'This request expired or was already answered. Connect again from your AI assistant.',
    );
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('signs a signed-out person in first, keeping the request', async () => {
    routes['GET session'] = [{ status: 200, body: { actor: null } }];
    renderConsent();
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get('consent_request')).toBe(REQUEST_ID);
    expect(requests).not.toContain(`GET mcp/consent/${REQUEST_ID}`);
  });

  it('speaks pt-BR', async () => {
    routes['GET session'] = [signedIn];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    render(
      <ExpertsApp
        locale="pt-BR"
        components={{ McpConsentPage: () => <McpConsent navigate={vi.fn()} /> }}
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Autorizar Claude' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Autorizar' })).toBeTruthy();
  });

  it.each([
    ['en', EN['experts.connections.title']],
    ['pt-BR', PT_BR['experts.connections.title']],
  ])('names the connections page by its title in %s', async (locale, title) => {
    routes['GET session'] = [signedIn];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    render(
      <ExpertsApp
        locale={locale}
        components={{ McpConsentPage: () => <McpConsent navigate={vi.fn()} /> }}
      />,
    );
    expect(await screen.findByText(new RegExp(` ${title}\\. `))).toBeTruthy();
  });
});

describe('with profiles', () => {
  const profiles = {
    status: 200,
    body: {
      profiles: [
        { id: 'actor_ana', name: 'Ana', primary: true, accounts: [] },
        { id: 'actor_brand', name: 'Brand', primary: false, accounts: [] },
      ],
      active_id: 'actor_brand',
      max: 10,
    },
  };

  it('ticks the active profile and connects every one ticked', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET profiles'] = [profiles];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    routes[`POST mcp/consent/${REQUEST_ID}/approve`] = [
      { status: 200, body: { redirect_url: 'https://mcp.example/resume' } },
    ];
    renderConsent();
    const brand = await screen.findByRole('checkbox', { name: 'Brand' });
    const ana = screen.getByRole('checkbox', { name: 'Ana' });
    expect(brand).toHaveProperty('checked', true);
    expect(ana).toHaveProperty('checked', false);
    await user.click(ana);
    await user.click(screen.getByRole('button', { name: 'Allow' }));
    expect(bodies[`POST mcp/consent/${REQUEST_ID}/approve`]).toEqual({
      profile_ids: ['actor_ana', 'actor_brand'],
    });
  });

  it('allows nothing with no profile ticked', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET profiles'] = [profiles];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    renderConsent();
    await user.click(await screen.findByRole('checkbox', { name: 'Brand' }));
    expect(screen.getByRole('button', { name: 'Allow' })).toHaveProperty('disabled', true);
  });

  it('offers every profile, unticked, and connects them all when ticked', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET profiles'] = [profiles];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [
      { status: 200, body: { consent: { ...consent.body.consent, all_profiles: true } } },
    ];
    routes[`POST mcp/consent/${REQUEST_ID}/approve`] = [
      { status: 200, body: { redirect_url: 'https://mcp.example/resume' } },
    ];
    renderConsent();
    const all = await screen.findByRole('checkbox', { name: EN['experts.consent.allProfiles'] });
    const ana = screen.getByRole('checkbox', { name: 'Ana' });
    expect(all).toHaveProperty('checked', false);
    await user.click(all);
    expect(ana).toHaveProperty('checked', true);
    expect(ana).toHaveProperty('disabled', true);
    await user.click(all);
    expect(ana).toHaveProperty('checked', false);
    await user.click(all);
    await user.click(screen.getByRole('button', { name: 'Allow' }));
    expect(bodies[`POST mcp/consent/${REQUEST_ID}/approve`]).toEqual({ all_profiles: true });
  });

  it('does not offer every profile when the server cannot follow them', async () => {
    routes['GET session'] = [signedIn];
    routes['GET profiles'] = [profiles];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    renderConsent();
    await screen.findByRole('checkbox', { name: 'Brand' });
    expect(screen.queryByRole('checkbox', { name: EN['experts.consent.allProfiles'] })).toBeNull();
  });

  it('without profiles, shows no checkbox and sends no list', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes[`GET mcp/consent/${REQUEST_ID}`] = [consent];
    routes[`POST mcp/consent/${REQUEST_ID}/approve`] = [
      { status: 200, body: { redirect_url: 'https://mcp.example/resume' } },
    ];
    renderConsent();
    await user.click(await screen.findByRole('button', { name: 'Allow' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(bodies[`POST mcp/consent/${REQUEST_ID}/approve`]).toEqual({});
  });
});
