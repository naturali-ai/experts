'use client';

import { useState } from 'react';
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
  // `null` until the person changes it: the active workspace alone.
  const [ticked, setTicked] = useState<string[] | null>(null);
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
  const choosing = workspaces.enabled && workspaces.active !== null;
  const chosen = ticked ?? (workspaces.active ? [workspaces.active.id] : []);
  const toggle = (id: string, on: boolean) =>
    setTicked(
      workspaces.workspaces
        .map((workspace) => workspace.id)
        .filter((item) => (item === id ? on : chosen.includes(item))),
    );
  return (
    <div className={className}>
      <h2 className="experts-sign-in__title">{text.title(client)}</h2>
      <p className="experts-sign-in__notice">{text.intro(client, email)}</p>
      {choosing ? (
        <fieldset className="experts-consent__workspace">
          <legend className="experts-label">{text.workspace}</legend>
          {workspaces.workspaces.map((workspace) => (
            <label key={workspace.id} className="experts-consent__workspace-option">
              <input
                type="checkbox"
                checked={chosen.includes(workspace.id)}
                disabled={busy}
                onChange={(event) => toggle(workspace.id, event.target.checked)}
              />
              <span>{workspace.name ?? workspaceText.untitled}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {request.actions.length + request.tools.length > 0 ? (
        <div className="experts-consent__actions">
          <p className="experts-label">{text.actionsTitle}</p>
          <ul className="experts-mcp__actions">
            {request.actions.map((action) => (
              <li key={action}>{actions[action] ?? readable(action)}</li>
            ))}
            {request.tools.map((tool) => (
              <li key={tool.name} title={tool.description ?? undefined}>
                {readable(tool.name)}
              </li>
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
        disabled={busy || (choosing && chosen.length === 0)}
        onClick={() => void consent.approve(choosing ? chosen : undefined)}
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
