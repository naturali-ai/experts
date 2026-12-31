// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ExpertsApp,
  PageLayout,
  useExperts,
  type ExpertsSidebar,
  type ExpertsView,
  type ViewParams,
} from '../src/react/index.js';
import { compileSidebars } from '../src/react/sidebars.js';
import { compileViews } from '../src/react/views.js';

const page = (name: string) => () => <p>{name} content</p>;

const Switcher = ({ params }: { params: ViewParams }) => <p>Project {params.project}</p>;

const sidebars: ExpertsSidebar[] = [
  { id: 'main', sections: [{ id: 'work', title: 'Work' }] },
  {
    id: 'project',
    title: 'Project settings',
    header: Switcher,
    sections: [
      { id: 'manage', title: 'Manage', order: 3 },
      { id: 'build', title: 'Build', order: 2 },
      { id: 'empty', title: 'Empty' },
    ],
  },
];

const views: ExpertsView[] = [
  { id: 'projects', title: 'Projects', path: '/projects', page: page('Projects'), nav: { main: {} } },
  {
    id: 'first',
    title: 'First project',
    path: '/first',
    page: page('First'),
    sidebar: 'project',
    nav: { main: { section: 'work' } },
  },
  {
    id: 'runs',
    title: 'Runs',
    path: '/projects/:project/runs',
    page: page('Runs'),
    nav: { project: { section: 'build', order: 2 } },
  },
  {
    id: 'agents',
    title: 'Agents',
    path: '/projects/:project/agents',
    page: page('Agents'),
    badge: 'Beta',
    nav: { project: { section: 'build', order: 1 } },
  },
  {
    id: 'home',
    title: 'Home',
    path: '/projects/:project',
    page: page('Home'),
    nav: { project: { order: 1 } },
  },
  {
    id: 'access',
    title: 'Access',
    path: '/projects/:project/access',
    page: page('Access'),
    nav: { project: { section: 'manage' } },
  },
  {
    id: 'run',
    title: 'Run',
    path: '/projects/:project/runs/:run',
    page: page('Run'),
    sidebar: 'project',
  },
  {
    id: 'runsets',
    title: 'Run sets',
    path: '/projects/:project/runsets',
    page: page('Run sets'),
    sidebar: 'project',
  },
];

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const path = input.replace('/api/experts/', '');
      if (path === 'session') return json({ actor: { id: 'actor_ana', email: 'ana@example.com' } });
      if (path === 'chat/sessions') return json({ sessions: [], next_cursor: null });
      if (path.endsWith('/messages')) return json({ messages: [] });
      throw new Error(`unexpected ${path}`);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const at = async (url: string) => {
  window.history.replaceState(null, '', url);
  render(<ExpertsApp views={views} sidebars={sidebars} />);
  await screen.findAllByText('ana@example.com');
};
const where = () => `${window.location.pathname}${window.location.search}`;
const labels = () =>
  within(screen.getByRole('navigation', { name: 'Project settings' }))
    .getAllByText(/^(Home|Build|Agents|Runs|Manage|Access|Empty)$/)
    .map((item) => item.textContent);

describe('sidebars', () => {
  it('shows the sidebar of the page the URL names, in place of the main one', async () => {
    await at('/projects/p_1/runs');
    expect(screen.getByRole('navigation', { name: 'Project settings' })).toBeTruthy();
    expect(screen.getByText('Project p_1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New conversation' })).toBeNull();
    expect(screen.getAllByText('ana@example.com').length).toBeGreaterThan(0);
  });

  it('orders items and sections, opens the current section and leaves empty ones out', async () => {
    await at('/projects/p_1/runs');
    expect(labels()).toEqual(['Home', 'Build', 'Agents', 'Runs', 'Manage']);
    expect(screen.getByRole('link', { name: 'Runs' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'Build' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Beta')).toBeTruthy();
  });

  it('keeps the page\'s params in the links, and a section the person used open', async () => {
    const user = userEvent.setup();
    await at('/projects/p_1/runs?status=failed');
    await user.click(screen.getByRole('button', { name: 'Manage' }));
    const access = screen.getByRole('link', { name: 'Access' });
    expect(access.getAttribute('href')).toBe('/projects/p_1/access');
    await user.click(access);
    expect(where()).toBe('/projects/p_1/access');
    expect(await screen.findByText('Access content')).toBeTruthy();
    expect(labels()).toEqual(['Home', 'Build', 'Agents', 'Runs', 'Manage', 'Access']);
  });

  it('leaves out an item whose params the page does not have', async () => {
    await at('/first');
    expect(screen.queryByRole('link', { name: 'Runs' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Build' })).toBeNull();
  });

  it('marks the nearest page above one without a link, and opens its section', async () => {
    await at('/projects/p_1/runs/r_1');
    expect(screen.getByRole('link', { name: 'Runs' }).getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('button', { name: 'Build' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('compares whole path segments, and marks no page above one with a link', async () => {
    await at('/projects/p_1/runsets');
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('button', { name: 'Build' }).getAttribute('aria-expanded')).toBe('false');
    cleanup();
    await at('/projects/p_1/runs');
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull();
  });

  it('goes back to where the person was in the main app', async () => {
    const user = userEvent.setup();
    await at('/?session=sess_9');
    await user.click(screen.getByRole('button', { name: 'Work' }));
    await user.click(screen.getByRole('link', { name: 'First project' }));
    expect(where()).toBe('/first');
    await user.click(screen.getByRole('button', { name: 'Back to main app' }));
    expect(where()).toBe('/?session=sess_9');
    expect(screen.getByRole('navigation', { name: 'Pages' })).toBeTruthy();
  });

  it('goes back to the chat when the person arrived by a link', async () => {
    const user = userEvent.setup();
    await at('/projects/p_1/runs');
    await user.click(screen.getByRole('button', { name: 'Back to main app' }));
    expect(where()).toBe('/');
  });

  it('closes the drawer on going to another page', async () => {
    const user = userEvent.setup();
    await at('/projects/p_1/runs');
    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    await user.click(screen.getByRole('link', { name: /Agents/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open the menu' })).toBeTruthy());
  });

  it('moves focus into the sidebar that replaces the one the person used', async () => {
    const user = userEvent.setup();
    await at('/projects/p_1/runs');
    await user.click(screen.getByRole('button', { name: 'Back to main app' }));
    expect(document.activeElement?.contains(screen.getByRole('navigation', { name: 'Pages' }))).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe('a sidebar under another', () => {
  const nested: ExpertsSidebar[] = [
    { id: 'org', title: 'Organization' },
    { id: 'project', title: 'Project', back: { view: 'projects', title: 'Back to the organization' } },
  ];
  const pages: ExpertsView[] = [
    { id: 'home', title: 'Start', path: '/start', page: page('Start'), nav: { main: {} } },
    { id: 'projects', title: 'Projects', path: '/orgs/:org/projects', page: page('Projects'), nav: { org: {} } },
    {
      id: 'members',
      title: 'Members',
      path: '/orgs/:org/projects/:project/members',
      page: page('Members'),
      nav: { project: {} },
    },
    { id: 'loose', title: 'Loose', path: '/loose', page: page('Loose'), nav: { project: {} } },
  ];
  const open = async (url: string) => {
    window.history.replaceState(null, '', url);
    render(<ExpertsApp views={pages} sidebars={nested} />);
    await screen.findByRole('navigation', { name: 'Project' });
  };

  it('goes back to the page it names, and from there to the main app', async () => {
    const user = userEvent.setup();
    await open('/orgs/o_1/projects/p_1/members');
    expect(screen.queryByRole('button', { name: 'Back to main app' })).toBeNull();
    const back = screen.getByRole('link', { name: 'Back to the organization' });
    expect(back.getAttribute('href')).toBe('/orgs/o_1/projects');
    await user.click(back);
    expect(where()).toBe('/orgs/o_1/projects');
    expect(screen.getByRole('navigation', { name: 'Organization' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Back to main app' }));
    expect(where()).toBe('/');
  });

  it('goes back to the main app from a page without the params it needs', async () => {
    await open('/loose');
    expect(screen.queryByRole('link', { name: 'Back to the organization' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Back to main app' })).toBeTruthy();
  });
});

describe('a view page with its own layout', () => {
  const Run = ({ params }: { params: ViewParams }) => {
    const { openView, viewHref } = useExperts();
    return (
      <PageLayout
        title={`Run ${params.run}`}
        breadcrumbs={[
          {
            label: 'All runs',
            href: viewHref('runs', params),
            onSelect: () => openView('runs', { project: params.project! }),
          },
          { label: `Run ${params.run}` },
        ]}
      />
    );
  };
  const own = views.map((view) =>
    view.id === 'run' ? { ...view, ownLayout: true, page: Run } : view,
  );
  const open = async () => {
    window.history.replaceState(null, '', '/projects/p_1/runs/42');
    render(<ExpertsApp views={own} sidebars={sidebars} />);
    return screen.findByRole('link', { name: 'All runs' });
  };

  it('draws only the title and breadcrumbs the page gives', async () => {
    const user = userEvent.setup();
    const step = await open();
    expect(screen.getAllByRole('heading', { level: 1 }).map((item) => item.textContent)).toEqual([
      'Run 42',
    ]);
    await user.click(step);
    expect(where()).toBe('/projects/p_1/runs');
  });

  it('leaves a click with a modifier on a breadcrumb to the browser', async () => {
    const step = await open();
    expect(fireEvent.click(step, { ctrlKey: true })).toBe(true);
    expect(where()).toBe('/projects/p_1/runs/42');
  });

  it('is refused without a page', () => {
    expect(() => compileViews([{ id: 'v', title: 'V', panel: page('V'), ownLayout: true }], {})).toThrow(
      /View "v": .*page/,
    );
  });
});

describe('compileSidebars', () => {
  const compile = (own: ExpertsSidebar[], view: Partial<ExpertsView>) => () =>
    compileSidebars(own, compileViews([{ id: 'v', title: 'V', path: '/v', page: page('V'), ...view }], {}));
  const other: ExpertsSidebar = { id: 'other', title: 'Other' };

  it.each<[string, ExpertsSidebar[], Partial<ExpertsView>, RegExp]>([
    ['a repeated sidebar', [other, other], {}, /Sidebar "other": another sidebar/],
    ['a sidebar without a title', [{ id: 'other' }], {}, /Sidebar "other": .*title/],
    ['a title on main', [{ id: 'main', title: 'Main' }], {}, /Sidebar "main"/],
    [
      'a repeated section',
      [{ ...other, sections: [{ id: 'a', title: 'A' }, { id: 'a', title: 'B' }] }],
      {},
      /Sidebar "other": .*section "a"/,
    ],
    ['a way back from main', [{ id: 'main', back: { view: 'v', title: 'B' } }], {}, /Sidebar "main": .*top/],
    [
      'a way back to an unknown view',
      [{ ...other, back: { view: 'nope', title: 'B' } }],
      {},
      /Sidebar "other": .*"nope"/,
    ],
    [
      'a way back to its own page',
      [{ ...other, back: { view: 'v', title: 'B' } }],
      { sidebar: 'other' },
      /Sidebar "other": .*same sidebar/,
    ],
    ['an unknown sidebar in nav', [], { nav: { nope: {} } }, /View "v": .*"nope"/],
    ['an unknown section', [other], { nav: { other: { section: 'x' } } }, /View "v": .*"x"/],
    ['an unknown sidebar', [], { sidebar: 'nope' }, /View "v": .*"nope"/],
    ['many places and no sidebar', [other], { nav: { main: {}, other: {} } }, /View "v": .*sidebar/],
    [
      'a place without a page',
      [],
      { page: undefined, panel: page('V'), nav: { main: {} } },
      /View "v": .*page/,
    ],
  ])('refuses %s', (_name, own, view, message) => {
    expect(compile(own, view)).toThrow(message);
  });
});
