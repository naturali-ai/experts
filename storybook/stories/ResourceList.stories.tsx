import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import {
  ActionMenu,
  EmptyState,
  ResourceList,
  ResourceRow,
  StatusBadge,
} from '@naturali/experts-ui/react';

const rows = ['Lisbon', 'Recife', 'Kyoto'].map((name, index) => (
  <ResourceRow
    key={name}
    title={name}
    status={index === 0 ? <StatusBadge tone="warning">Cancelled</StatusBadge> : undefined}
    description="Four nights"
    actions={
      <ActionMenu
        label={`Actions on ${name}`}
        items={[
          { id: 'rename', label: 'Rename', onSelect: fn() },
          { id: 'delete', label: 'Delete', danger: true, onSelect: fn() },
        ]}
      />
    }
  />
));

/** Things of one kind, one per row, and what shows while there are none. */
const meta = {
  title: 'Building blocks/ResourceList',
  component: ResourceList,
  subcomponents: { ResourceRow },
  args: { label: 'Trips', children: rows },
} satisfies Meta<typeof ResourceList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};

export const Loading: Story = { args: { status: 'loading', children: undefined } };

export const Failed: Story = { args: { status: 'failed', children: undefined, onRetry: fn() } };

export const Empty: Story = {
  args: { children: undefined, empty: <EmptyState title="No trips yet" /> },
};

export const WithMore: Story = { args: { more: { onLoad: fn() } } };
