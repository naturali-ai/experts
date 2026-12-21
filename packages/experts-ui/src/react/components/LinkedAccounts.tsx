'use client';

import { useAccountLinkResult, useLinkedAccounts, type AccountProviderView } from '../hooks.js';
import type { LinkedAccountsMessages } from './messages.js';
import { PageSection } from './PageLayout.js';
import { useLinkedAccountsText } from './strings.js';

export type LinkedAccountsProps = {
  messages?: Partial<LinkedAccountsMessages>;
  /** The tab's name, for the panel's label. */
  label?: string;
  className?: string;
};

const Provider = (props: {
  provider: AccountProviderView;
  text: LinkedAccountsMessages;
  linking: boolean;
  unlinking: boolean;
  onLink: () => void;
  onUnlink: () => void;
}) => {
  const { provider, text } = props;
  const linked = provider.accounts.length > 0;
  const dates = provider.accounts.flatMap((account) =>
    account.linked_at ? [text.linkedOn(text.formatDate(account.linked_at))] : [],
  );
  const details = linked ? (dates.length ? dates.join(' · ') : text.linked) : text.notLinked;
  const reconnect = linked && provider.missing_scopes.length > 0;
  return (
    <li className="experts-accounts__provider">
      <div>
        <p className="experts-accounts__name">{provider.name}</p>
        <p className="experts-data__intro">{details}</p>
        {reconnect ? (
          <p className="experts-data__notice">{text.needsReconnect(provider.name)}</p>
        ) : null}
      </div>
      {linked ? (
        <div className="experts-accounts__actions">
          {reconnect ? (
            <button
              type="button"
              className="experts-button"
              disabled={props.linking}
              onClick={props.onLink}
            >
              {props.linking ? text.linking : text.reconnect}
            </button>
          ) : null}
          <button
            type="button"
            className="experts-link"
            disabled={props.unlinking}
            onClick={props.onUnlink}
          >
            {props.unlinking ? text.unlinking : text.unlink}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="experts-button"
          disabled={props.linking}
          onClick={props.onLink}
        >
          {props.linking ? text.linking : text.link(provider.name)}
        </button>
      )}
    </li>
  );
};

/**
 * The "Connections" tab of the accounts the person linked at other providers,
 * such as Discord: linking one sends the browser to the provider and back
 * here.
 */
export const LinkedAccounts = (props: LinkedAccountsProps) => {
  const read = useLinkedAccounts();
  const result = useAccountLinkResult();
  const text = useLinkedAccountsText(props.messages);
  const className = ['experts-accounts', props.className].filter(Boolean).join(' ');
  const linkedName =
    result && 'linked' in result
      ? (read.providers.find((provider) => provider.id === result.linked)?.name ?? result.linked)
      : null;
  const failed = read.actionError;
  const actionError = !failed
    ? null
    : failed.error.code === 'ACCOUNT_SIGN_IN_ONLY'
      ? text.signInOnly
      : failed.action === 'link'
        ? text.linkFailed
        : text.unlinkFailed;
  return (
    <div className={className} role={props.label ? 'tabpanel' : undefined} aria-label={props.label}>
      <p className="experts-data__intro">{text.intro}</p>
      {linkedName ? (
        <p className="experts-data__notice" role="status">
          {text.linkedNow(linkedName)}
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
      {read.status === 'ready' && !read.providers.length ? (
        <p className="experts-data__notice">{text.none}</p>
      ) : null}
      {read.providers.length ? (
        <PageSection>
          {actionError ? (
            <p className="experts-data__error" role="alert">
              {actionError}
            </p>
          ) : null}
          <ul className="experts-accounts__providers">
            {read.providers.map((provider) => (
              <Provider
                key={provider.id}
                provider={provider}
                text={text}
                linking={read.linking === provider.id}
                unlinking={read.unlinking === provider.id}
                onLink={() => void read.link(provider.id)}
                onUnlink={() => void read.unlink(provider.id)}
              />
            ))}
          </ul>
        </PageSection>
      ) : null}
    </div>
  );
};
