// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpertsApp } from '../src/react/index.js';

type Route = { status: number; body?: unknown };

let routes: Record<string, Route[]>;
let requests: { route: string; body: unknown }[];

const BAKERY = { id: 'agrp_bakery', name: 'Bakery' };

const actor = (group?: typeof BAKERY) => ({
  status: 200,
  body: { actor: { id: 'actor_ana', email: 'ana@example.com', name: null, ...(group ? { group } : {}) } },
});

const groups = (activeId: string | null) => ({
  status: 200,
  body: { groups: [BAKERY], active_id: activeId },
});

const members = (role: 'admin' | 'member') => ({
  status: 200,
  body: {
    group: BAKERY,
    role,
    members: [
      { actor_id: 'actor_ana', name: 'Ana', email: 'ana@example.com', role, you: true },
      { actor_id: 'actor_bob', name: null, email: role === 'admin' ? 'bob@example.com' : null, role: 'member', you: false },
    ],
    next_cursor: null,
  },
});

const MEMBERS = 'GET groups/agrp_bakery/members';

const sent = (route: string) => requests.filter((request) => request.route === route);

// jsdom has no dialog.
beforeAll(() => {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });
});

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  requests = [];
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = input.replace('/api/experts/', '');
      const route = `${method} ${path}`;
      requests.push({
        route,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      const next = routes[route]?.shift() ?? { status: 404 };
      return new Response(next.body === undefined ? null : JSON.stringify(next.body), {
        status: next.status,
        headers: next.body === undefined ? {} : { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const openMembers = async (role: 'admin' | 'member', reads = 1) => {
  window.history.replaceState(null, '', '/group-members');
  routes['GET session'] = [actor(BAKERY), actor()];
  routes['GET groups'] = [groups(BAKERY.id), groups(null)];
  routes[MEMBERS] = Array.from({ length: reads }, () => members(role));
  render(<ExpertsApp />);
  await screen.findByRole('heading', { name: 'Bakery' });
  await screen.findByText('Ana');
};

describe('the group switch', () => {
  it('is left out for a person in no group', async () => {
    routes['GET session'] = [actor()];
    routes['GET groups'] = [{ status: 200, body: { groups: [], active_id: null } }];
    render(<ExpertsApp />);
    await waitFor(() => expect(sent('GET groups')).toHaveLength(1));
    expect(screen.queryByRole('group', { name: 'Groups' })).toBeNull();
  });

  it('selects a group, reads its sessions and links to its members', async () => {
    const user = userEvent.setup();
    routes['GET session'] = [actor(), actor(BAKERY)];
    routes['GET groups'] = [groups(null), groups(BAKERY.id)];
    routes['POST groups/select'] = [actor(BAKERY)];
    routes[MEMBERS] = [members('member')];
    render(<ExpertsApp />);
    const group = within(await screen.findByRole('group', { name: 'Groups' }));
    expect(group.queryByRole('menuitem', { name: 'Members' })).toBeNull();
    await user.click(group.getByRole('menuitemradio', { name: 'Bakery' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Members' }));
    expect(window.location.pathname).toBe('/group-members');
    await screen.findByText('Unnamed member');
    expect(sent('POST groups/select')[0]?.body).toEqual({ group_id: BAKERY.id });
    expect(sent('GET chat/sessions')).toHaveLength(2);
  });
});

describe('the members page', () => {
  it('gives a member no controls but leaving', async () => {
    await openMembers('member');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Email' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave group' })).toBeTruthy();
  });

  it('adds a member by email and says no notice went out', async () => {
    const user = userEvent.setup();
    await openMembers('admin', 2);
    routes['POST groups/agrp_bakery/members'] = [{ status: 201, body: { member: {}, notified: false } }];
    await user.type(screen.getByLabelText('Email'), 'eve@example.com');
    await user.selectOptions(screen.getByLabelText('Role'), 'admin');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await screen.findByText('eve@example.com was added. Tell them to sign in with this address.');
    expect(sent('POST groups/agrp_bakery/members')[0]?.body).toEqual({
      email: 'eve@example.com',
      role: 'admin',
    });
    expect(sent(MEMBERS)).toHaveLength(2);
  });

  it('changes a role, and says why one could not change', async () => {
    const user = userEvent.setup();
    await openMembers('admin');
    routes['PATCH groups/agrp_bakery/members/actor_ana'] = [
      { status: 409, body: { error: { code: 'GROUP_LAST_ADMIN', message: 'x' } } },
    ];
    await user.selectOptions(screen.getByLabelText('Role of Ana'), 'member');
    await screen.findByText(/^The group needs an admin/);
  });

  it('removes a member once confirmed', async () => {
    const user = userEvent.setup();
    await openMembers('admin', 2);
    const route = 'POST groups/agrp_bakery/members/actor_bob/remove';
    routes[route] = [{ status: 204 }];
    await user.click(screen.getByRole('button', { name: 'Remove bob@example.com' }));
    expect(sent(route)).toHaveLength(0);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(sent(MEMBERS)).toHaveLength(2));
    expect(sent(route)).toHaveLength(1);
  });

  it('leaves the group and acts on their own', async () => {
    const user = userEvent.setup();
    await openMembers('member');
    routes['POST groups/agrp_bakery/leave'] = [{ status: 204 }];
    await user.click(screen.getByRole('button', { name: 'Leave group' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave group' }));
    await screen.findByText('Choose a group in the account menu to see its members.');
  });
});
