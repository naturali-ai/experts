'use client';

import { useExperts } from '../hooks.js';
import { DetailsIcon } from './icons.js';
import type { ChatMessages, ShellMessages } from './messages.js';
import { useChatParts } from './parts.js';
import { useChatText, useShellText } from './strings.js';

export type ChatHeaderProps = {
  messages?: Partial<ChatMessages>;
  shellMessages?: Partial<ShellMessages>;
  className?: string;
};

/**
 * The chat page's header: the open conversation's name, "New conversation"
 * and the button that shows the details.
 */
export const ChatHeader = (props: ChatHeaderProps) => {
  const experts = useExperts();
  const parts = useChatParts();
  const { text } = useChatText(props.messages);
  const shell = useShellText(props.shellMessages);
  const { sessionId, session, sidePanel } = experts;
  const title = sessionId ? (session?.name ?? text.title) : text.newTitle;
  const details = parts.SessionDetails !== null;
  const detailsShown = experts.detailsOpen && !sidePanel;
  const className = ['experts-chat__header', props.className].filter(Boolean).join(' ');

  return (
    <header className={className}>
      <h2 className="experts-chat__title">{title}</h2>
      <div className="experts-chat__header-actions">
        {sessionId ? (
          <button
            type="button"
            className="experts-link experts-chat__new"
            onClick={() => experts.selectSession(null)}
          >
            {text.newConversation}
          </button>
        ) : null}
        {details ? (
          <button
            type="button"
            className="experts-icon-button"
            aria-label={shell.details}
            aria-pressed={detailsShown}
            onClick={() => {
              if (sidePanel) experts.closePanel();
              experts.setDetailsOpen(!detailsShown);
            }}
          >
            <DetailsIcon />
          </button>
        ) : null}
      </div>
    </header>
  );
};
