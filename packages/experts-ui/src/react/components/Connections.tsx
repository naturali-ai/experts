'use client';

import type { ComponentType } from 'react';
import { useConnectedServices, useExperts, useLinkedAccounts, useMcp } from '../hooks.js';
import { ConnectedServices } from './ConnectedServices.js';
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
    ConnectedServices?: ComponentType<{ label?: string }> | null;
  };
  messages?: Partial<ConnectionsMessages>;
  className?: string;
};

type Kind = 'mcp' | 'accounts' | 'services';

/**
 * The page of what the person connects to the Expert, one tab each: an AI
 * client (`paths.mcp`), their accounts at other providers (`paths.accounts`)
 * and the services the Expert's tools reach as them (`paths.services`). The
 * AI tab shows when the Expert serves an MCP server or `components.Mcp` is the
 * app's own; the accounts and services tabs, when the handler offers one; the
 * tab bar, when more than one shows.
 */
export const Connections = (props: ConnectionsProps) => {
  const experts = useExperts();
  const text = useConnectionsText(props.messages);
  const { mcp } = useMcp();
  const { providers } = useLinkedAccounts();
  const { services } = useConnectedServices();
  const McpPart = props.components?.Mcp === undefined ? Mcp : props.components.Mcp;
  const AccountsPart =
    props.components?.LinkedAccounts === undefined ? LinkedAccounts : props.components.LinkedAccounts;
  const ServicesPart =
    props.components?.ConnectedServices === undefined
      ? ConnectedServices
      : props.components.ConnectedServices;
  const tabs = [
    // An `Mcp` of the app's own connects to its own server: a tab even when
    // the Expert serves none.
    McpPart && (mcp || McpPart !== Mcp)
      ? { kind: 'mcp' as const, label: text.mcpTab, open: experts.openMcp }
      : null,
    AccountsPart && providers.length
      ? { kind: 'accounts' as const, label: text.accountsTab, open: experts.openAccounts }
      : null,
    ServicesPart && services.length
      ? { kind: 'services' as const, label: text.servicesTab, open: experts.openServices }
      : null,
  ].filter((tab) => tab !== null);
  const selected: Kind =
    experts.page.kind === 'accounts' || experts.page.kind === 'services' ? experts.page.kind : 'mcp';
  const label = (name: string) => (tabs.length > 1 ? name : undefined);
  const parts: Record<Kind, { Part: ComponentType<{ label?: string }> | null; label: string }> = {
    mcp: { Part: McpPart, label: text.mcpTab },
    accounts: { Part: AccountsPart, label: text.accountsTab },
    services: { Part: ServicesPart, label: text.servicesTab },
  };
  const { Part, label: partLabel } = parts[selected];
  const className = ['experts-connections', props.className].filter(Boolean).join(' ');
  return (
    <PageLayout title={text.title} description={text.intro} className={className}>
      <PageTabs
        tabs={tabs.map((tab) => ({ id: tab.kind, label: tab.label }))}
        selected={selected}
        onSelect={(id) => tabs.find((tab) => tab.kind === id)?.open()}
      />
      {Part ? <Part label={label(partLabel)} /> : null}
    </PageLayout>
  );
};
