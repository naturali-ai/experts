import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusBadge } from '@naturali/experts-ui/react';

const meta = {
  title: 'Building blocks/StatusBadge',
  component: StatusBadge,
  args: { children: 'Draft' },
} satisfies Meta<typeof StatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Neutral: Story = {};

export const Success: Story = { args: { tone: 'success', children: 'Booked' } };

export const Warning: Story = { args: { tone: 'warning', children: 'Waiting for you' } };

export const Danger: Story = { args: { tone: 'danger', children: 'Cancelled' } };
