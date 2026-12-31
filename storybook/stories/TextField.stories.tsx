import type { Meta, StoryObj } from '@storybook/react-vite';
import { TextField } from '@naturali/experts-ui/react';

const meta = {
  title: 'Building blocks/TextField',
  component: TextField,
  args: { label: 'Destination', placeholder: 'Lisbon' },
} satisfies Meta<typeof TextField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithHint: Story = { args: { hint: 'A city or an airport.' } };

export const WithError: Story = { args: { defaultValue: 'Lisbn', error: 'No such city.' } };

export const Disabled: Story = { args: { disabled: true, defaultValue: 'Lisbon' } };
