import type { Meta, StoryObj } from '@storybook/react-vite';
import { CopyField } from '@naturali/experts-ui/react';

const meta = {
  title: 'Building blocks/CopyField',
  component: CopyField,
  args: { label: 'Address', value: 'https://travel.example.com/mcp' },
} satisfies Meta<typeof CopyField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Command: Story = {
  args: {
    label: 'Run this on the machine',
    value: 'curl -fsSL https://travel.example.com/connect.sh | sudo sh -s -- --code EXAMPLE-7KQ2-M9XT',
    hint: 'It works once, for 30 minutes. Do not share it.',
    multiline: true,
  },
};
