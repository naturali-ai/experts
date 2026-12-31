import type { Meta, StoryObj } from '@storybook/react-vite';
import { EmptyState } from '@naturali/experts-ui/react';

const meta = {
  title: 'Building blocks/EmptyState',
  component: EmptyState,
  args: {
    title: 'No trips yet',
    description: 'A trip you tell the Expert about shows here.',
    action: (
      <button type="button" className="experts-button">
        Plan a trip
      </button>
    ),
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const TitleOnly: Story = { args: { description: undefined, action: undefined } };
