'use client';

import { useExperts } from '../ExpertsProvider.js';
import { useMcpConsent } from '../consent.js';
import { useWorkspaces } from '../workspaces.js';
import { readable } from './Data.js';
import type { McpConsentMessages } from './messages.js';
import { useConsentText, useMcpText, useWorkspacesText } from './strings.js';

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
  const workspaceText = useWorkspacesText();
  const { auth } = useExperts();
  const consent = useMcpConsent({ navigate: props.navigate });
  const workspaces = useWorkspaces();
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
  const busy = consent.answering !== null || workspaces.pending !== null;
  return (
    <div className={className}>
      <h2 className="experts-sign-in__title">{text.title(client)}</h2>
      <p className="experts-sign-in__notice">{text.intro(client, email)}</p>
      {workspaces.enabled && workspaces.active ? (
        <label className="experts-consent__workspace">
          <span className="experts-label">{text.workspace}</span>
          <select
            className="experts-input"
            value={workspaces.active.id}
            disabled={busy}
            onChange={(event) => void workspaces.select(event.target.value)}
          >
            {workspaces.workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name ?? workspaceText.untitled}
              </option>
            ))}
          </select>
        </label>
      ) : null}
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
