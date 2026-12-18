'use client';

import { useConnectedServices, useServiceConnectResult, type ServiceView } from '../hooks.js';
import type { ConnectedServicesMessages } from './messages.js';
import { PageSection } from './PageLayout.js';
import { useConnectedServicesText } from './strings.js';

export type ConnectedServicesProps = {
  messages?: Partial<ConnectedServicesMessages>;
  /** The tab's name, for the panel's label. */
  label?: string;
  className?: string;
};

const Service = (props: {
  service: ServiceView;
  text: ConnectedServicesMessages;
  connecting: boolean;
  disconnecting: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}) => {
  const { service, text } = props;
  const status = service.connected
    ? service.connected_at
      ? text.connectedOn(text.formatDate(service.connected_at))
      : text.connected
    : text.notConnected;
  return (
    <li className="experts-services__service">
      <div>
        <p className="experts-services__name">{service.name}</p>
        {service.description ? <p className="experts-data__intro">{service.description}</p> : null}
        <p className="experts-data__intro">{status}</p>
      </div>
      {service.connected ? (
        <button
          type="button"
          className="experts-link"
          disabled={props.disconnecting}
          onClick={props.onDisconnect}
        >
          {props.disconnecting ? text.disconnecting : text.disconnect}
        </button>
      ) : (
        <button
          type="button"
          className="experts-button"
          disabled={props.connecting}
          onClick={props.onConnect}
        >
          {props.connecting ? text.connecting : text.connect(service.name)}
        </button>
      )}
    </li>
  );
};

/**
 * The "Connections" tab of the services the person connects their account
 * at, so the Expert's tools reach them as the person: connecting one sends
 * the browser to the service and back here.
 */
export const ConnectedServices = (props: ConnectedServicesProps) => {
  const read = useConnectedServices();
  const result = useServiceConnectResult();
  const text = useConnectedServicesText(props.messages);
  const className = ['experts-services', props.className].filter(Boolean).join(' ');
  const connectedName =
    result && 'connected' in result
      ? (read.services.find((service) => service.id === result.connected)?.name ?? result.connected)
      : null;
  const failed = read.actionError;
  const actionError = !failed
    ? null
    : failed.action === 'connect'
      ? text.connectFailed
      : text.disconnectFailed;
  return (
    <div className={className} role={props.label ? 'tabpanel' : undefined} aria-label={props.label}>
      <p className="experts-data__intro">{text.intro}</p>
      {connectedName ? (
        <p className="experts-data__notice" role="status">
          {text.connectedNow(connectedName)}
        </p>
      ) : null}
      {result && 'error' in result ? (
        <p className="experts-data__error" role="alert">
          {text.errors[result.error]}
        </p>
      ) : null}
      {read.status === 'loading' ? <p className="experts-data__notice">{text.loading}</p> : null}
      {read.status === 'unavailable' ? (
        <p className="experts-data__notice" role="alert">
          {text.unavailable}
        </p>
      ) : null}
      {read.status === 'ready' && !read.services.length ? (
        <p className="experts-data__notice">{text.none}</p>
      ) : null}
      {read.services.length ? (
        <PageSection>
          {actionError ? (
            <p className="experts-data__error" role="alert">
              {actionError}
            </p>
          ) : null}
          <ul className="experts-services__list">
            {read.services.map((service) => (
              <Service
                key={service.id}
                service={service}
                text={text}
                connecting={read.connecting === service.id}
                disconnecting={read.disconnecting === service.id}
                onConnect={() => void read.connect(service.id)}
                onDisconnect={() => void read.disconnect(service.id)}
              />
            ))}
          </ul>
        </PageSection>
      ) : null}
    </div>
  );
};
