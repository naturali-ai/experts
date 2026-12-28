'use client';

import { useExperts, useGroups } from '../hooks.js';
import { GroupIcon } from './icons.js';
import type { GroupsMessages } from './messages.js';
import { useGroupsText } from './strings.js';

export type GroupMenuProps = {
  /** Whether to link to the members' page. Default `true`. */
  members?: boolean;
  messages?: Partial<GroupsMessages>;
  className?: string;
};

/**
 * Account menu items that switch the group the person acts in, or none, and
 * open its members; nothing when they are in no group.
 */
export const GroupMenu = (props: GroupMenuProps) => {
  const { openGroupMembers, page } = useExperts();
  const text = useGroupsText(props.messages);
  const { groups, active, select, pending, selectError } = useGroups();
  if (!groups.length) return null;
  const className = ['experts-menu__item', props.className].filter(Boolean).join(' ');
  const options = [{ id: null, name: text.personal }, ...groups];

  return (
    <div role="group" aria-label={text.title} className="experts-menu__group">
      <p className="experts-menu__caption">{text.title}</p>
      {options.map((option) => {
        const checked = option.id === (active?.id ?? null);
        return (
          <button
            key={option.id ?? 'none'}
            type="button"
            role="menuitemradio"
            aria-checked={checked}
            className={className}
            disabled={pending}
            onClick={() => {
              if (!checked) void select(option.id);
            }}
          >
            {option.name}
          </button>
        );
      })}
      {active && props.members !== false ? (
        <button
          type="button"
          role="menuitem"
          className={className}
          aria-current={page.kind === 'group-members' ? 'page' : undefined}
          onClick={(event) => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            openGroupMembers();
          }}
        >
          <GroupIcon />
          {text.members}
        </button>
      ) : null}
      {selectError ? (
        <p role="alert" className="experts-menu__caption experts-profiles__error">
          {text.selectFailed}
        </p>
      ) : null}
    </div>
  );
};
