'use client';

import type { ReactNode } from 'react';
import { useExperts } from '../hooks.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type SessionDetailsProps = {
  messages?: Partial<ShellMessages>;
  /** More details, below the built-in ones. */
  children?: ReactNode;
  className?: string;
};

/** The open session's details: its name, status and activity. */
export const SessionDetails = (props: SessionDetailsProps) => {
  const { session, sessionId } = useExperts();
  const text = useShellText(props.messages);
  const className = ['experts-details', props.className].filter(Boolean).join(' ');

  return (
    <section className={className} aria-label={text.details}>
      <header className="experts-details__header">
        <p className="experts-label experts-label--accent">{text.details}</p>
        {session ? (
          <h2 className="experts-details__title">{session.name ?? text.untitled(session.created_at)}</h2>
        ) : null}
      </header>
      {session ? (
        <dl className="experts-details__details">
          <div>
            <dt className="experts-label">{text.status}</dt>
            <dd>{text.statuses[session.status]}</dd>
          </div>
          {session.created_at ? (
            <div>
              <dt className="experts-label">{text.started}</dt>
              <dd>{text.formatDate(session.created_at)}</dd>
            </div>
          ) : null}
          {session.last_activity_at ? (
            <div>
              <dt className="experts-label">{text.lastActivity}</dt>
              <dd>{text.formatDate(session.last_activity_at)}</dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="experts-details__notice">{sessionId ? text.loading : text.detailsEmpty}</p>
      )}
      {props.children}
    </section>
  );
};
