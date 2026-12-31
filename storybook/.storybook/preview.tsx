import type { Preview } from '@storybook/react-vite';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/500.css';
import '@fontsource/figtree/600.css';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/source-serif-4/400.css';
import '@fontsource/source-serif-4/500.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@naturali/experts-ui/styles.css';
import './preview.css';
import { Provided } from '../src/Provided.js';
import { CUSTOM_THEME } from '../src/themes/custom.js';
import { DEFAULT_THEME, THEMES } from '../src/themes/index.js';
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
    theme: {
      description: 'Theme',
      toolbar: {
        icon: 'paintbrush',
        items: [
          ...THEMES.map(({ id, title }) => ({ value: id, title })),
          { value: CUSTOM_THEME, title: 'Your theme' },
        ],
        dynamicTitle: true,
      },
    },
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
  initialGlobals: { locale: 'en', theme: DEFAULT_THEME },
  // The parts read the page from the URL. A docs page shows many stories under one URL.
  beforeEach: ({ parameters, viewMode }) => {
    if (viewMode === 'docs') return undefined;
    // Only what the package keeps: the published Storybook shares its origin with naturali.ai.
    window.localStorage.removeItem('experts:side-panel-width');
    window.sessionStorage.removeItem('experts:answered');
    window.history.replaceState(null, '', parameters.path ?? '/');
    return () => window.history.replaceState(null, '', frameUrl);
  },
  decorators: [
    // On the page itself, so its ground and what opens over it follow too.
    (Story, { parameters, globals }) => {
      document.documentElement.dataset.theme = parameters.theme ?? globals.theme;
      return <Story />;
    },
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
