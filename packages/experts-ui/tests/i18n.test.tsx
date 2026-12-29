// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, ExpertsApp, PT_BR_MESSAGES, useLocale } from '../src/react/index.js';
import { readLocale } from '../src/server/index.js';

type Route = { status: number; body?: unknown };

let routes: Record<string, Route[]>;

const signedIn = { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } };
const signedOut = { status: 200, body: { actor: null } };
const noSessions = { status: 200, body: { sessions: [], next_cursor: null } };

const clearCookie = () => {
  document.cookie = 'experts_locale=; path=/; max-age=0';
};

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  clearCookie();
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${input.replace('/api/experts/', '')}`;
      const route = routes[key]?.shift();
      if (!route) throw new Error(`unexpected ${key}`);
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
  vi.restoreAllMocks();
  clearCookie();
});

const languageItems = () => screen.queryAllByRole('menuitemradio', { hidden: true });

describe('locales', () => {
  it('speaks English by default and Portuguese when the app fixes pt-BR', async () => {
    routes['GET session'] = [signedOut, signedOut];
    const { unmount } = render(<ExpertsApp />);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    unmount();

    const { container } = render(<ExpertsApp locale="pt-BR" />);
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(screen.getByLabelText('E-mail')).toBeTruthy();
    expect(container.querySelector('.experts-app')?.getAttribute('lang')).toBe('pt-BR');
  });

  it('overrides catalog messages by locale and id, and falls back to English', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    render(
      <ExpertsApp
        locale="es"
        messages={{ es: { 'experts.chat.empty': 'Pregunta lo que quieras.' } }}
      />,
    );
    expect(await screen.findByText('Pregunta lo que quieras.')).toBeTruthy();
    expect(screen.getByText('No conversations yet.')).toBeTruthy();
  });

  it('names an error code in any part through experts.errors', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedOut];
    routes['POST sign-in/code'] = [
      { status: 429, body: { error: { code: 'QUOTA_EXCEEDED', message: 'quota' } } },
    ];
    render(
      <ExpertsApp
        locale="pt-BR"
        messages={{ 'pt-BR': { 'experts.errors.QUOTA_EXCEEDED': 'Calma, espere um minuto.' } }}
      />,
    );
    await user.type(await screen.findByLabelText('E-mail'), 'ana@example.com{Enter}');
    expect(await screen.findByText('Calma, espere um minuto.')).toBeTruthy();
  });

  it('switches the language from the account menu and keeps it in a cookie', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    render(<ExpertsApp />);
    expect(await screen.findByText('No conversations yet.')).toBeTruthy();

    const english = screen.getByRole('menuitemradio', { name: 'English', hidden: true });
    expect(english.getAttribute('aria-checked')).toBe('true');
    await user.click(screen.getByRole('menuitemradio', { name: 'Português (Brasil)', hidden: true }));

    expect(await screen.findByText('Nenhuma conversa ainda.')).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Excluir conta', hidden: true })).toBeTruthy();
    expect(document.cookie).toContain('experts_locale=pt-BR');
  });

  it('opens in the language the cookie keeps, or the browser asks for', async () => {
    routes['GET session'] = [signedOut, signedOut];
    document.cookie = 'experts_locale=pt-BR; path=/';
    const { unmount } = render(<ExpertsApp />);
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
    unmount();

    clearCookie();
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['pt-PT', 'en']);
    render(<ExpertsApp />);
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
  });

  it('offers no switch when the app fixes the locale', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    render(<ExpertsApp locale="pt-BR" />);
    expect(await screen.findByText('Nenhuma conversa ainda.')).toBeTruthy();
    expect(languageItems()).toHaveLength(0);
  });

  it('hands the choice to onLocaleChange instead of the cookie', async () => {
    const user = userEvent.setup();
    const chosen: string[] = [];
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    render(
      <ExpertsApp
        locales={['en', 'pt-BR', 'es']}
        messages={{ es: { 'experts.shell.noSessions': 'Aún no hay conversaciones.' } }}
        onLocaleChange={(locale) => chosen.push(locale)}
      />,
    );
    expect(await screen.findByText('No conversations yet.')).toBeTruthy();
    expect(languageItems()).toHaveLength(3);

    await user.click(screen.getByRole('menuitemradio', { name: 'Español', hidden: true }));
    expect(await screen.findByText('Aún no hay conversaciones.')).toBeTruthy();
    expect(chosen).toEqual(['es']);
    expect(document.cookie).not.toContain('experts_locale');
  });

  it('lets the app draw its own switch with useLocale', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    const Switch = () => {
      const { locale, locales, setLocale } = useLocale();
      return (
        <nav aria-label="Idiomas">
          {locales.map((item) => (
            <button key={item} type="button" aria-pressed={item === locale} onClick={() => setLocale(item)}>
              {item}
            </button>
          ))}
        </nav>
      );
    };
    render(<ExpertsApp components={{ LocaleMenu: Switch }} />);
    const nav = await screen.findByRole('navigation', { name: 'Idiomas', hidden: true });
    await user.click(within(nav).getByRole('button', { name: 'pt-BR', hidden: true }));
    expect(await screen.findByText('Nenhuma conversa ainda.')).toBeTruthy();
  });

  it('shows a playbook’s title by locale', async () => {
    routes['GET session'] = [signedIn];
    routes['GET chat/sessions'] = [noSessions];
    routes['GET data/playbooks'] = [
      {
        status: 200,
        body: {
          playbooks: [
            { id: 'pbk_dre', name: 'dre', description: null, per_actor: false, entry: false, subject: null },
          ],
        },
      },
    ];
    routes['GET data/playbooks/pbk_dre/cases'] = [{ status: 200, body: { cases: [], next_cursor: null } }];
    window.history.replaceState(null, '', '/data');
    render(
      <ExpertsApp
        locale="pt-BR"
        messages={{
          'pt-BR': { 'experts.data.playbookTitles.dre': 'Demonstrativo de resultado' },
          en: { 'experts.data.playbookTitles.dre': 'Income statement' },
        }}
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Demonstrativo de resultado' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Seus dados' })).toBeTruthy();
  });
});

describe('readLocale', () => {
  it('takes the cookie, then Accept-Language, then English', () => {
    expect(readLocale({ cookie: 'pt-BR', acceptLanguage: 'en-US' })).toBe('pt-BR');
    expect(readLocale({ cookie: 'xx', acceptLanguage: 'pt-PT,pt;q=0.9' })).toBe('pt-BR');
    expect(readLocale({ cookie: undefined, acceptLanguage: null })).toBe('en');
    expect(readLocale({ cookie: 'es', acceptLanguage: null, locales: ['en', 'es'] })).toBe('es');
  });
});

describe('the word for a group', () => {
  it.each([
    ['en', EN_MESSAGES],
    ['pt-BR', PT_BR_MESSAGES],
  ])('is in two %s messages only, which an app replaces', (_locale, catalog) => {
    const naming = Object.entries(catalog).filter(
      ([id, text]) => id.startsWith('experts.groups.') && /\b(group|grupo)/i.test(text),
    );
    expect(naming.map(([id]) => id)).toEqual(['experts.groups.title', 'experts.groups.group']);
  });
});
