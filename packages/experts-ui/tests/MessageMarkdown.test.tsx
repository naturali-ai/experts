// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { MessageMarkdown, type MessageCitation } from '../src/react/index.js';

afterEach(cleanup);

const show = async (text: string, citations?: MessageCitation[]) => {
  const { container } = render(<MessageMarkdown text={text} citations={citations} />);
  await waitFor(() => expect(container.querySelector('.experts-markdown')).toBeTruthy());
  return container;
};

/** The citation of `statement` in `text`, in code points. */
const cite = (text: string, statement: string, over: Partial<MessageCitation> = {}) => {
  const start = [...text.slice(0, text.indexOf(statement))].length;
  return {
    start,
    end: start + [...statement].length,
    quote: `quote of ${statement}`,
    source_name: 'Pricing guide',
    page: 3,
    page_end: 3,
    ...over,
  };
};

const marked = (container: HTMLElement) =>
  [...container.querySelectorAll('mark')].map((mark) => mark.textContent);

describe('<MessageMarkdown/>', () => {
  it('draws headings, lists, tables and code', async () => {
    await show('## Plan\n\n- one\n- two\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n`x = 1`');
    expect(screen.getByRole('heading', { level: 2, name: 'Plan' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['one', 'two']);
    expect(screen.getByRole('cell', { name: '2' })).toBeTruthy();
    expect(screen.getByText('x = 1').tagName).toBe('CODE');
  });

  it('runs nothing the answer writes: no HTML, no image load, no script URL', async () => {
    const container = await show(
      '<img src=x onerror=alert(1)> ![chart](https://evil.test/?q=secret) [go](javascript:alert(1))',
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: 'chart' }).getAttribute('href')).toBe(
      'https://evil.test/?q=secret',
    );
    expect(container.innerHTML).not.toContain('javascript:');
    expect(container.textContent).toContain('<img src=x');
  });

  it('marks a cited statement and shows its source and quote on demand', async () => {
    const user = userEvent.setup();
    const text = '👋 The dose is **40 mg** a day.';
    const container = await show(text, [cite(text, '**40 mg** a day', { page_end: 5 })]);
    expect(marked(container)).toEqual(['40 mg', ' a day']);
    const button = screen.getByRole('button', { name: 'Source 1: Pricing guide, pp. 3–5' });
    expect(screen.queryByRole('note')).toBeNull();
    await user.click(button);
    expect(screen.getByRole('note').textContent).toBe(
      'Pricing guide, pp. 3–5quote of **40 mg** a day',
    );
    await user.click(button);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('gives every citation one button, whatever its statement ends in', async () => {
    const text = 'Run `calc` now, see [the docs](https://x.test/a), and **stop**.\n\n```\ncode\n```';
    const container = await show(text, [
      cite(text, 'Run `calc`'),
      cite(text, 'see [the docs](https://x.test/a)'),
      cite(text, '**stop**'),
      cite(text, '```\ncode\n```'),
    ]);
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(container.querySelector('a button')).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Source 1/ }));
    await user.click(screen.getByRole('button', { name: /^Source 3/ }));
    expect(screen.getByRole('note').textContent).toContain('quote of **stop**');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('names a source without a name or pages, and drops a span outside the text', async () => {
    await show('Yes.', [
      { ...cite('Yes.', 'Yes'), source_name: null, page: null, page_end: null },
      { ...cite('Yes.', 'Yes'), start: 90, end: 99 },
    ]);
    expect(screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(
      ['Source 1: Source'],
    );
  });
});
