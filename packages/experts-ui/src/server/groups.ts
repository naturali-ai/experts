import type { GroupMembersView, GroupMemberView, GroupRole, GroupsView, GroupView } from '../shared/groups.js';
import { EMAIL_NOT_ALLOWED } from '../shared/signInCodes.js';
import type { Admits } from './allowedEmails.js';
import { errorResponse, json } from './errors.js';
import type { Mint } from './mint.js';
import type { ActorRead, GroupMemberRead, Naturali, Tokens } from './naturali.js';
import type { Outcome, Refusal } from './sdk.js';
import type { SessionResult } from './session.js';
import { resolveSessionActor, type HeldActor, type ReadOwnActor } from './sessionActor.js';

export type GroupMemberAddedEvent = {
  /** The actor added, found or created by its address. */
  actorId: string;
  email: string;
  role: GroupRole;
  group: GroupView;
  /** The admin who added them. */
  addedByActorId: string;
};

type Serve = (request: Request, params: Record<string, string>) => Promise<Response>;
/** A group and the person's tokens in it. */
export type ActiveGroup = { group: GroupView; tokens: Tokens };

type SignedIn = Extract<SessionResult, { signedIn: true }>;

const MEMBERS_PAGE = 25;
// Past these many pages of 100 a group or a member is not looked for.
const GROUP_PAGES_MAX = 5;
const MEMBER_PAGES_MAX = 20;
const CURSOR_MAX = 512;
const EMAIL_IDENTITY = 'email:';

const logged = (refusal: Refusal, what: string) => {
  console.error(`experts-ui: ${what} (${refusal.status} ${refusal.code})`);
  return errorResponse({
    status: 502,
    code: 'GROUP_UNAVAILABLE',
    message: 'Groups are unavailable right now.',
  });
};

const groupNotFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such group.' });

const memberNotFound = () =>
  errorResponse({ status: 404, code: 'RESOURCE_NOT_FOUND', message: 'No such member.' });

const adminRequired = () =>
  errorResponse({
    status: 403,
    code: 'GROUP_ADMIN_REQUIRED',
    message: 'Only an admin of the group may do this.',
  });

const lastAdmin = () =>
  errorResponse({
    status: 409,
    code: 'GROUP_LAST_ADMIN',
    message: 'The group must keep an admin.',
  });

const invalid = (message: string) =>
  errorResponse({ status: 400, code: 'VALIDATION_FAILED', message });

const readRole = (value: unknown): GroupRole | null =>
  value === 'admin' || value === 'member' ? value : null;

/** Every member of a group, as the checks on its roles read it. */
const readMembers = async (
  naturali: Naturali,
  groupId: string,
): Promise<Outcome<GroupMemberRead[]>> => {
  const members: GroupMemberRead[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MEMBER_PAGES_MAX; page += 1) {
    const read = await naturali.listGroupMembers({ groupId, limit: 100, cursor });
    if (!read.ok) return read;
    members.push(...read.value.members);
    cursor = read.value.nextCursor;
    if (!cursor) break;
  }
  return { ok: true, value: members };
};

/** The member that is the actor a session holds; `null` when none is. */
const memberOf = async (
  readOwn: ReadOwnActor,
  members: GroupMemberRead[],
  held: HeldActor,
): Promise<Outcome<GroupMemberRead | null>> => {
  const named = members.find((item) => item.actorId === held.actorId);
  if (named || !members.length) return { ok: true, value: named ?? null };
  const person = await resolveSessionActor(readOwn, held);
  if (!person.ok) return person;
  const { ids } = person.value;
  return { ok: true, value: members.find((item) => ids.includes(item.actorId)) ?? null };
};

/** The role in a group of the actor a session holds, read live; `null` when it is not in it. */
export const groupRoleOf = async (
  naturali: Naturali,
  readOwn: ReadOwnActor,
  args: { groupId: string; held: HeldActor },
): Promise<Outcome<GroupRole | null>> => {
  const members = await readMembers(naturali, args.groupId);
  if (!members.ok) return members.refusal.status === 404 ? { ok: true, value: null } : members;
  const member = await memberOf(readOwn, members.value, args.held);
  return member.ok ? { ok: true, value: member.value?.role ?? null } : member;
};

/**
 * The groups the signed-in person is in and the members of each. Groups are
 * read and written with the project key, so the person's role is read again on
 * each call: a group they are not in is not found, and only its admin writes.
 * The person is always their own actor, never one of their profiles.
 */
export const createGroupRoutes = (args: {
  naturali: Naturali;
  readOwn: ReadOwnActor;
  mint: Mint;
  admits: Admits;
  onGroupMemberAdded: ((event: GroupMemberAddedEvent) => Promise<void>) | null;
  getSession: (request: Request) => Promise<SessionResult>;
  /** The cookie with a group active, or none with `null`. */
  selectGroup: (request: Request, active: ActiveGroup | null) => Promise<string | null>;
  readEmail: (body: Record<string, unknown>) => string | null;
  readJson: (request: Request) => Promise<Record<string, unknown> | Response>;
}): Record<string, Partial<Record<string, Serve>>> => {
  const { naturali } = args;

  // Only the person's own actor is read with their token; its refusal is logged.
  const signedIn = async (
    request: Request,
    run: (session: SignedIn) => Promise<Response>,
  ): Promise<Response> => {
    const session = await args.getSession(request);
    const response = session.signedIn
      ? await run(session)
      : errorResponse({ status: 401, code: 'UNAUTHENTICATED', message: 'Sign in first.' });
    // A cookie the route set already carries the refreshed tokens.
    if (session.setCookie && !response.headers.has('Set-Cookie')) {
      response.headers.append('Set-Cookie', session.setCookie);
    }
    return response;
  };

  type Inside = {
    session: SignedIn;
    group: GroupView;
    /** The person's actor as the group names it. */
    self: string;
    role: GroupRole;
    members: GroupMemberRead[];
  };

  /** Runs `run` for a member of the group; anyone else finds no group. */
  const inGroup = (
    request: Request,
    groupId: string,
    run: (inside: Inside) => Promise<Response>,
  ): Promise<Response> =>
    signedIn(request, async (session) => {
      const [group, members] = await Promise.all([
        naturali.getGroup(groupId),
        readMembers(naturali, groupId),
      ]);
      for (const read of [group, members]) {
        if (!read.ok && read.refusal.status === 404) return groupNotFound();
      }
      if (!group.ok) return logged(group.refusal, 'a group could not be read');
      if (!members.ok) return logged(members.refusal, 'the members could not be listed');
      const self = await memberOf(args.readOwn, members.value, {
        actorId: session.personActorId,
        accessToken: session.personAccessToken,
      });
      if (!self.ok) return logged(self.refusal, 'the person’s actor could not be read');
      if (!self.value) return groupNotFound();
      const { actorId, role } = self.value;
      return run({ session, group: group.value, self: actorId, role, members: members.value });
    });

  /** The chokepoint of every write on a group's members. */
  const asAdmin = (
    request: Request,
    groupId: string,
    run: (inside: Inside) => Promise<Response>,
  ): Promise<Response> =>
    inGroup(request, groupId, async (inside) =>
      inside.role === 'admin' ? run(inside) : adminRequired(),
    );

  const isLastAdmin = (members: GroupMemberRead[], actorId: string): boolean =>
    members.filter((item) => item.role === 'admin').every((item) => item.actorId === actorId) &&
    members.some((item) => item.actorId === actorId && item.role === 'admin');

  const memberView = (
    member: { actorId: string; role: GroupRole },
    actor: ActorRead | null,
    reader: { self: string; role: GroupRole },
  ): GroupMemberView => {
    const you = member.actorId === reader.self;
    const email =
      actor?.identities
        .find((identity) => identity.startsWith(EMAIL_IDENTITY))
        ?.slice(EMAIL_IDENTITY.length) ?? null;
    const shows = you || reader.role === 'admin';
    // An actor created by its address is named by it.
    const named = actor?.name && (shows || !actor.name.includes('@')) ? actor.name : null;
    return {
      actor_id: member.actorId,
      name: named === email ? null : named,
      email: shows ? email : null,
      role: member.role,
      you,
    };
  };

  const listOf = async (actorId: string): Promise<Outcome<GroupView[]>> => {
    const groups: GroupView[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < GROUP_PAGES_MAX; page += 1) {
      const read = await naturali.listGroups({ actorId, cursor });
      if (!read.ok) return read;
      groups.push(...read.value.groups);
      cursor = read.value.nextCursor;
      if (!cursor) break;
    }
    return { ok: true, value: groups };
  };

  const list: Serve = (request) =>
    signedIn(request, async (session) => {
      const groups = await listOf(session.personActorId);
      if (!groups.ok) return logged(groups.refusal, 'the groups could not be listed');
      const active = groups.value.find((item) => item.id === session.group?.id) ?? null;
      const body: GroupsView = { groups: groups.value, active_id: active?.id ?? null };
      // Taken out of the active group: the person acts on their own again.
      const cookie = session.group && !active ? await args.selectGroup(request, null) : null;
      return json({ status: 200, body, headers: cookie ? { 'Set-Cookie': cookie } : {} });
    });

  const select: Serve = async (request) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const { group_id: groupId } = body;
    if (groupId !== null && (typeof groupId !== 'string' || !groupId)) {
      return invalid('Send `group_id`: a group, or null for none.');
    }
    const answer = async (session: SignedIn, active: ActiveGroup | null) => {
      const cookie = await args.selectGroup(request, active);
      if (!cookie) {
        return errorResponse({ status: 401, code: 'UNAUTHENTICATED', message: 'Sign in first.' });
      }
      const group = active ? { group: active.group } : {};
      return json({
        status: 200,
        body: {
          actor: { id: session.personActorId, email: session.email, name: session.name, ...group },
        },
        headers: { 'Set-Cookie': cookie },
      });
    };
    if (groupId === null) return signedIn(request, (session) => answer(session, null));
    return inGroup(request, groupId, async ({ session, group }) => {
      const minted = await args.mint({ actorId: session.personActorId, groupId: group.id });
      if (!minted.ok) return logged(minted.refusal, 'a token in the group could not be created');
      return answer(session, { group, tokens: minted.value });
    });
  };

  const members: Serve = async (request, params) => {
    const cursor = new URL(request.url).searchParams.get('cursor') || null;
    if (cursor && cursor.length > CURSOR_MAX) return invalid('The cursor is not valid.');
    return inGroup(request, params.groupId ?? '', async ({ group, self, role }) => {
      const page = await naturali.listGroupMembers({ groupId: group.id, limit: MEMBERS_PAGE, cursor });
      if (!page.ok) return logged(page.refusal, 'the members could not be listed');
      const reader = { self, role };
      const rows = await Promise.all(
        page.value.members.map(async (member) => {
          const actor = await naturali.getActor(member.actorId);
          return memberView(member, actor.ok ? actor.value : null, reader);
        }),
      );
      const body: GroupMembersView = {
        group,
        role,
        members: rows,
        next_cursor: page.value.nextCursor,
      };
      return json({ status: 200, body });
    });
  };

  /** The actor an address signs in as; a profile's is its owner. */
  const actorOf = async (email: string): Promise<Outcome<ActorRead>> => {
    const found = await naturali.findOrCreateActor({
      identity: `${EMAIL_IDENTITY}${email}`,
      name: email,
    });
    if (!found.ok) return found;
    const owner = found.value.ownerActorId;
    return owner && owner !== found.value.id ? naturali.getActor(owner) : found;
  };

  const add: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const email = args.readEmail(body);
    if (!email) return invalid('Enter a valid email address.');
    const role = readRole(body.role);
    if (!role) return invalid('Send `role`: admin or member.');
    return asAdmin(request, params.groupId ?? '', async ({ session, group, self, members, role: own }) => {
      if (!args.admits(email)) {
        return errorResponse({
          status: 403,
          code: EMAIL_NOT_ALLOWED,
          message: 'This address may not sign in.',
        });
      }
      const actor = await actorOf(email);
      if (!actor.ok) return logged(actor.refusal, 'a member’s actor could not be created');
      const actorId = actor.value.id;
      // Adding puts a role, so one already in the group would lose theirs.
      if (members.some((item) => item.actorId === actorId)) {
        return errorResponse({
          status: 409,
          code: 'GROUP_MEMBER_EXISTS',
          message: 'They are already in the group.',
        });
      }
      const added = await naturali.putGroupMember({ groupId: group.id, actorId, role });
      if (!added.ok) return logged(added.refusal, 'a member could not be added');
      let notified = false;
      if (args.onGroupMemberAdded) {
        try {
          await args.onGroupMemberAdded({
            actorId,
            email,
            role,
            group,
            addedByActorId: session.personActorId,
          });
          notified = true;
        } catch (error) {
          console.error('experts-ui: onGroupMemberAdded failed', error);
        }
      }
      const reader = { self, role: own };
      return json({
        status: 201,
        body: { member: memberView({ actorId, role }, actor.value, reader), notified },
      });
    });
  };

  const changeRole: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    const role = readRole(body.role);
    if (!role) return invalid('Send `role`: admin or member.');
    return asAdmin(request, params.groupId ?? '', async ({ group, members }) => {
      const member = members.find((item) => item.actorId === params.actorId);
      if (!member) return memberNotFound();
      if (role !== 'admin' && isLastAdmin(members, member.actorId)) return lastAdmin();
      const changed = await naturali.putGroupMember({
        groupId: group.id,
        actorId: member.actorId,
        role,
      });
      if (!changed.ok) return logged(changed.refusal, 'a role could not be changed');
      return json({ status: 200, body: { actor_id: member.actorId, role } });
    });
  };

  const drop = async (inside: Inside, actorId: string): Promise<Response | null> => {
    if (!inside.members.some((item) => item.actorId === actorId)) return memberNotFound();
    if (isLastAdmin(inside.members, actorId)) return lastAdmin();
    const removed = await naturali.removeGroupMember({ groupId: inside.group.id, actorId });
    // Already out of the group.
    if (!removed.ok && removed.refusal.status !== 404) {
      return logged(removed.refusal, 'a member could not be removed');
    }
    return null;
  };

  const remove: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    return asAdmin(request, params.groupId ?? '', async (inside) => {
      const refused = await drop(inside, params.actorId ?? '');
      return refused ?? json({ status: 204 });
    });
  };

  // Anyone may take themselves out.
  const leave: Serve = async (request, params) => {
    const body = await args.readJson(request);
    if (body instanceof Response) return body;
    return inGroup(request, params.groupId ?? '', async (inside) => {
      const { session, group } = inside;
      const refused = await drop(inside, inside.self);
      if (refused) return refused;
      const cookie = session.group?.id === group.id ? await args.selectGroup(request, null) : null;
      return json({ status: 204, headers: cookie ? { 'Set-Cookie': cookie } : {} });
    });
  };

  return {
    groups: { GET: list },
    'groups/select': { POST: select },
    'groups/:groupId/leave': { POST: leave },
    'groups/:groupId/members': { GET: members, POST: add },
    'groups/:groupId/members/:actorId': { PATCH: changeRole },
    'groups/:groupId/members/:actorId/remove': { POST: remove },
  };
};
