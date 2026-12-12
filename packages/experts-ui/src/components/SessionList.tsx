'use client';

import { useExperts, type SessionSummary } from '../react/index.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type SessionListProps = {
  messages?: Partial<ShellMessages>;
  className?: string;
};

const nameOf = (session: SessionSummary, text: ShellMessages) =>
  session.name ?? text.untitled(session.created_at);

/** The person's open sessions, newest first, filtered by the session search. */
export const SessionList = (props: SessionListProps) => {
  const experts = useExperts();
  const text = useShellText(props.messages);
  const { sessions } = experts;
  const needle = experts.query.trim().toLowerCase();
  const shown = needle
    ? sessions.sessions.filter((session) => nameOf(session, text).toLowerCase().includes(needle))
    : sessions.sessions;
  const className = ['experts-sessions', props.className].filter(Boolean).join(' ');

  const body = (() => {
    if (sessions.status === 'loading') {
      return <p className="experts-sessions__notice">{text.loading}</p>;
    }
    if (sessions.status === 'unavailable') {
      return (
        <p role="alert" className="experts-sessions__notice">
          {text.sessionsUnavailable}
        </p>
      );
    }
    if (shown.length === 0) {
      return (
        <p className="experts-sessions__notice">{needle ? text.noMatches : text.noSessions}</p>
      );
    }
    return (
      <ul className="experts-sessions__list">
        {shown.map((session) => {
          const when = session.last_activity_at ?? session.created_at;
          return (
            <li key={session.id}>
              <button
                type="button"
                className="experts-session"
                aria-current={
                  experts.page.kind === 'chat' && session.id === experts.sessionId
                    ? 'page'
                    : undefined
                }
                onClick={() => experts.selectSession(session.id)}
              >
                <span className="experts-session__name">{nameOf(session, text)}</span>
                {when ? (
                  <span className="experts-session__meta">{text.formatDate(when)}</span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    );
  })();

  return (
    <nav className={className} aria-label={text.sessions}>
      <p className="experts-label experts-sessions__label">{text.sessions}</p>
      <div className="experts-sessions__scroll">
        {body}
        {sessions.hasMore && !needle ? (
          <button
            type="button"
            className="experts-link experts-sessions__more"
            disabled={sessions.pending}
            onClick={() => void sessions.loadMore()}
          >
            {text.loadMore}
          </button>
        ) : null}
      </div>
    </nav>
  );
};
