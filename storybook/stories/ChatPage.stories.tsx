import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChatPage } from '@naturali/experts-ui/react';
import { SESSION } from '../src/data.js';

/** The chat under its header, with the case it works on beside it. */
const meta = {
  title: 'Chat/ChatPage',
  component: ChatPage,
  parameters: { layout: 'fullscreen', sessionId: SESSION.id },
  decorators: [
    (Story) => (
      <div style={{ height: '100dvh' }}>
        <Story />
      </div>
    ),
  ],
  // The details sit beside the chat by the width of the window, not of the story.
  tags: ['!autodocs'],
} satisfies Meta<typeof ChatPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithDetails: Story = {};

export const WithoutDetails: Story = { args: { components: { SessionDetails: null } } };
