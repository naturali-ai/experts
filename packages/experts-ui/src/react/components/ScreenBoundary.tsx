'use client';

import { Component, type ReactNode } from 'react';
import type { ViewParams } from '../views.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type ScreenBoundaryProps = {
  /** What shows in place of `children` once they throw; `retry` renders them again. */
  fallback: (retry: () => void) => ReactNode;
  /** Another value renders `children` again after they threw. */
  resetKey?: string;
  children: ReactNode;
};

type State = { failed: boolean; resetKey: string | undefined };

// How Next.js's `redirect()` and `notFound()` leave a render: boundaries of
// its own, above the app, handle them.
const isNextNavigation = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'digest' in error &&
  typeof error.digest === 'string' &&
  error.digest.startsWith('NEXT_');

/** Keeps an error thrown by the project's own code away from the rest of the page. */
export class ScreenBoundary extends Component<ScreenBoundaryProps, State> {
  override state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    if (isNextNavigation(error)) throw error;
    return { failed: true };
  }

  static getDerivedStateFromProps(props: ScreenBoundaryProps, state: State): State | null {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }

  private retry = () => this.setState({ failed: false });

  override render() {
    return this.state.failed ? this.props.fallback(this.retry) : this.props.children;
  }
}

/** Shows `children`, or nothing once they throw. */
export const Optional = (props: { resetKey?: string; children: ReactNode }) => (
  <ScreenBoundary resetKey={props.resetKey} fallback={() => null}>
    {props.children}
  </ScreenBoundary>
);

/** What a view shows, as a `resetKey`. */
export const viewKey = (viewId: string, params: ViewParams): string =>
  JSON.stringify([viewId, Object.entries(params).sort()]);

/** In place of a view that threw. */
export const ViewFailed = (props: { messages?: Partial<ShellMessages>; onRetry: () => void }) => {
  const text = useShellText(props.messages);
  return (
    <div className="experts-view-failed" role="alert">
      <p>{text.viewFailed}</p>
      <button type="button" className="experts-link" onClick={props.onRetry}>
        {text.retry}
      </button>
    </div>
  );
};
