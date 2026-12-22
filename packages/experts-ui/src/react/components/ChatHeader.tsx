'use client';

import { useExperts } from '../hooks.js';
import { isListed } from '../views.js';
import { DetailsIcon, PanelIcon } from './icons.js';
import type { ChatMessages, ShellMessages } from './messages.js';
import { useChatParts } from './parts.js';
import { useChatText, useShellText } from './strings.js';

export type ChatHeaderProps = {
  messages?: Partial<ChatMessages>;
  shellMessages?: Partial<ShellMessages>;
  className?: string;
};

/**
 * The chat page's header: the open conversation's name, "New conversation",
 * and the buttons that show the details and open the side panel.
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
  const panels = parts.SidePanel !== null && experts.views.some(isListed);
  const className = ['experts-chat__header', props.className].filter(Boolean).join(' ');

  return (
    <header className={className}>
      <h2 className="experts-chat__title">{title}</h2>
      <div className="experts-chat__header-actions">
        {sessionId ? (
          <button type="button" className="experts-link" onClick={() => experts.selectSession(null)}>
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
        {panels ? (
          // Hidden, not removed, while the side panel is open: closing it
          // gives focus back to this button.
          <button
            type="button"
            className="experts-icon-button"
            hidden={sidePanel !== null}
            aria-label={shell.openPanels}
            onClick={() => experts.openPanel()}
          >
            <PanelIcon />
          </button>
        ) : null}
      </div>
    </header>
  );
};
