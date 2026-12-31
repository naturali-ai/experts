import type { Preview } from '@storybook/react-vite';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@naturali/experts-ui/styles.css';
import './preview.css';
import { Provided } from '../src/Provided.js';
import { theme } from './theme.js';

const frameUrl = window.location.href;

// A full reload of a story that moved the URL would ask the server for its path.
import.meta.hot?.on('vite:beforeFullReload', () => window.history.replaceState(null, '', frameUrl));

const preview: Preview = {
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    backgrounds: { disabled: true },
    docs: { theme },
  },
  globalTypes: {
    locale: {
      description: 'Language',
      toolbar: {
        icon: 'globe',
        items: [
          { value: 'en', title: 'English' },
          { value: 'pt-BR', title: 'Português' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { locale: 'en' },
  // The parts read the page from the URL. A docs page shows many stories under one URL.
  beforeEach: ({ parameters, viewMode }) => {
    if (viewMode === 'docs') return undefined;
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', parameters.path ?? '/');
    return () => window.history.replaceState(null, '', frameUrl);
  },
  decorators: [
    (Story, { parameters, globals, id }) =>
      parameters.provider === false ? (
        <Story />
      ) : (
        <Provided
          key={id}
          answers={parameters.answers}
          sessionId={parameters.sessionId}
          locale={globals.locale}
        >
          <Story />
        </Provided>
      ),
  ],
};

export default preview;
