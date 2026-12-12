'use client';

import { useEffect, useId, useState } from 'react';
import { useMcp, type McpClientView } from '../react/index.js';
import { readable } from './Data.js';
import { CopyIcon } from './icons.js';
import type { McpMessages } from './messages.js';
import { useMcpText } from './strings.js';

export type McpProps = {
  messages?: Partial<McpMessages>;
  className?: string;
};

const Address = (props: { url: string; text: McpMessages }) => {
  const { url, text } = props;
  const [copied, setCopied] = useState(false);
  const id = useId();

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <section className="experts-mcp__section">
      <label className="experts-label" htmlFor={id}>
        {text.address}
      </label>
      <div className="experts-mcp__address">
        <input
          id={id}
          className="experts-mcp__url"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
        <button
          type="button"
          className="experts-button experts-mcp__copy"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => setCopied(true));
          }}
        >
          <CopyIcon />
          <span aria-live="polite">{copied ? text.copied : text.copy}</span>
        </button>
      </div>
    </section>
  );
};

const Guides = (props: { url: string; text: McpMessages }) => {
  const { url, text } = props;
  const [selected, setSelected] = useState(0);
  const base = useId();
  const guide = text.clients[selected] ?? text.clients[0];
  if (!guide) return null;
  return (
    <section className="experts-mcp__section">
      <h2 className="experts-data__heading">{text.howTo}</h2>
      <div className="experts-mcp__tabs" role="tablist">
        {text.clients.map((client, index) => (
          <button
            key={client.name}
            type="button"
            role="tab"
            id={`${base}-tab-${index}`}
            aria-selected={index === selected}
            aria-controls={`${base}-panel`}
            className="experts-mcp__tab"
            onClick={() => setSelected(index)}
          >
            {client.name}
          </button>
        ))}
      </div>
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
    </section>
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

/** The main column's page on connecting an AI client to the Expert's MCP server. */
export const Mcp = (props: McpProps) => {
  const read = useMcp();
  const text = useMcpText(props.messages);
  const className = ['experts-data', 'experts-mcp', props.className].filter(Boolean).join(' ');
  const { mcp } = read;
  return (
    <div className={className}>
      <div className="experts-data__scroll">
        <header className="experts-data__header">
          <p className="experts-label">MCP</p>
          <h1 className="experts-data__title">{text.title}</h1>
          <p className="experts-data__intro">{text.intro}</p>
        </header>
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
            <section className="experts-mcp__section">
              <h2 className="experts-data__heading">{text.actionsTitle}</h2>
              <ul className="experts-mcp__actions">
                {mcp.actions.map((action) => (
                  <li key={action}>{text.actions[action] ?? readable(action)}</li>
                ))}
              </ul>
            </section>
            <section className="experts-mcp__section">
              <h2 className="experts-data__heading">{text.connected}</h2>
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
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
};
