'use client';

import type { ChatMessage } from '../useChat.js';
import { MessageMarkdown } from './MessageMarkdown.js';
import { RichText } from './RichText.js';

export type MessageContentProps = {
  message: ChatMessage;
  /** The message is the assistant's answer still streaming in. */
  streaming?: boolean;
};

/**
 * One message's content: the assistant's is Markdown (`<MessageMarkdown/>`);
 * the person's stays text, with its `**bold**` runs in bold.
 */
export const MessageContent = (props: MessageContentProps) =>
  props.message.role === 'assistant' ? (
    <MessageMarkdown
      text={props.message.content}
      streaming={props.streaming}
      citations={props.message.citations}
    />
  ) : (
    <RichText text={props.message.content} />
  );
