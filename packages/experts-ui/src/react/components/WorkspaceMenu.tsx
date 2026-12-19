'use client';

import { useState, type FormEvent } from 'react';
import { useWorkspaces } from '../workspaces.js';
import type { WorkspacesMessages } from './messages.js';
import { useWorkspacesText } from './strings.js';

export type WorkspaceMenuProps = {
  messages?: Partial<WorkspacesMessages>;
  className?: string;
};

const LIMIT = 'WORKSPACE_LIMIT_REACHED';

/**
 * Account menu items that switch the workspace the person works as, rename
 * the active one and create another; nothing when the handler serves no
 * workspaces.
 */
export const WorkspaceMenu = (props: WorkspaceMenuProps) => {
  const text = useWorkspacesText(props.messages);
  const workspaces = useWorkspaces();
  // `new`, or the id of the workspace being renamed.
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  if (!workspaces.enabled) return null;

  const busy = workspaces.pending !== null;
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
      const created = await workspaces.create(trimmed);
      if (!created) return;
      setEditing(null);
      await workspaces.select(created.id);
      return;
    }
    if (await workspaces.rename(editing, trimmed)) setEditing(null);
  };

  const failure = workspaces.actionError
    ? workspaces.actionError.error.code === LIMIT
      ? text.limitReached
      : text.failed
    : null;
  const canCreate = workspaces.workspaces.length < workspaces.max;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');

  return (
    <div role="group" aria-label={text.title} className="experts-menu__group experts-workspaces">
      <p className="experts-menu__caption">{text.title}</p>
      {workspaces.workspaces.map((workspace) => {
        const active = workspace.id === workspaces.active?.id;
        return (
          <div key={workspace.id} className="experts-workspaces__row">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={active}
              className={className}
              disabled={busy}
              onClick={() => {
                if (!active) void workspaces.select(workspace.id);
              }}
            >
              {nameOf(workspace.name)}
            </button>
            {active ? (
              <button
                type="button"
                role="menuitem"
                className="experts-workspaces__rename"
                aria-label={text.rename(nameOf(workspace.name))}
                disabled={busy}
                onClick={() => open(workspace.id, workspace.name ?? '')}
              >
                ✎
              </button>
            ) : null}
          </div>
        );
      })}
      {editing ? (
        <form className="experts-workspaces__form" onSubmit={(event) => void submit(event)}>
          <input
            className="experts-input"
            aria-label={text.nameLabel}
            placeholder={text.nameLabel}
            value={name}
            maxLength={80}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          <div className="experts-workspaces__actions">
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
        <p role="alert" className="experts-menu__caption experts-workspaces__error">
          {failure}
        </p>
      ) : null}
    </div>
  );
};
