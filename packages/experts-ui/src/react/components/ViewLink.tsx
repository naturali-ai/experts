'use client';

import { Fragment, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { useOptionalExperts } from '../hooks.js';
import { matchViewUrl, splitMessage } from '../messageLinks.js';
import { viewLabel, type CompiledView } from '../views.js';

const subscribeNothing = () => () => {};

// `false` on the server and in the render that hydrates it, `true` after; so
// both render the same text and links turn into chips once on the client.
export const useMounted = () =>
  useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );

// A plain left click, which the app handles; any other click is the browser's.
const plainClick = (event: MouseEvent) =>
  !event.defaultPrevented &&
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

export type ViewLinkProps = {
  /** An absolute URL, as the message wrote it. */
  url: string;
  /** The chip's name; default the view's `label`, then its title. */
  label?: string;
  /** Rendered when the URL is no view's page; default the URL as text. */
  fallback?: ReactNode;
};

/**
 * A URL in a message: a chip with the view's icon and name when it is a
 * view's page on the app's own origin, or `fallback` otherwise (and on the
 * server). A plain click opens the view in the side panel when it has a
 * panel, or goes to its page; any other click is the browser's.
 */
export const ViewLink = (props: ViewLinkProps) => {
  const experts = useOptionalExperts();
  const mounted = useMounted();
  const fallback = <>{props.fallback ?? props.url}</>;
  if (!experts || !mounted) return fallback;
  // The provider's views are compiled.
  const views = experts.views as CompiledView[];
  const match = matchViewUrl(views, props.url, window.location.origin);
  if (!match) return fallback;
  const { view, params } = match;
  const href = experts.viewHref(view.id, params) ?? props.url;
  const name = props.label || viewLabel(view, params);
  return (
    <a
      href={href}
      className="experts-view-link"
      title={props.url}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        if (view.panel) experts.openPanel(view.id, params);
        else experts.openView(view.id, params);
      }}
    >
      {view.icon ? (
        <span className="experts-view-link__icon" aria-hidden="true">
          {view.icon}
        </span>
      ) : null}
      <span className="experts-view-link__title">{name}</span>
    </a>
  );
};

export type MessageTextProps = {
  text: string;
  /** The answer is still streaming in: a URL at the very end stays text. */
  streaming?: boolean;
};

/**
 * An assistant's message text: `**bold**` runs in bold, and each URL of a
 * view's page a `<ViewLink/>` chip.
 */
export const MessageText = (props: MessageTextProps) => (
  <>
    {splitMessage(props.text, props.streaming).map((run, index) => {
      const parts = run.parts.map((part, at) =>
        part.kind === 'url' ? <ViewLink key={at} url={part.url} /> : part.text,
      );
      return run.bold ? (
        <strong key={index}>{parts}</strong>
      ) : (
        <Fragment key={index}>{parts}</Fragment>
      );
    })}
  </>
);
