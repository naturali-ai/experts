import type { Meta, StoryObj } from '@storybook/react-vite';
import { Chat } from '@naturali/experts-ui/react';
import { APPROVAL, SESSION } from '../src/data.js';
import { pending, refuse } from '../src/handler.js';

/** The conversation with the Expert. A message sent here gets a made-up answer. */
const meta = {
  title: 'Chat/Chat',
  component: Chat,
  parameters: { sessionId: SESSION.id },
} satisfies Meta<typeof Chat>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Conversation: Story = {};

export const Empty: Story = { parameters: { sessionId: undefined } };

export const Loading: Story = {
  parameters: { answers: { 'GET chat/sessions/*/messages': pending } },
};

export const Unavailable: Story = {
  parameters: {
    answers: { 'GET chat/sessions/*/messages': refuse(502, 'UPSTREAM_UNAVAILABLE') },
  },
};

/** Send a message: the Expert never answers. */
export const Answering: Story = {
  parameters: { answers: { 'POST chat/sessions/*/messages': pending } },
};

/** Send a message: the person has no credits left. */
export const OutOfCredits: Story = {
  parameters: {
    answers: { 'POST chat/sessions/*/messages': refuse(402, 'ACTOR_SPEND_UNPAYABLE') },
  },
};

export const WaitingForApproval: Story = {
  parameters: { answers: { 'GET approvals': { approvals: [APPROVAL] } } },
};
