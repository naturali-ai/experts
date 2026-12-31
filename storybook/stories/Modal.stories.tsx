import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Modal, TextField, type ModalProps } from '@naturali/experts-ui/react';

const Opened = (props: ModalProps) => {
  const [open, setOpen] = useState(props.open);
  const close = () => {
    setOpen(false);
    props.onClose();
  };
  return (
    <>
      <button type="button" className="experts-button" onClick={() => setOpen(true)}>
        Rename
      </button>
      <Modal
        {...props}
        open={open}
        onClose={close}
        actions={
          <button type="button" className="experts-button" onClick={close}>
            Save
          </button>
        }
      />
    </>
  );
};

/** A short task over the page. */
const meta = {
  title: 'Building blocks/Modal',
  component: Modal,
  args: {
    open: false,
    onClose: fn(),
    title: 'Rename the trip',
    description: 'Only you see this name.',
    children: <TextField label="Name" defaultValue="Lisbon" />,
  },
  render: (args) => <Opened {...args} />,
} satisfies Meta<typeof Modal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Out of the docs page, which it would cover. */
export const Open: Story = { args: { open: true }, tags: ['!autodocs'] };
