'use client';

import { useState, type FormEvent } from 'react';
import {
  useGroupMembers,
  type GroupMemberView,
  type GroupRole,
  type UseGroupMembers,
} from '../hooks.js';
import type { GroupsMessages } from './messages.js';
import { Modal } from './Modal.js';
import { PageLayout, PageSection } from './PageLayout.js';
import { useGroupsText } from './strings.js';
import { useToast } from './Toast.js';

export type GroupMembersProps = {
  messages?: Partial<GroupsMessages>;
  className?: string;
};

const ROLES: GroupRole[] = ['member', 'admin'];

const RoleSelect = (props: {
  text: GroupsMessages;
  label: string;
  value: GroupRole;
  disabled: boolean;
  onChange: (role: GroupRole) => void;
}) => (
  <select
    className="experts-input experts-members__role"
    aria-label={props.label}
    value={props.value}
    disabled={props.disabled}
    onChange={(event) => props.onChange(event.target.value === 'admin' ? 'admin' : 'member')}
  >
    {ROLES.map((role) => (
      <option key={role} value={role}>
        {props.text.roles[role]}
      </option>
    ))}
  </select>
);

const AddMember = (props: { read: UseGroupMembers; text: GroupsMessages }) => {
  const { read, text } = props;
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<GroupRole>('member');
  const toast = useToast();
  const busy = read.pending !== null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;
    const added = await read.add({ email: address, role });
    if (!added) return;
    setEmail('');
    setRole('member');
    toast({ message: added.notified ? text.addedNotified(address) : text.added(address) });
  };
  return (
    <PageSection title={text.addTitle} description={text.addIntro}>
      <form className="experts-members__form" onSubmit={(event) => void submit(event)}>
        <input
          className="experts-input"
          type="email"
          required
          autoComplete="off"
          aria-label={text.emailLabel}
          placeholder={text.emailPlaceholder}
          value={email}
          disabled={busy}
          onChange={(event) => setEmail(event.target.value)}
        />
        <RoleSelect
          text={text}
          label={text.roleLabel}
          value={role}
          disabled={busy}
          onChange={setRole}
        />
        <button type="submit" className="experts-button" disabled={busy || !email.trim()}>
          {read.pending === 'add' ? text.adding : text.add}
        </button>
      </form>
    </PageSection>
  );
};

const Row = (props: {
  member: GroupMemberView;
  name: string;
  read: UseGroupMembers;
  text: GroupsMessages;
  onRemove: () => void;
}) => {
  const { member, name, read, text } = props;
  const busy = read.pending !== null;
  const beside = [
    member.name && member.email ? member.email : null,
    member.you ? text.you : null,
  ].filter(Boolean);
  return (
    <li className="experts-members__member">
      <div className="experts-members__who">
        <p className="experts-members__name">{name}</p>
        {beside.length ? <p className="experts-data__intro">{beside.join(' · ')}</p> : null}
      </div>
      {read.role === 'admin' ? (
        <div className="experts-members__actions">
          <RoleSelect
            text={text}
            label={text.roleOf(name)}
            value={member.role}
            disabled={busy}
            onChange={(role) => void read.setRole(member.actor_id, role)}
          />
          {member.you ? null : (
            <button
              type="button"
              className="experts-link"
              aria-label={text.removeLabel(name)}
              disabled={busy}
              onClick={props.onRemove}
            >
              {text.remove}
            </button>
          )}
        </div>
      ) : (
        <span className="experts-data__intro">{text.roles[member.role]}</span>
      )}
    </li>
  );
};

/**
 * The members of the group the person acts in (`paths.groupMembers`): everyone
 * reads them and may leave; an admin adds them by email, changes their roles
 * and removes them.
 */
export const GroupMembers = (props: GroupMembersProps) => {
  const read = useGroupMembers();
  const text = useGroupsText(props.messages);
  // The member to remove, or the person leaving.
  const [confirming, setConfirming] = useState<GroupMemberView | 'leave' | null>(null);
  const { group, role } = read;
  const nameOf = (member: GroupMemberView) => member.name ?? member.email ?? text.unnamed;

  if (!group) {
    return (
      <PageLayout title={text.members} className={props.className}>
        <p className="experts-data__notice">{text.noGroup}</p>
      </PageLayout>
    );
  }

  const leaving = confirming === 'leave';
  const confirm = async () => {
    const target = confirming;
    setConfirming(null);
    if (target === 'leave') await read.leave();
    else if (target) await read.remove(target.actor_id);
  };
  const failure = read.actionError;
  const failed = failure
    ? (text.errors[failure.error.code] ?? text.errors.DEFAULT)
    : null;

  return (
    <PageLayout
      eyebrow={text.group}
      title={group.name}
      description={text.intro}
      className={props.className}
      actions={
        role ? (
          <button
            type="button"
            className="experts-link"
            disabled={read.pending !== null}
            onClick={() => setConfirming('leave')}
          >
            {text.leaveLabel(group.name)}
          </button>
        ) : undefined
      }
    >
      {failed ? (
        <p className="experts-data__error" role="alert">
          {failed}
        </p>
      ) : null}
      {role === 'admin' ? <AddMember key={group.id} read={read} text={text} /> : null}
      <PageSection title={text.members}>
        {read.status === 'loading' ? <p className="experts-data__notice">{text.loading}</p> : null}
        {read.error ? (
          <p className="experts-data__notice" role="alert">
            {text.unavailable}
          </p>
        ) : null}
        <ul className="experts-members__list">
          {read.members.map((member) => (
            <Row
              key={member.actor_id}
              member={member}
              name={nameOf(member)}
              read={read}
              text={text}
              onRemove={() => setConfirming(member)}
            />
          ))}
        </ul>
        {read.hasMore ? (
          <button type="button" className="experts-link" onClick={() => void read.loadMore()}>
            {text.loadMore}
          </button>
        ) : null}
      </PageSection>
      <Modal
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={
          leaving
            ? text.leaveTitle(group.name)
            : confirming
              ? text.removeTitle(nameOf(confirming))
              : null
        }
        description={leaving ? text.leaveIntro : text.removeIntro}
        actions={
          <>
            <button type="button" className="experts-link" onClick={() => setConfirming(null)}>
              {text.cancel}
            </button>
            <button
              type="button"
              className="experts-button experts-button--danger"
              onClick={() => void confirm()}
            >
              {leaving ? text.leave : text.remove}
            </button>
          </>
        }
      />
    </PageLayout>
  );
};
