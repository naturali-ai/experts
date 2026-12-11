'use client';

import type { ReactNode } from 'react';
import { useExperts } from '../react/index.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type SessionToolsProps = {
  messages?: Partial<ShellMessages>;
  /** More tools, below the session's details. */
  children?: ReactNode;
  className?: string;
};

/** The right sidebar's default: the open session's details. */
export const SessionTools = (props: SessionToolsProps) => {
  const { session, sessionId } = useExperts();
  const text = useShellText(props.messages);
  const className = ['experts-tools', props.className].filter(Boolean).join(' ');

  return (
    <section className={className} aria-label={text.tools}>
      <header className="experts-tools__header">
        <p className="experts-label experts-label--accent">{text.tools}</p>
        {session ? (
          <h2 className="experts-tools__title">{session.name ?? text.untitled(session.created_at)}</h2>
        ) : null}
      </header>
      {session ? (
        <dl className="experts-tools__details">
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
        <p className="experts-tools__notice">{sessionId ? text.loading : text.toolsEmpty}</p>
      )}
      {props.children}
    </section>
  );
};
