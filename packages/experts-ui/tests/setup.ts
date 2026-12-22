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
