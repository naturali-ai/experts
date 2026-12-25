'use client';

import type { ReactNode } from 'react';
import { useExperts, useSessionCase } from '../hooks.js';
import type { ShellMessages } from './messages.js';
import { SessionCase } from './SessionCase.js';
import { useShellText } from './strings.js';

export type SessionDetailsProps = {
  messages?: Partial<ShellMessages>;
  /** More details, below the built-in ones. */
  children?: ReactNode;
  className?: string;
};

/**
 * What the open conversation is about: the case the Expert is working on, for
 * the person to follow and fill, then the conversation's own facts, folded.
 * Without a case, the facts alone.
 */
export const SessionDetails = (props: SessionDetailsProps) => {
  const { session, sessionId } = useExperts();
  const read = useSessionCase();
  const text = useShellText(props.messages);
  const className = ['experts-details', props.className].filter(Boolean).join(' ');
  const name = session ? (session.name ?? text.untitled(session.created_at)) : null;

  const facts = session ? (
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
  ) : null;

  if (read.case || read.playbook) {
    return (
      <section className={className} aria-label={text.details}>
        <SessionCase read={read} />
        {facts ? (
          <details className="experts-details__about">
            <summary>{text.aboutSession}</summary>
            <p className="experts-details__name">{name}</p>
            {facts}
          </details>
        ) : null}
        {props.children}
      </section>
    );
  }
  return (
    <section className={className} aria-label={text.details}>
      <header className="experts-details__header">
        <p className="experts-label experts-label--accent">{text.details}</p>
        {name ? <h2 className="experts-details__title">{name}</h2> : null}
      </header>
      {facts ?? (
        <p className="experts-details__notice">{sessionId ? text.loading : text.detailsEmpty}</p>
      )}
      {props.children}
    </section>
  );
};
