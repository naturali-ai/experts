import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/react-vite';

const ui = (path: string) =>
  fileURLToPath(new URL(`../../packages/experts-ui/${path}`, import.meta.url));

const config: StorybookConfig = {
  stories: ['../stories/*.mdx', '../stories/*.stories.tsx'],
  staticDirs: ['../public', { from: '../../.github/readme-banner.jpg', to: '/banner.jpg' }],
  addons: ['@storybook/addon-docs'],
  framework: '@storybook/react-vite',
  storySorts: [{ order: ['Introduction', 'Themes', 'Your theme', 'App', 'Sign-in', 'Chat', 'Sidebar', 'Pages', 'Building blocks'] }],
  core: { disableTelemetry: true },
  // The package's source, so an edit shows at once and nothing is built first.
  viteFinal: (vite) => ({
    ...vite,
    resolve: {
      ...vite.resolve,
      alias: {
        '@naturali/experts-ui/react': ui('src/react/index.ts'),
        '@naturali/experts-ui/styles.css': ui('styles.css'),
      },
      dedupe: ['react', 'react-dom'],
    },
  }),
};

export default config;
