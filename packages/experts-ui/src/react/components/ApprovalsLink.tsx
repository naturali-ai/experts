'use client';

import { useApprovalMode, useExperts } from '../hooks.js';
import { CheckIcon } from './icons.js';
import type { ApprovalsMessages } from './messages.js';
import { useApprovalsText } from './strings.js';

export type ApprovalsLinkProps = {
  messages?: Partial<ApprovalsMessages>;
  className?: string;
};

/** An account menu item that opens the approvals page; nothing when the handler serves none. */
export const ApprovalsLink = (props: ApprovalsLinkProps) => {
  const experts = useExperts();
  const { enabled } = useApprovalMode();
  const text = useApprovalsText(props.messages);
  if (!enabled) return null;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      role="menuitem"
      className={className}
      aria-current={experts.page.kind === 'approvals' ? 'page' : undefined}
      onClick={(event) => {
        event.currentTarget.closest('details')?.removeAttribute('open');
        experts.openApprovals();
      }}
    >
      <CheckIcon />
      {text.title}
    </button>
  );
};
