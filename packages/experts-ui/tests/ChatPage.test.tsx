// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DatasetVisualization,
  ExpertsApp,
  sampleDefaults,
  useExperts,
  type ChatMessage,
  type ExpertsView,
} from '../src/react/index.js';

let routes: Record<string, { status: number; body?: unknown }[]>;

const session = (id: string, name: string | null) => ({
  id,
  name,
  status: 'open',
  created_at: '2026-12-10T10:00:00.000Z',
  last_activity_at: null,
});

const signedIn = { status: 200, body: { actor: { id: 'actor_ana', email: 'ana@example.com' } } };

const openSession = (messages: { id: string; role: string; content: string }[]) => {
  window.history.replaceState(null, '', '/?session=sess_1');
  routes['GET session'] = [signedIn];
  routes['GET chat/sessions'] = [
    { status: 200, body: { sessions: [session('sess_1', 'Overtime')], next_cursor: null } },
  ];
  routes['GET chat/sessions/sess_1/messages'] = [{ status: 200, body: { messages } }];
};

const chartPanel: ExpertsView = {
  id: 'chart',
  title: 'Chart',
  panel: ({ params }) => <p>{params.metric ? `Chart of ${params.metric}` : 'No chart yet.'}</p>,
};

const notesPanel: ExpertsView = {
  id: 'notes',
  title: 'Notes',
  panel: () => <p>Your notes.</p>,
};

// A view with a page only: never in the side panel.
const reportPage: ExpertsView = {
  id: 'report',
  title: 'Report',
  path: '/reports/:report',
  page: () => <p>A report.</p>,
};

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  window.localStorage.clear();
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${input.replace('/api/experts/', '')}`;
      const route = routes[key]?.shift();
      if (!route) throw new Error(`unexpected ${key}`);
      return new Response(route.body === undefined ? null : JSON.stringify(route.body), {
        status: route.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the chat page', () => {
  it('names the open conversation in its header and shows and hides the details', async () => {
    const user = userEvent.setup();
    openSession([{ id: 'doc_1', role: 'user', content: 'Was the notice right?' }]);
    render(<ExpertsApp />);

    expect(await screen.findByText('Was the notice right?')).toBeTruthy();
    const header = document.querySelector<HTMLElement>('.experts-chat__header')!;
    expect(within(header).getByRole('heading', { name: 'Overtime' })).toBeTruthy();
    expect(within(header).getByRole('button', { name: 'New conversation' })).toBeTruthy();
    const details = screen.getByRole('button', { name: 'Details' });
    expect(details.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: 'Details' })).toBeTruthy();

    await user.click(details);
    expect(details.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('region', { name: 'Details' })).toBeNull();

    await user.click(details);
    expect(screen.getByRole('region', { name: 'Details' })).toBeTruthy();
  });

  it('has no side panel without views', async () => {
    openSession([]);
    render(<ExpertsApp />);
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();
  });

  it('opens the side panel on the list of panels, shows one and closes, hiding the details', async () => {
    const user = userEvent.setup();
    openSession([]);
    render(<ExpertsApp views={[chartPanel, notesPanel, reportPage]} />);
    await screen.findByText('Ask anything to start.');

    await user.click(screen.getByRole('button', { name: 'Open a panel' }));
    const list = screen.getByRole('complementary', { name: 'Panels' });
    const items = within(within(list).getByRole('list')).getAllByRole('button');
    expect(items.map((item) => item.textContent)).toEqual(['Chart', 'Notes']);
    expect(screen.queryByRole('region', { name: 'Details' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Details' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();

    await user.click(within(list).getByRole('button', { name: 'Notes' }));
    const notes = screen.getByRole('complementary', { name: 'Notes' });
    expect(within(notes).getByText('Your notes.')).toBeTruthy();

    await user.click(within(notes).getByRole('button', { name: 'Open a panel' }));
    expect(screen.getByRole('complementary', { name: 'Panels' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Close the panel' }));
    expect(screen.queryByRole('complementary', { name: 'Panels' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Details' })).toBeTruthy();
  });

  it('lets a message open a view in the side panel with its params', async () => {
    const user = userEvent.setup();
    openSession([{ id: 'doc_1', role: 'assistant', content: 'chart:hours' }]);
    const Content = ({ message }: { message: ChatMessage }) => {
      const { openPanel } = useExperts();
      const [kind, metric = ''] = message.content.split(':');
      return kind === 'chart' ? (
        <button type="button" onClick={() => openPanel('chart', { metric })}>
          See the chart
        </button>
      ) : (
        <>{message.content}</>
      );
    };
    render(<ExpertsApp views={[chartPanel]} components={{ MessageContent: Content }} />);

    await user.click(await screen.findByRole('button', { name: 'See the chart' }));
    const panel = screen.getByRole('complementary', { name: 'Chart' });
    expect(within(panel).getByText('Chart of hours')).toBeTruthy();
  });

  it('resizes the side panel from its edge and keeps the width', async () => {
    const user = userEvent.setup();
    openSession([]);
    render(<ExpertsApp views={[chartPanel]} />);
    await screen.findByText('Ask anything to start.');

    await user.click(screen.getByRole('button', { name: 'Open a panel' }));
    const edge = screen.getByRole('separator', { name: 'Resize the panel' });
    edge.focus();
    await user.keyboard('{ArrowLeft}');
    const width = Number(edge.getAttribute('aria-valuenow'));
    expect(width).toBeGreaterThan(0);
    expect(screen.getByRole('complementary', { name: 'Panels' }).style.width).toBe(`${width}px`);
    expect(window.localStorage.getItem('experts:side-panel-width')).toBe(String(width));
  });

  it('leaves out the header and the side panel when they are removed', async () => {
    openSession([]);
    render(
      <ExpertsApp views={[chartPanel]} components={{ ChatHeader: null, SidePanel: null }} />,
    );
    await screen.findByText('Ask anything to start.');
    expect(document.querySelector('.experts-chat__header')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();
  });
  it('has no side panel when no view has a panel', async () => {
    openSession([]);
    render(<ExpertsApp views={[reportPage]} />);
    expect(await screen.findByText('Ask anything to start.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();
  });

  it('opens the list for a view whose parse rejects the params', async () => {
    const user = userEvent.setup();
    openSession([]);
    const checked: ExpertsView = {
      ...chartPanel,
      parse: (params) => (params.metric === 'hours' ? { metric: 'Hours' } : null),
    };
    const Open = () => {
      const { openPanel } = useExperts();
      return (
        <>
          <button type="button" onClick={() => openPanel('chart', { metric: 'hours' })}>
            Good
          </button>
          <button type="button" onClick={() => openPanel('chart', { metric: '<script>' })}>
            Bad
          </button>
        </>
      );
    };
    render(<ExpertsApp views={[checked]} components={{ SessionDetails: Open }} />);
    await screen.findByText('Ask anything to start.');

    await user.click(screen.getByRole('button', { name: 'Good' }));
    const panel = screen.getByRole('complementary', { name: 'Chart' });
    expect(within(panel).getByText('Chart of Hours')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close the panel' }));

    await user.click(screen.getByRole('button', { name: 'Bad' }));
    expect(screen.getByRole('complementary', { name: 'Panels' })).toBeTruthy();
  });

  describe('a view that needs params', () => {
    // As a dataset version: named by its URL only, with nothing to show without one.
    const datasetView: ExpertsView = {
      id: 'dataset',
      title: 'Dataset version',
      path: '/datasets/:dataset/versions/:version',
      panel: () => (
        <DatasetVisualization
          kind="sample"
          status="ready"
          data={{ columns: [{ name: 'region', type: 'text' }], rows: [['Norte']], tail: [], total: 1 }}
          settings={sampleDefaults}
          onSettingsChange={() => {}}
        />
      ),
      page: () => <p>The version's page.</p>,
      parse: ({ dataset, version }) =>
        /^d_\d+$/.test(dataset ?? '') && /^\d+$/.test(version ?? '')
          ? { dataset: dataset!, version: version! }
          : null,
    };
    const url = `${window.location.origin}/datasets/d_1/versions/2`;

    it('opens from its chip in a message, with a link to its page', async () => {
      const user = userEvent.setup();
      openSession([{ id: 'doc_1', role: 'assistant', content: `Here it is: ${url}` }]);
      render(<ExpertsApp views={[datasetView]} />);

      await user.click(await screen.findByRole('link', { name: 'Dataset version' }));
      const panel = screen.getByRole('complementary', { name: 'Dataset version' });
      expect(within(panel).getByRole('table')).toBeTruthy();
      expect(within(panel).getByText('Norte')).toBeTruthy();
      expect(
        within(panel).getByRole('link', { name: 'Open full page' }).getAttribute('href'),
      ).toBe('/datasets/d_1/versions/2');
      expect(window.location.pathname).toBe('/');
    });

    it('is not in the list of panels', async () => {
      const user = userEvent.setup();
      openSession([]);
      render(<ExpertsApp views={[datasetView, notesPanel]} />);
      await screen.findByText('Ask anything to start.');

      await user.click(screen.getByRole('button', { name: 'Open a panel' }));
      const list = screen.getByRole('complementary', { name: 'Panels' });
      const items = within(within(list).getByRole('list')).getAllByRole('button');
      expect(items.map((item) => item.textContent)).toEqual(['Notes']);
    });

    it('leaves out the buttons that open the list when no other view has a panel', async () => {
      const user = userEvent.setup();
      openSession([{ id: 'doc_1', role: 'assistant', content: `Here it is: ${url}` }]);
      render(<ExpertsApp views={[datasetView]} />);

      const chip = await screen.findByRole('link', { name: 'Dataset version' });
      expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();
      await user.click(chip);
      expect(screen.getByRole('complementary', { name: 'Dataset version' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Open a panel' })).toBeNull();
    });

    it('is not in the list when its parse throws without them', async () => {
      const user = userEvent.setup();
      openSession([]);
      const careless: ExpertsView = {
        ...datasetView,
        parse: (params) => (params.dataset!.startsWith('d_') ? params : null),
      };
      render(<ExpertsApp views={[careless, notesPanel]} />);
      await screen.findByText('Ask anything to start.');

      await user.click(screen.getByRole('button', { name: 'Open a panel' }));
      expect(screen.queryByRole('button', { name: 'Dataset version' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Notes' })).toBeTruthy();
    });
  });

  describe('the full-page link', () => {
    // A view with a panel and a page.
    const runsView: ExpertsView = {
      id: 'runs',
      title: 'Runs',
      path: '/projects/:project/runs',
      panel: ({ params }) => <p>Runs of {params.project}</p>,
      page: () => <p>The runs page.</p>,
    };
    const Open = () => {
      const { openPanel } = useExperts();
      return (
        <>
          <button type="button" onClick={() => openPanel('runs', { project: 'p_1', status: 'failed' })}>
            Runs
          </button>
          <button type="button" onClick={() => openPanel('chart', { metric: 'hours' })}>
            Chart
          </button>
        </>
      );
    };

    it('links a view with a page to it, and no other', async () => {
      const user = userEvent.setup();
      openSession([]);
      render(<ExpertsApp views={[runsView, chartPanel]} components={{ SessionDetails: Open }} />);
      await screen.findByText('Ask anything to start.');

      await user.click(screen.getByRole('button', { name: 'Runs' }));
      const runs = screen.getByRole('complementary', { name: 'Runs' });
      expect(
        within(runs).getByRole('link', { name: 'Open full page' }).getAttribute('href'),
      ).toBe('/projects/p_1/runs?status=failed');

      await user.click(screen.getByRole('button', { name: 'Close the panel' }));
      await user.click(screen.getByRole('button', { name: 'Chart' }));
      const chart = screen.getByRole('complementary', { name: 'Chart' });
      expect(within(chart).queryByRole('link', { name: 'Open full page' })).toBeNull();

      await user.click(within(chart).getByRole('button', { name: 'Open a panel' }));
      expect(screen.queryByRole('link', { name: 'Open full page' })).toBeNull();
    });

    it('opens the page in the app on a plain click and closes the side panel', async () => {
      const user = userEvent.setup();
      openSession([]);
      render(<ExpertsApp views={[runsView]} components={{ SessionDetails: Open }} />);
      await screen.findByText('Ask anything to start.');

      await user.click(screen.getByRole('button', { name: 'Runs' }));
      const length = window.history.length;
      await user.click(screen.getByRole('link', { name: 'Open full page' }));
      expect(`${window.location.pathname}${window.location.search}`).toBe(
        '/projects/p_1/runs?status=failed',
      );
      expect(window.history.length).toBe(length + 1);
      expect(screen.queryByRole('complementary', { name: 'Runs' })).toBeNull();
    });

    it('leaves a modified click to the browser', async () => {
      const user = userEvent.setup();
      openSession([]);
      render(<ExpertsApp views={[runsView]} components={{ SessionDetails: Open }} />);
      await screen.findByText('Ask anything to start.');
      await user.click(screen.getByRole('button', { name: 'Runs' }));
      const link = screen.getByRole('link', { name: 'Open full page' });

      for (const modifier of ['ctrlKey', 'metaKey'] as const) {
        const click = new MouseEvent('click', { bubbles: true, cancelable: true, [modifier]: true });
        // A listener after React's sees whether the app took the click.
        let prevented: boolean | null = null;
        const watch = (event: Event) => {
          prevented = event.defaultPrevented;
          event.preventDefault(); // jsdom would navigate otherwise
        };
        document.addEventListener('click', watch);
        link.dispatchEvent(click);
        document.removeEventListener('click', watch);
        expect(prevented).toBe(false);
      }
      expect(window.location.pathname).toBe('/');
      expect(screen.getByRole('complementary', { name: 'Runs' })).toBeTruthy();
    });
  });

  it('moves focus into the side panel as it opens and back to the opener as it closes', async () => {
    const user = userEvent.setup();
    openSession([]);
    render(<ExpertsApp views={[chartPanel, notesPanel]} />);
    await screen.findByText('Ask anything to start.');

    const opener = screen.getByRole('button', { name: 'Open a panel' });
    await user.click(opener);
    const list = screen.getByRole('complementary', { name: 'Panels' });
    expect(document.activeElement).toBe(within(list).getByRole('heading', { name: 'Panels' }));

    await user.click(within(list).getByRole('button', { name: 'Notes' }));
    const notes = screen.getByRole('complementary', { name: 'Notes' });
    expect(document.activeElement).toBe(within(notes).getByRole('heading', { name: 'Notes' }));

    await user.click(within(notes).getByRole('button', { name: 'Close the panel' }));
    expect(screen.queryByRole('complementary', { name: 'Notes' })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('leaves focus where the person moved it when the side panel closes', async () => {
    const user = userEvent.setup();
    openSession([]);
    render(<ExpertsApp views={[chartPanel]} />);
    await screen.findByText('Ask anything to start.');

    await user.click(screen.getByRole('button', { name: 'Open a panel' }));
    const details = screen.getByRole('button', { name: 'Details' });
    await user.click(details);
    expect(screen.queryByRole('complementary', { name: 'Panels' })).toBeNull();
    expect(document.activeElement).toBe(details);
  });
});
