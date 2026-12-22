'use client';

import { Fragment, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { useOptionalExperts } from '../hooks.js';
import { matchViewUrl, splitMessage } from '../messageLinks.js';
import { viewLabel, type CompiledView, type ViewMatch } from '../views.js';
import { CheckIcon, PlusIcon } from './icons.js';
import { useChatPartText } from './strings.js';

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

// Adds the view to the next message, or takes it out.
const CarryButton = (props: { match: ViewMatch; name: string }) => {
  const screen = useOptionalExperts()?.screen;
  const text = useChatPartText();
  if (!screen) return null;
  const { match, name } = props;
  const state = screen.stateOf(match.view.id, match.params);
  const carried = state === 'open' || state === 'attached';
  return (
    <button
      type="button"
      className="experts-view-chip__action"
      aria-pressed={carried}
      aria-label={state === 'open' ? text.viewSent(name) : text.attachView(name)}
      disabled={state === 'open' || state === 'unavailable'}
      onClick={() => {
        if (carried) screen.detach(match.view.id, match.params);
        else screen.attach(match.view.id, match.params, name);
      }}
    >
      {carried ? <CheckIcon /> : <PlusIcon />}
    </button>
  );
};

/**
 * A URL in a message: a chip with the view's icon and name when it is a
 * view's page on the app's own origin, or `fallback` otherwise (and on the
 * server). With `shareScreen`, a button beside it adds the view to the next
 * message. A plain click opens the view in the side panel when it has a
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
  const link = (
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
  if (!experts.screen) return link;
  return (
    <span className="experts-view-chip">
      {link}
      <CarryButton match={match} name={name} />
    </span>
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
