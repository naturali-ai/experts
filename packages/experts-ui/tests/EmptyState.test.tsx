// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from '../src/react/index.js';

afterEach(cleanup);

describe('<EmptyState/>', () => {
  it('says what goes there and offers the first step', () => {
    render(
      <EmptyState
        icon={<svg data-testid="icon" />}
        title="No runs yet"
        description="Each analysis shows here."
        action={<button type="button">Run an analysis</button>}
      />,
    );
    expect(screen.getByText('No runs yet')).toBeTruthy();
    expect(screen.getByText('Each analysis shows here.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run an analysis' })).toBeTruthy();
    expect(screen.getByTestId('icon').parentElement?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws only the title when that is all there is to say', () => {
    const { container } = render(<EmptyState title="Nothing to approve" className="mine" />);
    expect(container.firstElementChild?.className).toBe('experts-empty mine');
    expect(container.firstElementChild?.children).toHaveLength(1);
  });
});
