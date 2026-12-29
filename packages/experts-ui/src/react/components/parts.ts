'use client';

import { createContext, useContext, type ComponentType } from 'react';
import type { ApprovalCardProps } from './ApprovalCard.js';
import type { MessageContentProps } from './MessageContent.js';

/** The chat page's slots; `null` leaves an optional one out. */
export type ChatPageComponents = {
  /** The page's header, across the conversation and the details. */
  ChatHeader: ComponentType | null;
  /** The conversation: its messages and the box that sends the next one. */
  Chat: ComponentType;
  /** The content of one message in the chat. */
  MessageContent: ComponentType<MessageContentProps>;
  /** An action waiting for the person's answer, above the box. */
  ApprovalCard: ComponentType<ApprovalCardProps>;
  /** The open session's details, beside the chat; `null` leaves them out. */
  SessionDetails: ComponentType | null;
  /** The resizable column of the views' panels, beside the page; `null` leaves it out. */
  SidePanel: ComponentType | null;
};

/** The chat page's slots that the page around a part fills. */
export const ChatPartsContext = createContext<Partial<ChatPageComponents>>({});

export const useChatParts = () => useContext(ChatPartsContext);
