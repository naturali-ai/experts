import type { Meta, StoryObj } from '@storybook/react-vite';
import { McpConsentPage } from '@naturali/experts-ui/react';
import { absent, refuse } from '../src/handler.js';

/** Where a person allows an AI client, or refuses it. */
const meta = {
  title: 'Sign-in/McpConsentPage',
  component: McpConsentPage,
  tags: ['!autodocs'],
  parameters: { layout: 'fullscreen', path: '/?consent_request=consent_1' },
} satisfies Meta<typeof McpConsentPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithProfiles: Story = {};

export const WithoutProfiles: Story = {
  parameters: { answers: { 'GET profiles': absent } },
};

export const Expired: Story = {
  parameters: { answers: { 'GET mcp/consent/*': refuse(404, 'CONSENT_NOT_FOUND') } },
};
