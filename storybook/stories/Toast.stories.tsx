import type { Meta, StoryObj } from '@storybook/react-vite';
import { ToastProvider, useToast, type ToastOptions } from '@naturali/experts-ui/react';

const Show = (props: ToastOptions) => {
  const toast = useToast();
  return (
    <button type="button" className="experts-button" onClick={() => toast(props)}>
      Show a toast
    </button>
  );
};

/** What `useToast()` is given, shown for a few seconds. */
const meta = {
  title: 'Building blocks/Toast',
  component: ToastProvider,
} satisfies Meta<typeof ToastProvider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Message: Story = { render: () => <Show message="Trip saved" /> };

export const WithAction: Story = {
  render: () => <Show message="Trip deleted" action={{ label: 'Undo', onSelect: () => {} }} />,
};
