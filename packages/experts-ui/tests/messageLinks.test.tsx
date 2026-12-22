// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ExpertsProvider,
  MessageContent,
  useExperts,
  type ChatMessage,
  type ExpertsView,
} from '../src/react/index.js';
import { splitMessage, trimUrl } from '../src/react/messageLinks.js';

const ORIGIN = window.location.origin;

const runs: ExpertsView = {
  id: 'runs',
  title: 'Runs',
  icon: <svg data-testid="runs-icon" />,
  path: '/projects/:project/runs',
  panel: ({ params }) => <p>Runs of {params.project}</p>,
  page: () => <p>Runs page</p>,
  parse: (params) => (params.project?.startsWith('p_') ? params : null),
};

const report: ExpertsView = {
  id: 'report',
  title: 'Report',
  path: '/reports/:report',
  page: () => <p>A report.</p>,
};

const assistant = (content: string): ChatMessage => ({ id: 'm', role: 'assistant', content });

// What the provider shows, for the tests to read.
const Probe = () => {
  const { sidePanel, page } = useExperts();
  return (
    <output data-testid="probe">
      {JSON.stringify({ sidePanel, page: page.kind === 'view' ? page : page.kind })}
    </output>
  );
};

const Wrap = (props: { children: ReactNode }) => (
  <ExpertsProvider views={[runs, report]}>
    {props.children}
    <Probe />
  </ExpertsProvider>
);

const show = (message: ChatMessage, streaming?: boolean) =>
  render(
    <Wrap>
      <div data-testid="content">
        <MessageContent message={message} streaming={streaming} />
      </div>
    </Wrap>,
  );

const content = () => screen.getByTestId('content');
const probe = () => JSON.parse(screen.getByTestId('probe').textContent!) as Record<string, unknown>;

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 401 })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('splitMessage', () => {
  it('finds URLs anywhere, inside bold runs too', () => {
    expect(splitMessage('a https://x.test/a b **c https://x.test/b** d')).toEqual([
      {
        bold: false,
        parts: [
          { kind: 'text', text: 'a ' },
          { kind: 'url', url: 'https://x.test/a' },
          { kind: 'text', text: ' b ' },
        ],
      },
      {
        bold: true,
        parts: [
          { kind: 'text', text: 'c ' },
          { kind: 'url', url: 'https://x.test/b' },
        ],
      },
      { bold: false, parts: [{ kind: 'text', text: ' d' }] },
    ]);
  });

  it('leaves a trailing URL as text while streaming', () => {
    expect(splitMessage('see https://x.test/a', true)).toEqual([
      { bold: false, parts: [{ kind: 'text', text: 'see https://x.test/a' }] },
    ]);
    expect(splitMessage('see https://x.test/a ', true)[0]!.parts[1]).toEqual({
      kind: 'url',
      url: 'https://x.test/a',
    });
  });

  it.each([
    ['https://x.test/a.', 'https://x.test/a'],
    ['https://x.test/a?!', 'https://x.test/a'],
    ['https://x.test/a)', 'https://x.test/a'],
    ['https://x.test/a_(b)', 'https://x.test/a_(b)'],
    ['https://x.test/a_(b)).', 'https://x.test/a_(b)'],
    ['https://x.test/a**', 'https://x.test/a'],
  ])('trims %s to %s', (raw, url) => {
    expect(trimUrl(raw)).toBe(url);
  });
});

describe('<MessageContent/> with view links', () => {
  it('shows a chip for a view’s URL mid-message, and several', async () => {
    show(
      assistant(
        `See ${ORIGIN}/projects/p_1/runs?status=failed and ${ORIGIN}/reports/r%201 for more.`,
      ),
    );
    const chip = await screen.findByRole('link', { name: 'Runs' });
    expect(chip.getAttribute('href')).toBe('/projects/p_1/runs?status=failed');
    expect(chip.getAttribute('title')).toBe(`${ORIGIN}/projects/p_1/runs?status=failed`);
    expect(screen.getByTestId('runs-icon')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Report' }).getAttribute('href')).toBe(
      '/reports/r%201',
    );
    expect(content().textContent).toBe('See Runs and Report for more.');
  });

  it.each([
    ['a foreign origin', 'https://elsewhere.test/projects/p_1/runs'],
    ['an unknown path', `${ORIGIN}/projects/p_1/costs`],
    ['params parse rejects', `${ORIGIN}/projects/x/runs`],
    ['a library page', `${ORIGIN}/data`],
  ])('links %s in a tab of its own, not as a chip', async (_, url) => {
    show(assistant(`Look: ${url} now`));
    const link = await screen.findByRole('link', { name: url });
    expect(link.className).toBe('experts-link');
    expect(link.getAttribute('href')).toBe(url);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(content().textContent).toBe(`Look: ${url} now`);
  });

  it('keeps trailing punctuation and a closing parenthesis as text after the chip', async () => {
    show(assistant(`Open it (${ORIGIN}/projects/p_1/runs). Or ${ORIGIN}/reports/r1!`));
    expect((await screen.findByRole('link', { name: 'Runs' })).getAttribute('href')).toBe(
      '/projects/p_1/runs',
    );
    expect(content().textContent).toBe('Open it (Runs). Or Report!');
  });

  it('keeps bold around a chip', async () => {
    show(assistant(`**Here: ${ORIGIN}/reports/r1** done`));
    const chip = await screen.findByRole('link', { name: 'Report' });
    expect(chip.closest('strong')?.textContent).toBe('Here: Report');
  });

  it.each([ORIGIN, ''])('names the chip by a markdown link’s text (origin "%s")', async (origin) => {
    show(assistant(`See [Sandbox 2](${origin}/projects/p_1/runs).`));
    const chip = await screen.findByRole('link', { name: 'Sandbox 2' });
    expect(chip.getAttribute('href')).toBe('/projects/p_1/runs');
    expect(content().textContent).toBe('See Sandbox 2.');
  });

  it('names a bare URL’s chip by the view’s label, or its title without one', async () => {
    const named: ExpertsView = {
      ...runs,
      label: ({ project }) => (project === 'p_1' ? 'Runs of Sandbox 2' : undefined),
    };
    render(
      <ExpertsProvider views={[named]}>
        <MessageContent
          message={assistant(`${ORIGIN}/projects/p_1/runs ${ORIGIN}/projects/p_2/runs`)}
        />
      </ExpertsProvider>,
    );
    const names = (await screen.findAllByRole('link')).map((chip) => chip.textContent);
    expect(names).toEqual(['Runs of Sandbox 2', 'Runs']);
  });

  it('keeps a view’s URL in the person’s own message as text', async () => {
    const url = `${ORIGIN}/projects/p_1/runs`;
    show({ id: 'u', role: 'user', content: `Is ${url} right?` });
    await screen.findByTestId('content');
    expect(screen.queryByRole('link')).toBeNull();
    expect(content().textContent).toBe(`Is ${url} right?`);
  });

  it('turns a streaming URL into a chip once whitespace follows or the turn ends', async () => {
    const url = `${ORIGIN}/projects/p_1/runs`;
    const view = (message: ChatMessage, streaming?: boolean) => (
      <Wrap>
        <div data-testid="content">
          <MessageContent message={message} streaming={streaming} />
        </div>
      </Wrap>
    );
    const { rerender } = render(view(assistant(`Here: ${url}`), true));
    await screen.findByTestId('content');
    expect(screen.queryByRole('link')).toBeNull();
    expect(content().textContent).toBe(`Here: ${url}`);

    rerender(view(assistant(`Here: ${url} and`), true));
    expect(screen.getByRole('link', { name: 'Runs' })).toBeTruthy();

    rerender(view(assistant(`Here: ${url}`), true));
    expect(screen.queryByRole('link')).toBeNull();
    rerender(view(assistant(`Here: ${url}`)));
    expect(screen.getByRole('link', { name: 'Runs' })).toBeTruthy();
  });

  it('opens a view with a panel in the side panel on a plain click, and on Enter', async () => {
    const user = userEvent.setup();
    show(assistant(`${ORIGIN}/projects/p_1/runs?status=failed`));
    await user.click(await screen.findByRole('link', { name: 'Runs' }));
    expect(probe().sidePanel).toEqual({
      viewId: 'runs',
      params: { project: 'p_1', status: 'failed' },
    });
    expect(window.location.pathname).toBe('/');

    cleanup();
    show(assistant(`${ORIGIN}/projects/p_2/runs`));
    const chip = await screen.findByRole('link', { name: 'Runs' });
    chip.focus();
    await user.keyboard('{Enter}');
    expect(probe().sidePanel).toEqual({ viewId: 'runs', params: { project: 'p_2' } });
  });

  it('goes to the page of a view without a panel on a plain click', async () => {
    const user = userEvent.setup();
    show(assistant(`${ORIGIN}/reports/r1`));
    await user.click(await screen.findByRole('link', { name: 'Report' }));
    expect(window.location.pathname).toBe('/reports/r1');
    await waitFor(() =>
      expect(probe().page).toEqual({ kind: 'view', viewId: 'report', params: { report: 'r1' } }),
    );
    expect(probe().sidePanel).toBeNull();
  });

  it('leaves a modified or middle click to the browser', async () => {
    show(assistant(`${ORIGIN}/reports/r1 and ${ORIGIN}/projects/p_1/runs`));
    const runsChip = await screen.findByRole('link', { name: 'Runs' });
    const reportChip = screen.getByRole('link', { name: 'Report' });
    // After the app's handler: whether it took the click; then no jsdom navigation.
    const taken: boolean[] = [];
    const after = (event: Event) => {
      taken.push(event.defaultPrevented);
      event.preventDefault();
    };
    window.addEventListener('click', after);
    try {
      for (const chip of [runsChip, reportChip]) {
        for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
          fireEvent(chip, new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
        }
      }
    } finally {
      window.removeEventListener('click', after);
    }
    expect(taken).toEqual(Array(8).fill(false));
    expect(probe().sidePanel).toBeNull();
    expect(window.location.pathname).toBe('/');
  });

  it('renders no chip on the server, and hydrates into one', async () => {
    const url = `${ORIGIN}/projects/p_1/runs`;
    const tree = (
      <ExpertsProvider views={[runs]}>
        <MessageContent message={assistant(`See ${url} now`)} />
      </ExpertsProvider>
    );
    const html = renderToString(tree);
    expect(html).not.toContain('<a');
    expect(html.replaceAll('<!-- -->', '')).toContain(`See ${url} now`);

    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const root = await act(async () => hydrateRoot(container, tree));
    expect(within(container).getByRole('link', { name: 'Runs' })).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
    errors.mockRestore();
  });
});
