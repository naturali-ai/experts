import type { Meta, StoryObj } from '@storybook/react-vite';
import { SignIn } from '@naturali/experts-ui/react';
import { pending, refuse } from '../src/handler.js';

const signIn = (email: boolean, ...names: string[]) => ({
  actor: null,
  sign_in: { email, providers: names.map((name) => ({ id: name.toLowerCase(), name })) },
});

/** Signs the person in with a code sent to their email, or a provider. Any code works here. */
const meta = {
  title: 'Sign-in/SignIn',
  component: SignIn,
  parameters: { answers: { 'GET session': signIn(true) } },
} satisfies Meta<typeof SignIn>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Email: Story = {};

export const EmailAndProviders: Story = {
  parameters: { answers: { 'GET session': signIn(true, 'Google', 'GitHub') } },
};

export const ProvidersOnly: Story = {
  parameters: { answers: { 'GET session': signIn(false, 'Google', 'GitHub') } },
};

/** Every code is refused. */
export const WrongCode: Story = {
  parameters: {
    answers: { 'GET session': signIn(true), 'POST sign-in/verify': refuse(400, 'INVALID_TOKEN') },
  },
};

export const Loading: Story = { parameters: { answers: { 'GET session': pending } } };
