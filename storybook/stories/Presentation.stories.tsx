import type { Meta, StoryObj } from '@storybook/react-vite';
import { DEFAULT_DATA_MESSAGES, Presentation } from '@naturali/experts-ui/react';
import { PRESENTATION } from '../src/data.js';

/** A result of a playbook, drawn from its `presentation`. */
const meta = {
  title: 'Building blocks/Presentation',
  component: Presentation,
  args: { presentation: PRESENTATION, text: DEFAULT_DATA_MESSAGES },
} satisfies Meta<typeof Presentation>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Full: Story = {};

export const SummaryOnly: Story = {
  args: { presentation: { ...PRESENTATION, rows: [], indicators: [] } },
};
