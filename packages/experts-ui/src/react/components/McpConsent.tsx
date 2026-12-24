'use client';

import { useState } from 'react';
import { useExperts } from '../ExpertsProvider.js';
import { useMcpConsent } from '../consent.js';
import { useProfiles } from '../profiles.js';
import { readable } from './Data.js';
import type { McpConsentMessages } from './messages.js';
import { useConsentText, useMcpText, useProfilesText } from './strings.js';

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
  const profileText = useProfilesText();
  const { auth } = useExperts();
  const consent = useMcpConsent({ navigate: props.navigate });
  const profiles = useProfiles();
  // `null` until the person changes it: the active profile alone.
  const [ticked, setTicked] = useState<string[] | null>(null);
  const [all, setAll] = useState(false);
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
  const busy = consent.answering !== null || profiles.pending !== null;
  const choosing = profiles.enabled && profiles.active !== null;
  const chosen = ticked ?? (profiles.active ? [profiles.active.id] : []);
  const everyProfile = choosing && request.all_profiles && all;
  const toggle = (id: string, on: boolean) =>
    setTicked(
      profiles.profiles
        .map((profile) => profile.id)
        .filter((item) => (item === id ? on : chosen.includes(item))),
    );
  return (
    <div className={className}>
      <h2 className="experts-sign-in__title">{text.title(client)}</h2>
      <p className="experts-sign-in__notice">{text.intro(client, email)}</p>
      {choosing ? (
        <fieldset className="experts-consent__profile">
          <legend className="experts-label">{text.profile}</legend>
          {profiles.profiles.map((profile) => (
            <label key={profile.id} className="experts-consent__profile-option">
              <input
                type="checkbox"
                checked={everyProfile || chosen.includes(profile.id)}
                disabled={busy || everyProfile}
                onChange={(event) => toggle(profile.id, event.target.checked)}
              />
              <span>{profile.name ?? profileText.untitled}</span>
            </label>
          ))}
          {request.all_profiles ? (
            <label className="experts-consent__profile-option">
              <input
                type="checkbox"
                checked={all}
                disabled={busy}
                onChange={(event) => setAll(event.target.checked)}
              />
              <span>{text.allProfiles}</span>
            </label>
          ) : null}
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
        disabled={busy || (choosing && !everyProfile && chosen.length === 0)}
        onClick={() => void consent.approve(everyProfile ? 'all' : choosing ? chosen : undefined)}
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
