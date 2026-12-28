import type { ExpertsAppProps } from '../react/components/ExpertsApp.js';

/** What a bundle leaves as a bare import: the page's import map resolves it. */
export type BrowserSpecifier =
  | 'react'
  | 'react/jsx-runtime'
  | 'react-dom'
  | 'react-dom/client'
  | '@naturali/experts-ui/react';

/**
 * `manifest.json`: what this release ships for a browser. Every file is named
 * from the manifest's own folder, with no folder of its own.
 */
export type BrowserManifest = {
  /** Another number when a field here, or how `boot.js` reads a page, breaks its readers. */
  format: 1;
  /** The release of `@naturali/experts-ui` the files are. */
  version: string;
  /** The version of React and react-dom in them. */
  react: string;
  /** The file of each shared specifier; a later release may share more. */
  imports: Record<BrowserSpecifier, string>;
  /** The module that starts the page. */
  boot: string;
  /** The default theme. */
  styles: string;
  /** Every file a page may ask for: all but the manifest. */
  files: string[];
};

/**
 * What `boot.js` reads, as JSON, from the page's `data-experts-app` attribute.
 * Each is the prop of `<ExpertsApp/>` with its name, but `screens`.
 */
export type BootSettings = Pick<
  ExpertsAppProps,
  'basePath' | 'mount' | 'paths' | 'locale' | 'initialLocale' | 'locales' | 'messages'
> & {
  /** The URL of the module whose default export is the app's `defineApp`; none, no screens. */
  screens?: string | null;
};
