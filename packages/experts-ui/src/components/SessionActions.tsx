'use client';

import { useState, type ReactNode } from 'react';
import { useExperts } from '../react/index.js';
import { PlusIcon, SearchIcon } from './icons.js';
import type { ShellMessages } from './messages.js';
import { useShellText } from './strings.js';

export type SessionActionsProps = {
  messages?: Partial<ShellMessages>;
  /** More actions, rendered after the built-in ones. */
  children?: ReactNode;
  className?: string;
};

/** New conversation and the session search. */
export const SessionActions = (props: SessionActionsProps) => {
  const experts = useExperts();
  const text = useShellText(props.messages);
  const [searching, setSearching] = useState(false);
  const className = ['experts-actions', props.className].filter(Boolean).join(' ');

  return (
    <div className={className}>
      <button
        type="button"
        className="experts-nav-item"
        aria-current={
          experts.page.kind === 'chat' && experts.sessionId === null ? 'page' : undefined
        }
        onClick={() => experts.selectSession(null)}
      >
        <PlusIcon />
        {text.newSession}
      </button>
      {searching || experts.query ? (
        <label className="experts-nav-item experts-nav-item--active">
          <SearchIcon />
          <input
            autoFocus
            type="search"
            className="experts-search"
            aria-label={text.search}
            placeholder={text.searchPlaceholder}
            value={experts.query}
            onChange={(event) => experts.setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                experts.setQuery('');
                setSearching(false);
              }
            }}
            onBlur={() => {
              if (!experts.query) setSearching(false);
            }}
          />
        </label>
      ) : (
        <button type="button" className="experts-nav-item" onClick={() => setSearching(true)}>
          <SearchIcon />
          {text.search}
        </button>
      )}
      {props.children}
    </div>
  );
};
