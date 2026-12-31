import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  AccountMenu,
  ApprovalsLink,
  Brand,
  ConnectionsLink,
  Credits,
  DataLink,
  DeleteAccountLink,
  GroupMenu,
  LocaleMenu,
  ProfileMenu,
  SessionActions,
  SessionList,
  Sidebar,
} from '@naturali/experts-ui/react';
import { GROUP, SESSION } from '../src/data.js';

const menu = (
  <AccountMenu>
    <ProfileMenu />
    <GroupMenu />
    <ConnectionsLink />
    <ApprovalsLink />
    <LocaleMenu />
    <DeleteAccountLink />
  </AccountMenu>
);

/** The parts of the sidebar, in the order `<ExpertsApp/>` puts them. */
const meta = {
  title: 'Sidebar/Sidebar',
  component: Sidebar,
  subcomponents: { SessionActions, SessionList, Credits, AccountMenu, ProfileMenu, GroupMenu },
  parameters: { sessionId: SESSION.id },
  decorators: [
    (Story) => (
      <div style={{ display: 'flex', width: 'var(--experts-sidebar-width)', height: 640 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    children: (
      <>
        <div className="experts-shell__brand">
          <Brand />
        </div>
        <SessionActions />
        <DataLink />
        <SessionList />
      </>
    ),
    footer: (
      <>
        <Credits buyUrl="#buy" />
        {menu}
      </>
    ),
  },
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Full: Story = {};

export const WithoutConversations: Story = {
  parameters: {
    sessionId: undefined,
    answers: { 'GET chat/sessions': { sessions: [], next_cursor: null } },
  },
};

/** Open the account at the bottom to switch profiles and groups. */
export const InAGroup: Story = {
  parameters: {
    answers: {
      'GET session': { actor: { id: 'actor_ana', email: 'ana@example.com', name: null, group: GROUP } },
      'GET groups': { groups: [GROUP], active_id: GROUP.id },
    },
  },
};
