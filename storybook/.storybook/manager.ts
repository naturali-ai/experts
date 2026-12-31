import '@fontsource/instrument-sans/latin-400.css';
import '@fontsource/instrument-sans/latin-500.css';
import '@fontsource/instrument-sans/latin-600.css';
import { addons } from 'storybook/manager-api';
import { theme } from './theme.js';

addons.setConfig({ theme });
