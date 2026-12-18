'use client';

import { useConnectedServices, useExperts, useLinkedAccounts, useMcp } from '../hooks.js';
import { PlugIcon } from './icons.js';
import type { ConnectionsMessages } from './messages.js';
import { useConnectionsText } from './strings.js';

export type ConnectionsLinkProps = {
  messages?: Partial<ConnectionsMessages>;
  className?: string;
};

/**
 * An account menu item that opens "Connections" on its first tab; nothing
 * when the Expert serves no MCP server and the handler offers no account and
 * no service.
 */
export const ConnectionsLink = (props: ConnectionsLinkProps) => {
  const experts = useExperts();
  const { mcp } = useMcp();
  const { providers } = useLinkedAccounts();
  const { services } = useConnectedServices();
  const text = useConnectionsText(props.messages);
  if (!mcp && !providers.length && !services.length) return null;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');
  const current =
    experts.page.kind === 'mcp' || experts.page.kind === 'accounts' || experts.page.kind === 'services';
  return (
    <button
      type="button"
      role="menuitem"
      className={className}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        event.currentTarget.closest('details')?.removeAttribute('open');
        if (mcp) experts.openMcp();
        else if (providers.length) experts.openAccounts();
        else experts.openServices();
      }}
    >
      <PlugIcon />
      {text.title}
    </button>
  );
};
