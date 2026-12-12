'use client';

import { useExperts } from '../react/ExpertsProvider.js';
import { useMcpConsent } from '../react/consent.js';
import { readable } from './Data.js';
import type { McpConsentMessages } from './messages.js';
import { useConsentText, useMcpText } from './strings.js';

export type McpConsentProps = {
  messages?: Partial<McpConsentMessages>;
  /** Receives the URL the browser goes to after the answer; default a full navigation. */
  navigate?: (url: string) => void;
  className?: string;
};

/**
 * The card where the signed-in person allows an AI client to use the Expert
 * as them, or refuses it. Reads the request from the page URL's
 * `?consent_request=`.
 */
export const McpConsent = (props: McpConsentProps) => {
  const text = useConsentText(props.messages);
  const actions = useMcpText().actions;
  const { auth } = useExperts();
  const consent = useMcpConsent({ navigate: props.navigate });
  const className = ['experts-sign-in', 'experts-consent', props.className].filter(Boolean).join(' ');

  if (consent.status === 'loading') {
    return (
      <div className={className} aria-busy="true">
        <p className="experts-sign-in__notice">{text.loading}</p>
      </div>
    );
  }
  if (consent.status !== 'ready' || !consent.consent) {
    return (
      <div className={className}>
        <p role="alert" className="experts-sign-in__error">
          {consent.status === 'gone' ? text.gone : text.unavailable}
        </p>
      </div>
    );
  }

  const request = consent.consent;
  const client = request.client_name ?? text.unnamedClient;
  const email = auth.status === 'signed-in' ? (auth.actor?.email ?? null) : null;
  const busy = consent.answering !== null;
  return (
    <div className={className}>
      <h2 className="experts-sign-in__title">{text.title(client)}</h2>
      <p className="experts-sign-in__notice">{text.intro(client, email)}</p>
      {request.actions.length > 0 ? (
        <div className="experts-consent__actions">
          <p className="experts-label">{text.actionsTitle}</p>
          <ul className="experts-mcp__actions">
            {request.actions.map((action) => (
              <li key={action}>{actions[action] ?? readable(action)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="experts-consent__note">{text.note(request.redirect_host)}</p>
      {consent.answerError ? (
        <p role="alert" className="experts-sign-in__error">
          {text.failed}
        </p>
      ) : null}
      <button
        type="button"
        className="experts-button"
        disabled={busy}
        onClick={() => void consent.approve()}
      >
        {consent.answering === 'approve' ? text.allowing : text.allow}
      </button>
      <div className="experts-sign-in__links">
        <button type="button" className="experts-link" disabled={busy} onClick={() => void consent.deny()}>
          {text.cancel}
        </button>
        <button
          type="button"
          className="experts-link"
          disabled={busy}
          onClick={() => void auth.signOut()}
        >
          {text.notYou}
        </button>
      </div>
    </div>
  );
};
