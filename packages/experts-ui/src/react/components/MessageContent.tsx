'use client';

import type { ChatMessage } from '../useChat.js';
import { RichText } from './RichText.js';

/** A message's text, with its `**bold**` runs in bold. */
export const MessageContent = (props: { message: ChatMessage }) => (
  <RichText text={props.message.content} />
);
