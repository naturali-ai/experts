import type { ReactNode } from 'react';

export type EmptyStateProps = {
  /** What is not there: "No runs yet". */
  title: ReactNode;
  /** What shows there, and what makes it show. */
  description?: ReactNode;
  icon?: ReactNode;
  /** The button of the first step, or the one that clears the filter. */
  action?: ReactNode;
  className?: string;
};

/**
 * In place of a list or a page's content while there is none. Not for one that
 * is loading or could not be read.
 */
export const EmptyState = (props: EmptyStateProps) => {
  const className = ['experts-empty', props.className].filter(Boolean).join(' ');
  return (
    <div className={className}>
      {props.icon ? (
        <span className="experts-empty__icon" aria-hidden="true">
          {props.icon}
        </span>
      ) : null}
      <p className="experts-empty__title">{props.title}</p>
      {props.description ? (
        <p className="experts-empty__description">{props.description}</p>
      ) : null}
      {props.action ? <div className="experts-empty__action">{props.action}</div> : null}
    </div>
  );
};
