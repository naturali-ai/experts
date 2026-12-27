import { afterEach } from 'vitest';
import { sharedRefreshes } from '../src/server/refreshes.js';

// Tests reuse the same refresh tokens, and the process shares what each refresh answered.
afterEach(() => sharedRefreshes.clear());

// jsdom's screen is always 1024px wide, under the 1100px from which the details
// sit beside the chat. The suite asserts that wide layout.
if (typeof window !== 'undefined') {
  window.matchMedia = (media) =>
    Object.assign(new EventTarget(), {
      matches: media === '(min-width: 1100px)',
      media,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
    });
}

// `MessageMarkdown` loads this lazily, and a first load among parallel files can
// take longer than `findBy*` waits: load it before the tests of a DOM file.
if (typeof window !== 'undefined') {
  await import('../src/react/components/MarkdownBody.js');
}
