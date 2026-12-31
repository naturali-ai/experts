import type { Meta, StoryObj } from '@storybook/react-vite';
import { Facts, StatusBadge } from '@naturali/experts-ui/react';

const meta = {
  title: 'Building blocks/Facts',
  component: Facts,
  args: {
    facts: [
      { id: 'destination', label: 'Destination', value: 'Lisbon' },
      { id: 'nights', label: 'Nights', value: 4 },
      { id: 'status', label: 'Status', value: <StatusBadge tone="success">Booked</StatusBadge> },
    ],
  },
} satisfies Meta<typeof Facts>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
