'use client';

import type { ReactNode } from 'react';
import { useExperts } from '../hooks.js';
import type { ViewParams } from '../views.js';
import { plainClick } from './plainClick.js';

export type PageLinkProps = {
  /** The view's `id`. */
  view: string;
  /** What its `path` and `parse` take. */
  params?: ViewParams;
  children: ReactNode;
  className?: string;
};

/**
 * A link to a view's page. A plain click goes there inside the app; any other
 * click is the browser's. Only its `children` when the view has no page for
 * `params`.
 */
export const PageLink = (props: PageLinkProps) => {
  const { openView, viewHref } = useExperts();
  const href = viewHref(props.view, props.params);
  if (href === null) return <>{props.children}</>;
  return (
    <a
      href={href}
      className={['experts-link', props.className].filter(Boolean).join(' ')}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        openView(props.view, props.params);
      }}
    >
      {props.children}
    </a>
  );
};
