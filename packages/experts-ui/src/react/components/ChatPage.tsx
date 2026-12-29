'use client';

import { useMemo } from 'react';
import { useExperts } from '../hooks.js';
import { ApprovalCard } from './ApprovalCard.js';
import { Chat } from './Chat.js';
import { ChatHeader } from './ChatHeader.js';
import { MessageContent } from './MessageContent.js';
import { ChatPartsContext, useChatParts, type ChatPageComponents } from './parts.js';
import { SessionDetails } from './SessionDetails.js';
import { SidePanel } from './SidePanel.js';
import { fillSlots } from './slots.js';

export type ChatPageProps = {
  /** Replaces or removes the chat page's slots. */
  components?: Partial<ChatPageComponents>;
  className?: string;
};

const DEFAULT_PARTS: ChatPageComponents = {
  ChatHeader,
  Chat,
  MessageContent,
  ApprovalCard,
  SessionDetails,
  SidePanel,
};

/**
 * The chat page: the header across the conversation and the session's
 * details, and the side panel beside them while it is open, which hides the
 * details. Render it inside `<ExpertsProvider>`.
 */
export const ChatPage = (props: ChatPageProps) => {
  const experts = useExperts();
  const around = useChatParts();
  const own = props.components;
  const parts = useMemo<ChatPageComponents>(
    () => fillSlots(DEFAULT_PARTS, { ...around, ...own }),
    [around, own],
  );
  const side = parts.SidePanel && experts.sidePanel !== null;
  const details = parts.SessionDetails && experts.detailsOpen && !side;
  const className = ['experts-chat-page', props.className].filter(Boolean).join(' ');

  return (
    <ChatPartsContext.Provider value={parts}>
      <div className={className}>
        <div className="experts-chat-page__column">
          {parts.ChatHeader ? <parts.ChatHeader /> : null}
          <div className="experts-chat-page__body">
            <parts.Chat />
            {details && parts.SessionDetails ? (
              <div className="experts-chat-page__details">
                <parts.SessionDetails />
              </div>
            ) : null}
          </div>
        </div>
        {side && parts.SidePanel ? <parts.SidePanel /> : null}
        {details || side ? (
          <div
            className="experts-chat-page__scrim"
            aria-hidden="true"
            onClick={() => {
              experts.closePanel();
              experts.setDetailsOpen(false);
            }}
          />
        ) : null}
      </div>
    </ChatPartsContext.Provider>
  );
};
