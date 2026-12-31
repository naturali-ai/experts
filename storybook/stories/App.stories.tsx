import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ExpertsApp, type ExpertsAppProps } from '@naturali/experts-ui/react';
import { GROUP, SESSION } from '../src/data.js';
import { BASE_PATH, createHandler, stream, type Answers } from '../src/handler.js';
import screens from '../src/screens.js';

const App = (props: ExpertsAppProps & { answers?: Answers }) => {
  const { answers, ...app } = props;
  const [handler] = useState(() => createHandler(answers));
  return <ExpertsApp {...app} basePath={BASE_PATH} fetch={handler} />;
};

/** The whole app, from the sign-in to every page. */
const meta = {
  title: 'App/ExpertsApp',
  component: ExpertsApp,
  // It reads the page from the URL, so it does not share one with other stories.
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen', provider: false },
  render: (args, { parameters, globals, id }) => (
    <App key={id} {...args} answers={parameters.answers} locale={globals.locale} />
  ),
} satisfies Meta<typeof ExpertsApp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Conversation: Story = { parameters: { path: `/?session=${SESSION.id}` } };

export const NewConversation: Story = {};

export const SignedOut: Story = {
  parameters: {
    answers: { 'GET session': { actor: null, sign_in: { email: true, providers: [] } } },
  },
};

export const InAGroup: Story = {
  parameters: {
    path: '/group-members',
    answers: {
      'GET session': { actor: { id: 'actor_ana', email: 'ana@example.com', name: null, group: GROUP } },
      'GET groups': { groups: [GROUP], active_id: GROUP.id },
    },
  },
};

/** An app made with `defineApp`: its screens in the sidebar, as pages and beside the chat. */
export const WithScreens: Story = { args: { app: screens }, parameters: { path: '/notes' } };

/** A screen that throws shows a message, and the rest of the app goes on. */
export const BrokenScreen: Story = { args: { app: screens }, parameters: { path: '/broken' } };

const linked = () => `See ${window.location.origin}/notes/next and ${window.location.origin}/broken here`;

/** An answer that links the app's screens: each URL opens its screen beside the chat. */
export const LinksToScreens: Story = {
  args: { app: screens },
  parameters: {
    path: `/?session=${SESSION.id}`,
    answers: {
      'GET chat/sessions/*/messages': () => ({
        messages: [
          { id: 'msg_1', role: 'user', content: 'Hello' },
          { id: 'msg_2', role: 'assistant', content: linked() },
        ],
        generating: false,
      }),
      'POST chat/sessions/*/messages': () => stream([linked()]),
    },
  },
};

export const LongConversation: Story = {
  parameters: {
    path: `/?session=${SESSION.id}`,
    answers: {
      'GET chat/sessions/*/messages': {
        messages: Array.from({ length: 30 }, (_, index) => ({
          id: `msg_${index}`,
          role: index % 2 ? 'assistant' : 'user',
          content: `Line ${index}\n\nAnother`,
        })),
        generating: false,
      },
    },
  },
};
