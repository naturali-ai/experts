'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const NEAR = 64;

/**
 * Keeps the end of a growing list in sight while the person is there; once
 * they scroll up to read, it stays put until they come back to the end or
 * `follow()` is called. `change` moves when the content does.
 */
export const useStickToEnd = (args: {
  scroller: RefObject<HTMLElement | null>;
  end: RefObject<HTMLElement | null>;
  change: unknown;
}) => {
  const { scroller, end, change } = args;
  const pinned = useRef(true);

  useEffect(() => {
    // Captured on the document: the list's own box scrolls, or the page does.
    const onScroll = () => {
      const marker = end.current?.getBoundingClientRect();
      const box = scroller.current?.getBoundingClientRect();
      if (!marker || !box) return;
      pinned.current = marker.top <= Math.min(box.bottom, window.innerHeight) + NEAR;
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, [end, scroller]);

  // Before paint, so no scroll event sees the content grown but not followed.
  useLayoutEffect(() => {
    if (pinned.current) end.current?.scrollIntoView?.({ block: 'end' });
    const list = end.current?.parentElement;
    if (!list || typeof ResizeObserver === 'undefined') return;
    // A message also grows on its own, when its Markdown loads.
    const observer = new ResizeObserver(() => {
      if (pinned.current) end.current?.scrollIntoView?.({ block: 'end' });
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [change, end]);

  const follow = useCallback(() => {
    pinned.current = true;
  }, []);
  return { follow };
};
