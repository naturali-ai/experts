// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defineApp,
  ExpertsApp,
  MessageContent,
  useExperts,
  type ExpertsAppProps,
  type ExpertsView,
  type ViewParams,
} from '../src/react/index.js';
import { mountViews } from '../src/react/views.js';

let actor: { id: string; email: string } | null;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  actor = { id: 'actor_ana', email: 'ana@example.com' };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const path = input.replace('/api/experts/', '');
      const body =
        path === 'session'
          ? { actor }
          : path === 'chat/sessions'
            ? { sessions: [], next_cursor: null }
            : {};
      return new Response(path === 'sign-out' ? null : JSON.stringify(body), {
        status: path === 'sign-out' ? 204 : 200,
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const Note = ({ params }: { params: ViewParams }) => {
  const { viewHref } = useExperts();
  return <p>{`note ${params.id} at ${viewHref('note', params)}`}</p>;
};

const note: ExpertsView = { id: 'note', title: 'Note', path: '/notes/:id', page: Note };
const list: ExpertsView = {
  id: 'list',
  title: 'Notes',
  path: '/notes',
  page: () => <p>the list</p>,
  nav: { area: {} },
};

const app = defineApp({
  views: [note, list],
  sidebars: [{ id: 'area', title: 'Area' }],
  components: { Brand: () => <b>Acme</b> },
  messages: {
    en: { 'experts.chat.empty': 'Say hi.', 'experts.shell.noSessions': 'None.' },
    es: { 'experts.chat.empty': 'Hola.' },
  },
  className: 'acme',
});

describe('defineApp', () => {
  it('answers what it is given', () => {
    const given = { views: [note] };
    expect(defineApp(given)).toBe(given);
  });

  it('takes nothing that belongs to where the app is mounted', () => {
    const paths = { chat: '/app' };
    // @ts-expect-error -- where the handler is belongs to the mount
    defineApp({ basePath: '/api/experts' });
    // @ts-expect-error -- so do the pages' paths
    defineApp({ paths });
    // @ts-expect-error -- and the language
    defineApp({ locale: 'pt-BR' });
    const built = { views: [note], locale: 'pt-BR' };
    // @ts-expect-error -- also in an object built apart
    defineApp(built);
    expect(true).toBe(true);
  });
});

describe('<ExpertsApp app/>', () => {
  it('renders the app at the root by default', async () => {
    window.history.replaceState(null, '', '/notes/1');
    const { container } = render(<ExpertsApp app={app} />);
    expect(await screen.findByText('note 1 at /notes/1')).toBeTruthy();
    expect(screen.getAllByText('Acme').length).toBeGreaterThan(0);
    expect(container.querySelector('.experts-app.acme')).toBeTruthy();
    expect(await screen.findByText('None.')).toBeTruthy();
  });

  it('puts the views of the app under the mount', async () => {
    window.history.replaceState(null, '', '/app/notes/1');
    render(<ExpertsApp app={app} mount="/app/" paths={{ chat: '/app' }} />);
    expect(await screen.findByText('note 1 at /app/notes/1')).toBeTruthy();
    cleanup();
    window.history.replaceState(null, '', '/notes/1');
    render(<ExpertsApp app={app} mount="/app" paths={{ chat: '/app' }} />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });

  describe('a link an answer writes', () => {
    const origin = window.location.origin;
    const at = async (href: string, props: Partial<ExpertsAppProps> = {}) => {
      const Links = () => (
        <MessageContent message={{ id: 'm', role: 'assistant', content: `[It](${href}) and [Known](/app/notes/9)` }} />
      );
      window.history.replaceState(null, '', '/app');
      render(
        <ExpertsApp
          app={app}
          mount="/app"
          paths={{ chat: '/app' }}
          components={{ SessionActions: Links }}
          {...props}
        />,
      );
      await waitFor(() => {
        const known = screen.getAllByRole('link', { name: 'Known' })[0]!;
        expect(known.className).toBe(props.views ? 'experts-link' : 'experts-view-link');
      });
      return screen.getAllByRole('link', { name: 'It' })[0]!;
    };

    it.each([
      ['a path from the mount', '/notes/1?tab=a', '/app/notes/1?tab=a'],
      ['a path from the root', '/app/notes/1', '/app/notes/1'],
      ['a URL without the mount', `${origin}/notes/1`, '/app/notes/1'],
    ])('opens the view of %s', async (_name, written, href) => {
      const link = await at(written);
      expect(link.getAttribute('href')).toBe(href);
      expect(link.title).toBe(`${origin}${href}`);
      await userEvent.click(link);
      expect(await screen.findByText(`note 1 at ${href}`)).toBeTruthy();
    });

    it.each(['/other/1', '/app/app/notes/1', 'https://elsewhere.test/notes/1'])(
      'stays as written at %s, which is no view',
      async (written) => {
        const link = await at(written);
        expect(link.getAttribute('href')).toBe(written);
        expect(link.className).toBe('experts-link');
      },
    );

    it('leaves the path of a page of the library to that page', async () => {
      const link = await at('/notes', { paths: { chat: '/app', data: '/notes' } });
      expect(link.getAttribute('href')).toBe('/notes');
      expect(link.className).toBe('experts-link');
    });

    it('reads the views prop from the root alone', async () => {
      const own = [{ ...note, path: '/app/mine/:id' }];
      const link = await at('/mine/1', { views: own });
      expect(link.getAttribute('href')).toBe('/mine/1');
      expect(link.className).toBe('experts-link');
    });
  });

  it('shows the sidebars of the app', async () => {
    window.history.replaceState(null, '', '/notes');
    render(<ExpertsApp app={app} />);
    expect(await screen.findByRole('heading', { name: 'Area' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Notes' })).toBeTruthy();
  });

  it('leaves the paths of the views prop from the root', async () => {
    window.history.replaceState(null, '', '/notes/1');
    render(<ExpertsApp views={[note]} mount="/app" />);
    expect(await screen.findByText('note 1 at /notes/1')).toBeTruthy();
  });

  it('lets a prop beside the app win, text by text and slot by slot', async () => {
    const { container } = render(
      <ExpertsApp
        app={app}
        className="host"
        messages={{ en: { 'experts.chat.empty': 'From the host.' } }}
        components={{ SessionActions: () => <i>own actions</i> }}
        views={undefined}
      />,
    );
    expect(await screen.findByText('From the host.')).toBeTruthy();
    expect(screen.getByText('None.')).toBeTruthy();
    expect(screen.getByText('own actions')).toBeTruthy();
    expect(screen.getAllByText('Acme').length).toBeGreaterThan(0);
    expect(container.querySelector('.experts-app.acme.host')).toBeTruthy();
  });

  it('offers the languages its messages name', async () => {
    render(<ExpertsApp app={app} messages={{ fr: { 'experts.chat.empty': 'Salut.' } }} />);
    await screen.findByText('Say hi.');
    const names = screen
      .getAllByRole('menuitemradio', { hidden: true })
      .map((item) => item.textContent?.toLowerCase());
    expect(names).toEqual(['english', expect.stringContaining('português'), 'español', 'français']);
  });

  it('calls onSignedOut of the app', async () => {
    const user = userEvent.setup();
    const onSignedOut = vi.fn();
    render(<ExpertsApp app={defineApp({ onSignedOut })} />);
    await user.click(await screen.findByText('Sign out'));
    await vi.waitFor(() => expect(onSignedOut).toHaveBeenCalledTimes(1));
  });

  it('does not check the views again on each render', async () => {
    const { rerender } = render(<ExpertsApp app={app} mount="/app" components={{ SessionActions: Keep }} />);
    await screen.findByText('Say hi.');
    const before = seen.at(-1);
    rerender(<ExpertsApp app={app} mount="/app" components={{ SessionActions: Keep }} />);
    expect(seen.at(-1)).toBe(before);
  });
});

const seen: ExpertsView[][] = [];
const Keep = () => {
  seen.push(useExperts().views);
  return null;
};

describe('mountViews', () => {
  it('puts the mount before each path', () => {
    const paths = (mount: string) => mountViews([note, { ...note, path: undefined }], mount).map((view) => view.path);
    expect(paths('/')).toEqual(['/notes/:id', undefined]);
    expect(paths('/app')).toEqual(['/app/notes/:id', undefined]);
    expect(paths('/a/b/')).toEqual(['/a/b/notes/:id', undefined]);
  });

  it('refuses a path or a mount without a leading slash', () => {
    expect(() => mountViews([{ ...note, path: 'notes' }], '/app')).toThrow(
      'View "note": path "notes" must start with "/".',
    );
    expect(() => mountViews([note], 'app')).toThrow('The mount "app" must start with "/".');
    expect(() => mountViews([note], '/:team')).toThrow('The mount "/:team" takes no parameters.');
  });
});
