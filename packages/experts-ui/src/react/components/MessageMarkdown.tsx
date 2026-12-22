'use client';

import { lazy, Suspense } from 'react';
import type { MessageCitation } from '../../shared/citations.js';
import { MessageText, useMounted } from './ViewLink.js';

export type MessageMarkdownProps = {
  text: string;
  /** The answer is still streaming in: a URL at the very end stays text. */
  streaming?: boolean;
  /** What the answer quotes from its sources. */
  citations?: MessageCitation[];
};

// Loaded on the first answer, so the parser stays out of the app's bundle. A
// chunk that does not load leaves the text readable.
const MarkdownBody = lazy(() =>
  import('./MarkdownBody.js').catch(() => ({ default: MessageText })),
);

/**
 * An assistant's message as Markdown (GFM): each link to a view's page is a
 * `<ViewLink/>` chip, any other opens a tab, and each cited statement is
 * marked, with a button showing its source and quote. Raw HTML is text and an
 * image is a link. On the server, and until the parser loads, `<MessageText/>`.
 */
export const MessageMarkdown = (props: MessageMarkdownProps) => {
  const mounted = useMounted();
  const plain = <MessageText text={props.text} streaming={props.streaming} />;
  if (!mounted) return plain;
  return (
    <Suspense fallback={plain}>
      <MarkdownBody {...props} />
    </Suspense>
  );
};
