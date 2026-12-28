'use client';

import {
  Suspense,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useExperts } from '../hooks.js';
import {
  InlineOwnerContext,
  InlineViewsContext,
  MessagePositionContext,
} from '../inlineViews.js';
import { viewLabel, type ExpertsView, type ViewParams } from '../views.js';
import { Optional, ScreenBoundary, viewKey } from './ScreenBoundary.js';
import { useShellText } from './strings.js';
import { useViewMatch, ViewLink } from './ViewLink.js';

const subscribeNothing = () => () => {};

/**
 * Whether this occurrence of `key` at `offset` in its message renders the
 * component: the first one in the chat does; outside a chat, every one does.
 * `place` records where it is drawn, for the chips that scroll to it.
 */
const useInlineClaim = (key: string | null, offset: number) => {
  const registry = useContext(InlineViewsContext);
  const message = useContext(MessagePositionContext);
  const [id] = useState(() => Symbol('inline'));
  useLayoutEffect(() => {
    if (!registry || key === null) return;
    return registry.claim(key, id, [message, offset]);
  }, [registry, key, id, message, offset]);
  const owner = useSyncExternalStore(
    registry?.subscribe ?? subscribeNothing,
    () => (registry && key !== null ? registry.owner(key) : null),
    () => null,
  );
  const place = useCallback(
    (element: HTMLElement | null) => {
      if (registry && key !== null) registry.place(key, id, element);
    },
    [registry, key, id],
  );
  return { owns: key !== null && (!registry || owner === id), place };
};

/**
 * The frame of every inline view in the chat: the view's icon and title, its
 * `inline` component, and "View details", which opens its panel with the same
 * params, when the view has one.
 */
export const InlineFrame = (props: { view: ExpertsView; params: ViewParams }) => {
  const { view, params } = props;
  const experts = useExperts();
  const text = useShellText();
  const titleId = useId();
  const Inline = view.inline;
  if (!Inline) return null;
  return (
    <section className="experts-inline-frame" aria-labelledby={titleId}>
      <header className="experts-inline-frame__header">
        {view.icon ? (
          <Optional>
            <span className="experts-inline-frame__icon" aria-hidden="true">
              {view.icon}
            </span>
          </Optional>
        ) : null}
        <span className="experts-inline-frame__title" id={titleId}>
          {viewLabel(view, params)}
        </span>
      </header>
      <div className="experts-inline-frame__body">
        <Inline params={params} />
      </div>
      {view.panel ? (
        <button
          type="button"
          className="experts-button experts-inline-frame__details"
          aria-describedby={titleId}
          onClick={() => experts.openPanel(view.id, params)}
        >
          {text.viewDetails}
        </button>
      ) : null}
    </section>
  );
};

export type InlineViewProps = {
  /** An absolute URL, the only text of its paragraph. */
  url: string;
  /** Where the paragraph starts in its message. */
  offset: number;
  /** The paragraph with its chip, for any URL that shows no component here. */
  fallback: ReactNode;
};

/**
 * A link alone in its paragraph. When it is a view's page and the view has
 * `inline`, the first such link of the chat renders it in `<InlineFrame/>`, in
 * a row of its own; the chip holds its place while the component loads and
 * when it throws. Any other link is `fallback`.
 */
export const InlineView = (props: InlineViewProps) => {
  const found = useViewMatch(props.url);
  const key = found?.view.inline ? viewKey(found.view.id, found.params) : null;
  const { owns, place } = useInlineClaim(key, props.offset);
  // The same params while the message re-renders, as the side panel keeps
  // them, so a component's effects on `params` run once per view and params:
  // `key` names them.
  const params = useMemo(() => found?.params ?? {}, [key]);
  if (!found || key === null || !owns) return <>{props.fallback}</>;
  const chip = (
    <InlineOwnerContext.Provider value={true}>
      <ViewLink url={props.url} />
    </InlineOwnerContext.Provider>
  );
  return (
    // The target of the chips that cite the same view later in the chat.
    <div
      className="experts-inline"
      ref={place}
      tabIndex={-1}
      role="group"
      aria-label={viewLabel(found.view, params)}
    >
      <ScreenBoundary resetKey={key} fallback={() => chip}>
        <Suspense fallback={chip}>
          <InlineFrame view={found.view} params={params} />
        </Suspense>
      </ScreenBoundary>
    </div>
  );
};
