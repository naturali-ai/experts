'use client';

import { useId, useState } from 'react';
import { useMcp, type McpClientView } from '../hooks.js';
import { CopyField } from './CopyField.js';
import { readable } from './Data.js';
import type { McpMessages } from './messages.js';
import { PageSection, PageTabs } from './PageLayout.js';
import { useMcpText } from './strings.js';

export type McpProps = {
  messages?: Partial<McpMessages>;
  /** The tab's name, for the panel's label. */
  label?: string;
  className?: string;
};

const Address = (props: { url: string; text: McpMessages }) => (
  <PageSection>
    <CopyField
      label={props.text.address}
      value={props.url}
      copy={props.text.copy}
      copied={props.text.copied}
    />
  </PageSection>
);

const Guides = (props: { url: string; text: McpMessages }) => {
  const { url, text } = props;
  const [selected, setSelected] = useState(0);
  const base = useId();
  const guide = text.clients[selected] ?? text.clients[0];
  if (!guide) return null;
  return (
    <PageSection title={text.howTo}>
      <PageTabs
        tabs={text.clients.map((client, index) => ({ id: String(index), label: client.name }))}
        selected={String(selected)}
        onSelect={(id) => setSelected(Number(id))}
        idPrefix={`${base}-tab`}
        panelId={`${base}-panel`}
      />
      <div
        className="experts-mcp__panel"
        role="tabpanel"
        id={`${base}-panel`}
        aria-labelledby={`${base}-tab-${selected}`}
      >
        <ol className="experts-mcp__steps">
          {guide.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {guide.command ? <pre className="experts-mcp__command">{guide.command(url)}</pre> : null}
        <p className="experts-data__intro">{text.signInNote}</p>
      </div>
    </PageSection>
  );
};

const Client = (props: {
  client: McpClientView;
  text: McpMessages;
  pending: boolean;
  onDisconnect: () => void;
}) => {
  const { client, text } = props;
  const details = [
    client.connected_at ? text.connectedOn(text.formatDate(client.connected_at)) : null,
    client.last_used_at ? text.lastUsed(text.formatDate(client.last_used_at)) : text.neverUsed,
  ].filter(Boolean);
  return (
    <li className="experts-mcp__client">
      <div>
        <p className="experts-mcp__client-name">{client.name ?? text.unnamedClient}</p>
        <p className="experts-data__intro">{details.join(' · ')}</p>
      </div>
      <button
        type="button"
        className="experts-link"
        disabled={props.pending}
        onClick={props.onDisconnect}
      >
        {props.pending ? text.disconnecting : text.disconnect}
      </button>
    </li>
  );
};

/** The "Connections" tab on connecting an AI client to the Expert's MCP server. */
export const Mcp = (props: McpProps) => {
  const read = useMcp();
  const text = useMcpText(props.messages);
  const className = ['experts-mcp', props.className].filter(Boolean).join(' ');
  const { mcp } = read;
  return (
    <div className={className} role={props.label ? 'tabpanel' : undefined} aria-label={props.label}>
      <p className="experts-data__intro">{text.intro}</p>
      {read.status === 'loading' ? <p className="experts-data__notice">{text.loading}</p> : null}
      {read.status === 'unavailable' ? (
        <p className="experts-data__notice" role="alert">
          {text.unavailable}
        </p>
      ) : null}
      {read.status === 'ready' && !mcp ? (
        <p className="experts-data__notice">{text.notOffered}</p>
      ) : null}
      {mcp ? (
        <>
          <Address url={mcp.url} text={text} />
          <Guides url={mcp.url} text={text} />
          <PageSection title={text.actionsTitle}>
            <ul className="experts-mcp__actions">
              {mcp.actions.map((action) => (
                <li key={action}>{text.actions[action] ?? readable(action)}</li>
              ))}
              {mcp.tools.map((tool) => (
                <li key={tool.name} title={tool.description ?? undefined}>
                  {readable(tool.name)}
                </li>
              ))}
            </ul>
          </PageSection>
          <PageSection title={text.connected}>
            {read.disconnectError ? (
              <p className="experts-data__error" role="alert">
                {text.disconnectFailed}
              </p>
            ) : null}
            {mcp.clients.length ? (
              <ul className="experts-mcp__clients">
                {mcp.clients.map((client) => (
                  <Client
                    key={client.id}
                    client={client}
                    text={text}
                    pending={read.disconnecting === client.id}
                    onDisconnect={() => void read.disconnect(client.id)}
                  />
                ))}
              </ul>
            ) : (
              <p className="experts-data__intro">{text.noClients}</p>
            )}
          </PageSection>
        </>
      ) : null}
    </div>
  );
};
