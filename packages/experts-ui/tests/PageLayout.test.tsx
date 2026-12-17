// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageLayout, PageSection } from '../src/react/index.js';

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
