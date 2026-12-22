/** A view with its params, as a message names it to the Expert. */
export type ScreenView = { view: string; params: Record<string, string> };

/** What a message tells the Expert about the person's screen. */
export type Screen = {
  /** The view open beside the conversation. */
  open: ScreenView | null;
  /** The views the person added to the message. */
  attached: ScreenView[];
};

/** The `tool_context` key a tool of the Expert reads the screen from. */
export const SCREEN_CONTEXT_KEY = 'experts_screen';

export const SCREEN_ATTACHED_MAX = 10;

// The screen travels in a header to the Expert's tools, so each view is capped.
const SCREEN_VIEW_MAX = 512;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// A header value is ASCII; JSON escapes carry the rest.
const asciiJson = (value: unknown): string =>
  JSON.stringify(value).replace(
    /[\u007f-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );

/** Whether a message can carry the view: its id and params fit the cap. */
export const fitsScreen = (view: ScreenView): boolean => asciiJson(view).length <= SCREEN_VIEW_MAX;

const readView = (value: unknown): ScreenView | null => {
  if (!isRecord(value) || typeof value.view !== 'string' || !value.view) return null;
  if (!isRecord(value.params)) return null;
  const params: [string, string][] = [];
  for (const [name, param] of Object.entries(value.params)) {
    if (typeof param !== 'string') return null;
    params.push([name, param]);
  }
  const view = { view: value.view, params: Object.fromEntries(params) };
  return fitsScreen(view) ? view : null;
};

/** The screen a request body names, or `null` when it is not one. */
export const readScreen = (value: unknown): Screen | null => {
  if (!isRecord(value) || !Array.isArray(value.attached)) return null;
  if (value.attached.length > SCREEN_ATTACHED_MAX) return null;
  const open = value.open === null ? null : readView(value.open);
  if (value.open !== null && !open) return null;
  const attached: ScreenView[] = [];
  for (const item of value.attached) {
    const view = readView(item);
    if (!view) return null;
    attached.push(view);
  }
  return { open, attached };
};

export const screenToolContext = (screen: Screen): Record<string, string> => ({
  [SCREEN_CONTEXT_KEY]: asciiJson(screen),
});
