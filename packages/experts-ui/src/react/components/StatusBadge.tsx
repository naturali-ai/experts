import type { ReactNode } from 'react';

export type StatusBadgeProps = {
  /** `success` works, `warning` needs attention, `danger` failed; default `neutral`. */
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  /** The state in a word or two: the color never says it alone. */
  children: ReactNode;
  className?: string;
};

/** The state one thing is in, beside its name. */
export const StatusBadge = (props: StatusBadgeProps) => (
  <span
    className={['experts-badge', props.className].filter(Boolean).join(' ')}
    data-tone={props.tone ?? 'neutral'}
  >
    {props.children}
  </span>
);
