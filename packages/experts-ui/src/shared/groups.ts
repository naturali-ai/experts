/** The wire shapes of the handler's `groups` routes, read by the browser. */

/** `admin` manages the members; `member` works in the group. */
export type GroupRole = 'admin' | 'member';

/** A group of people the signed-in person is in. */
export type GroupView = { id: string; name: string };

export type GroupsView = {
  groups: GroupView[];
  /** The group the person acts in; `null` when they act on their own. */
  active_id: string | null;
};

export type GroupMemberView = {
  actor_id: string;
  /** `null` when they have none, or when it is an address the reader may not see. */
  name: string | null;
  /** The address they sign in with; only an admin reads another member's. */
  email: string | null;
  role: GroupRole;
  /** The signed-in person. */
  you: boolean;
};

export type GroupMembersView = {
  group: GroupView;
  /** The signed-in person's own role. */
  role: GroupRole;
  members: GroupMemberView[];
  next_cursor: string | null;
};
