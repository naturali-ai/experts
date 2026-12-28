// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { lazy, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  ExpertsProvider,
  LocaleProvider,
  MessageContent,
  SidePanel,
  useExperts,
  type ExpertsView,
  type ViewParams,
} from '../src/react/index.js';
import {
  InlineRegistry,
  InlineViewsContext,
  MessagePositionContext,
} from '../src/react/inlineViews.js';

const ORIGIN = window.location.origin;

const Chart = ({ params }: { params: ViewParams }) => <p>Chart of {params.dataset}</p>;

const charts: ExpertsView = {
  id: 'charts',
  title: 'Charts',
  icon: <svg data-testid="charts-icon" />,
  label: (params) => `Dataset ${params.dataset}`,
  path: '/datasets/:dataset',
  page: () => <p>Charts page</p>,
  panel: ({ params }) => <p>Panel of {params.dataset}</p>,
  inline: Chart,
};

const summary: ExpertsView = {
  id: 'summary',
  title: 'Summary',
  path: '/summaries/:summary',
  page: () => <p>Summary page</p>,
  inline: ({ params }) => <p>Summary {params.summary}</p>,
};

const report: ExpertsView = {
  id: 'report',
  title: 'Report',
  path: '/reports/:report',
  page: () => <p>A report.</p>,
  panel: () => <p>Report panel</p>,
};

const url = (path: string) => `${ORIGIN}${path}`;

// What the provider shows, for the tests to read.
const Probe = () => {
  const { sidePanel } = useExperts();
  return <output data-testid="probe">{JSON.stringify(sidePanel)}</output>;
};

const probe = () => JSON.parse(screen.getByTestId('probe').textContent!) as unknown;

/** The assistant's messages, in order, as the chat renders them. */
const Messages = (props: { texts: string[] }) => {
  const [registry] = useState(() => new InlineRegistry());
  return (
    <InlineViewsContext.Provider value={registry}>
      {props.texts.map((content, index) => (
        <div key={index} data-testid={`message-${index}`}>
          <MessagePositionContext.Provider value={index}>
            <MessageContent message={{ id: `m${index}`, role: 'assistant', content }} />
          </MessagePositionContext.Provider>
        </div>
      ))}
    </InlineViewsContext.Provider>
  );
};

const show = (texts: string[], views: ExpertsView[] = [charts, summary, report], locale?: string) => {
  const tree: ReactNode = (
    <ExpertsProvider views={views}>
      <Messages texts={texts} />
      <SidePanel />
      <Probe />
    </ExpertsProvider>
  );
  return render(locale ? <LocaleProvider locale={locale}>{tree}</LocaleProvider> : tree);
};

const frames = () => document.querySelectorAll('.experts-inline-frame');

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
  vi.restoreAllMocks();
});

describe('inline views in the chat', () => {
  it('shows a view with panel and inline, cited alone, in its frame; "View details" opens its panel', async () => {
    const user = userEvent.setup();
    show([`Here is the chart:\n\n${url('/datasets/d1')}\n\nAnything else?`]);
    const frame = (await screen.findByText('Chart of d1')).closest('section')!;
    expect(frame.className).toBe('experts-inline-frame');
    expect(within(frame).getByText('Dataset d1')).toBeTruthy();
    expect(within(frame).getByTestId('charts-icon')).toBeTruthy();
    // No chip in its place.
    expect(screen.queryByRole('link', { name: 'Dataset d1' })).toBeNull();
    expect(screen.getByText('Here is the chart:')).toBeTruthy();
    await user.click(within(frame).getByRole('button', { name: 'View details' }));
    expect(probe()).toEqual({ viewId: 'charts', params: { dataset: 'd1' } });
    expect(await screen.findByText('Panel of d1')).toBeTruthy();
  });

  it('shows the frame without "View details" when the view has no panel', async () => {
    show([url('/summaries/s1')]);
    const frame = (await screen.findByText('Summary s1')).closest('section')!;
    expect(within(frame).getByText('Summary')).toBeTruthy();
    expect(within(frame).queryByRole('button')).toBeNull();
  });

  it('makes "View details" a button reached by keyboard, named from the catalog', async () => {
    const user = userEvent.setup();
    show([url('/datasets/d1')], undefined, 'pt-BR');
    await screen.findByText('Chart of d1');
    await user.tab();
    const button = screen.getByRole('button', { name: 'Ver detalhes' });
    expect(button.tagName).toBe('BUTTON');
    expect(document.activeElement).toBe(button);
    await user.keyboard('{Enter}');
    expect(probe()).toEqual({ viewId: 'charts', params: { dataset: 'd1' } });
    cleanup();
    show([url('/datasets/d1')]);
    expect(await screen.findByRole('button', { name: 'View details' })).toBeTruthy();
  });

  it('keeps the chip for a view without inline (rule 1)', async () => {
    show([url('/reports/r1')]);
    const chip = await screen.findByRole('link', { name: 'Report' });
    expect(chip.closest('p')).toBeTruthy();
    expect(frames()).toHaveLength(0);
  });

  it('keeps the chip for a URL inside a sentence (rule 2)', async () => {
    show([`See ${url('/datasets/d1')} for the chart.`]);
    expect(await screen.findByRole('link', { name: 'Dataset d1' })).toBeTruthy();
    expect(frames()).toHaveLength(0);
    expect(screen.queryByText('Chart of d1')).toBeNull();
  });

  it('holds the place with the chip while the component loads (rule 4)', async () => {
    let ready: (module: { default: ComponentType<{ params: ViewParams }> }) => void = () => {};
    const Slow = lazy(() => new Promise<{ default: ComponentType<{ params: ViewParams }> }>((resolve) => (ready = resolve)));
    show([url('/datasets/d1')], [{ ...charts, inline: Slow }]);
    const chip = await screen.findByRole('link', { name: 'Dataset d1' });
    expect(chip.closest('.experts-inline')).toBeTruthy();
    expect(frames()).toHaveLength(0);
    await act(async () => ready({ default: Chart }));
    expect(await screen.findByText('Chart of d1')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Dataset d1' })).toBeNull();
  });

  it('renders the first occurrence of a URL in the chat; a later chip scrolls to it (rule 5)', async () => {
    const user = userEvent.setup();
    // jsdom does not scroll.
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    onTestFinished(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });
    show([url('/datasets/d1'), `Again:\n\n${url('/datasets/d1')}`, `And in a sentence: ${url('/datasets/d1')} here.`]);
    await screen.findByText('Chart of d1');
    await waitFor(() => expect(frames()).toHaveLength(1));
    expect(within(screen.getByTestId('message-0')).getByText('Chart of d1')).toBeTruthy();
    const later = within(screen.getByTestId('message-1')).getByRole('link', { name: 'Dataset d1' });
    await user.click(later);
    const target = screen.getByTestId('message-0').querySelector('.experts-inline')!;
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled.mock.contexts[0]).toBe(target);
    expect(document.activeElement).toBe(target);
    expect(probe()).toBeNull();
    await user.click(within(screen.getByTestId('message-2')).getByRole('link', { name: 'Dataset d1' }));
    expect(scrolled).toHaveBeenCalledTimes(2);
    expect(probe()).toBeNull();
  });

  it('keeps the same params while the chat re-renders', async () => {
    const reads: ViewParams[] = [];
    const Reading = ({ params }: { params: ViewParams }) => {
      useEffect(() => {
        reads.push(params);
      }, [params]);
      return <p>Read {params.dataset}</p>;
    };
    const views = [{ ...charts, inline: Reading }];
    const tree = (texts: string[]) => (
      <ExpertsProvider views={views}>
        <Messages texts={texts} />
      </ExpertsProvider>
    );
    const { rerender } = render(tree([url('/datasets/d1')]));
    await screen.findByText('Read d1');
    rerender(tree([url('/datasets/d1'), 'More text.']));
    await screen.findByText('More text.');
    expect(reads).toEqual([{ dataset: 'd1' }]);
  });

  it('renders the chip when the component throws, and keeps the message (rule 6)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = () => {
      throw new Error('broken chart');
    };
    show([`Before.\n\n${url('/datasets/d1')}\n\nAfter.`], [{ ...charts, inline: Broken }]);
    expect(await screen.findByRole('link', { name: 'Dataset d1' })).toBeTruthy();
    expect(frames()).toHaveLength(0);
    expect(screen.getByText('Before.')).toBeTruthy();
    expect(screen.getByText('After.')).toBeTruthy();
  });
});
