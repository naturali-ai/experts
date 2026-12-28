import type { ExpertsAppProps } from './components/ExpertsApp.js';

// Props of `<ExpertsApp/>` that say where it is mounted, never the app's own.
type FromTheMount =
  | 'basePath'
  | 'fetch'
  | 'paths'
  | 'mount'
  | 'locale'
  | 'initialLocale'
  | 'locales'
  | 'onLocaleChange';

/**
 * What a project makes of `<ExpertsApp/>`, whatever serves it: its views,
 * sidebars, parts and texts. A view's `path` is from where the app is mounted.
 */
export type ExpertsAppDefinition = Pick<
  ExpertsAppProps,
  | 'views'
  | 'sidebars'
  | 'components'
  | 'messages'
  | 'className'
  | 'onSignedIn'
  | 'onSignedOut'
  | 'buyCreditsUrl'
> & { [Name in FromTheMount]?: never };

/**
 * Checks the type of an app and answers it as is: the default export of the
 * file that `<ExpertsApp app/>` renders.
 */
export const defineApp = (app: ExpertsAppDefinition): ExpertsAppDefinition => app;
