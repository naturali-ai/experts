'use client';

import { useExperts, useLinkedAccounts, useMcp } from '../hooks.js';
import { PlugIcon } from './icons.js';
import type { ConnectionsMessages } from './messages.js';
import { useConnectionsText } from './strings.js';

export type ConnectionsLinkProps = {
  messages?: Partial<ConnectionsMessages>;
  className?: string;
};

/**
 * An account menu item that opens "Connections" on its first tab; nothing
 * when the Expert serves no MCP server and the handler offers no account.
 */
export const ConnectionsLink = (props: ConnectionsLinkProps) => {
  const experts = useExperts();
  const { mcp } = useMcp();
  const { providers } = useLinkedAccounts();
  const text = useConnectionsText(props.messages);
  if (!mcp && !providers.length) return null;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');
  const current = experts.page.kind === 'mcp' || experts.page.kind === 'accounts';
  return (
    <button
      type="button"
      role="menuitem"
      className={className}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        event.currentTarget.closest('details')?.removeAttribute('open');
        if (mcp) experts.openMcp();
        else experts.openAccounts();
      }}
    >
      <PlugIcon />
      {text.title}
    </button>
  );
};
