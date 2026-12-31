'use client';

import { Children, type ReactNode } from 'react';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type ResourceListProps = {
  /** Where the first read of the list is; default `ready`. */
  status?: 'loading' | 'ready' | 'failed';
  /** What to say when a read failed; default "This content could not be shown." */
  error?: ReactNode;
  /** Reads the list again: a "Try again" button beside the failure. */
  onRetry?: () => void;
  /** In place of a ready list with no rows, usually an `<EmptyState/>`. */
  empty?: ReactNode;
  /** Set while there is another page of rows to read. */
  more?: { onLoad: () => void; pending?: boolean; failed?: boolean };
  /** Names the list for assistive technology, when no heading does. */
  label?: string;
  /** The rows: `<ResourceRow/>`s. */
  children?: ReactNode;
  messages?: Partial<ShellMessages>;
  className?: string;
};

/**
 * The things of one kind a person has, one per row, and what shows in their
 * place while they load, when they could not be read and when there are none.
 * Rows already read stay while the list is read again.
 */
export const ResourceList = (props: ResourceListProps) => {
  const text = useShellText(props.messages);
  const { status = 'ready', more } = props;
  const rows = Children.toArray(props.children);
  const failure = props.error ?? text.viewFailed;
  return (
    <div className={['experts-list', props.className].filter(Boolean).join(' ')}>
      {status === 'loading' && !rows.length ? (
        <p className="experts-data__notice" aria-busy="true">
          {text.loading}
        </p>
      ) : null}
      {status === 'failed' ? (
        <p className="experts-data__error" role="alert">
          {failure}{' '}
          {props.onRetry ? (
            <button type="button" className="experts-link" onClick={props.onRetry}>
              {text.retry}
            </button>
          ) : null}
        </p>
      ) : null}
      {status === 'ready' && !rows.length ? props.empty : null}
      {rows.length ? (
        // The role is said again: without bullets, Safari reads no list.
        <ul className="experts-list__rows" role="list" aria-label={props.label}>
          {rows}
        </ul>
      ) : null}
      {status === 'ready' && more ? (
        <>
          {more.failed ? (
            <p className="experts-data__error" role="alert">
              {failure}
            </p>
          ) : null}
          <button
            type="button"
            className="experts-link experts-list__more"
            disabled={more.pending}
            onClick={more.onLoad}
          >
            {more.pending ? text.loading : text.loadMore}
          </button>
        </>
      ) : null}
    </div>
  );
};

export type ResourceRowProps = {
  /** The thing's name, usually a `<PageLink/>` to its page. */
  title: ReactNode;
  /** One muted line under the name. */
  description?: ReactNode;
  /** Beside the name, usually a `<StatusBadge/>`. */
  status?: ReactNode;
  /** At the end of the row: a button or an `<ActionMenu/>`. */
  actions?: ReactNode;
  className?: string;
};

/** One row of a `<ResourceList/>`. */
export const ResourceRow = (props: ResourceRowProps) => (
  <li className={['experts-list__row', props.className].filter(Boolean).join(' ')}>
    <div className="experts-list__about">
      <div className="experts-list__name">
        <span className="experts-list__title">{props.title}</span>
        {props.status}
      </div>
      {props.description ? <div className="experts-list__description">{props.description}</div> : null}
    </div>
    {props.actions ? <div className="experts-list__actions">{props.actions}</div> : null}
  </li>
);
