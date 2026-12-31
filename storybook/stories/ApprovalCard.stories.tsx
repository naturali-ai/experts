import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ApprovalCard } from '@naturali/experts-ui/react';
import { APPROVAL } from '../src/data.js';

const answers = {
  approve: fn(async () => true),
  reject: fn(async () => true),
  answering: null,
  actionError: null,
};

/** One action the Expert wants to run, which waits for the person. */
const meta = {
  title: 'Chat/ApprovalCard',
  component: ApprovalCard,
  args: { approval: APPROVAL, answers },
} satisfies Meta<typeof ApprovalCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pending: Story = {};

/** Without a `description`, it shows the operation and its arguments. */
export const WithoutDescription: Story = {
  args: { approval: { ...APPROVAL, description: null } },
};

/** In mode `read`, it can only be rejected. */
export const ReadOnly: Story = { args: { approval: { ...APPROVAL, can_approve: false } } };

export const Answering: Story = { args: { answers: { ...answers, answering: APPROVAL.id } } };

export const Approved: Story = { args: { approval: { ...APPROVAL, status: 'approved' } } };

export const Rejected: Story = { args: { approval: { ...APPROVAL, status: 'rejected' } } };

export const Expired: Story = { args: { approval: { ...APPROVAL, status: 'expired' } } };
