'use client';

import { useExperts } from '../hooks.js';
import { TrashIcon } from './icons.js';
import type { DeleteAccountMessages } from './messages.js';
import { useDeleteAccountText } from './strings.js';

export type DeleteAccountLinkProps = {
  messages?: Partial<DeleteAccountMessages>;
  className?: string;
};

/** An account menu item that opens the page confirming the account's deletion. */
export const DeleteAccountLink = (props: DeleteAccountLinkProps) => {
  const experts = useExperts();
  const text = useDeleteAccountText(props.messages);
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      role="menuitem"
      className={className}
      aria-current={experts.page.kind === 'delete-account' ? 'page' : undefined}
      onClick={(event) => {
        event.currentTarget.closest('details')?.removeAttribute('open');
        experts.openDeleteAccount();
      }}
    >
      <TrashIcon />
      {text.link}
    </button>
  );
};
