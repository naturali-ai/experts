'use client';

import { useExperts } from '../hooks.js';
import type { ShellMessages } from './messages.js';
import { PageLayout } from './PageLayout.js';
import { useShellText } from './strings.js';

export type NotFoundProps = {
  messages?: Partial<ShellMessages>;
  className?: string;
};

/** In place of the chat on a path no page has, with a link back to the chat. */
export const NotFound = (props: NotFoundProps) => {
  const { paths, selectSession } = useExperts();
  const text = useShellText(props.messages);
  return (
    <PageLayout
      className={props.className}
      title={text.notFound}
      description={text.notFoundIntro}
      actions={
        <a
          className="experts-link"
          href={paths.chat}
          onClick={(event) => {
            event.preventDefault();
            selectSession(null);
          }}
        >
          {text.backToChat}
        </a>
      }
    />
  );
};
