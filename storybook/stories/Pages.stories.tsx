import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  ApprovalPage,
  Connections,
  CreditsPage,
  Data,
  DeleteAccount,
  GroupMembers,
  NotFound,
} from '@naturali/experts-ui/react';
import { ANA, APPROVAL, GROUP } from '../src/data.js';
import { absent, pending } from '../src/handler.js';

/** The library's own pages, each shown in place of the chat. */
const meta = {
  title: 'Pages/Pages',
  // Each reads the page from the URL, so it does not share one with other stories.
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const YourData: Story = { parameters: { path: '/data' }, render: () => <Data /> };

export const YourDataCase: Story = {
  parameters: { path: '/data?playbook=pbk_refund&case=case_1' },
  render: () => <Data />,
};

export const ConnectionsAi: Story = { parameters: { path: '/mcp' }, render: () => <Connections /> };

export const ConnectionsAccounts: Story = {
  parameters: { path: '/accounts' },
  render: () => <Connections />,
};

export const ConnectionsServices: Story = {
  parameters: { path: '/services' },
  render: () => <Connections />,
};

export const Credits: Story = { parameters: { path: '/credits' }, render: () => <CreditsPage /> };

export const CreditsLoading: Story = {
  parameters: {
    path: '/credits',
    answers: {
      'GET credits': pending,
      'GET credit-packages': pending,
      'GET credits/transfers': pending,
    },
  },
  render: () => <CreditsPage />,
};

export const Members: Story = {
  parameters: {
    path: '/group-members',
    answers: {
      'GET session': { actor: { ...ANA, group: GROUP } },
      'GET groups': { groups: [GROUP], active_id: GROUP.id },
    },
  },
  render: () => <GroupMembers />,
};

export const Approvals: Story = {
  parameters: { path: '/approvals', answers: { 'GET approvals': { approvals: [APPROVAL] } } },
  render: () => <ApprovalPage />,
};

export const ApprovalsNoneWaiting: Story = {
  parameters: { path: '/approvals' },
  render: () => <ApprovalPage />,
};

export const ApprovalsNotFound: Story = {
  parameters: { path: '/approvals/appr_other', answers: { 'GET approvals/*': absent } },
  render: () => <ApprovalPage />,
};

export const DeletingTheAccount: Story = {
  parameters: { path: '/delete-account' },
  render: () => <DeleteAccount />,
};

export const PageNotFound: Story = { parameters: { path: '/nowhere' }, render: () => <NotFound /> };
