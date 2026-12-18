'use client';

import { useExperts, useLinkedAccounts } from '../hooks.js';
import { LinkIcon } from './icons.js';
import type { LinkedAccountsMessages } from './messages.js';
import { useLinkedAccountsText } from './strings.js';

export type LinkedAccountsLinkProps = {
  messages?: Partial<LinkedAccountsMessages>;
  className?: string;
};

/**
 * An account menu item that opens the accounts linked at other providers;
 * nothing when the app offers no provider.
 */
export const LinkedAccountsLink = (props: LinkedAccountsLinkProps) => {
  const experts = useExperts();
  const { providers } = useLinkedAccounts();
  const text = useLinkedAccountsText(props.messages);
  if (!providers.length) return null;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      role="menuitem"
      className={className}
      aria-current={experts.page.kind === 'accounts' ? 'page' : undefined}
      onClick={(event) => {
        event.currentTarget.closest('details')?.removeAttribute('open');
        experts.openAccounts();
      }}
    >
      <LinkIcon />
      {text.title}
    </button>
  );
};
