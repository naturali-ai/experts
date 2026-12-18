'use client';

import type { ComponentType } from 'react';
import { useExperts, useLinkedAccounts, useMcp } from '../hooks.js';
import { LinkedAccounts } from './LinkedAccounts.js';
import { Mcp } from './Mcp.js';
import type { ConnectionsMessages } from './messages.js';
import { PageLayout } from './PageLayout.js';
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
 * (`paths.accounts`). A tab shows when the Expert offers it; the tab bar,
 * when it offers both.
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
    McpPart && mcp ? { kind: 'mcp' as const, label: text.mcpTab, open: experts.openMcp } : null,
    AccountsPart && providers.length
      ? { kind: 'accounts' as const, label: text.accountsTab, open: experts.openAccounts }
      : null,
  ].filter((tab) => tab !== null);
  const accounts = experts.page.kind === 'accounts';
  const className = ['experts-connections', props.className].filter(Boolean).join(' ');
  return (
    <PageLayout title={text.title} description={text.intro} className={className}>
      {tabs.length > 1 ? (
        <div className="experts-tabs" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.kind}
              type="button"
              role="tab"
              aria-selected={experts.page.kind === tab.kind}
              className="experts-tabs__tab"
              onClick={tab.open}
            >
              {tab.label}
            </button>
          ))}
        </div>
      ) : null}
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
