import clinic from './clinic.css?raw';
import ledger from './ledger.css?raw';
import studio from './studio.css?raw';
import terminal from './terminal.css?raw';
import './clinic.css';
import './ledger.css';
import './studio.css';
import './terminal.css';

/** The package's own theme: `:root` of its `styles.css`, so it has no file here. */
export const DEFAULT_THEME = 'naturali';

/** Every theme the toolbar offers. `css` is the whole theme, ready for an app's `:root`. */
export const THEMES = [
  { id: DEFAULT_THEME, title: 'naturali', about: 'The default: near black, pill buttons.', css: null },
  { id: 'clinic', title: 'Clinic', about: 'Light and calm, with round corners.', css: clinic },
  { id: 'ledger', title: 'Ledger', about: 'Paper and navy, serif titles, square corners.', css: ledger },
  { id: 'studio', title: 'Studio', about: 'Dark violet, large corners.', css: studio },
  { id: 'terminal', title: 'Terminal', about: 'Green on black, in one monospaced face.', css: terminal },
].map((theme) => ({
  ...theme,
  css: theme.css && theme.css.replace(`[data-theme='${theme.id}']`, ':root'),
}));
