'use client';

import { useExperts, useMcp } from '../react/index.js';
import { PlugIcon } from './icons.js';
import type { McpMessages } from './messages.js';
import { useMcpText } from './strings.js';

export type McpLinkProps = {
  messages?: Partial<McpMessages>;
  className?: string;
};

/**
 * An account menu item that opens how to connect an AI client; nothing when
 * the Expert serves no MCP server.
 */
export const McpLink = (props: McpLinkProps) => {
  const experts = useExperts();
  const { mcp } = useMcp();
  const text = useMcpText(props.messages);
  if (!mcp) return null;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      role="menuitem"
      className={className}
      aria-current={experts.page.kind === 'mcp' ? 'page' : undefined}
      onClick={(event) => {
        event.currentTarget.closest('details')?.removeAttribute('open');
        experts.openMcp();
      }}
    >
      <PlugIcon />
      {text.title}
    </button>
  );
};
