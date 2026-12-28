import { createRoot } from 'react-dom/client';
import type { ExpertsAppDefinition } from '../react/defineApp.js';
import { ExpertsApp } from '../react/components/ExpertsApp.js';
import { ScreenBoundary } from '../react/components/ScreenBoundary.js';
import type { BootSettings } from './contract.js';

const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readSettings = (root: HTMLElement): BootSettings => {
  let settings: unknown;
  try {
    settings = JSON.parse(root.dataset.expertsApp ?? '');
  } catch (cause) {
    throw new Error('The attribute data-experts-app must hold JSON.', { cause });
  }
  if (!isObject(settings)) throw new Error('The attribute data-experts-app must hold an object.');
  return settings;
};

// A component or an element is an object too, and would render as an app with nothing in it.
const isApp = (value: unknown): value is ExpertsAppDefinition =>
  isObject(value) && !('$$typeof' in value);

const loadScreens = async (
  url: string,
  load: (url: string) => Promise<unknown>,
): Promise<ExpertsAppDefinition | null> => {
  try {
    const bundle = await load(new URL(url, document.baseURI).href);
    const app = isObject(bundle) && 'default' in bundle ? bundle.default : undefined;
    if (!isApp(app)) throw new Error('Its default export must be what defineApp answers.');
    return app;
  } catch (error) {
    console.error(`The screens at ${url} did not load; the app runs without them.`, error);
    return null;
  }
};

/**
 * Renders `<ExpertsApp/>` in `root` from its `data-experts-app`, with the
 * screens it names. Screens that do not load, or that the provider refuses,
 * leave the app as it is without them.
 */
export const start = async (
  root: HTMLElement,
  load: (url: string) => Promise<unknown> = (url) => import(/* @vite-ignore */ url),
): Promise<void> => {
  const { basePath, mount, paths, locale, initialLocale, locales, messages, screens } =
    readSettings(root);
  const app = screens ? await loadScreens(screens, load) : null;
  const props = { basePath, mount, paths, locale, initialLocale, locales, messages };
  const plain = <ExpertsApp {...props} />;
  createRoot(root).render(
    app ? (
      <ScreenBoundary fallback={() => plain}>
        <ExpertsApp {...props} app={app} />
      </ScreenBoundary>
    ) : (
      plain
    ),
  );
};
