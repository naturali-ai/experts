import type { Meta, StoryObj } from '@storybook/react-vite';
import { SessionDetails } from '@naturali/experts-ui/react';
import { CASE, SESSION } from '../src/data.js';

/** What the open conversation is about: its case, which the person answers here too, and its facts. */
const meta = {
  title: 'Chat/SessionDetails',
  component: SessionDetails,
  parameters: { sessionId: SESSION.id },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 'var(--experts-details-width)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SessionDetails>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithCase: Story = {};

export const StoppedForCredits: Story = {
  parameters: {
    answers: { 'GET data/playbooks/*/cases/*': { case: { ...CASE, paused: 'credits' } } },
  },
};

export const WithoutCase: Story = {
  parameters: {
    answers: { 'GET chat/sessions/*/case': { case: null }, 'GET chat/sessions/*/cases': { cases: [] } },
  },
};
