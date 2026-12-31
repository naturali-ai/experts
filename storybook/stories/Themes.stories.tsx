import type { Meta, StoryObj } from '@storybook/react-vite';
import { Chat } from '@naturali/experts-ui/react';
import { APPROVAL, SESSION } from '../src/data.js';
import { DEFAULT_THEME, THEMES } from '../src/themes/index.js';

/** The same component under every theme: the variables hold for whatever is inside the element that sets them. */
const meta = {
  title: 'Themes',
  component: Chat,
  tags: ['!autodocs'],
  parameters: {
    layout: 'fullscreen',
    sessionId: SESSION.id,
    // Each column sets its own, over the default.
    theme: DEFAULT_THEME,
    answers: { 'GET approvals': { approvals: [APPROVAL] } },
  },
} satisfies Meta<typeof Chat>;

export default meta;

export const SideBySide: StoryObj<typeof meta> = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))' }}>
      {THEMES.map((theme) => (
        <section
          key={theme.id}
          data-theme={theme.id}
          aria-label={theme.title}
          style={{
            padding: 24,
            color: 'var(--experts-color-text)',
            background: 'var(--experts-color-background)',
          }}
        >
          <p style={{ margin: '0 0 16px', font: '500 1rem var(--experts-font-display)' }}>{theme.title}</p>
          <Chat />
        </section>
      ))}
    </div>
  ),
};
