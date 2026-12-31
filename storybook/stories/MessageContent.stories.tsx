import type { Meta, StoryObj } from '@storybook/react-vite';
import { MessageContent, type ChatMessage } from '@naturali/experts-ui/react';
import { ANSWER, MESSAGES } from '../src/data.js';

/** One message: the Expert's Markdown, or the person's text. */
const meta = {
  title: 'Chat/MessageContent',
  component: MessageContent,
  args: { message: { id: 'msg_1', role: 'assistant', content: ANSWER } },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--experts-chat-max-width)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MessageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Markdown: Story = {};

export const Streaming: Story = {
  args: {
    streaming: true,
    message: { id: 'msg_1', role: 'assistant', content: 'A cancelled flight is **refunded in' },
  },
};

export const WithCitation: Story = {
  args: { message: MESSAGES[3] as ChatMessage },
};

export const FromThePerson: Story = {
  args: { message: { id: 'msg_1', role: 'user', content: 'My flight was **cancelled**.' } },
};
