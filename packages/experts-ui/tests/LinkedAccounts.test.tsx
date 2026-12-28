// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PT_BR } from '../src/react/components/catalog/pt-BR.js';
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
  body: {
    accounts: [
      {
        id: 'discord',
        name: 'Discord',
        method: 'oauth',
        contact: null,
        accounts: linked.map((account) => ({ ...account, name: null })),
        missing_scopes: missing,
      },
    ],
  },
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
    expect(await screen.findByText('Essa conta já está vinculada a outra pessoa.')).toBeTruthy();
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

describe('a chat linked by a code', () => {
  type Linked = { account_id: string; name: string | null; linked_at: null };
  const URL_WITH_CODE = 'https://wa.me/5511900000001?text=LINK-7K2M-9QXD-4TBW-R3HN';
  const ANA: Linked = { account_id: '5511999999999', name: 'Ana', linked_at: null };

  const chat = (id: string, name: string, linked: Linked[] = [], contact: string | null = null) => ({
    status: 200,
    body: { accounts: [{ id, name, method: 'chat', contact, accounts: linked, missing_scopes: [] }] },
  });
  const code = (url: string | null, expires_in = 600) => ({
    status: 201,
    body: { code: 'LINK-7K2M-9QXD-4TBW-R3HN', url, expires_in },
  });

  const open = async (locale = 'en') => {
    window.history.replaceState(null, '', '/accounts');
    render(<ExpertsApp locale={locale} />);
    return screen.findByRole('button', { name: /^(Link|Vincular) / });
  };

  const goOn = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

  const codesAsked = () =>
    requests.filter((r) => r.call === 'POST accounts/whatsapp/code').map((r) => r.body);

  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the link and its QR code, what linking erases, and asks in the page’s language', async () => {
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp')];
    routes['POST accounts/whatsapp/code'] = [code(URL_WITH_CODE)];
    fireEvent.click(await open('pt-BR'));
    const bring = await screen.findByRole('checkbox', {
      name: 'Trazer os casos desta conversa para a minha conta',
    });
    expect((bring as HTMLInputElement).checked).toBe(true);
    expect(
      screen.getByText('Se não marcar, os casos e o que foi salvo nessa conversa são apagados.'),
    ).toBeTruthy();
    expect(requests.some((r) => r.call === 'POST accounts/whatsapp/code')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    const link = await screen.findByRole('link', { name: 'Abrir WhatsApp' });
    expect(link.getAttribute('href')).toBe(URL_WITH_CODE);
    expect(screen.getByRole('img', { name: 'Código QR que abre WhatsApp' })).toBeTruthy();
    expect(
      screen.getByText('Quando você responder SIM, o que foi dito antes nessa conversa é apagado.'),
    ).toBeTruthy();
    expect(screen.queryByDisplayValue('LINK-7K2M-9QXD-4TBW-R3HN')).toBeNull();
    expect(requests.find((r) => r.call === 'POST accounts/whatsapp/code')?.body).toEqual({
      language: 'pt-BR',
      bring_cases: true,
    });
  });

  it('shows the code to copy and where to send it when the channel has no link', async () => {
    routes['GET accounts'] = [chat('x', 'X', [], '@acme')];
    routes['POST accounts/x/code'] = [code(null)];
    fireEvent.click(await open());
    goOn();
    expect(await screen.findByDisplayValue('LINK-7K2M-9QXD-4TBW-R3HN')).toBeTruthy();
    expect(screen.getByText(/in a direct message to @acme on X/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: /QR code/ })).toBeNull();
  });

  it('shows the chat as linked once the list has it, and then stops asking', async () => {
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp')];
    routes['POST accounts/whatsapp/code'] = [code(URL_WITH_CODE)];
    fireEvent.click(await open());
    goOn();
    await screen.findByRole('link', { name: 'Open WhatsApp' });
    routes['GET accounts'] = [{ status: 502 }];
    await pass(5_000);
    expect(screen.getByRole('link', { name: 'Open WhatsApp' })).toBeTruthy();
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp', [ANA])];
    await pass(5_000);
    expect(await screen.findByText('Linked as Ana')).toBeTruthy();
    expect(screen.getByText('Your WhatsApp account is linked.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open WhatsApp' })).toBeNull();
    const asked = requests.length;
    await pass(60_000);
    expect(requests.length).toBe(asked);
  });

  it('asks for another code once one expired, still taking the answer to the first', async () => {
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp')];
    routes['POST accounts/whatsapp/code'] = [code(URL_WITH_CODE, 60)];
    fireEvent.click(await open());
    goOn();
    await screen.findByRole('link', { name: 'Open WhatsApp' });
    await pass(61_000);
    expect(screen.getByText(/This code expired/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open WhatsApp' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Get a new code' }));
    expect(await screen.findByRole('link', { name: 'Open WhatsApp' })).toBeTruthy();
    await pass(61_000);
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp', [ANA])];
    await pass(5_000);
    expect(await screen.findByText('Linked as Ana')).toBeTruthy();
  });

  it('closes on Cancel and asks nothing more', async () => {
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp')];
    routes['POST accounts/whatsapp/code'] = [code(URL_WITH_CODE)];
    fireEvent.click(await open());
    goOn();
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
    await screen.findByRole('link', { name: 'Open WhatsApp' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Link WhatsApp' })).toBeTruthy();
    const asked = requests.length;
    await pass(30_000);
    expect(requests.length).toBe(asked);
  });

  it('asks to leave the cases behind when the person says so, for the next code too', async () => {
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp')];
    routes['POST accounts/whatsapp/code'] = [code(URL_WITH_CODE, 60)];
    fireEvent.click(await open());
    fireEvent.click(screen.getByRole('checkbox'));
    goOn();
    await screen.findByRole('link', { name: 'Open WhatsApp' });
    await pass(61_000);
    fireEvent.click(screen.getByRole('button', { name: 'Get a new code' }));
    await screen.findByRole('link', { name: 'Open WhatsApp' });
    expect(codesAsked()).toEqual([
      { language: 'en', bring_cases: false },
      { language: 'en', bring_cases: false },
    ]);
  });

  it('asks for no code when the choice is cancelled, and for a new one when it changes', async () => {
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp')];
    routes['POST accounts/whatsapp/code'] = [code(URL_WITH_CODE)];
    fireEvent.click(await open());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(codesAsked()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Link WhatsApp' }));
    goOn();
    await screen.findByRole('link', { name: 'Open WhatsApp' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Link WhatsApp' }));
    fireEvent.click(screen.getByRole('checkbox'));
    goOn();
    await screen.findByRole('link', { name: 'Open WhatsApp' });
    expect(codesAsked()).toEqual([
      { language: 'en', bring_cases: true },
      { language: 'en', bring_cases: false },
    ]);
  });

  it('says when the person asked for too many codes', async () => {
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp')];
    routes['POST accounts/whatsapp/code'] = [
      { status: 429, body: { error: { code: 'CHANNEL_LINK_CODE_LIMIT', message: 'm' } } },
    ];
    fireEvent.click(await open());
    goOn();
    expect(await screen.findByText('You asked for too many codes today. Try again tomorrow.')).toBeTruthy();
  });

  it('says what unlinking erases, and unlinks', async () => {
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp', [ANA])];
    routes['POST accounts/whatsapp/unlink'] = [{ status: 204 }];
    window.history.replaceState(null, '', '/accounts');
    render(<ExpertsApp />);
    expect(
      await screen.findByText('Unlinking erases what was said in that chat. Your cases stay here.'),
    ).toBeTruthy();
    routes['GET accounts'] = [chat('whatsapp', 'WhatsApp')];
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(await screen.findByRole('button', { name: 'Link WhatsApp' })).toBeTruthy();
  });
});

it('says "vincular" in Portuguese, the word the chat asks for, and never "conectar"', () => {
  const texts = Object.entries(PT_BR).filter(([key]) => key.startsWith('experts.accounts.'));
  expect(texts.filter(([, text]) => /conect|conex/i.test(String(text)))).toEqual([]);
  expect(PT_BR['experts.accounts.link']).toBe('Vincular {provider}');
  expect(PT_BR['experts.accounts.unlink']).toBe('Desvincular');
});
