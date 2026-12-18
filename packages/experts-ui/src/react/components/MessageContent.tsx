'use client';

import type { ChatMessage } from '../useChat.js';
import { RichText } from './RichText.js';
import { MessageText } from './ViewLink.js';

export type MessageContentProps = {
  message: ChatMessage;
  /** The message is the assistant's answer still streaming in. */
  streaming?: boolean;
};

/**
 * A message's text, with its `**bold**` runs in bold. In the assistant's
 * messages, each URL of a view's page on the app's origin is a chip that opens
 * the view; the person's messages stay text.
 */
export const MessageContent = (props: MessageContentProps) =>
  props.message.role === 'assistant' ? (
    <MessageText text={props.message.content} streaming={props.streaming} />
  ) : (
    <RichText text={props.message.content} />
  );
