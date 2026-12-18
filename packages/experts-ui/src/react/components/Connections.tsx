'use client';

import type { ComponentType } from 'react';
import { useExperts, useLinkedAccounts, useMcp } from '../hooks.js';
import { LinkedAccounts } from './LinkedAccounts.js';
import { Mcp } from './Mcp.js';
import type { ConnectionsMessages } from './messages.js';
import { PageLayout, PageTabs } from './PageLayout.js';
import { useConnectionsText } from './strings.js';

export type ConnectionsProps = {
  /** The tabs' contents; `null` leaves a tab out. */
  components?: {
    Mcp?: ComponentType<{ label?: string }> | null;
    LinkedAccounts?: ComponentType<{ label?: string }> | null;
  };
  messages?: Partial<ConnectionsMessages>;
  className?: string;
};

/**
 * The page of what the person connects to the Expert, one tab each: an AI
 * client (`paths.mcp`) and their accounts at other providers
 * (`paths.accounts`). The AI tab shows when the Expert serves an MCP server or
 * `components.Mcp` is the app's own; the accounts tab, when the handler offers
 * a provider; the tab bar, when both show.
 */
export const Connections = (props: ConnectionsProps) => {
  const experts = useExperts();
  const text = useConnectionsText(props.messages);
  const { mcp } = useMcp();
  const { providers } = useLinkedAccounts();
  const McpPart = props.components?.Mcp === undefined ? Mcp : props.components.Mcp;
  const AccountsPart =
    props.components?.LinkedAccounts === undefined ? LinkedAccounts : props.components.LinkedAccounts;
  const tabs = [
    // An `Mcp` of the app's own connects to its own server: a tab even when
    // the Expert serves none.
    McpPart && (mcp || McpPart !== Mcp)
      ? { kind: 'mcp' as const, label: text.mcpTab, open: experts.openMcp }
      : null,
    AccountsPart && providers.length
      ? { kind: 'accounts' as const, label: text.accountsTab, open: experts.openAccounts }
      : null,
  ].filter((tab) => tab !== null);
  const accounts = experts.page.kind === 'accounts';
  const className = ['experts-connections', props.className].filter(Boolean).join(' ');
  return (
    <PageLayout title={text.title} description={text.intro} className={className}>
      <PageTabs
        tabs={tabs.map((tab) => ({ id: tab.kind, label: tab.label }))}
        selected={accounts ? 'accounts' : 'mcp'}
        onSelect={(id) => tabs.find((tab) => tab.kind === id)?.open()}
      />
      {accounts ? (
        AccountsPart ? (
          <AccountsPart label={tabs.length > 1 ? text.accountsTab : undefined} />
        ) : null
      ) : McpPart ? (
        <McpPart label={tabs.length > 1 ? text.mcpTab : undefined} />
      ) : null}
    </PageLayout>
  );
};
