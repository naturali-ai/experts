'use client';

import { useState, type FormEvent } from 'react';
import { useProfiles } from '../profiles.js';
import type { ProfilesMessages } from './messages.js';
import { useProfilesText } from './strings.js';

export type ProfileMenuProps = {
  messages?: Partial<ProfilesMessages>;
  className?: string;
};

const LIMIT = 'PROFILE_LIMIT_REACHED';

/**
 * Account menu items that switch the profile the person works as, rename
 * the active one and create another; nothing when the handler serves no
 * profiles.
 */
export const ProfileMenu = (props: ProfileMenuProps) => {
  const text = useProfilesText(props.messages);
  const profiles = useProfiles();
  // `new`, or the id of the profile being renamed.
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  if (!profiles.enabled) return null;

  const busy = profiles.pending !== null;
  const nameOf = (value: string | null) => value ?? text.untitled;
  const open = (target: string, current: string) => {
    setEditing(target);
    setName(current);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !editing) return;
    if (editing === 'new') {
      const created = await profiles.create(trimmed);
      if (!created) return;
      setEditing(null);
      await profiles.select(created.id);
      return;
    }
    if (await profiles.rename(editing, trimmed)) setEditing(null);
  };

  const failure = profiles.actionError
    ? profiles.actionError.error.code === LIMIT
      ? text.limitReached
      : text.failed
    : null;
  const canCreate = profiles.profiles.length < profiles.max;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');

  return (
    <div role="group" aria-label={text.title} className="experts-menu__group experts-profiles">
      <p className="experts-menu__caption">{text.title}</p>
      {profiles.profiles.map((profile) => {
        const active = profile.id === profiles.active?.id;
        return (
          <div key={profile.id} className="experts-profiles__row">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={active}
              className={className}
              disabled={busy}
              onClick={() => {
                if (!active) void profiles.select(profile.id);
              }}
            >
              {nameOf(profile.name)}
            </button>
            {active ? (
              <button
                type="button"
                role="menuitem"
                className="experts-profiles__rename"
                aria-label={text.rename(nameOf(profile.name))}
                disabled={busy}
                onClick={() => open(profile.id, profile.name ?? '')}
              >
                ✎
              </button>
            ) : null}
          </div>
        );
      })}
      {editing ? (
        <form className="experts-profiles__form" onSubmit={(event) => void submit(event)}>
          <input
            className="experts-input"
            aria-label={text.nameLabel}
            placeholder={text.nameLabel}
            value={name}
            maxLength={80}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          <div className="experts-profiles__actions">
            <button type="submit" className="experts-button" disabled={busy || !name.trim()}>
              {busy ? text.saving : text.save}
            </button>
            <button
              type="button"
              className="experts-link"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              {text.cancel}
            </button>
          </div>
        </form>
      ) : canCreate ? (
        <button
          type="button"
          role="menuitem"
          className={className}
          disabled={busy}
          onClick={() => open('new', '')}
        >
          {text.create}
        </button>
      ) : null}
      {failure ? (
        <p role="alert" className="experts-menu__caption experts-profiles__error">
          {failure}
        </p>
      ) : null}
    </div>
  );
};
