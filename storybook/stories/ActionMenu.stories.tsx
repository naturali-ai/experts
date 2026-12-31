import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ActionMenu } from '@naturali/experts-ui/react';

/** A "⋯" button with the actions on one thing. */
const meta = {
  title: 'Building blocks/ActionMenu',
  component: ActionMenu,
  args: {
    label: 'Actions on Lisbon',
    items: [
      { id: 'rename', label: 'Rename', onSelect: fn() },
      { id: 'share', label: 'Share', disabled: true, onSelect: fn() },
      { id: 'delete', label: 'Delete', danger: true, onSelect: fn() },
    ],
  },
} satisfies Meta<typeof ActionMenu>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
