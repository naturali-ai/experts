import { create } from 'storybook/theming';

const FIELD = '#000101';
const SURFACE = '#020204';
const LINE = '#24262a';
const SOFT = '#a7a49e';
const INK = '#ecebe7';

/** naturali's brand (https://naturali.ai/brand/) on Storybook's own frame. */
export const theme = create({
  base: 'dark',
  brandTitle: 'naturali',
  brandUrl: 'https://naturali.ai/experts/',
  brandImage: './wordmark.svg',
  brandTarget: '_self',
  fontBase: "'Instrument Sans', system-ui, sans-serif",
  fontCode: "'JetBrains Mono', ui-monospace, monospace",
  colorPrimary: INK,
  colorSecondary: INK,
  appBg: SURFACE,
  appContentBg: FIELD,
  appPreviewBg: FIELD,
  appBorderColor: LINE,
  appBorderRadius: 4,
  textColor: INK,
  textInverseColor: FIELD,
  textMutedColor: SOFT,
  barBg: SURFACE,
  barTextColor: SOFT,
  barHoverColor: INK,
  barSelectedColor: INK,
  buttonBg: SURFACE,
  buttonBorder: LINE,
  booleanBg: SURFACE,
  booleanSelectedBg: LINE,
  inputBg: SURFACE,
  inputBorder: LINE,
  inputTextColor: INK,
  inputBorderRadius: 4,
});
