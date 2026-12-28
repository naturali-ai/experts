// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { Component, useEffect, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Chat,
  ChatPage,
  Connections,
  CreditsPage,
  ExpertsApp,
  ExpertsProvider,
  PageLayout,
  SidebarNav,
  useExperts,
  type ExpertsAppComponents,
  type ExpertsContextValue,
  type ExpertsView,
  type ViewParams,
} from '../src/react/index.js';
import { fillSlots } from '../src/react/components/slots.js';

const FAILED = 'This content could not be shown.';
const COMPOSER = { name: 'Message' };

let answers: Record<string, unknown>;
let now: ExpertsContextValue;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  answers = {
    session: { actor: { id: 'actor_ana', email: 'ana@example.com' } },
    'chat/sessions': { sessions: [], next_cursor: null },
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const body = answers[input.replace('/api/experts/', '')];
      return body === undefined
        ? new Response(null, { status: 404 })
        : new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const Boom = (): ReactNode => {
  throw new Error('boom');
};

// Fails on the params it is told to, until it is mended.
let broken: (params: ViewParams) => boolean;
const Fragile = ({ params }: { params: ViewParams }) => {
  if (broken(params)) throw new Error('boom');
  return <p>note {params.id}</p>;
};

const Watch = () => {
  const value = useExperts();
  useLayoutEffect(() => {
    now = value;
  });
  return null;
};

const note: ExpertsView = {
  id: 'note',
  title: 'Note',
  path: '/notes/:id',
  page: Fragile,
  panel: Fragile,
};
const fine: ExpertsView = {
  id: 'fine',
  title: 'Fine',
  path: '/fine',
  page: () => <p>all fine</p>,
  panel: () => <p>fine panel</p>,
  nav: { main: {} },
};

const app = (views: ExpertsView[], components: Partial<ExpertsAppComponents> = {}, locale = 'en') =>
  render(
    <ExpertsApp locale={locale} views={views} components={{ SessionActions: Watch, ...components }} />,
  );

describe('a view that throws', () => {
  it('shows a message in its page and leaves the chat working', async () => {
    broken = () => true;
    window.history.replaceState(null, '', '/notes/1');
    app([note]);
    expect((await screen.findByRole('alert')).textContent).toContain(FAILED);
    expect(screen.getByRole('heading', { name: 'Note' })).toBeTruthy();
    act(() => now.selectSession(null));
    expect(await screen.findByRole('textbox', COMPOSER)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the title of a page that draws its own layout', async () => {
    window.history.replaceState(null, '', '/own');
    app([{ id: 'own', title: 'Own layout', path: '/own', page: Boom, ownLayout: true }]);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Own layout' })).toBeTruthy();
  });

  it('renders it again on retry', async () => {
    const user = userEvent.setup();
    broken = () => true;
    window.history.replaceState(null, '', '/notes/1');
    app([note]);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    await user.click(retry);
    expect(screen.getByRole('alert')).toBeTruthy();
    broken = () => false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('note 1')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('starts over with other params and in another view', async () => {
    broken = ({ id }) => id === '1';
    window.history.replaceState(null, '', '/notes/1');
    app([note, fine]);
    await screen.findByRole('alert');
    act(() => now.openView('note', { id: '2' }));
    expect(screen.getByText('note 2')).toBeTruthy();
    act(() => now.openView('note', { id: '1' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => now.openView('fine'));
    expect(screen.getByText('all fine')).toBeTruthy();
  });

  it('keeps a working page mounted when its params change', async () => {
    const mounted = vi.fn();
    const Page = ({ params }: { params: ViewParams }) => {
      useEffect(() => {
        mounted();
      }, []);
      return <p>page {params.id}</p>;
    };
    window.history.replaceState(null, '', '/notes/1');
    app([{ ...note, page: Page }]);
    await screen.findByText('page 1');
    act(() => now.openView('note', { id: '2' }));
    expect(screen.getByText('page 2')).toBeTruthy();
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('shows the message in the side panel, beside a chat that works', async () => {
    const user = userEvent.setup();
    broken = ({ id }) => id === '1';
    app([note, fine]);
    await screen.findByRole('textbox', COMPOSER);
    act(() => now.openPanel('note', { id: '1' }));
    const panel = screen.getByRole('complementary', { name: 'Note' });
    expect(within(panel).getByRole('alert').textContent).toContain(FAILED);
    await user.type(screen.getByRole('textbox', COMPOSER), 'hello');
    act(() => now.openPanel('note', { id: '2' }));
    expect(screen.getByText('note 2')).toBeTruthy();
    act(() => now.openPanel('note', { id: '1' }));
    act(() => now.openPanel('fine'));
    expect(screen.getByText('fine panel')).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', COMPOSER).value).toBe('hello');
  });

  it('is contained when it throws in an effect', async () => {
    const Late = () => {
      useEffect(() => {
        throw new Error('late');
      }, []);
      return <p>late</p>;
    };
    window.history.replaceState(null, '', '/late');
    app([{ id: 'late', title: 'Late', path: '/late', page: Late }]);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('says so in the language of the page', async () => {
    window.history.replaceState(null, '', '/own');
    app([{ id: 'own', title: 'Tela', path: '/own', page: Boom }], {}, 'pt-BR');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível mostrar este conteúdo.');
    expect(within(alert).getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });

  it('leaves the navigation errors of Next.js to Next.js', async () => {
    class Outer extends Component<{ children: ReactNode }, { digest: string | null }> {
      override state = { digest: null };
      static getDerivedStateFromError(error: Error & { digest: string }) {
        return { digest: error.digest };
      }
      override render() {
        return this.state.digest ?? this.props.children;
      }
    }
    const Redirect = (): ReactNode => {
      throw Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/x;307;' });
    };
    window.history.replaceState(null, '', '/away');
    render(
      <Outer>
        <ExpertsApp views={[{ id: 'away', title: 'Away', path: '/away', page: Redirect }]} />
      </Outer>,
    );
    expect(await screen.findByText('NEXT_REDIRECT;replace;/x;307;')).toBeTruthy();
  });
});

describe('the small parts of a view', () => {
  const Icon = () => <Boom />;
  const placed: ExpertsView = { ...fine, icon: <Icon />, badge: <Icon /> };

  it('shows the link without an icon or a badge that throws', async () => {
    const { container } = app([placed]);
    expect(await screen.findByRole('link', { name: 'Fine' })).toBeTruthy();
    expect(container.querySelector('.experts-nav-item__icon')).toBeNull();
    expect(container.querySelector('.experts-nav-item__badge')).toBeNull();
    expect(await screen.findByRole('textbox', COMPOSER)).toBeTruthy();
  });

  it('shows the section and the sidebar without an icon or a header that throws', async () => {
    window.history.replaceState(null, '', '/fine');
    render(
      <ExpertsApp
        views={[{ ...fine, nav: { area: { section: 'one' } } }]}
        sidebars={[
          {
            id: 'area',
            title: 'Area',
            header: Boom,
            sections: [{ id: 'one', title: 'One', icon: <Icon /> }],
          },
        ]}
      />,
    );
    expect(await screen.findByText('all fine')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'One' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to main app' })).toBeTruthy();
  });

  const answer = (text: string) => {
    window.history.replaceState(null, '', '/?session=sess_1');
    answers['chat/sessions/sess_1/messages'] = {
      messages: [{ id: 'm1', role: 'assistant', content: text }],
    };
  };

  it('names a chip by its title when the label throws', async () => {
    answer(`See ${window.location.origin}/fine now`);
    const label = () => {
      throw new Error('label');
    };
    app([{ ...placed, label }]);
    const { parentElement: line } = await screen.findByText(/^See/);
    const link = within(line!).getByRole('link', { name: 'Fine' });
    expect(link.querySelector('.experts-view-link__icon')).toBeNull();
  });

  it('takes a parse that throws as one that rejects, and says so once', async () => {
    const parse = () => {
      throw new Error('parse');
    };
    window.history.replaceState(null, '', '/fine');
    app([{ ...fine, parse }]);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
    expect(now.viewHref('fine')).toBeNull();
    const logged = vi
      .mocked(console.error)
      .mock.calls.filter(([message]) => String(message).includes('View "fine"'));
    expect(logged).toHaveLength(1);
  });
});

describe('a part that throws in a slot', () => {
  it('gives its place to the default part', async () => {
    app([], { Chat: Boom, Brand: Boom, SessionList: Boom, AccountMenu: Boom, ChatHeader: Boom });
    expect(await screen.findByRole('textbox', COMPOSER)).toBeTruthy();
    expect(screen.getAllByText('Experts').length).toBeGreaterThan(0);
    expect(screen.getByText('No conversations yet.')).toBeTruthy();
    expect(screen.getAllByText('ana@example.com').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'New conversation' })).toBeTruthy();
  });

  it('gives the default the same props', async () => {
    answers.session = { actor: null };
    const { container } = app([], { SignInPage: Boom, Brand: () => <b>Acme</b> });
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(container.querySelector('b')?.textContent).toBe('Acme');
  });

  it('holds in the parts used on their own', async () => {
    render(
      <ExpertsProvider>
        <ChatPage components={{ ChatHeader: Boom, Chat: Boom }} />
        <Connections components={{ Mcp: Boom }} />
        <CreditsPage components={{ CreditHistory: Boom }} />
        <SidebarNav />
        <PageLayout title="Still here" />
      </ExpertsProvider>,
    );
    expect(await screen.findByRole('textbox', COMPOSER)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Still here' })).toBeTruthy();
  });

  it('holds for the content of a message in a chat on its own', async () => {
    answers['chat/session'] = {
      session: { id: 'sess_1', name: 'One', status: 'open', created_at: null, last_activity_at: null },
    };
    answers['chat/sessions/sess_1/messages'] = {
      messages: [{ id: 'm1', role: 'user', content: 'hello there' }],
    };
    render(<Chat MessageContent={Boom} />);
    expect(await screen.findByText('hello there')).toBeTruthy();
  });

  it('keeps null, and a part left as undefined, as they are', () => {
    const defaults: { A: ComponentType | null; B: ComponentType | null; C: ComponentType } = {
      A: () => null,
      B: () => null,
      C: () => null,
    };
    const filled = fillSlots(defaults, { A: null, B: undefined });
    expect(filled).toEqual({ A: null, B: undefined, C: defaults.C });
  });

  it('gives one part one identity, so nothing remounts', () => {
    const defaults = { A: () => null };
    const Own = () => null;
    const first = fillSlots(defaults, { A: Own });
    expect(first.A).not.toBe(Own);
    expect(fillSlots(defaults, { A: Own }).A).toBe(first.A);
    expect(fillSlots(defaults, first).A).toBe(first.A);
    expect(fillSlots(defaults, defaults).A).toBe(defaults.A);
  });
});
