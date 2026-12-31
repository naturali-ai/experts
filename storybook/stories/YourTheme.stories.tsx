import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SELECT_STORY, UPDATE_GLOBALS } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';
import {
  Chat,
  CopyField,
  ResourceList,
  ResourceRow,
  StatusBadge,
  TextField,
} from '@naturali/experts-ui/react';
import { APPROVAL, SESSION } from '../src/data.js';
import {
  applyCustomTheme,
  CUSTOM_THEME,
  keepCustomTheme,
  parseTheme,
  readCustomTheme,
  type ParsedTheme,
} from '../src/themes/custom.js';
import { DEFAULT_THEME, THEMES } from '../src/themes/index.js';
import { themePrompt } from '../src/themes/prompt.js';
import styles from './YourTheme.module.css';

const summary = ({ used, unknown, missing }: ParsedTheme) =>
  [
    `${used} ${used === 1 ? 'variable' : 'variables'} applied, here and in every story.`,
    unknown.length ? `Not in the package: ${unknown.join(', ')}.` : null,
    missing.length ? `Left at the default: ${missing.join(', ')}.` : null,
  ].filter((line) => line !== null);

const Editor = () => {
  const [css, setCss] = useState(readCustomTheme);
  const [brand, setBrand] = useState('');
  const parsed = parseTheme(css);

  const change = (next: string) => {
    setCss(next);
    keepCustomTheme(next);
    const theme = parseTheme(next);
    applyCustomTheme(theme);
    addons.getChannel().emit(UPDATE_GLOBALS, {
      globals: { theme: theme.used ? CUSTOM_THEME : DEFAULT_THEME },
    });
  };

  return (
    <div className={styles.editor}>
      <h1>Your theme</h1>
      <h2>1. Ask your assistant for the CSS</h2>
      <p>
        Copy this prompt to Claude, ChatGPT or any other. It carries every variable of the package.
        Already have the CSS? Go to step 2.
      </p>
      <TextField
        label="Your brand"
        hint="Optional. Without it, the assistant asks you."
        placeholder="acme.com, dark, warm, round corners"
        value={brand}
        onChange={(event) => setBrand(event.target.value)}
      />
      <div className={styles.prompt}>
        <CopyField label="Prompt" value={themePrompt(brand)} multiline copy="Copy prompt" />
      </div>
      <h2>2. Paste it, or upload the file</h2>
      <p>
        Every story takes the <code>--experts-</code> variables in it. It stays in your browser.
      </p>
      <textarea
        className={styles.css}
        aria-label="CSS"
        spellCheck={false}
        placeholder={':root {\n  --experts-color-accent: #0f766e;\n  --experts-radius: 14px;\n}'}
        value={css}
        onChange={(event) => change(event.target.value)}
      />
      <div className={styles.actions}>
        <label className={`experts-button ${styles.upload}`}>
          Upload CSS
          <input
            type="file"
            accept=".css,text/css"
            className={styles.file}
            onChange={async (event) => {
              const input = event.target;
              const file = input.files?.[0];
              if (file) change(await file.text());
              // So the same file, edited, can be chosen again.
              input.value = '';
            }}
          />
        </label>
        <button
          type="button"
          className="experts-link"
          disabled={!parsed.used}
          onClick={() =>
            addons.getChannel().emit(SELECT_STORY, { storyId: 'app-expertsapp--conversation' })
          }
        >
          See the whole app
        </button>
        <button type="button" className="experts-link" disabled={!css} onClick={() => change('')}>
          Clear
        </button>
      </div>
      <div className={styles.actions}>
        <p>Start from</p>
        {THEMES.map((theme) =>
          theme.css ? (
            <button
              key={theme.id}
              type="button"
              className="experts-link"
              onClick={() => change(theme.css ?? '')}
            >
              {theme.title}
            </button>
          ) : null,
        )}
      </div>
      <div role="status">
        {parsed.used ? (
          summary(parsed).map((line) => <p key={line}>{line}</p>)
        ) : css.trim() ? (
          <p>
            No variable of the package here. They start with <code>--experts-</code>.
            {parsed.unknown.length ? ` It has no ${parsed.unknown.join(', ')}.` : null}
          </p>
        ) : null}
      </div>
      <p>
        A font shows when it is on your computer or one of these themes&apos;: the CSS only names
        it. Every variable is in the{' '}
        <a
          className="experts-link"
          href="https://github.com/naturali-ai/experts/blob/main/docs/guides/theme.md"
          target="_blank"
          rel="noreferrer"
        >
          theme guide
        </a>
        , and a coding agent learns the package from the{' '}
        <a
          className="experts-link"
          href="https://github.com/naturali-ai/skills/blob/main/plugins/experts/skills/experts-ui/SKILL.md"
          target="_blank"
          rel="noreferrer"
        >
          experts-ui skill
        </a>
        .
      </p>
    </div>
  );
};

/** A prompt that gets the CSS from an assistant, and where to paste or upload it: every story takes it. */
const meta = {
  title: 'Your theme',
  tags: ['!autodocs'],
  parameters: {
    layout: 'fullscreen',
    sessionId: SESSION.id,
    // The editor stays readable whatever the CSS says; the preview sets its own.
    theme: DEFAULT_THEME,
    answers: { 'GET approvals': { approvals: [APPROVAL] } },
  },
} satisfies Meta;

export default meta;

export const PasteOrUpload: StoryObj<typeof meta> = {
  render: () => (
    <div className={styles.layout}>
      <Editor />
      <section className={styles.preview} data-theme={CUSTOM_THEME} aria-label="Preview">
        <Chat />
        <ResourceList label="Trips">
          <ResourceRow
            title="Lisbon"
            status={<StatusBadge tone="warning">Waiting for you</StatusBadge>}
            description="Four nights"
          />
          <ResourceRow
            title="Kyoto"
            status={<StatusBadge tone="success">Booked</StatusBadge>}
            description="Ten nights"
          />
        </ResourceList>
        <TextField label="Destination" hint="A city or an airport." placeholder="Lisbon" />
      </section>
    </div>
  ),
};
