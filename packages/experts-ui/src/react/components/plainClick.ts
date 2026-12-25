import type { MouseEvent } from 'react';

/** A plain left click, which the app handles; any other click is the browser's. */
export const plainClick = (event: MouseEvent) =>
  !event.defaultPrevented &&
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;
