// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { PageLayout, PageSection, PageTabs } from '../src/react/index.js';

afterEach(cleanup);

describe('<PageLayout/>', () => {
  it('draws the breadcrumbs, the header and the sections of a page', async () => {
    const user = userEvent.setup();
    const toProjects = vi.fn();
    render(
      <PageLayout
        breadcrumbs={[
          { label: 'Projects', onSelect: toProjects },
          { label: 'Docs', href: '/docs' },
          { label: 'Settings' },
        ]}
        eyebrow="Project"
        title="Settings"
        description="What the project does on its own."
        actions={<button type="button">Save</button>}
        className="my-page"
      >
        <PageSection title="Members" description="Who works here.">
          <p>Ana</p>
        </PageSection>
      </PageLayout>,
    );

    const trail = screen.getByRole('navigation', { name: 'Breadcrumbs' });
    const steps = within(trail).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual(['Projects', 'Docs', 'Settings']);
    expect(within(trail).getByRole('link', { name: 'Docs' }).getAttribute('href')).toBe('/docs');
    expect(within(trail).getByText('Settings').getAttribute('aria-current')).toBe('page');
    await user.click(within(trail).getByRole('button', { name: 'Projects' }));
    expect(toProjects).toHaveBeenCalledOnce();

    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
    expect(screen.getByText('Project').className).toBe('experts-label');
    expect(screen.getByText('What the project does on its own.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    const members = screen.getByRole('heading', { level: 2, name: 'Members' }).closest('section');
    expect(members?.className).toBe('experts-page__section');
    expect(within(members as HTMLElement).getByText('Ana')).toBeTruthy();
    expect(trail.closest('.experts-page')?.classList.contains('my-page')).toBe(true);
  });

  it('follows a link in the app without reloading when it also has onSelect', async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    render(
      <PageLayout breadcrumbs={[{ label: 'Home', href: '/', onSelect: open }, { label: 'Here' }]} />,
    );
    await user.click(screen.getByRole('link', { name: 'Home' }));
    expect(open).toHaveBeenCalledOnce();
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('<PageTabs/>', () => {
  const Views = (props: { onSelect: (id: string) => void }) => {
    const [selected, setSelected] = useState('first');
    return (
      <PageTabs
        label="Views"
        tabs={[
          { id: 'first', label: 'First' },
          { id: 'second', label: 'Second' },
          { id: 'third', label: 'Third' },
        ]}
        selected={selected}
        onSelect={(id) => {
          setSelected(id);
          props.onSelect(id);
        }}
        idPrefix="views"
        panelId="views-panel"
      />
    );
  };

  it('selects a tab by click and moves with the arrow keys, Home and End', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Views onSelect={onSelect} />);

    const tabs = within(screen.getByRole('tablist', { name: 'Views' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    expect(tabs[1]?.id).toBe('views-second');
    expect(tabs[1]?.getAttribute('aria-controls')).toBe('views-panel');

    await user.click(screen.getByRole('tab', { name: 'Second' }));
    expect(onSelect).toHaveBeenLastCalledWith('second');
    expect(screen.getByRole('tab', { name: 'Second' }).getAttribute('aria-selected')).toBe('true');

    await user.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('third');
    expect(document.activeElement?.textContent).toBe('Third');
    await user.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('first');
    await user.keyboard('{ArrowLeft}');
    expect(onSelect).toHaveBeenLastCalledWith('third');
    await user.keyboard('{Home}');
    expect(onSelect).toHaveBeenLastCalledWith('first');
    await user.keyboard('{End}');
    expect(onSelect).toHaveBeenLastCalledWith('third');
    expect(screen.getByRole('tab', { name: 'Third' }).getAttribute('aria-selected')).toBe('true');
  });

  it('draws nothing for a single tab', () => {
    const { container } = render(
      <PageTabs tabs={[{ id: 'only', label: 'Only' }]} selected="only" onSelect={() => {}} />,
    );
    expect(container.innerHTML).toBe('');
  });
});
