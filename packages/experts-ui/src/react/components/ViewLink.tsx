'use client';

import { createContext, Fragment, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { useOptionalExperts } from '../hooks.js';
import { InlineOwnerContext, InlineViewsContext } from '../inlineViews.js';
import { matchViewUrl, splitMessage } from '../messageLinks.js';
import { viewLabel, type CompiledView, type ViewMatch } from '../views.js';
import { plainClick } from './plainClick.js';
import { Optional, viewKey } from './ScreenBoundary.js';

/** Where the app's views start, which a message's link may leave out. */
export const MountContext = createContext('/');

const subscribeNothing = () => () => {};

// `false` on the server and in the render that hydrates it, `true` after; so
// both render the same text and links turn into chips once on the client.
export const useMounted = () =>
  useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );

/**
 * The view whose page `url` is, on the app's own origin, with the provider;
 * `null` outside a provider, on the server and for any other URL.
 */
export const useViewMatch = (url: string) => {
  const experts = useOptionalExperts();
  const mounted = useMounted();
  const mount = useContext(MountContext);
  if (!experts || !mounted) return null;
  // The provider's views are compiled.
  const views = experts.views as CompiledView[];
  const match: ViewMatch | null = matchViewUrl({
    views,
    href: url,
    origin: window.location.origin,
    mount,
    pages: Object.values(experts.paths),
  });
  return match ? { experts, ...match } : null;
};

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
 * server). A plain click scrolls to the view's inline component when the
 * chat already shows it elsewhere, and moves focus there; otherwise it opens
 * the view in the side panel when it has a panel, or goes to its page. Any
 * other click is the browser's.
 */
export const ViewLink = (props: ViewLinkProps) => {
  const found = useViewMatch(props.url);
  const inlineViews = useContext(InlineViewsContext);
  const owner = useContext(InlineOwnerContext);
  const fallback = <>{props.fallback ?? props.url}</>;
  if (!found) return fallback;
  const { experts, view, params } = found;
  const { origin } = window.location;
  const href = experts.viewHref(view.id, params) ?? props.url;
  const name = props.label || viewLabel(view, params);
  return (
    <a
      href={href}
      className="experts-view-link"
      title={new URL(href, origin).href}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        const target = view.inline && !owner ? inlineViews?.target(viewKey(view.id, params)) : null;
        if (target) {
          target.scrollIntoView({ block: 'nearest' });
          target.focus({ preventScroll: true });
        } else if (view.panel) experts.openPanel(view.id, params);
        else experts.openView(view.id, params);
      }}
    >
      {view.icon ? (
        <Optional>
          <span className="experts-view-link__icon" aria-hidden="true">
            {view.icon}
          </span>
        </Optional>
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
