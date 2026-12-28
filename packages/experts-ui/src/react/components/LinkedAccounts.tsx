'use client';

import { useState } from 'react';
import {
  useAccountLinkResult,
  useLinkedAccounts,
  type AccountActionError,
  type AccountCode,
  type AccountProviderView,
} from '../hooks.js';
import { CODE_LIMIT } from '../../shared/accounts.js';
import { ChatChoice, ChatCode } from './ChatCode.js';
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
  /** The code open for this provider's chat. */
  code: AccountCode | null;
  unlinking: boolean;
  onLink: () => void;
  /** Asks for a code; `false` when there is none. */
  onRequestCode: (bringCases: boolean) => Promise<boolean>;
  onCancelCode: () => void;
  onUnlink: () => void;
}) => {
  const { provider, text } = props;
  const [choosing, setChoosing] = useState(false);
  const [bringCases, setBringCases] = useState(true);
  const linked = provider.accounts.length > 0;
  const chat = provider.method === 'chat';
  const known = provider.accounts.flatMap((account) => {
    if (chat) return [text.linkedAs(account.name ?? account.account_id)];
    return account.linked_at ? [text.linkedOn(text.formatDate(account.linked_at))] : [];
  });
  const details = linked ? (known.length ? known.join(' · ') : text.linked) : text.notLinked;
  const reconnect = linked && provider.missing_scopes.length > 0;
  const choose = () => {
    setBringCases(true);
    setChoosing(true);
  };
  const requestCode = async () => {
    if (await props.onRequestCode(bringCases)) setChoosing(false);
  };
  return (
    <li className="experts-accounts__provider">
      <div>
        <p className="experts-accounts__name">{provider.name}</p>
        <p className="experts-data__intro">{details}</p>
        {reconnect ? (
          <p className="experts-data__notice">{text.needsReconnect(provider.name)}</p>
        ) : null}
        {chat && linked ? <p className="experts-data__intro">{text.unlinkErases}</p> : null}
      </div>
      {props.code ? (
        <ChatCode
          provider={provider}
          code={props.code}
          text={text}
          requesting={props.linking}
          onNewCode={() => void requestCode()}
          onCancel={props.onCancelCode}
        />
      ) : choosing && !linked ? (
        <ChatChoice
          text={text}
          bringCases={bringCases}
          requesting={props.linking}
          onBringCases={setBringCases}
          onContinue={() => void requestCode()}
          onCancel={() => setChoosing(false)}
        />
      ) : linked ? (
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
          onClick={chat ? choose : props.onLink}
        >
          {props.linking ? text.linking : text.link(provider.name)}
        </button>
      )}
    </li>
  );
};

const actionErrorText = (failed: AccountActionError, text: LinkedAccountsMessages): string => {
  if (failed.error.code === 'ACCOUNT_SIGN_IN_ONLY') return text.signInOnly;
  if (failed.error.code === CODE_LIMIT) return text.codeLimit;
  if (failed.action === 'code') return text.codeFailed;
  return failed.action === 'link' ? text.linkFailed : text.unlinkFailed;
};

/**
 * The "Connections" tab of the accounts the person linked: at a provider,
 * such as Discord, which the browser goes to and comes back from; or a chat,
 * such as WhatsApp, by a code sent from it.
 */
export const LinkedAccounts = (props: LinkedAccountsProps) => {
  const read = useLinkedAccounts();
  const result = useAccountLinkResult();
  const text = useLinkedAccountsText(props.messages);
  const className = ['experts-accounts', props.className].filter(Boolean).join(' ');
  const linkedId = read.chatLinked ?? (result && 'linked' in result ? result.linked : null);
  const linkedName =
    linkedId && (read.providers.find((provider) => provider.id === linkedId)?.name ?? linkedId);
  const actionError = read.actionError && actionErrorText(read.actionError, text);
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
                linking={read.linking === provider.id || read.requestingCode === provider.id}
                code={read.code?.providerId === provider.id ? read.code : null}
                unlinking={read.unlinking === provider.id}
                onLink={() => void read.link(provider.id)}
                onRequestCode={(bringCases) => read.requestCode(provider.id, { bringCases })}
                onCancelCode={read.closeCode}
                onUnlink={() => void read.unlink(provider.id)}
              />
            ))}
          </ul>
        </PageSection>
      ) : null}
    </div>
  );
};
