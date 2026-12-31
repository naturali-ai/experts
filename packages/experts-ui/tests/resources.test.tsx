// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CopyField,
  ExpertsProvider,
  Facts,
  PageLink,
  ResourceList,
  ResourceRow,
  StatusBadge,
  TextField,
  type ExpertsView,
} from '../src/react/index.js';

afterEach(cleanup);

describe('<PageLink/>', () => {
  const views: ExpertsView[] = [
    { id: 'run', title: 'Run', path: '/runs/:run', page: () => null },
    { id: 'panel', title: 'Panel', panel: () => null },
  ];
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <ExpertsProvider
      views={views}
      fetch={async () => new Response(JSON.stringify({ actor: null, methods: { providers: [], email: true } }))}
    >
      {children}
    </ExpertsProvider>
  );

  beforeEach(() => window.history.replaceState(null, '', '/'));

  it('goes to the page inside the app on a plain click only', async () => {
    render(<PageLink view="run" params={{ run: 'r 1' }}>Run 1</PageLink>, { wrapper });
    const link = screen.getByRole('link', { name: 'Run 1' });
    expect(link.getAttribute('href')).toBe('/runs/r%201');
    const opened = createEvent.click(link, { ctrlKey: true });
    // jsdom follows no link; what matters is that the browser would.
    fireEvent(link, opened);
    expect(opened.defaultPrevented).toBe(false);
    expect(window.location.pathname).toBe('/');
    await userEvent.click(link);
    await waitFor(() => expect(window.location.pathname).toBe('/runs/r%201'));
  });

  it('is only its text without a page for the params', () => {
    render(
      <>
        <PageLink view="run">Run</PageLink>
        <PageLink view="panel">Panel</PageLink>
      </>,
      { wrapper },
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.body.textContent).toBe('RunPanel');
  });
});

describe('<ResourceList/>', () => {
  const row = <ResourceRow title="Run 1" description="Today" status={<StatusBadge>Open</StatusBadge>} />;
  const empty = <p>No runs yet</p>;

  it('shows the rows', () => {
    render(
      <ResourceList label="Runs" empty={empty}>
        {[1, 2].map((id) => (
          <ResourceRow key={id} title={`Run ${id}`} actions={<button type="button">Stop</button>} />
        ))}
      </ResourceList>,
    );
    expect(screen.getByRole('list', { name: 'Runs' })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Stop' })).toHaveLength(2);
    expect(screen.queryByText('No runs yet')).toBeNull();
  });

  it('shows `empty` only once it is ready', () => {
    const { rerender } = render(<ResourceList status="loading" empty={empty} />);
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(screen.queryByText('No runs yet')).toBeNull();
    rerender(<ResourceList status="failed" empty={empty} />);
    expect(screen.getByRole('alert').textContent).toContain('This content could not be shown.');
    expect(screen.queryByText('No runs yet')).toBeNull();
    rerender(<ResourceList empty={empty}>{[]}</ResourceList>);
    expect(screen.getByText('No runs yet')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('says what failed and reads it again', async () => {
    const retry = vi.fn();
    render(<ResourceList status="failed" error="No runs could be read." onRetry={retry} />);
    expect(screen.getByRole('alert').textContent).toContain('No runs could be read.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('keeps the rows while it is read again, and when that fails', () => {
    const { rerender } = render(<ResourceList status="loading">{row}</ResourceList>);
    expect(screen.getByText('Run 1')).toBeTruthy();
    expect(screen.queryByText('Loading…')).toBeNull();
    rerender(<ResourceList status="failed">{row}</ResourceList>);
    expect(screen.getByText('Run 1')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('reads more rows, and again after a failure', async () => {
    const onLoad = vi.fn();
    const { rerender } = render(<ResourceList more={{ onLoad }}>{row}</ResourceList>);
    await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(onLoad).toHaveBeenCalledTimes(1);
    rerender(<ResourceList more={{ onLoad, pending: true }}>{row}</ResourceList>);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Loading…' }).disabled).toBe(true);
    rerender(<ResourceList more={{ onLoad, failed: true }}>{row}</ResourceList>);
    expect(screen.getByRole('alert')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(onLoad).toHaveBeenCalledTimes(2);
  });
});

describe('<Facts/>', () => {
  it('names each value', () => {
    render(<Facts facts={[{ id: 'id', label: 'Id', value: <code>run_1</code> }]} />);
    expect(screen.getByRole('term').textContent).toBe('Id');
    expect(screen.getByRole('definition').textContent).toBe('run_1');
  });
});

describe('<TextField/>', () => {
  it('ties the label, the hint and the error to the input', () => {
    const { rerender } = render(<TextField label="Name" hint="Lowercase." name="name" required />);
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
    const described = () =>
      input
        .getAttribute('aria-describedby')!
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent);
    expect(input.required).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(described()).toEqual(['Lowercase.']);
    rerender(<TextField label="Name" hint="Lowercase." error="Taken." name="name" required />);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(described()).toEqual(['Lowercase.', 'Taken.']);
    expect(screen.getByRole('alert').textContent).toBe('Taken.');
  });

  it('describes a plain field with nothing', () => {
    render(<TextField label="Name" />);
    expect(screen.getByRole('textbox').hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('<CopyField/>', () => {
  it.each([false, true])('names, describes and copies its value (multiline: %s)', async (multiline) => {
    const user = userEvent.setup();
    render(<CopyField label="Command" value="run --code 1" hint="Works once." multiline={multiline} />);
    const field = screen.getByRole(multiline ? 'group' : 'textbox', { name: 'Command' });
    expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toBe('Works once.');
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe('run --code 1');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  });
});
